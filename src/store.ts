import { create } from 'zustand';
import { api, getAccessToken, setAccessToken, tryRefresh } from './lib/api';
import { isDesktopRuntime, startDesktopMesh, stopDesktopMesh } from './lib/desktopBridge';
import type {
  ActiveTransport,
  Channel,
  Message,
  MeshTicket,
  RtcCredentials,
  ServerInfo,
  User,
  VoiceMemberState,
  WsEnvelope,
} from './lib/protocol';
import { SfuTransport } from './lib/sfu';
import { SignalingClient } from './lib/ws';

interface AppState {
  booting: boolean;
  isDesktop: boolean;
  serverInfo: ServerInfo | null;
  user: User | null;
  wsConnected: boolean;
  rtcConnected: boolean;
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
  privacyRelayOnly: boolean;
  echoCancellation: boolean;
  autoGainControl: boolean;
  noiseSuppression: boolean;
  messages: Record<string, Message[]>;
  peerGains: Record<string, number>;
  notice: string | null;

  boot: () => Promise<void>;
  setSession: (user: User, accessToken: string) => void;
  logout: () => Promise<void>;
  selectChannel: (channelId: string) => Promise<void>;
  joinVoice: (channelId: string) => Promise<void>;
  leaveVoice: () => Promise<void>;
  toggleMute: () => void;
  toggleDeafen: () => void;
  setPrivacyRelayOnly: (v: boolean) => void;
  setAudioOpt: (key: 'echoCancellation' | 'autoGainControl' | 'noiseSuppression', val: boolean) => void;
  setPeerGain: (userId: string, pct: number) => void;
  sendMessage: (content: string) => Promise<void>;
  clearNotice: () => void;
}

let sigClient: SignalingClient | null = null;
let sfu: SfuTransport | null = null;

function ensureSfu(set: (p: Partial<AppState>) => void): SfuTransport {
  if (!sfu) {
    sfu = new SfuTransport({
      onSpeakersChanged: (speakerIds) => set({ speakingUserIds: speakerIds }),
      onConnectionState: (connected) => set({ rtcConnected: connected }),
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
      set({
        serverInfo: (p.serverInfo as ServerInfo) ?? get().serverInfo,
        user: (p.me as User) ?? get().user,
        channels,
        onlineUsers: (p.onlineUsers as User[]) || [],
        voiceStates: (p.voiceStates as Record<string, VoiceMemberState[]>) || {},
        activeChannelId: active,
      });
      if (active) {
        void get().selectChannel(active);
      }
      break;
    }
    case 'presence.updated': {
      const uid = p.userId as string;
      const status = p.status as string;
      set((s) => {
        if (status === 'online' && p.user) {
          const exists = s.onlineUsers.some((u) => u.id === uid);
          return { onlineUsers: exists ? s.onlineUsers : [...s.onlineUsers, p.user as User] };
        }
        return { onlineUsers: s.onlineUsers.filter((u) => u.id !== uid) };
      });
      break;
    }
    case 'channel.created': {
      const ch = p.channel as Channel;
      set((s) => ({ channels: [...s.channels, ch] }));
      break;
    }
    case 'channel.updated': {
      const ch = p.channel as Channel;
      set((s) => ({ channels: s.channels.map((c) => (c.id === ch.id ? ch : c)) }));
      break;
    }
    case 'channel.deleted': {
      const id = p.channelId as string;
      set((s) => ({ channels: s.channels.filter((c) => c.id !== id) }));
      break;
    }
    case 'voice.member_joined': {
      const chId = p.channelId as string;
      const member = p.member as VoiceMemberState;
      set((s) => {
        const list = (s.voiceStates[chId] || []).filter((m) => m.userId !== member.userId);
        return { voiceStates: { ...s.voiceStates, [chId]: [...list, member] } };
      });
      break;
    }
    case 'voice.member_left': {
      const chId = p.channelId as string;
      const uid = p.userId as string;
      set((s) => ({
        voiceStates: { ...s.voiceStates, [chId]: (s.voiceStates[chId] || []).filter((m) => m.userId !== uid) },
      }));
      break;
    }
    case 'voice.state_updated': {
      const st = p as unknown as VoiceMemberState & { channelId?: string };
      if (!st.userId) break;
      set((s) => {
        const next = { ...s.voiceStates };
        for (const chId of Object.keys(next)) {
          next[chId] = next[chId].map((m) => (m.userId === st.userId ? { ...m, ...st } : m));
        }
        return { voiceStates: next };
      });
      break;
    }
    case 'message.created': {
      const msg = p.message as Message;
      set((s) => ({
        messages: { ...s.messages, [msg.channelId]: [...(s.messages[msg.channelId] || []), msg] },
      }));
      break;
    }
    case 'transport.switch': {
      const target = p.targetTransport as ActiveTransport;
      const rtc = p.rtc as RtcCredentials | undefined;
      const chId = p.channelId as string;
      set({ activeTransport: target, notice: `传输路径已无感切换至 ${target === 'sfu' ? 'Server SFU' : target}` });
      if (target === 'sfu' && rtc) {
        const t = ensureSfu(set);
        void t.join({ channelId: chId, rtc, privacyRelayOnly: get().privacyRelayOnly }).then(() => stopDesktopMesh());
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
      set({ joinedVoiceId: null, rtcConnected: false, activeMeshTicket: null, notice: '你已被管理员移出当前语音频道。' });
      break;
    }
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  booting: true,
  isDesktop: isDesktopRuntime(),
  serverInfo: null,
  user: null,
  wsConnected: false,
  rtcConnected: false,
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
  privacyRelayOnly: !isDesktopRuntime(),
  echoCancellation: true,
  autoGainControl: true,
  noiseSuppression: true,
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
    } finally {
      set({ booting: false });
    }
  },

  setSession: (user, accessToken) => {
    setAccessToken(accessToken);
    set({ user, notice: null });
    sigClient?.disconnect();
    sigClient = new SignalingClient(
      () => getAccessToken(),
      (ev) => handleWsEvent(ev, get, set),
      (connected) => set({ wsConnected: connected }),
    );
    sigClient.connect();
  },

  logout: async () => {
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
    set({ user: null, joinedVoiceId: null, activeChannelId: null, wsConnected: false, rtcConnected: false, activeMeshTicket: null });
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

  joinVoice: async (channelId) => {
    try {
      const res = await api.joinChannel(channelId, get().privacyRelayOnly);
      set({
        joinedVoiceId: channelId,
        activeChannelId: channelId,
        activeTransport: res.initialTransport,
        activeMeshTicket: res.meshTicket ?? null,
        notice: null,
      });

      const transport = ensureSfu(set);
      transport.setAudioProcessing({
        echoCancellation: get().echoCancellation,
        autoGainControl: get().autoGainControl,
        noiseSuppression: get().noiseSuppression,
      });

      if (res.initialTransport !== 'sfu' && get().isDesktop && res.meshTicket) {
        await startDesktopMesh(res.meshTicket);
      } else {
        try {
          await transport.join({
            channelId,
            rtc: res.rtc,
            privacyRelayOnly: get().privacyRelayOnly,
          });
        } catch (rtcErr) {
          const msg = rtcErr instanceof Error ? rtcErr.message : 'SFU 媒体服务暂未就绪';
          set({ notice: `已进入房间信令（语音媒体连接失败：${msg}）` });
        }
      }
    } catch (err) {
      set({ notice: err instanceof Error ? err.message : '加入频道失败' });
    }
  },

  leaveVoice: async () => {
    const chId = get().joinedVoiceId;
    if (!chId) return;
    set({ joinedVoiceId: null, rtcConnected: false, activeMeshTicket: null, speakingUserIds: [] });
    await sfu?.leave();
    await stopDesktopMesh();
    try {
      await api.leaveChannel(chId);
    } catch {
      // ignore
    }
  },

  toggleMute: () => {
    const next = !get().muted;
    set({ muted: next });
    void sfu?.setMuted(next);
    const chId = get().joinedVoiceId;
    if (chId) {
      sigClient?.send('voice.update_state', { channelId: chId, muted: next, deafened: get().deafened });
    }
  },

  toggleDeafen: () => {
    const next = !get().deafened;
    const nextMute = next ? true : get().muted;
    set({ deafened: next, muted: nextMute });
    void sfu?.setDeafened(next);
    const chId = get().joinedVoiceId;
    if (chId) {
      sigClient?.send('voice.update_state', { channelId: chId, muted: nextMute, deafened: next });
    }
  },

  setPrivacyRelayOnly: (v) => set({ privacyRelayOnly: v }),
  setAudioOpt: (key, val) => {
    set({ [key]: val } as Partial<AppState>);
    sfu?.setAudioProcessing({
      echoCancellation: get().echoCancellation,
      autoGainControl: get().autoGainControl,
      noiseSuppression: get().noiseSuppression,
    });
  },
  setPeerGain: (userId, pct) => {
    set((s) => ({ peerGains: { ...s.peerGains, [userId]: pct } }));
    sfu?.setPeerVolume(userId, pct / 100);
  },

  sendMessage: async (content) => {
    const chId = get().activeChannelId;
    const trimmed = content.trim();
    if (!chId || !trimmed) return;
    await api.sendMessage(chId, trimmed);
  },

  clearNotice: () => set({ notice: null }),
}));
