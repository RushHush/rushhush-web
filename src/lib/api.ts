import type {
  AdminOverview,
  ApiErrorBody,
  AuditLog,
  AuthResponse,
  Channel,
  GameLanSettings,
  Invite,
  JoinChannelResponse,
  Message,
  ServerInfo,
  TokenPair,
  TransportMode,
  User,
} from './protocol';

export class ApiError extends Error {
  code: string;
  status: number;
  constructor(status: number, body: ApiErrorBody) {
    super(body.message || body.code);
    this.status = status;
    this.code = body.code;
  }
}

let accessToken = '';

export function setAccessToken(token: string) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

async function request<T>(path: string, init: RequestInit = {}, allowRetry = true): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  const resp = await fetch(`/api/v1${path}`, {
    ...init,
    headers,
    credentials: 'same-origin',
  });
  if (resp.status === 401 && allowRetry && path !== '/auth/refresh' && path !== '/auth/login') {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return request<T>(path, init, false);
    }
  }
  if (resp.status === 204) {
    return undefined as T;
  }
  const text = await resp.text();
  const data = text ? JSON.parse(text) : undefined;
  if (!resp.ok) {
    throw new ApiError(resp.status, (data as ApiErrorBody) || { code: 'HTTP_ERROR', message: resp.statusText });
  }
  return data as T;
}

export async function tryRefresh(): Promise<TokenPair | null> {
  try {
    const resp = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({}),
    });
    if (!resp.ok) return null;
    const pair = (await resp.json()) as TokenPair;
    setAccessToken(pair.accessToken);
    return pair;
  } catch {
    return null;
  }
}

export const api = {
  serverInfo: () => request<ServerInfo>('/server/info', {}, false),
  login: (username: string, password: string) =>
    request<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password, platform: 'web', deviceName: 'Browser' }),
    }, false),
  register: (username: string, displayName: string, password: string, inviteCode?: string) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, displayName, password, inviteCode, platform: 'web', deviceName: 'Browser' }),
    }, false),
  guest: (displayName: string, inviteCode?: string) =>
    request<AuthResponse>('/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ displayName, inviteCode, platform: 'web' }),
    }, false),
  logout: () => request<void>('/auth/logout', { method: 'POST' }, false),
  me: () => request<User>('/me'),
  listChannels: () => request<{ channels: Channel[] }>('/channels'),
  createChannel: (payload: { name: string; kind: 'voice' | 'text'; userLimit?: number; transportMode?: TransportMode; p2pMaxPeers?: number }) =>
    request<Channel>('/channels', { method: 'POST', body: JSON.stringify(payload) }),
  deleteChannel: (channelId: string) =>
    request<void>(`/channels/${channelId}`, { method: 'DELETE' }),
  kickMember: (channelId: string, userId: string, reason = 'admin_kick') =>
    request<void>('/moderation/kick', { method: 'POST', body: JSON.stringify({ channelId, userId, reason }) }),
  joinChannel: (channelId: string, privacyRelayOnly: boolean) =>
    request<JoinChannelResponse>(`/channels/${channelId}/join`, {
      method: 'POST',
      body: JSON.stringify({
        privacyRelayOnly,
        capabilities: {
          supportsEasyTierP2p: typeof window !== 'undefined' && typeof (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== 'undefined',
          platform: typeof window !== 'undefined' && typeof (window as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__ !== 'undefined' ? 'desktop' : 'web',
        },
      }),
    }),
  leaveChannel: (channelId: string) =>
    request<void>(`/channels/${channelId}/leave`, { method: 'POST' }),
  joinGameLan: (channelId: string, relayOnly: boolean) =>
    request<import('./protocol').MeshTicket>(`/channels/${channelId}/game-lan/join`, {
      method: 'POST',
      body: JSON.stringify({ relayOnly }),
    }),
  listMessages: (channelId: string) =>
    request<{ messages: Message[] }>(`/channels/${channelId}/messages?limit=50`),
  sendMessage: (channelId: string, content: string) =>
    request<Message>(`/channels/${channelId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  adminOverview: () => request<AdminOverview>('/admin/overview'),
  adminUsers: () => request<{ users: User[] }>('/admin/users'),
  adminInvites: () => request<{ invites: Invite[] }>('/admin/invites'),
  adminCreateInvite: (maxUses = 10, expiresInHours = 168) =>
    request<Invite>('/admin/invites', {
      method: 'POST',
      body: JSON.stringify({ maxUses, expiresInHours }),
    }),
  adminAuditLogs: () => request<{ logs: AuditLog[] }>('/admin/audit-logs?limit=50'),
  adminCheckUpstreams: () =>
    request<{ components: { name: string; license: string; present: boolean; installedVersion: string; latestVersion?: string; updateAvailable: boolean; error?: string }[] }>('/admin/upstream'),
  adminUpdateUpstreams: (only = 'all', version = 'latest', mirror = '') =>
    request<{ components: { name: string; installedVersion: string; latestVersion?: string; error?: string }[]; note?: string }>('/admin/upstream/update', {
      method: 'POST',
      body: JSON.stringify({ only, version, mirror }),
    }),
  adminGetGameLan: () => request<GameLanSettings>('/admin/game-lan'),
  adminUpdateGameLan: (settings: GameLanSettings) =>
    request<GameLanSettings>('/admin/game-lan', { method: 'PATCH', body: JSON.stringify(settings) }),
};
