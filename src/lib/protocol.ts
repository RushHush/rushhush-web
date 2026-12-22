// Mirrors rushhush-docs/specs/{openapi.yaml,ws-events.md,mesh-ticket.md}

export type Platform = 'web' | 'desktop' | 'ios' | 'android';
export type Role = 'owner' | 'admin' | 'moderator' | 'member' | 'guest';
export type TransportMode = 'auto' | 'server' | 'p2p';
export type ActiveTransport = 'sfu' | 'p2p_direct' | 'p2p_relayed';
export type AudioProfile = 'low' | 'voice' | 'high' | 'music';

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

export interface CreateChannelInput {
  parentId?: string | null;
  name: string;
  kind: 'voice' | 'text';
  userLimit?: number;
  password?: string;
  transportMode?: TransportMode;
  p2pMaxPeers?: number;
  audioProfile?: AudioProfile;
}

export interface UpdateChannelInput {
  parentId?: string | null;
  name?: string;
  userLimit?: number;
  password?: string | null;
  position?: number;
  transportMode?: TransportMode;
  p2pMaxPeers?: number;
  audioProfile?: AudioProfile;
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
  audioTier?: AudioProfile;
  audioBitrateKbps?: number;
  virtualIpv4?: string;
  audioPort?: number;
}

export interface Attachment {
  id: string;
  channelId: string;
  uploaderId?: string;
  messageId?: string;
  filename: string;
  contentType: string;
  size: number;
  isImage?: boolean;
  storageBackend?: StorageDriver;
  status?: 'pending' | 'ready';
  sha256?: string;
  url: string;
  createdAt: string;
}

export type StorageDriver = 'local' | 'aliyun_oss' | 's3';

export interface LocalStorageSettings {
  dir: string;
}

export interface AliyunOSSSettings {
  region: string;
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  accessKeySecret?: string;
  clearAccessKeySecret?: boolean;
  hasAccessKeySecret?: boolean;
  accessKeySecretMasked?: string;
  uploadMode: 'put' | 'post';
  keyPrefix: string;
  publicBaseUrl: string;
  imageProcessStyle: string;
}

export interface S3StorageSettings {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey?: string;
  clearSecretAccessKey?: boolean;
  hasSecretAccessKey?: boolean;
  secretAccessKeyMasked?: string;
  forcePathStyle: boolean;
  keyPrefix: string;
  publicBaseUrl: string;
  imageProcessStyle: string;
}

export interface StorageSettings {
  driver: StorageDriver;
  directUpload: boolean;
  maxUploadMb: number;
  allowedExtensions: string[];
  presignUploadTtlSec: number;
  presignDownloadTtlSec: number;
  requireAuthDownload: boolean;
  orphanCleanupHours: number;
  local: LocalStorageSettings;
  aliyunOss: AliyunOSSSettings;
  s3: S3StorageSettings;
}

export interface StorageBackendStats {
  count: number;
  bytes: number;
}

export interface AdminStorageResponse {
  availableDrivers: StorageDriver[];
  locked: boolean;
  settings: StorageSettings;
  stats: Partial<Record<StorageDriver, StorageBackendStats>>;
}

export interface StorageProbeResult {
  ok: boolean;
  driver: StorageDriver;
  latencyMs: number;
  checks: Record<string, boolean>;
  error?: string;
  warnings?: string[];
}

export interface StorageCleanupResult {
  deletedCount: number;
  freedBytes: number;
}

export interface PresignAttachmentRequest {
  filename: string;
  contentType: string;
  size: number;
  sha256?: string;
}

export interface PresignAttachmentResponse {
  mode: 'direct' | 'proxy';
  attachmentId?: string;
  method?: 'PUT' | 'POST';
  uploadUrl: string;
  headers?: Record<string, string>;
  formFields?: Record<string, string>;
  expiresAt?: string;
}

export interface Message {
  id: string;
  channelId: string;
  authorId: string;
  authorDisplayName: string;
  content: string;
  attachments?: Attachment[];
  pinned?: boolean;
  createdAt: string;
  editedAt?: string | null;
}

export interface RtcCredentials {
  url: string;
  token?: string;
  roomName: string;
  iceServers?: RTCIceServer[];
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

export interface ProcessLogLine {
  ts: string;
  source: string;
  level: string;
  message: string;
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
  defaultP2pMaxPeers: number;
  extraBootstrapPeers: string[];
}

export interface AdminCreateUserInput {
  username: string;
  displayName: string;
  password: string;
  role: Role;
}

export interface AdminUpdateUserInput {
  role?: Role;
  displayName?: string;
  banned?: boolean;
}

export interface ProcessStatus {
  Name: string;
  Running: boolean;
  LastErr: string;
}

export interface UpstreamComponent {
  name: string;
  license: string;
  present: boolean;
  installedVersion: string;
  latestVersion?: string;
  updateAvailable: boolean;
  error?: string;
}

export interface AdminOverview {
  serverInfo: ServerInfo;
  onlineUsers: number;
  channelCount: number;
  processes?: ProcessStatus[];
  activeMesh?: string[];
}

export interface SavedServerInstance {
  id: string;
  name: string;
  url: string;
  lastUsedAt: number;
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
