import { isDesktopRuntime } from './desktopBridge';
import type {
  AdminCreateUserInput,
  AdminOverview,
  AdminStorageResponse,
  AdminUpdateUserInput,
  ApiErrorBody,
  Attachment,
  AuditLog,
  AuthResponse,
  Channel,
  CreateChannelInput,
  GameLanSettings,
  Invite,
  JoinChannelResponse,
  Message,
  PresignAttachmentRequest,
  PresignAttachmentResponse,
  ProcessLogLine,
  ServerInfo,
  ServerSettings,
  StorageCleanupResult,
  StorageDriver,
  StorageProbeResult,
  StorageSettings,
  TokenPair,
  UpdateChannelInput,
  UpstreamComponent,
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

const SERVER_URL_KEY = 'rushhush.desktopServerUrl';
const REFRESH_TOKEN_KEY = 'rushhush.desktopRefreshToken';

let accessToken = '';

export function getServerBaseUrl(): string {
  if (!isDesktopRuntime()) return '';
  try {
    return (localStorage.getItem(SERVER_URL_KEY) || 'http://127.0.0.1:8080').replace(/\/+$/, '');
  } catch {
    return 'http://127.0.0.1:8080';
  }
}

export function setServerBaseUrl(url: string) {
  const normalized = url.trim().replace(/\/+$/, '');
  try {
    if (normalized) localStorage.setItem(SERVER_URL_KEY, normalized);
  } catch {
    // ignore
  }
}

export function saveDesktopRefreshToken(token?: string) {
  if (!isDesktopRuntime()) return;
  try {
    if (token) localStorage.setItem(REFRESH_TOKEN_KEY, token);
    else localStorage.removeItem(REFRESH_TOKEN_KEY);
  } catch {
    // ignore
  }
}

function getDesktopRefreshToken(): string {
  if (!isDesktopRuntime()) return '';
  try {
    return localStorage.getItem(REFRESH_TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

export function setAccessToken(token: string) {
  accessToken = token;
}

export function getAccessToken() {
  return accessToken;
}

export function resolveApiAssetUrl(url: string): string {
  if (!url) return '';
  let resolved = url;
  if (!/^https?:\/\//i.test(url)) {
    const base = getServerBaseUrl();
    resolved = base ? `${base}${url.startsWith('/') ? '' : '/'}${url}` : url;
  }
  if (isDesktopRuntime() && accessToken && !resolved.includes('token=')) {
    resolved += `${resolved.includes('?') ? '&' : '?'}token=${encodeURIComponent(accessToken)}`;
  }
  return resolved;
}

export function getAttachmentUrl(attachmentId: string, opts?: { thumb?: boolean }): string {
  return resolveAttachmentUrl(`/api/v1/attachments/${encodeURIComponent(attachmentId)}`, opts);
}

export function resolveAttachmentUrl(url: string, opts?: { thumb?: boolean }): string {
  const base = resolveApiAssetUrl(url);
  if (!base || !opts?.thumb) return base;
  const hashIdx = base.indexOf('#');
  const main = hashIdx >= 0 ? base.slice(0, hashIdx) : base;
  const hash = hashIdx >= 0 ? base.slice(hashIdx) : '';
  if (/[?&]thumb=/.test(main)) return base;
  return `${main}${main.includes('?') ? '&' : '?'}thumb=1${hash}`;
}

const FORBIDDEN_XHR_HEADERS = new Set(['content-length', 'host', 'origin', 'referer', 'cookie', 'user-agent']);

function xhrSend(opts: {
  method: 'PUT' | 'POST';
  url: string;
  body: Document | XMLHttpRequestBodyInit;
  headers?: Record<string, string>;
  withCredentials?: boolean;
  onProgress?: (pct: number) => void;
}): Promise<{ status: number; responseText: string; statusText: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(opts.method, opts.url, true);
    xhr.withCredentials = Boolean(opts.withCredentials);
    if (opts.headers) {
      for (const [k, v] of Object.entries(opts.headers)) {
        if (!v) continue;
        if (FORBIDDEN_XHR_HEADERS.has(k.toLowerCase())) continue;
        try {
          xhr.setRequestHeader(k, v);
        } catch {
          // ignore browser-restricted headers
        }
      }
    }
    if (opts.onProgress) {
      xhr.upload.onprogress = (ev) => {
        if (ev.lengthComputable && ev.total > 0) {
          const pct = Math.max(0, Math.min(99, Math.round((ev.loaded / ev.total) * 100)));
          opts.onProgress?.(pct);
        }
      };
    }
    xhr.onload = () => {
      resolve({ status: xhr.status, responseText: xhr.responseText || '', statusText: xhr.statusText || '' });
    };
    xhr.onerror = () => {
      reject(new ApiError(0, { code: 'NETWORK_ERROR', message: '上传网络错误（若为直传对象存储，请检查 Bucket CORS 配置）' }));
    };
    xhr.onabort = () => {
      reject(new ApiError(0, { code: 'UPLOAD_ABORTED', message: '上传已取消' }));
    };
    xhr.send(opts.body);
  });
}

function parseApiError(status: number, text: string, fallback: string): ApiError {
  try {
    const data = text ? (JSON.parse(text) as ApiErrorBody) : undefined;
    if (data && (data.code || data.message)) {
      return new ApiError(status, data);
    }
  } catch {
    // ignore
  }
  return new ApiError(status, { code: 'HTTP_ERROR', message: text || fallback || `HTTP ${status}` });
}

async function uploadProxyMultipart(
  uploadUrl: string,
  file: File,
  onProgress?: (pct: number) => void,
  allowRetry = true,
): Promise<Attachment> {
  const target = /^https?:\/\//i.test(uploadUrl)
    ? uploadUrl
    : `${getServerBaseUrl()}${uploadUrl.startsWith('/') ? '' : '/'}${uploadUrl}`;
  const form = new FormData();
  form.append('file', file);
  const headers: Record<string, string> = {};
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  const res = await xhrSend({
    method: 'POST',
    url: target,
    body: form,
    headers,
    withCredentials: !isDesktopRuntime(),
    onProgress,
  });
  if (res.status === 401 && allowRetry) {
    const refreshed = await tryRefresh();
    if (refreshed) {
      return uploadProxyMultipart(uploadUrl, file, onProgress, false);
    }
  }
  if (res.status < 200 || res.status >= 300) {
    throw parseApiError(res.status, res.responseText, res.statusText);
  }
  onProgress?.(100);
  return JSON.parse(res.responseText) as Attachment;
}

function clientPlatform(): 'desktop' | 'web' {
  return isDesktopRuntime() ? 'desktop' : 'web';
}

async function request<T>(path: string, init: RequestInit = {}, allowRetry = true): Promise<T> {
  const headers = new Headers(init.headers);
  const isFormData = typeof FormData !== 'undefined' && init.body instanceof FormData;
  if (init.body && !isFormData && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (accessToken) {
    headers.set('Authorization', `Bearer ${accessToken}`);
  }
  const resp = await fetch(`${getServerBaseUrl()}/api/v1${path}`, {
    ...init,
    headers,
    credentials: isDesktopRuntime() ? 'omit' : 'same-origin',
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
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!resp.ok) {
    throw new ApiError(
      resp.status,
      (data as ApiErrorBody) || { code: 'HTTP_ERROR', message: text || resp.statusText },
    );
  }
  return data as T;
}

export async function tryRefresh(): Promise<TokenPair | null> {
  try {
    const desktopRefresh = getDesktopRefreshToken();
    if (isDesktopRuntime() && !desktopRefresh) return null;
    const resp = await fetch(`${getServerBaseUrl()}/api/v1/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: isDesktopRuntime() ? 'omit' : 'same-origin',
      body: JSON.stringify(desktopRefresh ? { refreshToken: desktopRefresh } : {}),
    });
    if (!resp.ok) return null;
    const pair = (await resp.json()) as TokenPair;
    setAccessToken(pair.accessToken);
    if (pair.refreshToken) saveDesktopRefreshToken(pair.refreshToken);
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
      body: JSON.stringify({ username, password, platform: clientPlatform(), deviceName: isDesktopRuntime() ? 'Desktop' : 'Browser' }),
    }, false),
  register: (username: string, displayName: string, password: string, inviteCode?: string) =>
    request<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ username, displayName, password, inviteCode, platform: clientPlatform(), deviceName: isDesktopRuntime() ? 'Desktop' : 'Browser' }),
    }, false),
  guest: (displayName: string, inviteCode?: string) =>
    request<AuthResponse>('/auth/guest', {
      method: 'POST',
      body: JSON.stringify({ displayName, inviteCode, platform: clientPlatform() }),
    }, false),
  logout: () => request<void>('/auth/logout', { method: 'POST' }, false),
  me: () => request<User>('/me'),
  listChannels: () => request<{ channels: Channel[] }>('/channels'),
  createChannel: (payload: CreateChannelInput) =>
    request<Channel>('/channels', { method: 'POST', body: JSON.stringify(payload) }),
  updateChannel: (channelId: string, payload: UpdateChannelInput) =>
    request<Channel>(`/channels/${encodeURIComponent(channelId)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  deleteChannel: (channelId: string) =>
    request<void>(`/channels/${encodeURIComponent(channelId)}`, { method: 'DELETE' }),
  kickMember: (channelId: string, userId: string, reason = 'admin_kick') =>
    request<void>('/moderation/kick', { method: 'POST', body: JSON.stringify({ channelId, userId, reason }) }),
  muteMember: (channelId: string, userId: string, serverMuted: boolean) =>
    request<void>('/moderation/mute', { method: 'POST', body: JSON.stringify({ channelId, userId, serverMuted }) }),
  moveMember: (channelId: string, targetChannelId: string, userId: string) =>
    request<void>('/moderation/move', { method: 'POST', body: JSON.stringify({ channelId, targetChannelId, userId }) }),
  joinChannel: (channelId: string, privacyRelayOnly: boolean, password?: string) =>
    request<JoinChannelResponse>(`/channels/${encodeURIComponent(channelId)}/join`, {
      method: 'POST',
      body: JSON.stringify({
        ...(password ? { password } : {}),
        privacyRelayOnly,
        capabilities: {
          supportsEasyTierP2p: isDesktopRuntime(),
          platform: clientPlatform(),
        },
      }),
    }),
  leaveChannel: (channelId: string) =>
    request<void>(`/channels/${encodeURIComponent(channelId)}/leave`, { method: 'POST' }),
  joinGameLan: (channelId: string, relayOnly: boolean) =>
    request<import('./protocol').MeshTicket>(`/channels/${encodeURIComponent(channelId)}/game-lan/join`, {
      method: 'POST',
      body: JSON.stringify({ relayOnly }),
    }),
  listMessages: (channelId: string) =>
    request<{ messages: Message[] }>(`/channels/${encodeURIComponent(channelId)}/messages?limit=50`),
  sendMessage: (channelId: string, content: string, attachmentIds?: string[]) =>
    request<Message>(`/channels/${encodeURIComponent(channelId)}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        content,
        ...(attachmentIds && attachmentIds.length > 0 ? { attachmentIds } : {}),
      }),
    }),
  pinMessage: (channelId: string, messageId: string, pinned?: boolean) =>
    request<Message>(`/channels/${encodeURIComponent(channelId)}/messages/${encodeURIComponent(messageId)}/pin`, {
      method: 'POST',
      body: JSON.stringify(typeof pinned === 'boolean' ? { pinned } : {}),
    }),
  uploadAttachment: async (channelId: string, file: File, onProgress?: (pct: number) => void): Promise<Attachment> => {
    onProgress?.(0);
    const encChannelId = encodeURIComponent(channelId);
    const presignReq: PresignAttachmentRequest = {
      filename: file.name,
      contentType: file.type || 'application/octet-stream',
      size: file.size,
    };
    const presign = await request<PresignAttachmentResponse>(
      `/channels/${encChannelId}/attachments/presign`,
      {
        method: 'POST',
        body: JSON.stringify(presignReq),
      },
    );

    if (presign.mode === 'direct') {
      if (!presign.attachmentId || !presign.uploadUrl) {
        throw new ApiError(500, { code: 'INVALID_PRESIGN', message: '服务端返回的直传凭证不完整' });
      }
      const method = (presign.method || 'PUT').toUpperCase() === 'POST' ? 'POST' : 'PUT';
      let res: { status: number; responseText: string; statusText: string };
      if (method === 'POST') {
        const form = new FormData();
        if (presign.formFields) {
          for (const [k, v] of Object.entries(presign.formFields)) {
            form.append(k, v);
          }
        }
        // OSS / S3 PostObject requires `file` to be the last form field.
        form.append('file', file);
        const safeHeaders: Record<string, string> = {};
        if (presign.headers) {
          for (const [k, v] of Object.entries(presign.headers)) {
            if (k.toLowerCase() !== 'content-type') safeHeaders[k] = v;
          }
        }
        res = await xhrSend({
          method: 'POST',
          url: presign.uploadUrl,
          body: form,
          headers: safeHeaders,
          withCredentials: false,
          onProgress,
        });
      } else {
        res = await xhrSend({
          method: 'PUT',
          url: presign.uploadUrl,
          body: file,
          headers: presign.headers,
          withCredentials: false,
          onProgress,
        });
      }
      if (res.status < 200 || res.status >= 300) {
        throw parseApiError(res.status, res.responseText, res.statusText || '直传对象存储失败');
      }
      const att = await request<Attachment>(
        `/channels/${encChannelId}/attachments/${encodeURIComponent(presign.attachmentId)}/complete`,
        { method: 'POST' },
      );
      onProgress?.(100);
      return att;
    }

    const proxyUrl = presign.uploadUrl || `/api/v1/channels/${encChannelId}/attachments`;
    return uploadProxyMultipart(proxyUrl, file, onProgress);
  },
  adminOverview: () => request<AdminOverview>('/admin/overview'),
  adminUsers: () => request<{ users: User[] }>('/admin/users'),
  adminCreateUser: (payload: AdminCreateUserInput) =>
    request<User>('/admin/users', { method: 'POST', body: JSON.stringify(payload) }),
  adminUpdateUser: (userId: string, payload: AdminUpdateUserInput) =>
    request<User>(`/admin/users/${encodeURIComponent(userId)}`, { method: 'PATCH', body: JSON.stringify(payload) }),
  adminInvites: () => request<{ invites: Invite[] }>('/admin/invites'),
  adminCreateInvite: (maxUses = 10, expiresInHours = 168) =>
    request<Invite>('/admin/invites', {
      method: 'POST',
      body: JSON.stringify({ maxUses, expiresInHours }),
    }),
  adminAuditLogs: () => request<{ logs: AuditLog[] }>('/admin/audit-logs?limit=50'),
  adminLogs: (source = '', limit = 200) => {
    const q = new URLSearchParams();
    if (source) q.set('source', source);
    if (limit > 0) q.set('limit', String(limit));
    return request<{ lines: ProcessLogLine[] }>(`/admin/logs?${q.toString()}`);
  },
  adminRestartProcess: (name: string) =>
    request<{ ok?: boolean; status?: string; name?: string; message?: string }>(
      `/admin/processes/${encodeURIComponent(name)}/restart`,
      { method: 'POST' },
    ),
  adminGetSettings: async (): Promise<ServerSettings> => {
    const raw = await request<Record<string, unknown>>('/admin/settings');
    return {
      name: String(raw.name ?? ''),
      registrationMode: (raw.registrationMode as ServerSettings['registrationMode']) ?? 'invite',
      allowGuest: Boolean(raw.allowGuest),
      maxUsers: Number(raw.maxUsers ?? 100),
      defaultTransportMode: (raw.defaultTransportMode as ServerSettings['defaultTransportMode']) ?? 'auto',
      defaultP2pMaxPeers: Number(raw.defaultP2pMaxPeers ?? raw.defaultP2PMaxPeers ?? 6),
      extraBootstrapPeers: Array.isArray(raw.extraBootstrapPeers) ? (raw.extraBootstrapPeers as string[]) : [],
    };
  },
  adminUpdateSettings: async (settings: ServerSettings): Promise<ServerSettings> => {
    const raw = await request<Record<string, unknown>>('/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify(settings),
    });
    return {
      name: String(raw.name ?? settings.name),
      registrationMode: (raw.registrationMode as ServerSettings['registrationMode']) ?? settings.registrationMode,
      allowGuest: Boolean(raw.allowGuest ?? settings.allowGuest),
      maxUsers: Number(raw.maxUsers ?? settings.maxUsers),
      defaultTransportMode: (raw.defaultTransportMode as ServerSettings['defaultTransportMode']) ?? settings.defaultTransportMode,
      defaultP2pMaxPeers: Number(raw.defaultP2pMaxPeers ?? raw.defaultP2PMaxPeers ?? settings.defaultP2pMaxPeers),
      extraBootstrapPeers: Array.isArray(raw.extraBootstrapPeers)
        ? (raw.extraBootstrapPeers as string[])
        : settings.extraBootstrapPeers,
    };
  },
  adminDownloadBackup: async (): Promise<string> => {
    const headers = new Headers();
    if (accessToken) headers.set('Authorization', `Bearer ${accessToken}`);
    const resp = await fetch(`${getServerBaseUrl()}/api/v1/admin/backup`, {
      method: 'GET',
      headers,
      credentials: isDesktopRuntime() ? 'omit' : 'same-origin',
    });
    if (!resp.ok) {
      const txt = await resp.text();
      throw new ApiError(resp.status, { code: 'BACKUP_FAILED', message: txt || resp.statusText });
    }
    const blob = await resp.blob();
    const disp = resp.headers.get('Content-Disposition') || '';
    const m = /filename="?([^";]+)"?/i.exec(disp);
    const filename = m ? m[1] : `rushhush-backup-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.tar.gz`;
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return filename;
  },
  adminCheckUpstreams: () =>
    request<{ components: UpstreamComponent[] }>('/admin/upstream'),
  adminUpdateUpstreams: (only = 'all', version = 'latest', mirror = '') =>
    request<{ components: { name: string; installedVersion: string; latestVersion?: string; error?: string }[]; note?: string }>('/admin/upstream/update', {
      method: 'POST',
      body: JSON.stringify({ only, version, mirror }),
    }),
  adminGetGameLan: () => request<GameLanSettings>('/admin/game-lan'),
  adminUpdateGameLan: (settings: GameLanSettings) =>
    request<GameLanSettings>('/admin/game-lan', { method: 'PATCH', body: JSON.stringify(settings) }),
  adminGetStorage: () => request<AdminStorageResponse>('/admin/storage'),
  adminUpdateStorage: (draft: StorageSettings) =>
    request<AdminStorageResponse>('/admin/storage', {
      method: 'PATCH',
      body: JSON.stringify(draft),
    }),
  adminTestStorage: (draft: StorageSettings, targetDriver?: StorageDriver) =>
    request<StorageProbeResult>('/admin/storage/test', {
      method: 'POST',
      body: JSON.stringify(targetDriver ? { ...draft, targetDriver } : draft),
    }),
  adminCleanupStorage: () =>
    request<StorageCleanupResult>('/admin/storage/cleanup', { method: 'POST' }),
};
