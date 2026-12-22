// Mirrors rushhush-docs/specs/{openapi.yaml,ws-events.md,mesh-ticket.md}

export type Platform = 'web' | 'desktop' | 'ios' | 'android';
export type Role = 'owner' | 'admin' | 'moderator' | 'member' | 'guest';
export type TransportMode = 'auto' | 'server' | 'p2p';
export type ActiveTransport = 'sfu' | 'p2p_direct' | 'p2p_relayed';
export type AudioProfile = 'voice' | 'music';

export interface ServerInfo {
  name: string;
  version: string;
  logoUrl?: string;
  registrationMode: 'open' | 'invite' | 'closed';
  allowGuest: boolean;
  defaultTransportMode: TransportMode;
  p2pEnabled: boolean;
  sfuEnabled: boolean;
  gameLanEnabled: boolean;
}

export interface User {
  id: string;
  username: string;
  displayName: string;
  avatarUrl?: string;
  role: Role;
  isGuest: boolean;
  banned?: boolean;
  createdAt: string;
}

export interface TokenPair {
  accessToken: string;
  refreshToken?: string;
  expiresInSec: number;
}

export interface AuthResponse {
  user: User;
  tokens: TokenPair;
}

export interface Channel {
  id: string;
  parentId?: string | null;
  name: string;
  kind: 'category' | 'voice' | 'text';
  userLimit: number;
  position: number;
  transportMode: TransportMode;
  p2pMaxPeers: number;
  audioProfile: AudioProfile;
  isTemporary: boolean;
  hasPassword: boolean;
}

export interface VoiceMemberState {
  userId: string;
  displayName: string;
  platform: string;
  supportsEasyTierP2p: boolean;
  privacyRelayOnly: boolean;
  muted: boolean;
  deafened: boolean;
  serverMuted: boolean;
  activeTransport: ActiveTransport;
  rttMs?: number;
  virtualIpv4?: string;
  audioPort?: number;
}

export interface Message {
  id: string;
  channelId: string;
  authorId: string;
  authorDisplayName: string;
  content: string;
  createdAt: string;
  editedAt?: string | null;
}

export interface RtcCredentials {
  url: string;
  token: string;
  roomName: string;
  expiresAt: string;
}

export interface MeshTicket {
  version: 1;
  networkName: string;
  networkSecret: string;
  keyRevision: number;
  bootstrapPeers: string[];
  virtualIpv4: string;
  audioPort: number;
  relayOnly: boolean;
  privateMode: boolean;
  kcpProxy?: boolean;
  latencyFirst?: boolean;
  mtu?: number;
  subnetProxies?: string[];
  expiresAt: string;
}

export interface JoinChannelResponse {
  channelId: string;
  initialTransport: ActiveTransport;
  reason?: string;
  rtc: RtcCredentials;
  meshTicket?: MeshTicket;
}

export interface Invite {
  code: string;
  createdBy: string;
  maxUses: number;
  usedCount: number;
  expiresAt?: string | null;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  meta?: Record<string, unknown>;
  createdAt: string;
}

export interface GameLanSettings {
  enabled: boolean;
  allowGuests: boolean;
  isolateByChannel: boolean;
  whitelistMode: 'prefix' | 'exact';
  cidr: string;
  mtu: number;
  dhcp: boolean;
  kcpProxy: boolean;
  latencyFirst: boolean;
  enableRelay: boolean;
  subnetProxies: string[];
}

export interface ServerSettings {
  name: string;
  registrationMode: 'open' | 'invite' | 'closed';
  allowGuest: boolean;
  maxUsers: number;
  defaultTransportMode: TransportMode;
  defaultP2PMaxPeers: number;
  extraBootstrapPeers: string[];
}

export interface ProcessStatus {
  Name: string;
  Running: boolean;
  LastErr: string;
}

export interface AdminOverview {
  serverInfo: ServerInfo;
  onlineUsers: number;
  channelCount: number;
  processes?: ProcessStatus[];
  activeMesh?: string[];
}

export interface WsEnvelope<T = Record<string, unknown>> {
  id: string;
  type: string;
  ts: number;
  seq?: number;
  payload: T;
}

export interface ApiErrorBody {
  code: string;
  message: string;
}
