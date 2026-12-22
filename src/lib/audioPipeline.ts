import {
  NoiseGateWorkletNode,
  RnnoiseWorkletNode,
  loadRnnoise,
} from '@sapphi-red/web-noise-suppressor';
import noiseGateWorkletUrl from '@sapphi-red/web-noise-suppressor/noiseGateWorklet.js?url';
import rnnoiseWorkletUrl from '@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url';
import rnnoiseWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise.wasm?url';
import rnnoiseSimdWasmUrl from '@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url';
import type { AudioProfile } from './protocol';

export type NoiseMode = 'off' | 'webrtc' | 'rnnoise' | 'deepfilternet';

export interface AudioDspConfig {
  noiseMode: NoiseMode;
  highPassHz: number;      // 0 = off, default 80Hz
  gateEnabled: boolean;    // AudioWorklet noise gate after NS
  gateThresholdDb: number; // default -45 dB
  gateHoldMs: number;      // default 250 ms hangover
  echoCancellation: boolean;
  autoGainControl: boolean;
  inputVolume: number;     // 0..150, default 100
  audioProfile: AudioProfile;
  inputDeviceId: string;
}

export const DEFAULT_DSP_CONFIG: AudioDspConfig = {
  noiseMode: 'webrtc',
  highPassHz: 80,
  gateEnabled: false,
  gateThresholdDb: -45,
  gateHoldMs: 250,
  echoCancellation: true,
  autoGainControl: true,
  inputVolume: 100,
  audioProfile: 'voice',
  inputDeviceId: '',
};

let cachedRnnoiseWasm: ArrayBuffer | null = null;
const loadedContexts = new WeakSet<AudioContext>();

async function ensureRnnoiseWasm(): Promise<ArrayBuffer> {
  if (!cachedRnnoiseWasm) {
    cachedRnnoiseWasm = await loadRnnoise({
      url: rnnoiseWasmUrl,
      simdUrl: rnnoiseSimdWasmUrl,
    });
  }
  return cachedRnnoiseWasm;
}

async function ensureWorkletModules(ctx: AudioContext, needRnnoise: boolean, needGate: boolean) {
  if (loadedContexts.has(ctx)) return;
  if (needRnnoise) {
    await ctx.audioWorklet.addModule(rnnoiseWorkletUrl);
  }
  if (needGate) {
    await ctx.audioWorklet.addModule(noiseGateWorkletUrl);
  }
  if (needRnnoise && needGate) {
    loadedContexts.add(ctx);
  }
}

export interface ProcessedMicPipeline {
  rawStream: MediaStream;
  outputStream: MediaStream;
  outputTrack: MediaStreamTrack;
  effectiveNoiseMode: NoiseMode;
  getRmsLevel: () => number;
  setInputGain: (gain: number) => void;
  setLoopback: (enabled: boolean) => void;
  destroy: () => Promise<void>;
}

/**
 * Builds the local microphone capture & DSP chain in the recommended order:
 *   getUserMedia (AEC on, browser NS off when RNNoise is active)
 *     -> High-Pass Filter (80Hz)
 *     -> RNNoise WASM AudioWorklet (single-threaded, zero COOP/COEP)
 *     -> Noise Gate AudioWorklet (with hangover holdMs)
 *     -> DynamicsCompressor (gentle leveling when AGC is requested post-NS)
 *     -> AnalyserNode (drives RMS level meter)
 *     -> MediaStreamDestination (feeds RTCPeerConnection sender)
 *
 * When `audioProfile === 'music'`, all voice DSP stages are bypassed cleanly.
 */
export async function createMicPipeline(
  cfg: AudioDspConfig,
  onNotice?: (msg: string) => void,
): Promise<ProcessedMicPipeline> {
  const isMusic = cfg.audioProfile === 'music';
  // In WebView WebRTC capture, 'deepfilternet' uses RNNoise WASM while native Rust cpal/P2P uses DeepFilterNet3 directly.
  const wantRnnoise = !isMusic && (cfg.noiseMode === 'rnnoise' || cfg.noiseMode === 'deepfilternet');
  const wantHpf = !isMusic && cfg.highPassHz > 0;
  const wantGate = !isMusic && cfg.gateEnabled;
  const useCustomGraph = wantRnnoise || wantHpf || wantGate;

  const constraints: MediaTrackConstraints = {
    deviceId: cfg.inputDeviceId ? { exact: cfg.inputDeviceId } : undefined,
    echoCancellation: isMusic ? false : cfg.echoCancellation,
    // Critical: disable browser built-in NS when RNNoise is active to avoid double-processing artifacts.
    noiseSuppression: isMusic ? false : cfg.noiseMode === 'webrtc',
    // Keep browser AGC off when AI NS is active so silence isn't pumped up before denoising.
    autoGainControl: isMusic ? false : wantRnnoise ? false : cfg.autoGainControl,
    channelCount: isMusic ? 2 : 1,
    sampleRate: 48_000,
  };

  const rawStream = await navigator.mediaDevices.getUserMedia({ audio: constraints });
  const rawTrack = rawStream.getAudioTracks()[0];
  if (!rawTrack) {
    throw new Error('未检测到可用的音频输入轨道');
  }

  let ctx: AudioContext | null = null;
  let rnnoiseNode: RnnoiseWorkletNode | null = null;
  let inputGainNode: GainNode | null = null;
  let monitorGain: GainNode | null = null;
  let analyser: AnalyserNode | null = null;
  let outputStream: MediaStream = rawStream;
  let outputTrack: MediaStreamTrack = rawTrack;
  let effectiveNoiseMode: NoiseMode = isMusic ? 'off' : cfg.noiseMode;

  try {
    ctx = new AudioContext({ sampleRate: 48_000 });
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => undefined);
    }
    const source = ctx.createMediaStreamSource(rawStream);
    let tail: AudioNode = source;

    if (useCustomGraph) {
      if (wantHpf) {
        const hpf = ctx.createBiquadFilter();
        hpf.type = 'highpass';
        hpf.frequency.value = cfg.highPassHz;
        hpf.Q.value = Math.SQRT1_2;
        tail.connect(hpf);
        tail = hpf;
      }

      if (wantRnnoise) {
        if (ctx.sampleRate !== 48_000) {
          effectiveNoiseMode = 'off';
          onNotice?.(`当前音频采样率为 ${ctx.sampleRate}Hz，RNNoise 需要 48kHz，已自动旁路 AI 降噪。`);
        } else {
          try {
            const wasmBinary = await ensureRnnoiseWasm();
            await ensureWorkletModules(ctx, true, wantGate);
            rnnoiseNode = new RnnoiseWorkletNode(ctx, {
              wasmBinary,
              maxChannels: 1,
            });
            tail.connect(rnnoiseNode);
            tail = rnnoiseNode;
          } catch (err) {
            effectiveNoiseMode = 'off';
            onNotice?.(`RNNoise 加载失败，已回退无 AI 降噪：${err instanceof Error ? err.message : String(err)}`);
          }
        }
      }

      if (wantGate) {
        try {
          if (!loadedContexts.has(ctx)) {
            await ctx.audioWorklet.addModule(noiseGateWorkletUrl);
          }
          const gate = new NoiseGateWorkletNode(ctx, {
            openThreshold: cfg.gateThresholdDb,
            closeThreshold: cfg.gateThresholdDb - 6,
            holdMs: cfg.gateHoldMs,
            maxChannels: isMusic ? 2 : 1,
          });
          tail.connect(gate);
          tail = gate;
        } catch (err) {
          onNotice?.(`噪声门加载失败：${err instanceof Error ? err.message : String(err)}`);
        }
      }

      // Post-NS soft leveling/limiter when AGC is enabled alongside RNNoise.
      if (wantRnnoise && cfg.autoGainControl) {
        const comp = ctx.createDynamicsCompressor();
        comp.threshold.value = -24;
        comp.knee.value = 18;
        comp.ratio.value = 3.5;
        comp.attack.value = 0.005;
        comp.release.value = 0.15;
        tail.connect(comp);
        tail = comp;
      }
    }

    inputGainNode = ctx.createGain();
    inputGainNode.gain.value = Math.max(0, Math.min(1.5, cfg.inputVolume / 100));
    tail.connect(inputGainNode);
    tail = inputGainNode;

    const dest = ctx.createMediaStreamDestination();
    tail.connect(dest);
    outputStream = dest.stream;
    outputTrack = dest.stream.getAudioTracks()[0] ?? rawTrack;

    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    tail.connect(analyser);

    monitorGain = ctx.createGain();
    monitorGain.gain.value = 0;
    tail.connect(monitorGain);
    monitorGain.connect(ctx.destination);
  } catch (err) {
    onNotice?.(`音频处理管线初始化降级：${err instanceof Error ? err.message : String(err)}`);
  }

  const buf = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;

  return {
    rawStream,
    outputStream,
    outputTrack,
    effectiveNoiseMode,
    getRmsLevel: () => {
      if (!analyser || !buf) return 0;
      analyser.getByteTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) {
        const v = (buf[i] - 128) / 128;
        sum += v * v;
      }
      return Math.min(1, Math.sqrt(sum / buf.length) * 3.5);
    },
    setInputGain: (gain: number) => {
      if (inputGainNode) {
        inputGainNode.gain.value = Math.max(0, Math.min(1.5, gain));
      }
    },
    setLoopback: (enabled: boolean) => {
      if (monitorGain) {
        monitorGain.gain.value = enabled ? 0.85 : 0;
      }
    },
    destroy: async () => {
      if (rnnoiseNode) {
        try {
          rnnoiseNode.destroy();
        } catch {
          // ignore
        }
        rnnoiseNode = null;
      }
      rawStream.getTracks().forEach((t) => t.stop());
      if (ctx) {
        await ctx.close().catch(() => undefined);
        ctx = null;
      }
    },
  };
}
