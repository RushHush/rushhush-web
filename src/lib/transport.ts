import type { ActiveTransport, MeshTicket, RtcCredentials } from './protocol';

export interface TransportState {
  activeTransport: ActiveTransport;
  connected: boolean;
  rttMs?: number;
  muted: boolean;
  deafened: boolean;
}

export interface TransportJoinOptions {
  channelId: string;
  rtc?: RtcCredentials;
  meshTicket?: MeshTicket;
  privacyRelayOnly: boolean;
}

/**
 * Pluggable media transport contract shared by:
 * - SfuTransport (Embedded Pion WebRTC SFU, used on Web / Desktop / Mobile)
 * - EasyTierP2PTransport (Opus-over-EasyTier userspace, Desktop / Mobile)
 */
export interface TransportAdapter {
  readonly kind: ActiveTransport;
  join(options: TransportJoinOptions): Promise<void>;
  leave(): Promise<void>;
  setMuted(muted: boolean): Promise<void>;
  setDeafened(deafened: boolean): Promise<void>;
  setPeerVolume(userId: string, gain: number): void; // 0.0 - 2.0
  getState(): TransportState;
}
