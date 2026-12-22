import { Room, RoomEvent, Track, type RemoteTrack } from 'livekit-client';
import type { TransportAdapter, TransportJoinOptions, TransportState } from './transport';

export interface SfuCallbacks {
  onSpeakersChanged?: (speakerIds: string[]) => void;
  onConnectionState?: (connected: boolean, reason?: string) => void;
  onAudioError?: (message: string) => void;
}

/**
 * LiveKit SFU implementation of TransportAdapter.
 * Handles real microphone capture (AEC/AGC/NS), remote audio playback,
 * speaking detection, mute/deafen, and per-peer gain (0..2 via Web Audio GainNode).
 */
export class SfuTransport implements TransportAdapter {
  readonly kind = 'sfu' as const;
  private room: Room | null = null;
  private audioCtx: AudioContext | null = null;
  private peerGains = new Map<string, number>();
  private gainNodes = new Map<string, GainNode>();
  private elements = new Map<string, HTMLMediaElement>();
  private muted = false;
  private deafened = false;
  private connected = false;
  private aec = true;
  private agc = true;
  private ns = true;

  constructor(private readonly callbacks: SfuCallbacks = {}) {}

  setAudioProcessing(opts: { echoCancellation: boolean; autoGainControl: boolean; noiseSuppression: boolean }) {
    this.aec = opts.echoCancellation;
    this.agc = opts.autoGainControl;
    this.ns = opts.noiseSuppression;
  }

  async join(options: TransportJoinOptions): Promise<void> {
    await this.leave();
    if (!options.rtc) {
      throw new Error('Missing LiveKit RTC credentials');
    }

    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
      audioCaptureDefaults: {
        echoCancellation: this.aec,
        autoGainControl: this.agc,
        noiseSuppression: this.ns,
      },
    });
    this.room = room;

    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub, participant) => {
      if (track.kind !== Track.Kind.Audio) return;
      this.attachRemoteAudio(participant.identity, track);
    });

    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack, _pub, participant) => {
      if (track.kind !== Track.Kind.Audio) return;
      this.detachRemoteAudio(participant.identity, track);
    });

    room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
      this.callbacks.onSpeakersChanged?.(speakers.map((s) => s.identity));
    });

    room.on(RoomEvent.Disconnected, (reason) => {
      this.connected = false;
      this.callbacks.onConnectionState?.(false, reason ? String(reason) : undefined);
    });

    const connectUrl = normalizeRtcUrl(options.rtc.url);
    await room.connect(connectUrl, options.rtc.token);
    this.connected = true;
    this.callbacks.onConnectionState?.(true);

    try {
      await room.localParticipant.setMicrophoneEnabled(!this.muted && !this.deafened);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '麦克风采集失败，请检查浏览器权限';
      this.callbacks.onAudioError?.(msg);
    }
  }

  async leave(): Promise<void> {
    for (const [uid, el] of this.elements.entries()) {
      el.remove();
      this.gainNodes.delete(uid);
    }
    this.elements.clear();
    if (this.room) {
      const r = this.room;
      this.room = null;
      await r.disconnect();
    }
    this.connected = false;
    this.callbacks.onSpeakersChanged?.([]);
    this.callbacks.onConnectionState?.(false);
  }

  async setMuted(muted: boolean): Promise<void> {
    this.muted = muted;
    if (this.room?.localParticipant) {
      await this.room.localParticipant.setMicrophoneEnabled(!muted && !this.deafened);
    }
  }

  async setDeafened(deafened: boolean): Promise<void> {
    this.deafened = deafened;
    for (const [uid, gain] of this.gainNodes.entries()) {
      gain.gain.value = deafened ? 0 : (this.peerGains.get(uid) ?? 1);
    }
    for (const el of this.elements.values()) {
      el.muted = deafened;
    }
    if (this.room?.localParticipant) {
      await this.room.localParticipant.setMicrophoneEnabled(!this.muted && !deafened);
    }
  }

  setPeerVolume(userId: string, gain: number): void {
    const clamped = Math.max(0, Math.min(2, gain));
    this.peerGains.set(userId, clamped);
    const node = this.gainNodes.get(userId);
    if (node) {
      node.gain.value = this.deafened ? 0 : clamped;
      return;
    }
    const el = this.elements.get(userId);
    if (el) {
      el.volume = Math.min(1, clamped);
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

  private attachRemoteAudio(userId: string, track: RemoteTrack) {
    this.detachRemoteAudio(userId, track);
    const el = track.attach();
    el.autoplay = true;
    el.muted = this.deafened;
    el.style.display = 'none';
    document.body.appendChild(el);
    this.elements.set(userId, el);

    try {
      if (!this.audioCtx) {
        this.audioCtx = new AudioContext();
      }
      if (track.mediaStream) {
        const src = this.audioCtx.createMediaStreamSource(track.mediaStream);
        const gain = this.audioCtx.createGain();
        gain.gain.value = this.deafened ? 0 : (this.peerGains.get(userId) ?? 1);
        src.connect(gain);
        gain.connect(this.audioCtx.destination);
        this.gainNodes.set(userId, gain);
        el.volume = 0; // routed through Web Audio GainNode to allow 0-200% amplification
      }
    } catch {
      el.volume = Math.min(1, this.peerGains.get(userId) ?? 1);
    }
  }

  private detachRemoteAudio(userId: string, track: RemoteTrack) {
    track.detach().forEach((n) => n.remove());
    this.elements.get(userId)?.remove();
    this.elements.delete(userId);
    this.gainNodes.delete(userId);
  }
}

function normalizeRtcUrl(raw: string): string {
  if (raw.startsWith('/')) {
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${proto}//${window.location.host}${raw}`;
  }
  return raw;
}
