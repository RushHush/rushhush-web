import { create } from 'zustand';
import {
  api,
  ApiError,
  getAccessToken,
  getServerBaseUrl,
  saveDesktopRefreshToken,
  setAccessToken,
  setServerBaseUrl,
  tryRefresh,
} from './lib/api';
import { isDesktopRuntime, startDesktopMesh, stopDesktopMesh } from './lib/desktopBridge';
import {
  addInstanceToList,
  getActiveInstanceId,
  loadSavedInstances,
  normalizeServerUrl,
  removeInstanceFromList,
  setActiveInstanceId,
} from './lib/instances';
import type {
  ActiveTransport,
  AdminUpdateUserInput,
  Channel,
  CreateChannelInput,
  Message,
  MeshTicket,
  RtcCredentials,
  SavedServerInstance,
  ServerInfo,
  UpdateChannelInput,
  User,
  VoiceMemberState,
  WsEnvelope,
} from './lib/protocol';
import { type NoiseMode } from './lib/audioPipeline';
import {
  AUDIO_TIERS,
  normalizeAudioTier,
  resolveEffectiveAudioTier,
  stepDownTier,
  stepUpTier,
  type AudioTier,
  type UserBitratePref,
} from './lib/audioQuality';
import { SfuTransport } from './lib/sfu';
import { playCue } from './lib/soundCues';
import { SignalingClient } from './lib/ws';

const AUDIO_PREFS_KEY = 'rushhush.audioPrefs.v1';

interface SavedAudioPrefs {
  noiseMode?: NoiseMode;
  lastActiveNoiseMode?: Exclude<NoiseMode, 'off'>;
  highPassHz?: number;
  gateEnabled?: boolean;
  gateThresholdDb?: number;
  echoCancellation?: boolean;
  autoGainControl?: boolean;
  inputDeviceId?: string;
  outputDeviceId?: string;
  inputVolume?: number;
  outputVolume?: number;
  pttMode?: boolean;
  pttKey?: string;
  cuesEnabled?: boolean;
  privacyRelayOnly?: boolean;
  displayNamePref?: string;
  sendBitratePref?: UserBitratePref;
  adaptiveBitrate?: boolean;
}

function loadAudioPrefs(): SavedAudioPrefs {
  try {
    const raw = localStorage.getItem(AUDIO_PREFS_KEY);
    return raw ? (JSON.parse(raw) as SavedAudioPrefs) : {};
  } catch {
    return {};
  }
}

function saveAudioPrefs(s: SavedAudioPrefs) {
  try {
    localStorage.setItem(AUDIO_PREFS_KEY, JSON.stringify(s));
  } catch {
    // ignore storage errors
  }
}

const initialPrefs = loadAudioPrefs();
const desktopFlag = isDesktopRuntime();
const initialInstances = loadSavedInstances(desktopFlag);

function resolveInitialActiveInstance(): string {
  const saved = getActiveInstanceId();
  if (initialInstances.some((i) => i.id === saved)) return saved;
  return initialInstances[0]?.id || 'default';
}

interface AppState {
  booting: boolean;
  isDesktop: boolean;
  serverInfo: ServerInfo | null;
  savedInstances: SavedServerInstance[];
  activeInstanceId: string;
  user: User | null;
  displayNamePref: string;
  wsConnected: boolean;
  rtcConnected: boolean;
  audioPlaybackBlocked: boolean;
  connectionQuality: string;
  rttMs: number | null;
  channels: Channel[];
  onlineUsers: User[];
  voiceStates: Record<string, VoiceMemberState[]>;
  speakingUserIds: string[];
  activeChannelId: string | null;
  joinedVoiceId: string | null;
  activeTransport: ActiveTransport;
  activeMeshTicket: MeshTicket | null;
  muted: boolean;
  deafened: boolean;
  pttMode: boolean;
  pttKey: string;
  pttHeld: boolean;
  cuesEnabled: boolean;
  micTestActive: boolean;
  micLevel: number;
  audioInputs: MediaDeviceInfo[];
  audioOutputs: MediaDeviceInfo[];
  inputDeviceId: string;
  outputDeviceId: string;
  inputVolume: number;
  outputVolume: number;
  privacyRelayOnly: boolean;
  noiseMode: NoiseMode;
  lastActiveNoiseMode: Exclude<NoiseMode, 'off'>;
  highPassHz: number;
  gateEnabled: boolean;
  gateThresholdDb: number;
  echoCancellation: boolean;
  autoGainControl: boolean;
  sendBitratePref: UserBitratePref;
  adaptiveBitrate: boolean;
  adaptiveTierCap: AudioTier | null;
  effectiveAudioTier: AudioTier;
  messages: Record<string, Message[]>;
  peerGains: Record<string, number>;
  notice: string | null;

  boot: () => Promise<void>;
  setSession: (user: User, accessToken: string) => void;
  logout: () => Promise<void>;
  addServerInstance: (name: string, url: string) => SavedServerInstance;
  removeServerInstance: (id: string) => void;
  switchServerInstance: (id: string) => Promise<void>;
  setDisplayNamePref: (name: string) => void;
  selectChannel: (channelId: string) => Promise<void>;
  createChannel: (payload: CreateChannelInput) => Promise<Channel>;
  updateChannel: (channelId: string, payload: UpdateChannelInput) => Promise<Channel>;
  deleteChannel: (channelId: string) => Promise<void>;
  muteMember: (channelId: string, userId: string, serverMuted: boolean) => Promise<void>;
  kickMember: (channelId: string, userId: string) => Promise<void>;
  moveMember: (channelId: string, targetChannelId: string, userId: string) => Promise<void>;
  adminUpdateUser: (userId: string, payload: AdminUpdateUserInput) => Promise<void>;
  refreshDevices: () => Promise<void>;
  setInputDevice: (id: string) => Promise<void>;
  setOutputDevice: (id: string) => Promise<void>;
  setInputVolume: (pct: number) => void;
  setOutputVolume: (pct: number) => void;
  toggleMicTest: () => Promise<void>;
  unlockAudioPlayback: () => Promise<void>;
  joinVoice: (channelId: string, password?: string) => Promise<{ ok: boolean; needsPassword?: boolean; error?: string }>;
  leaveVoice: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  setPttMode: (enabled: boolean) => void;
  setPttKey: (key: string) => void;
  setPttHeld: (held: boolean) => void;
  setCuesEnabled: (enabled: boolean) => void;
  setPrivacyRelayOnly: (v: boolean) => void;
  setNoiseMode: (mode: NoiseMode) => void;
  toggleNoiseSuppression: () => void;
  setHighPassHz: (hz: number) => void;
  setGateEnabled: (enabled: boolean) => void;
  setGateThresholdDb: (db: number) => void;
  setAudioOpt: (key: 'echoCancellation' | 'autoGainControl', val: boolean) => void;
  setSendBitratePref: (pref: UserBitratePref) => void;
  setAdaptiveBitrate: (enabled: boolean) => void;
  setPeerGain: (userId: string, pct: number) => void;
  sendMessage: (content: string, attachmentIds?: string[]) => Promise<void>;
  pinMessage: (channelId: string, messageId: string, pinned?: boolean) => Promise<void>;
  clearNotice: () => void;
}

let sigClient: SignalingClient | null = null;
let sfu: SfuTransport | null = null;
let highRttStreak = 0;
let goodRttStreak = 0;

function recomputeAndApplyAudioTier(
  get: () => AppState,
  set: (p: Partial<AppState>) => void,
  reportWs = true,
): AudioTier {
  const chId = get().joinedVoiceId;
  const activeCh = get().channels.find((c) => c.id === (chId ?? get().activeChannelId));
  const channelCap = normalizeAudioTier(activeCh?.audioProfile);
  const adaptiveCap = get().adaptiveBitrate ? get().adaptiveTierCap : null;
  const effective = resolveEffectiveAudioTier(channelCap, get().sendBitratePref, adaptiveCap);
  const changed = get().effectiveAudioTier !== effective;
  if (changed) {
    set({ effectiveAudioTier: effective });
  }
  sfu?.setAudioProfile(effective);
  if (reportWs && chId) {
    sigClient?.send('voice.update_state', {
      channelId: chId,
      muted: get().muted,
      deafened: get().deafened,
      audioTier: effective,
      audioBitrateKbps: AUDIO_TIERS[effective].bitrateKbps,
    });
  }
  return effective;
}

function ensureSfu(get: () => AppState, set: (p: Partial<AppState>) => void): SfuTransport {
  if (!sfu) {
    sfu = new SfuTransport({
      sendSignal: (eventType, payload) => sigClient?.send(eventType, payload),
      onConnectionState: (connected) => set({ rtcConnected: connected }),
      onAudioPlaybackBlocked: (blocked) => set({ audioPlaybackBlocked: blocked }),
      onConnectionQuality: (quality, rttMs) => {
        set(rttMs !== undefined ? { connectionQuality: quality, rttMs } : { connectionQuality: quality });
        const chId = get().joinedVoiceId;
        if (chId && rttMs !== undefined) {
          sigClient?.send('voice.transport_status', {
            channelId: chId,
            activeTransport: get().activeTransport,
            rttMs,
          });
          if (get().adaptiveBitrate) {
            const joinedCh = get().channels.find((c) => c.id === chId);
            const cap = resolveEffectiveAudioTier(normalizeAudioTier(joinedCh?.audioProfile), get().sendBitratePref, null);
            if (rttMs > 220) {
              highRttStreak += 1;
              goodRttStreak = 0;
              if (highRttStreak >= 2) {
                highRttStreak = 0;
                const nextCap = stepDownTier(get().effectiveAudioTier);
                if (nextCap !== get().adaptiveTierCap) {
                  set({ adaptiveTierCap: nextCap });
                  recomputeAndApplyAudioTier(get, set, true);
                }
              }
            } else if (rttMs < 120) {
              goodRttStreak += 1;
              highRttStreak = 0;
              if (goodRttStreak >= 5 && get().adaptiveTierCap !== null) {
                goodRttStreak = 0;
                const nextUp = stepUpTier(get().adaptiveTierCap!, cap);
                const nextAdaptive = nextUp === cap ? null : nextUp;
                set({ adaptiveTierCap: nextAdaptive });
                recomputeAndApplyAudioTier(get, set, true);
              }
            } else {
              highRttStreak = 0;
              goodRttStreak = 0;
            }
          }
        }
      },
      onLocalLevel: (level01) => set({ micLevel: level01 }),
      onDevicesChanged: () => void get().refreshDevices(),
      onAudioError: (message) => set({ notice: `音频提示：${message}` }),
    });
  }
  return sfu;
}

function handleWsEvent(
  ev: WsEnvelope,
  get: () => AppState,
  set: (p: Partial<AppState> | ((s: AppState) => Partial<AppState>)) => void,
) {
  const p = ev.payload as Record<string, unknown>;
  switch (ev.type) {
    case 'session.snapshot': {
      const channels = (p.channels as Channel[]) || [];
      const active = get().activeChannelId ?? channels.find((c) => c.kind === 'voice')?.id ?? channels[0]?.id ?? null;
      const serverInfo = (p.serverInfo as ServerInfo) ?? get().serverInfo;
      // Sync current instance name with serverInfo if still default
      if (serverInfo?.name) {
        const curId = get().activeInstanceId;
        const curUrl = normalizeServerUrl(get().isDesktop ? getServerBaseUrl() : window.location.origin);
        const list = get().savedInstances;
        const idx = list.findIndex((i) => i.id === curId || normalizeServerUrl(i.url) === curUrl);
        if (idx >= 0 && (list[idx].name === '当前实例' || list[idx].name === 'RushHush')) {
          const { list: updated } = addInstanceToList(list, serverInfo.name, list[idx].url);
          set({ savedInstances: updated });
        }
      }
      set({
        serverInfo,
        user: (p.me as User) ?? get().user,
        channels,
        onlineUsers: (p.onlineUsers as User[]) || [],
        voiceStates: (p.voiceStates as Record<string, VoiceMemberState[]>) || {},
        activeChannelId: active,
      });
      if (active) void get().selectChannel(active);
      void get().refreshDevices();
      break;
    }
    case 'presence.updated': {
      const uid = p.userId as string;
      const status = p.status as string;
      set((s) => {
        if (status === 'online' && p.user) {
          const u = p.user as User;
          const exists = s.onlineUsers.some((x) => x.id === uid);
          return { onlineUsers: exists ? s.onlineUsers.map((x) => (x.id === uid ? u : x)) : [...s.onlineUsers, u] };
        }
        return { onlineUsers: s.onlineUsers.filter((u) => u.id !== uid) };
      });
      break;
    }
    case 'channel.created': {
      const ch = p.channel as Channel;
      set((s) => {
        const list = s.channels.some((c) => c.id === ch.id) ? s.channels : [...s.channels, ch];
        return { channels: [...list].sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name)) };
      });
      break;
    }
    case 'channel.updated': {
      const ch = p.channel as Channel;
      set((s) => ({
        channels: s.channels
          .map((c) => (c.id === ch.id ? ch : c))
          .sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name)),
      }));
      if (get().joinedVoiceId === ch.id) {
        recomputeAndApplyAudioTier(get, set, true);
      }
      break;
    }
    case 'channel.deleted': {
      const id = p.channelId as string;
      const wasJoined = get().joinedVoiceId === id;
      if (wasJoined) {
        void sfu?.leave();
        void stopDesktopMesh();
      }
      set((s) => ({
        channels: s.channels.filter((c) => c.id !== id),
        activeChannelId: s.activeChannelId === id ? (s.channels.find((c) => c.id !== id)?.id ?? null) : s.activeChannelId,
        ...(wasJoined
          ? {
              joinedVoiceId: null,
              rtcConnected: false,
              activeMeshTicket: null,
              notice: '当前所在的语音频道已被管理员删除，已自动断开连接。',
            }
          : {}),
      }));
      break;
    }
    case 'voice.member_joined': {
      const chId = p.channelId as string;
      const member = p.member as VoiceMemberState;
      set((s) => {
        const list = (s.voiceStates[chId] || []).filter((m) => m.userId !== member.userId);
        return { voiceStates: { ...s.voiceStates, [chId]: [...list, member] } };
      });
      if (chId === get().joinedVoiceId && member.userId !== get().user?.id) {
        playCue('join', get().cuesEnabled);
      }
      break;
    }
    case 'voice.member_left': {
      const chId = p.channelId as string;
      const uid = p.userId as string;
      set((s) => ({
        voiceStates: { ...s.voiceStates, [chId]: (s.voiceStates[chId] || []).filter((m) => m.userId !== uid) },
      }));
      if (chId === get().joinedVoiceId && uid !== get().user?.id) {
        sfu?.removeRemotePeer(uid);
        playCue('leave', get().cuesEnabled);
      }
      break;
    }
    case 'voice.state_updated': {
      const st = p as unknown as VoiceMemberState & { channelId?: string };
      if (!st.userId) break;
      const prevSelf = get().user?.id && st.channelId
        ? (get().voiceStates[st.channelId] || []).find((m) => m.userId === get().user?.id)
        : undefined;
      const wasServerMuted = Boolean(prevSelf?.serverMuted);
      set((s) => {
        const next = { ...s.voiceStates };
        for (const chId of Object.keys(next)) {
          next[chId] = next[chId].map((m) => (m.userId === st.userId ? { ...m, ...st } : m));
        }
        return { voiceStates: next };
      });
      if (st.userId === get().user?.id && typeof st.serverMuted === 'boolean') {
        if (st.serverMuted && !wasServerMuted) {
          void sfu?.setMuted(true);
          set({ muted: true, notice: '你已被管理员服务端禁言。' });
        } else if (!st.serverMuted && wasServerMuted) {
          set({ notice: '管理员已解除你的服务端禁言。' });
        }
      }
      break;
    }
    case 'message.created': {
      const msg = p.message as Message;
      set((s) => {
        const existing = s.messages[msg.channelId] || [];
        if (existing.some((m) => m.id === msg.id)) return s;
        return { messages: { ...s.messages, [msg.channelId]: [...existing, msg] } };
      });
      break;
    }
    case 'message.updated': {
      const msg = p.message as Message;
      if (!msg?.id || !msg?.channelId) break;
      set((s) => {
        const list = s.messages[msg.channelId] || [];
        const exists = list.some((m) => m.id === msg.id);
        return {
          messages: {
            ...s.messages,
            [msg.channelId]: exists ? list.map((m) => (m.id === msg.id ? { ...m, ...msg } : m)) : [...list, msg],
          },
        };
      });
      break;
    }
    case 'sfu.answer': {
      const chId = p.channelId as string;
      const sdp = p.sdp as string;
      if (chId && sdp) {
        void sfu?.handleAnswer(chId, sdp);
      }
      break;
    }
    case 'sfu.offer': {
      const chId = p.channelId as string;
      const sdp = p.sdp as string;
      if (chId && sdp) {
        void sfu?.handleServerOffer(chId, sdp);
      }
      break;
    }
    case 'sfu.candidate': {
      const chId = p.channelId as string;
      const cand = p.candidate as RTCIceCandidateInit;
      if (chId && cand) {
        void sfu?.handleCandidate(chId, cand);
      }
      break;
    }
    case 'sfu.speakers': {
      const chId = p.channelId as string;
      if (chId === get().joinedVoiceId) {
        set({ speakingUserIds: (p.speakerIds as string[]) || [] });
      }
      break;
    }
    case 'sfu.error': {
      const msg = p.message as string;
      if (msg) set({ notice: `SFU 错误：${msg}` });
      break;
    }
    case 'transport.switch': {
      const target = p.targetTransport as ActiveTransport;
      const rtc = p.rtc as RtcCredentials | undefined;
      const chId = p.channelId as string;
      const meshTicket = p.meshTicket as MeshTicket | undefined;
      set({
        activeTransport: target,
        ...(meshTicket ? { activeMeshTicket: meshTicket } : {}),
        notice: `传输路径已无感切换至 ${target === 'sfu' ? 'Server SFU' : target}`,
      });
      if (target === 'sfu' && rtc) {
        const t = ensureSfu(get, set);
        if (t.getChannelId() === chId) {
          void stopDesktopMesh();
        } else {
          void t.join({ channelId: chId, rtc, privacyRelayOnly: get().privacyRelayOnly }).then(() => stopDesktopMesh());
        }
      }
      break;
    }
    case 'mesh.ticket_rotated': {
      const ticket = p.meshTicket as MeshTicket | undefined;
      if (ticket && get().isDesktop) {
        set({ activeMeshTicket: ticket, notice: '频道 EasyTier 密钥已轮换并自动重连。' });
        void startDesktopMesh(ticket);
      }
      break;
    }
    case 'moderation.kicked': {
      void sfu?.leave();
      void stopDesktopMesh();
      playCue('leave', get().cuesEnabled);
      set({ joinedVoiceId: null, rtcConnected: false, activeMeshTicket: null, notice: '你已被管理员移出当前语音频道。' });
      break;
    }
    case 'moderation.moved': {
      const toChannelId = (p.toChannelId || p.channelId) as string | undefined;
      const rtc = p.rtc as RtcCredentials | undefined;
      const meshTicket = p.meshTicket as MeshTicket | undefined;
      const targetCh = get().channels.find((c) => c.id === toChannelId);
      if (!toChannelId) break;
      set({
        joinedVoiceId: toChannelId,
        activeChannelId: toChannelId,
        activeTransport: (p.initialTransport as ActiveTransport) || 'sfu',
        activeMeshTicket: meshTicket ?? null,
        speakingUserIds: [],
        notice: `你已被管理员移动至语音频道：${targetCh?.name || toChannelId}`,
      });
      playCue('join', get().cuesEnabled);
      if (rtc) {
        const transport = ensureSfu(get, set);
        const eff = resolveEffectiveAudioTier(
          normalizeAudioTier(targetCh?.audioProfile),
          get().sendBitratePref,
          get().adaptiveBitrate ? get().adaptiveTierCap : null,
        );
        set({ effectiveAudioTier: eff });
        transport.setAudioProfile(eff);
        void transport
          .join({ channelId: toChannelId, rtc, privacyRelayOnly: get().privacyRelayOnly })
          .catch((e) => set({ notice: `移房后媒体重连失败：${e instanceof Error ? e.message : ''}` }));
        if (get().isDesktop && meshTicket) {
          void startDesktopMesh(meshTicket).catch(() => undefined);
        }
      } else {
        void get().joinVoice(toChannelId);
      }
      break;
    }
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  booting: true,
  isDesktop: desktopFlag,
  serverInfo: null,
  savedInstances: initialInstances,
  activeInstanceId: resolveInitialActiveInstance(),
  user: null,
  displayNamePref: initialPrefs.displayNamePref ?? '',
  wsConnected: false,
  rtcConnected: false,
  audioPlaybackBlocked: false,
  connectionQuality: 'good',
  rttMs: null,
  channels: [],
  onlineUsers: [],
  voiceStates: {},
  speakingUserIds: [],
  activeChannelId: null,
  joinedVoiceId: null,
  activeTransport: 'sfu',
  activeMeshTicket: null,
  muted: false,
  deafened: false,
  pttMode: initialPrefs.pttMode ?? false,
  pttKey: initialPrefs.pttKey ?? 'Space',
  pttHeld: false,
  cuesEnabled: initialPrefs.cuesEnabled ?? true,
  micTestActive: false,
  micLevel: 0,
  audioInputs: [],
  audioOutputs: [],
  inputDeviceId: initialPrefs.inputDeviceId ?? '',
  outputDeviceId: initialPrefs.outputDeviceId ?? '',
  inputVolume: initialPrefs.inputVolume ?? 100,
  outputVolume: initialPrefs.outputVolume ?? 100,
  privacyRelayOnly: initialPrefs.privacyRelayOnly ?? !desktopFlag,
  noiseMode: initialPrefs.noiseMode ?? (desktopFlag ? 'deepfilternet' : 'rnnoise'),
  lastActiveNoiseMode: initialPrefs.lastActiveNoiseMode ?? (desktopFlag ? 'deepfilternet' : 'rnnoise'),
  highPassHz: initialPrefs.highPassHz ?? 80,
  gateEnabled: initialPrefs.gateEnabled ?? false,
  gateThresholdDb: initialPrefs.gateThresholdDb ?? -45,
  echoCancellation: initialPrefs.echoCancellation ?? true,
  autoGainControl: initialPrefs.autoGainControl ?? true,
  sendBitratePref: initialPrefs.sendBitratePref ?? 'auto',
  adaptiveBitrate: initialPrefs.adaptiveBitrate ?? false,
  adaptiveTierCap: null,
  effectiveAudioTier: 'voice',
  messages: {},
  peerGains: {},
  notice: null,

  boot: async () => {
    try {
      const info = await api.serverInfo();
      set({ serverInfo: info });
      const refreshed = await tryRefresh();
      if (refreshed) {
        const me = await api.me();
        get().setSession(me, refreshed.accessToken);
      }
    } catch {
      // Desktop first-boot or unreachable default server; user will configure URL in LoginView.
    } finally {
      set({ booting: false });
    }
  },

  setSession: (user, accessToken) => {
    setAccessToken(accessToken);
    set({ user, displayNamePref: get().displayNamePref || user.displayName, notice: null });
    sigClient?.disconnect();
    sigClient = new SignalingClient(
      () => getAccessToken(),
      (ev) => handleWsEvent(ev, get, set),
      (connected) => set({ wsConnected: connected }),
    );
    sigClient.connect();
  },

  logout: async () => {
    sfu?.stopMicTest();
    await sfu?.leave();
    await stopDesktopMesh();
    sigClient?.disconnect();
    sigClient = null;
    try {
      await api.logout();
    } catch {
      // ignore
    }
    setAccessToken('');
    saveDesktopRefreshToken('');
    set({ user: null, joinedVoiceId: null, activeChannelId: null, wsConnected: false, rtcConnected: false, activeMeshTicket: null, micTestActive: false });
  },

  addServerInstance: (name, url) => {
    const { list, instance } = addInstanceToList(get().savedInstances, name, url);
    set({ savedInstances: list });
    return instance;
  },

  removeServerInstance: (id) => {
    const next = removeInstanceFromList(get().savedInstances, id);
    const activeId = get().activeInstanceId === id ? (next[0]?.id || '') : get().activeInstanceId;
    if (activeId) setActiveInstanceId(activeId);
    set({ savedInstances: next, activeInstanceId: activeId });
  },

  switchServerInstance: async (id) => {
    const target = get().savedInstances.find((i) => i.id === id);
    if (!target) return;
    const normTarget = normalizeServerUrl(target.url);
    setActiveInstanceId(target.id);
    set({ activeInstanceId: target.id });

    if (!get().isDesktop) {
      const normOrigin = normalizeServerUrl(window.location.origin);
      if (normTarget && normTarget !== normOrigin) {
        window.location.href = normTarget;
        return;
      }
      set({ notice: `当前已在实例：${target.name}` });
      return;
    }

    // Desktop runtime: switch serverBaseUrl and re-authenticate
    const curBase = normalizeServerUrl(getServerBaseUrl());
    if (normTarget === curBase && get().wsConnected) {
      set({ notice: `当前已在实例：${target.name}` });
      return;
    }
    setServerBaseUrl(normTarget);
    await get().logout();
    set({ serverInfo: null, messages: {}, channels: [], voiceStates: {}, onlineUsers: [] });
    try {
      const info = await api.serverInfo();
      set({ serverInfo: info, notice: `已切换至实例：${info.name || target.name}，请登录。` });
    } catch (e) {
      set({ notice: `无法连接 ${normTarget}：${e instanceof Error ? e.message : '网络错误'}` });
    }
  },

  setDisplayNamePref: (name) => {
    const trimmed = name.trim();
    set({ displayNamePref: trimmed });
    saveAudioPrefs({ ...loadAudioPrefs(), displayNamePref: trimmed });
  },

  selectChannel: async (channelId) => {
    set({ activeChannelId: channelId });
    try {
      const res = await api.listMessages(channelId);
      set((s) => ({ messages: { ...s.messages, [channelId]: res.messages } }));
    } catch {
      // ignore
    }
  },

  createChannel: async (payload) => {
    const ch = await api.createChannel(payload);
    set((s) => {
      const list = s.channels.some((c) => c.id === ch.id) ? s.channels : [...s.channels, ch];
      return { channels: [...list].sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name)) };
    });
    return ch;
  },

  updateChannel: async (channelId, payload) => {
    const ch = await api.updateChannel(channelId, payload);
    set((s) => ({
      channels: s.channels
        .map((c) => (c.id === ch.id ? ch : c))
        .sort((a, b) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name)),
    }));
    if (get().joinedVoiceId === ch.id) {
      recomputeAndApplyAudioTier(get, set, true);
    }
    return ch;
  },

  deleteChannel: async (channelId) => {
    await api.deleteChannel(channelId);
    const wasJoined = get().joinedVoiceId === channelId;
    if (wasJoined) {
      void sfu?.leave();
      void stopDesktopMesh();
    }
    set((s) => ({
      channels: s.channels.filter((c) => c.id !== channelId),
      activeChannelId: s.activeChannelId === channelId ? (s.channels.find((c) => c.id !== channelId)?.id ?? null) : s.activeChannelId,
      ...(wasJoined ? { joinedVoiceId: null, rtcConnected: false, activeMeshTicket: null } : {}),
    }));
  },

  muteMember: async (channelId, userId, serverMuted) => {
    await api.muteMember(channelId, userId, serverMuted);
    set((s) => ({
      voiceStates: {
        ...s.voiceStates,
        [channelId]: (s.voiceStates[channelId] || []).map((m) =>
          m.userId === userId ? { ...m, serverMuted } : m,
        ),
      },
    }));
  },

  kickMember: async (channelId, userId) => {
    await api.kickMember(channelId, userId);
    set((s) => ({
      voiceStates: {
        ...s.voiceStates,
        [channelId]: (s.voiceStates[channelId] || []).filter((m) => m.userId !== userId),
      },
    }));
  },

  moveMember: async (channelId, targetChannelId, userId) => {
    await api.moveMember(channelId, targetChannelId, userId);
  },

  adminUpdateUser: async (userId, payload) => {
    const updated = await api.adminUpdateUser(userId, payload);
    set((s) => {
      const nextOnline = payload.banned
        ? s.onlineUsers.filter((u) => u.id !== userId)
        : s.onlineUsers.some((u) => u.id === userId)
          ? s.onlineUsers.map((u) => (u.id === userId ? updated : u))
          : s.onlineUsers;
      const nextVoice: typeof s.voiceStates = {};
      for (const [chId, list] of Object.entries(s.voiceStates)) {
        nextVoice[chId] = payload.banned
          ? list.filter((m) => m.userId !== userId)
          : list.map((m) =>
              m.userId === userId ? { ...m, displayName: updated.displayName } : m,
            );
      }
      return { onlineUsers: nextOnline, voiceStates: nextVoice };
    });
  },

  refreshDevices: async () => {
    const t = ensureSfu(get, set);
    const list = await t.listAudioDevices();
    set({ audioInputs: list.inputs, audioOutputs: list.outputs });
  },

  setInputDevice: async (id) => {
    set({ inputDeviceId: id });
    saveAudioPrefs({ ...loadAudioPrefs(), inputDeviceId: id });
    await ensureSfu(get, set).setInputDevice(id);
  },

  setOutputDevice: async (id) => {
    set({ outputDeviceId: id });
    saveAudioPrefs({ ...loadAudioPrefs(), outputDeviceId: id });
    await ensureSfu(get, set).setOutputDevice(id);
  },

  setInputVolume: (pct) => {
    const clamped = Math.max(0, Math.min(150, Math.round(pct)));
    set({ inputVolume: clamped });
    saveAudioPrefs({ ...loadAudioPrefs(), inputVolume: clamped });
    ensureSfu(get, set).setInputVolume(clamped);
  },

  setOutputVolume: (pct) => {
    const clamped = Math.max(0, Math.min(100, Math.round(pct)));
    set({ outputVolume: clamped });
    saveAudioPrefs({ ...loadAudioPrefs(), outputVolume: clamped });
    ensureSfu(get, set).setOutputVolume(clamped);
  },

  toggleMicTest: async () => {
    const t = ensureSfu(get, set);
    if (get().micTestActive) {
      await t.stopMicTest();
      set({ micTestActive: false, micLevel: 0 });
    } else {
      const activeCh = get().channels.find((c) => c.id === get().activeChannelId);
      const eff = resolveEffectiveAudioTier(normalizeAudioTier(activeCh?.audioProfile), get().sendBitratePref, null);
      t.setAudioProfile(eff);
      await t.setAudioProcessing({
        noiseMode: get().noiseMode,
        highPassHz: get().highPassHz,
        gateEnabled: get().gateEnabled,
        gateThresholdDb: get().gateThresholdDb,
        echoCancellation: get().echoCancellation,
        autoGainControl: get().autoGainControl,
      });
      await t.startMicTest(true);
      set({ micTestActive: true });
      void get().refreshDevices();
    }
  },

  unlockAudioPlayback: async () => {
    await ensureSfu(get, set).startAudioPlayback();
  },

  joinVoice: async (channelId, password) => {
    if (get().joinedVoiceId === channelId) {
      return { ok: true };
    }
    try {
      if (get().micTestActive) {
        sfu?.stopMicTest();
        set({ micTestActive: false, micLevel: 0 });
      }
      const ch = get().channels.find((c) => c.id === channelId);
      const res = await api.joinChannel(channelId, get().privacyRelayOnly, password);
      highRttStreak = 0;
      goodRttStreak = 0;
      const effectiveTier = resolveEffectiveAudioTier(
        normalizeAudioTier(ch?.audioProfile),
        get().sendBitratePref,
        null,
      );
      set({
        joinedVoiceId: channelId,
        activeChannelId: channelId,
        activeTransport: res.initialTransport || 'sfu',
        activeMeshTicket: res.meshTicket ?? null,
        adaptiveTierCap: null,
        effectiveAudioTier: effectiveTier,
        pttHeld: false,
        notice: null,
      });
      playCue('join', get().cuesEnabled);

      const transport = ensureSfu(get, set);
      transport.setAudioProfile(effectiveTier);
      sigClient?.send('voice.update_state', {
        channelId,
        muted: get().muted,
        deafened: get().deafened,
        audioTier: effectiveTier,
        audioBitrateKbps: AUDIO_TIERS[effectiveTier].bitrateKbps,
      });
      await transport.setAudioProcessing({
        noiseMode: get().noiseMode,
        highPassHz: get().highPassHz,
        gateEnabled: get().gateEnabled,
        gateThresholdDb: get().gateThresholdDb,
        echoCancellation: get().echoCancellation,
        autoGainControl: get().autoGainControl,
        inputVolume: get().inputVolume,
      });
      transport.setOutputVolume(get().outputVolume);
      await transport.setDeafened(get().deafened);
      await transport.setMuted(get().muted || get().pttMode);

      try {
        await transport.join({
          channelId,
          rtc: res.rtc,
          privacyRelayOnly: get().privacyRelayOnly,
        });
        void get().refreshDevices();
      } catch (rtcErr) {
        const msg = rtcErr instanceof Error ? rtcErr.message : 'SFU 媒体服务暂未就绪';
        set({ notice: `已进入房间信令（语音媒体连接失败：${msg}）` });
      }

      if (res.initialTransport !== 'sfu' && get().isDesktop && res.meshTicket) {
        void startDesktopMesh(res.meshTicket).catch(() => {
          // Optional EasyTier sidecar not present beside exe; SFU voice continues unaffected.
        });
      }
      // Also fetch latest messages for companion chat
      void api.listMessages(channelId).then((mRes) => {
        set((s) => ({ messages: { ...s.messages, [channelId]: mRes.messages } }));
      }).catch(() => undefined);

      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : '加入频道失败';
      const isPwdErr =
        err instanceof ApiError &&
        (err.status === 403 || /PASSWORD|FORBIDDEN/i.test(err.code) || /密码|password/i.test(msg));
      if (!isPwdErr) {
        set({ notice: msg });
      }
      return { ok: false, needsPassword: isPwdErr, error: msg };
    }
  },

  leaveVoice: async () => {
    const chId = get().joinedVoiceId;
    if (!chId) return;
    highRttStreak = 0;
    goodRttStreak = 0;
    set({ joinedVoiceId: null, rtcConnected: false, activeMeshTicket: null, adaptiveTierCap: null, speakingUserIds: [], rttMs: null, pttHeld: false });
    playCue('leave', get().cuesEnabled);
    await sfu?.leave();
    await stopDesktopMesh();
    try {
      await api.leaveChannel(chId);
    } catch {
      // ignore
    }
  },

  toggleMute: () => {
    const chId = get().joinedVoiceId;
    const myId = get().user?.id;
    const isServerMuted = chId && myId
      ? Boolean((get().voiceStates[chId] || []).find((m) => m.userId === myId)?.serverMuted)
      : false;
    const next = !get().muted;
    if (!next && isServerMuted) {
      set({ notice: '你当前被管理员服务端禁言，无法自行解除静音。' });
      return;
    }
    set({ muted: next });
    playCue(next ? 'mute' : 'unmute', get().cuesEnabled);
    void sfu?.setMuted(next || (get().pttMode && !get().pttHeld));
    if (chId) {
      const eff = get().effectiveAudioTier;
      sigClient?.send('voice.update_state', {
        channelId: chId,
        muted: next,
        deafened: get().deafened,
        audioTier: eff,
        audioBitrateKbps: AUDIO_TIERS[eff].bitrateKbps,
      });
    }
  },

  toggleDeafen: () => {
    const next = !get().deafened;
    set({ deafened: next });
    playCue(next ? 'deafen' : 'unmute', get().cuesEnabled);
    void sfu?.setDeafened(next);
    const chId = get().joinedVoiceId;
    if (chId) {
      const eff = get().effectiveAudioTier;
      sigClient?.send('voice.update_state', {
        channelId: chId,
        muted: get().muted,
        deafened: next,
        audioTier: eff,
        audioBitrateKbps: AUDIO_TIERS[eff].bitrateKbps,
      });
    }
  },

  setPttMode: (enabled) => {
    set({ pttMode: enabled, pttHeld: false });
    saveAudioPrefs({ ...loadAudioPrefs(), pttMode: enabled });
    if (get().joinedVoiceId) {
      void sfu?.setMuted(enabled ? true : get().muted);
    }
  },

  setPttKey: (key) => {
    set({ pttKey: key });
    saveAudioPrefs({ ...loadAudioPrefs(), pttKey: key });
  },

  setPttHeld: (held) => {
    if (!get().pttMode || get().pttHeld === held) return;
    set({ pttHeld: held });
    if (get().joinedVoiceId && !get().muted) {
      void sfu?.setMuted(!held);
    }
  },

  setCuesEnabled: (enabled) => {
    set({ cuesEnabled: enabled });
    saveAudioPrefs({ ...loadAudioPrefs(), cuesEnabled: enabled });
  },

  setPrivacyRelayOnly: (v) => {
    set({ privacyRelayOnly: v });
    saveAudioPrefs({ ...loadAudioPrefs(), privacyRelayOnly: v });
    const chId = get().joinedVoiceId;
    if (chId) {
      sigClient?.send('voice.request_transport', {
        channelId: chId,
        preferredMode: v ? 'server' : 'auto',
        privacyRelayOnly: v,
      });
    }
  },

  setNoiseMode: (noiseMode) => {
    const prevLast = get().lastActiveNoiseMode;
    const nextLast = noiseMode === 'off' ? prevLast : noiseMode;
    set({ noiseMode, lastActiveNoiseMode: nextLast });
    saveAudioPrefs({ ...loadAudioPrefs(), noiseMode, lastActiveNoiseMode: nextLast });
    void ensureSfu(get, set).setAudioProcessing({ noiseMode });
  },

  toggleNoiseSuppression: () => {
    const cur = get().noiseMode;
    if (cur === 'off') {
      get().setNoiseMode(get().lastActiveNoiseMode || (get().isDesktop ? 'deepfilternet' : 'rnnoise'));
    } else {
      get().setNoiseMode('off');
    }
  },

  setHighPassHz: (highPassHz) => {
    set({ highPassHz });
    saveAudioPrefs({ ...loadAudioPrefs(), highPassHz });
    void ensureSfu(get, set).setAudioProcessing({ highPassHz });
  },

  setGateEnabled: (gateEnabled) => {
    set({ gateEnabled });
    saveAudioPrefs({ ...loadAudioPrefs(), gateEnabled });
    void ensureSfu(get, set).setAudioProcessing({ gateEnabled });
  },

  setGateThresholdDb: (gateThresholdDb) => {
    set({ gateThresholdDb });
    saveAudioPrefs({ ...loadAudioPrefs(), gateThresholdDb });
    void ensureSfu(get, set).setAudioProcessing({ gateThresholdDb });
  },

  setAudioOpt: (key, val) => {
    set({ [key]: val } as Partial<AppState>);
    saveAudioPrefs({ ...loadAudioPrefs(), [key]: val });
    void ensureSfu(get, set).setAudioProcessing({
      echoCancellation: get().echoCancellation,
      autoGainControl: get().autoGainControl,
    });
  },

  setSendBitratePref: (sendBitratePref) => {
    set({ sendBitratePref, adaptiveTierCap: null });
    highRttStreak = 0;
    goodRttStreak = 0;
    saveAudioPrefs({ ...loadAudioPrefs(), sendBitratePref });
    recomputeAndApplyAudioTier(get, set, true);
  },

  setAdaptiveBitrate: (adaptiveBitrate) => {
    set({ adaptiveBitrate, ...(adaptiveBitrate ? {} : { adaptiveTierCap: null }) });
    highRttStreak = 0;
    goodRttStreak = 0;
    saveAudioPrefs({ ...loadAudioPrefs(), adaptiveBitrate });
    recomputeAndApplyAudioTier(get, set, true);
  },

  setPeerGain: (userId, pct) => {
    set((s) => ({ peerGains: { ...s.peerGains, [userId]: pct } }));
    sfu?.setPeerVolume(userId, pct / 100);
  },

  sendMessage: async (content, attachmentIds) => {
    const chId = get().activeChannelId;
    const trimmed = content.trim();
    if (!chId || (!trimmed && (!attachmentIds || attachmentIds.length === 0))) return;
    await api.sendMessage(chId, trimmed, attachmentIds);
  },

  pinMessage: async (channelId, messageId, pinned) => {
    const updated = await api.pinMessage(channelId, messageId, pinned);
    set((s) => ({
      messages: {
        ...s.messages,
        [channelId]: (s.messages[channelId] || []).map((m) => (m.id === messageId ? { ...m, ...updated } : m)),
      },
    }));
  },

  clearNotice: () => set({ notice: null }),
}));
