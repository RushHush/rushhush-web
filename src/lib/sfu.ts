import {
  DEFAULT_DSP_CONFIG,
  createMicPipeline,
  type AudioDspConfig,
  type NoiseMode,
  type ProcessedMicPipeline,
} from './audioPipeline';
import { AUDIO_TIERS, buildOpusFmtp, normalizeAudioTier } from './audioQuality';
import type { AudioProfile } from './protocol';
import type { TransportAdapter, TransportJoinOptions, TransportState } from './transport';

export interface SfuCallbacks {
  sendSignal?: (eventType: string, payload: Record<string, unknown>) => void;
  onConnectionState?: (connected: boolean, reason?: string) => void;
  onAudioPlaybackBlocked?: (blocked: boolean) => void;
  onConnectionQuality?: (quality: string, rttMs?: number) => void;
  onLocalLevel?: (level01: number) => void;
  onDevicesChanged?: () => void;
  onAudioError?: (message: string) => void;
}

export interface AudioDeviceList {
  inputs: MediaDeviceInfo[];
  outputs: MediaDeviceInfo[];
}

export type AudioDspUpdate = Partial<
  Pick<
    AudioDspConfig,
    'noiseMode' | 'highPassHz' | 'gateEnabled' | 'gateThresholdDb' | 'gateHoldMs' | 'echoCancellation' | 'autoGainControl' | 'inputVolume'
  >
>;

/**
 * Pure native WebRTC SFU engine communicating directly with RushHush's
 * embedded pure-Go Pion WebRTC SFU over the existing `/ws` signaling channel.
 *
 * Uses `createMicPipeline` for:
 * - Recommended DSP order: AEC -> 80Hz HPF -> RNNoise WASM -> Noise Gate -> Soft Limiter
 * - Seamless `sender.replaceTrack` when hot-switching devices or noise suppression modes
 * - Identical DSP graph in standalone microphone loopback A/B tests
 */
export class SfuTransport implements TransportAdapter {
  readonly kind = 'sfu' as const;
  private pc: RTCPeerConnection | null = null;
  private channelId: string | null = null;
  private micPipeline: ProcessedMicPipeline | null = null;
  private testPipeline: ProcessedMicPipeline | null = null;
  private localSender: RTCRtpSender | null = null;
  private audioCtx: AudioContext | null = null;
  private peerGains = new Map<string, number>();
  private gainNodes = new Map<string, GainNode>();
  private elements = new Map<string, HTMLAudioElement>();
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private remoteDescSet = false;
  private sigQueue: Promise<void> = Promise.resolve();
  private muted = false;
  private deafened = false;
  private outputVolume = 100;
  private connected = false;
  private dsp: AudioDspConfig = { ...DEFAULT_DSP_CONFIG };
  private outputDeviceId = '';
  private lastQuality = 'good';
  private statsTimer: number | null = null;
  private meterTimer: number | null = null;
  private testLoopback = false;

  constructor(private readonly callbacks: SfuCallbacks = {}) {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.addEventListener) {
      navigator.mediaDevices.addEventListener('devicechange', this.handleDeviceChange);
    }
  }

  private handleDeviceChange = () => {
    this.callbacks.onDevicesChanged?.();
  };

  dispose() {
    void this.stopMicTest();
    this.stopStats();
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.removeEventListener) {
      navigator.mediaDevices.removeEventListener('devicechange', this.handleDeviceChange);
    }
  }

  async listAudioDevices(): Promise<AudioDeviceList> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return { inputs: [], outputs: [] };
    }
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      return {
        inputs: all.filter((d) => d.kind === 'audioinput'),
        outputs: all.filter((d) => d.kind === 'audiooutput'),
      };
    } catch {
      return { inputs: [], outputs: [] };
    }
  }

  async setInputDevice(deviceId: string) {
    this.dsp.inputDeviceId = deviceId;
    if (this.pc && this.localSender) {
      await this.rebuildLocalPipeline();
    } else if (this.testPipeline) {
      await this.startMicTest(this.testLoopback);
    }
  }

  async setOutputDevice(deviceId: string) {
    this.outputDeviceId = deviceId;
    for (const el of this.elements.values()) {
      const elWithSink = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      if (elWithSink.setSinkId) {
        await elWithSink.setSinkId(deviceId).catch(() => undefined);
      }
    }
    const ctxWithSink = this.audioCtx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
    if (ctxWithSink?.setSinkId) {
      await ctxWithSink.setSinkId(deviceId).catch(() => undefined);
    }
  }

  setAudioProfile(profile: AudioProfile) {
    const nextTier = normalizeAudioTier(profile);
    const prevIsMusic = this.dsp.audioProfile === 'music';
    const nextIsMusic = nextTier === 'music';
    this.dsp.audioProfile = nextTier;
    void this.applySenderBitrate(nextTier);
    if (this.pc && this.localSender && prevIsMusic !== nextIsMusic) {
      void this.rebuildLocalPipeline();
    }
  }

  private async applySenderBitrate(tier: AudioProfile): Promise<void> {
    const sender = this.localSender;
    if (!sender || typeof sender.getParameters !== 'function' || typeof sender.setParameters !== 'function') {
      return;
    }
    try {
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        return;
      }
      const nextBps = AUDIO_TIERS[tier].bitrateBps;
      if (params.encodings[0].maxBitrate === nextBps) {
        return;
      }
      params.encodings[0].maxBitrate = nextBps;
      await sender.setParameters(params);
    } catch {
      // Some browsers restrict live maxBitrate tuning until ICE connects or omit audio encoding fields.
    }
  }

  getNoiseMode(): NoiseMode {
    return this.dsp.noiseMode;
  }

  setInputVolume(pct: number) {
    const clamped = Math.max(0, Math.min(150, pct));
    this.dsp.inputVolume = clamped;
    this.micPipeline?.setInputGain(clamped / 100);
    this.testPipeline?.setInputGain(clamped / 100);
  }

  setOutputVolume(pct: number) {
    this.outputVolume = Math.max(0, Math.min(100, pct));
    this.applyOutputVolumes();
  }

  private applyOutputVolumes() {
    const master = this.deafened ? 0 : this.outputVolume / 100;
    for (const [uid, gain] of this.gainNodes.entries()) {
      gain.gain.value = (this.peerGains.get(uid) ?? 1) * master;
    }
    for (const [uid, el] of this.elements.entries()) {
      el.muted = this.deafened;
      if (!this.gainNodes.has(uid)) {
        el.volume = Math.min(1, (this.peerGains.get(uid) ?? 1) * master);
      }
    }
  }

  async setAudioProcessing(opts: AudioDspUpdate) {
    this.dsp = { ...this.dsp, ...opts };
    if (this.pc && this.localSender) {
      await this.rebuildLocalPipeline();
    } else if (this.testPipeline) {
      await this.startMicTest(this.testLoopback);
    }
  }

  async startAudioPlayback(): Promise<void> {
    let blocked = false;
    if (this.audioCtx?.state === 'suspended') {
      await this.audioCtx.resume().catch(() => {
        blocked = true;
      });
    }
    for (const el of this.elements.values()) {
      try {
        await el.play();
      } catch {
        blocked = true;
      }
    }
    this.callbacks.onAudioPlaybackBlocked?.(blocked);
  }

  async startMicTest(loopback: boolean): Promise<void> {
    await this.stopMicTest();
    this.testLoopback = loopback;
    try {
      const pipeline = await createMicPipeline(this.dsp, (m) => this.callbacks.onAudioError?.(m));
      this.testPipeline = pipeline;
      pipeline.setLoopback(loopback);
      this.startMeter(() => this.testPipeline?.getRmsLevel() ?? 0);
    } catch (err) {
      this.callbacks.onAudioError?.(err instanceof Error ? err.message : '无法打开麦克风进行测试');
    }
  }

  async stopMicTest(): Promise<void> {
    if (!this.micPipeline) {
      this.stopMeter();
    }
    if (this.testPipeline) {
      const p = this.testPipeline;
      this.testPipeline = null;
      await p.destroy();
    }
    this.callbacks.onLocalLevel?.(0);
  }

  getChannelId(): string | null {
    return this.channelId;
  }

  private enqueueSignal(task: () => Promise<void>): Promise<void> {
    const run = this.sigQueue.then(task, task);
    this.sigQueue = run.catch(() => undefined);
    return run;
  }

  async join(options: TransportJoinOptions): Promise<void> {
    await this.leave();
    this.channelId = options.channelId;
    this.remoteDescSet = false;
    this.pendingCandidates = [];
    this.sigQueue = Promise.resolve();

    const pc = new RTCPeerConnection({
      iceServers: options.rtc?.iceServers ?? [],
    });
    this.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate && this.channelId) {
        this.callbacks.sendSignal?.('sfu.candidate', {
          channelId: this.channelId,
          candidate: ev.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      if (st === 'connected') {
        this.connected = true;
        this.callbacks.onConnectionState?.(true);
        void this.applySenderBitrate(this.dsp.audioProfile);
        this.startStats(pc);
      } else if (st === 'disconnected' || st === 'failed' || st === 'closed') {
        this.connected = false;
        this.stopStats();
        this.callbacks.onConnectionState?.(false, st);
      }
    };

    pc.ontrack = (ev) => {
      if (ev.track.kind !== 'audio') return;
      const stream = ev.streams[0];
      const userId = stream?.id || ev.track.id.replace(/^audio-/, '');
      if (stream) {
        this.attachRemoteStream(userId, stream);
      } else {
        this.attachRemoteStream(userId, new MediaStream([ev.track]));
      }
      ev.track.onended = () => {
        this.detachRemote(userId);
      };
    };

    try {
      const pipeline = await createMicPipeline(this.dsp, (m) => this.callbacks.onAudioError?.(m));
      this.micPipeline = pipeline;
      pipeline.outputTrack.enabled = !this.muted;
      this.localSender = pc.addTrack(pipeline.outputTrack, pipeline.outputStream);
      this.startMeter(() => (this.muted ? 0 : (this.micPipeline?.getRmsLevel() ?? 0)));
    } catch (err) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
      this.callbacks.onAudioError?.(err instanceof Error ? err.message : '麦克风采集失败，已进入仅收听模式');
    }

    const offer = await pc.createOffer();
    const munged = tuneOpusSdp(offer.sdp || '', this.dsp.audioProfile);
    await pc.setLocalDescription({ type: 'offer', sdp: munged });

    this.callbacks.sendSignal?.('sfu.offer', {
      channelId: options.channelId,
      sdp: munged,
    });
  }

  handleAnswer(channelId: string, sdp: string): Promise<void> {
    return this.enqueueSignal(async () => {
      if (!this.pc || this.channelId !== channelId) return;
      await this.pc.setRemoteDescription({ type: 'answer', sdp });
      this.remoteDescSet = true;
      await this.flushCandidates();
      void this.applySenderBitrate(this.dsp.audioProfile);
    });
  }

  handleServerOffer(channelId: string, sdp: string): Promise<void> {
    return this.enqueueSignal(async () => {
      if (!this.pc || this.channelId !== channelId) return;
      await this.pc.setRemoteDescription({ type: 'offer', sdp });
      this.remoteDescSet = true;
      await this.flushCandidates();
      const answer = await this.pc.createAnswer();
      const munged = tuneOpusSdp(answer.sdp || '', this.dsp.audioProfile);
      await this.pc.setLocalDescription({ type: 'answer', sdp: munged });
      this.callbacks.sendSignal?.('sfu.answer', {
        channelId,
        sdp: munged,
      });
    });
  }

  handleCandidate(channelId: string, candidate: RTCIceCandidateInit): Promise<void> {
    return this.enqueueSignal(async () => {
      if (!this.pc || this.channelId !== channelId || !candidate?.candidate) return;
      if (!this.remoteDescSet) {
        this.pendingCandidates.push(candidate);
        return;
      }
      await this.pc.addIceCandidate(candidate).catch(() => undefined);
    });
  }

  removeRemotePeer(userId: string) {
    this.detachRemote(userId);
  }

  async leave(): Promise<void> {
    const ch = this.channelId;
    this.channelId = null;
    this.stopStats();
    if (!this.testPipeline) {
      this.stopMeter();
    }
    if (ch) {
      this.callbacks.sendSignal?.('sfu.leave', { channelId: ch });
    }
    for (const el of this.elements.values()) {
      el.srcObject = null;
      el.remove();
    }
    this.elements.clear();
    this.gainNodes.clear();
    if (this.micPipeline) {
      const p = this.micPipeline;
      this.micPipeline = null;
      await p.destroy();
    }
    this.localSender = null;
    this.pendingCandidates = [];
    this.remoteDescSet = false;
    this.sigQueue = Promise.resolve();
    if (this.pc) {
      const pc = this.pc;
      this.pc = null;
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
    }
    this.connected = false;
    this.callbacks.onConnectionState?.(false);
    this.callbacks.onAudioPlaybackBlocked?.(false);
    this.callbacks.onLocalLevel?.(0);
  }

  async setMuted(muted: boolean): Promise<void> {
    this.muted = muted;
    if (this.micPipeline) {
      this.micPipeline.outputTrack.enabled = !muted;
    }
  }

  async setDeafened(deafened: boolean): Promise<void> {
    this.deafened = deafened;
    this.applyOutputVolumes();
  }

  setPeerVolume(userId: string, gain: number): void {
    const clamped = Math.max(0, Math.min(2, gain));
    this.peerGains.set(userId, clamped);
    const master = this.deafened ? 0 : this.outputVolume / 100;
    const node = this.gainNodes.get(userId);
    if (node) {
      node.gain.value = clamped * master;
      return;
    }
    const el = this.elements.get(userId);
    if (el) {
      el.volume = Math.min(1, clamped * master);
    }
  }

  getState(): TransportState {
    return {
      activeTransport: 'sfu',
      connected: this.connected,
      muted: this.muted,
      deafened: this.deafened,
    };
  }

  private async rebuildLocalPipeline(): Promise<void> {
    try {
      const next = await createMicPipeline(this.dsp, (m) => this.callbacks.onAudioError?.(m));
      next.outputTrack.enabled = !this.muted;
      if (this.localSender) {
        await this.localSender.replaceTrack(next.outputTrack);
      }
      const prev = this.micPipeline;
      this.micPipeline = next;
      if (prev) {
        await prev.destroy();
      }
    } catch (err) {
      this.callbacks.onAudioError?.(err instanceof Error ? err.message : '重建音频降噪管线失败');
    }
  }

  private startMeter(read: () => number) {
    this.stopMeter();
    this.meterTimer = window.setInterval(() => {
      this.callbacks.onLocalLevel?.(read());
    }, 60);
  }

  private stopMeter() {
    if (this.meterTimer !== null) {
      window.clearInterval(this.meterTimer);
      this.meterTimer = null;
    }
  }

  private async flushCandidates(): Promise<void> {
    if (!this.pc) return;
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const c of queued) {
      await this.pc.addIceCandidate(c).catch(() => undefined);
    }
  }

  private startStats(pc: RTCPeerConnection) {
    this.stopStats();
    this.statsTimer = window.setInterval(() => {
      void pc.getStats().then((report) => {
        report.forEach((stat) => {
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && typeof stat.currentRoundTripTime === 'number') {
            const rtt = Math.round(stat.currentRoundTripTime * 1000);
            this.lastQuality = rtt < 60 ? 'excellent' : rtt < 150 ? 'good' : 'poor';
            this.callbacks.onConnectionQuality?.(this.lastQuality, rtt);
          }
        });
      }).catch(() => undefined);
    }, 3000);
  }

  private stopStats() {
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
  }

  private attachRemoteStream(userId: string, stream: MediaStream) {
    this.detachRemote(userId);
    const el = document.createElement('audio');
    el.autoplay = true;
    el.muted = this.deafened;
    el.srcObject = stream;
    el.style.display = 'none';
    document.body.appendChild(el);
    this.elements.set(userId, el);

    if (this.outputDeviceId) {
      const elWithSink = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      void elWithSink.setSinkId?.(this.outputDeviceId).catch(() => undefined);
    }

    el.play().then(
      () => this.callbacks.onAudioPlaybackBlocked?.(false),
      () => this.callbacks.onAudioPlaybackBlocked?.(true),
    );

    try {
      if (!this.audioCtx) {
        this.audioCtx = new AudioContext();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => this.callbacks.onAudioPlaybackBlocked?.(true));
      }
      const src = this.audioCtx.createMediaStreamSource(stream);
      const gain = this.audioCtx.createGain();
      const master = this.deafened ? 0 : this.outputVolume / 100;
      gain.gain.value = (this.peerGains.get(userId) ?? 1) * master;
      src.connect(gain);
      gain.connect(this.audioCtx.destination);
      this.gainNodes.set(userId, gain);
      el.volume = 0;
    } catch {
      const master = this.deafened ? 0 : this.outputVolume / 100;
      el.volume = Math.min(1, (this.peerGains.get(userId) ?? 1) * master);
    }
  }

  private detachRemote(userId: string) {
    const el = this.elements.get(userId);
    if (el) {
      el.srcObject = null;
      el.remove();
      this.elements.delete(userId);
    }
    this.gainNodes.delete(userId);
  }
}

/**
 * Tunes Opus fmtp parameters in SDP to match RushHush's 4-tier quality presets.
 */
function tuneOpusSdp(sdp: string, profile: AudioProfile): string {
  const params = buildOpusFmtp(normalizeAudioTier(profile));
  return sdp.replace(/(a=fmtp:\d+\s+)(.*minptime=.*|.*useinbandfec=.*)/gi, `$1${params}`);
}
