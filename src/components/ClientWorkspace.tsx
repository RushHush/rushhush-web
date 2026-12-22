import { useEffect, useRef, useState, type ChangeEvent, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import { api, resolveAttachmentUrl } from '../lib/api';
import { normalizeAudioTier } from '../lib/audioQuality';
import {
  exportDesktopGameLanToml,
  getDesktopAudioDspStatus,
  getDesktopMeshStatus,
  getNativeAudioMetrics,
  startDesktopGameLan,
  startNativeAudioTest,
  stopDesktopMesh,
  stopNativeAudioTest,
  updateNativeAudioTest,
  type DesktopAudioDspStatus,
  type DesktopSidecarStatus,
  type NativeAudioMetrics,
} from '../lib/desktopBridge';
import type { Attachment, Channel, MeshTicket } from '../lib/protocol';
import { SafeMarkdown } from '../lib/safeMarkdown';
import { useAppStore } from '../store';
import { ChannelModal } from './ChannelModal';
import { ChannelPasswordModal } from './ChannelPasswordModal';
import { ChannelSettingsOverlay } from './ChannelSettingsOverlay';
import { InstanceModal } from './InstanceModal';
import { MemberContextMenu, type MemberContextTarget } from './MemberContextMenu';
import { UserSettingsModal } from './UserSettingsModal';
import { VoiceDock } from './VoiceDock';

type ViewTab = 'voice' | 'topo' | 'gamelan';

function isImageAttachment(att: Attachment): boolean {
  if (typeof att.isImage === 'boolean') return att.isImage;
  return /^image\/(png|jpe?g|gif|webp)$/i.test(att.contentType || '');
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function extFromImageMime(mime: string): string {
  const m = mime.toLowerCase();
  if (m === 'image/jpeg') return 'jpg';
  if (m === 'image/gif') return 'gif';
  if (m === 'image/webp') return 'webp';
  return 'png';
}

export function ClientWorkspace() {
  const {
    isDesktop,
    serverInfo,
    savedInstances,
    activeInstanceId,
    user,
    wsConnected,
    channels,
    onlineUsers,
    voiceStates,
    speakingUserIds,
    audioPlaybackBlocked,
    activeChannelId,
    joinedVoiceId,
    activeMeshTicket,
    pttMode,
    pttKey,
    micLevel,
    audioInputs,
    audioOutputs,
    inputDeviceId,
    outputDeviceId,
    privacyRelayOnly,
    noiseMode,
    highPassHz,
    gateEnabled,
    gateThresholdDb,
    echoCancellation,
    autoGainControl,
    effectiveAudioTier,
    messages,
    peerGains,
    notice,
    addServerInstance,
    switchServerInstance,
    selectChannel,
    createChannel,
    updateChannel,
    deleteChannel,
    muteMember,
    kickMember,
    moveMember,
    adminUpdateUser,
    joinVoice,
    setPttHeld,
    setInputDevice,
    setOutputDevice,
    unlockAudioPlayback,
    setPrivacyRelayOnly,
    toggleNoiseSuppression,
    setAudioOpt,
    setPeerGain,
    sendMessage,
    pinMessage,
    clearNotice,
  } = useAppStore();

  const inspectorRef = useRef<HTMLElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const chatInputRef = useRef<HTMLInputElement | null>(null);
  const dragCounterRef = useRef(0);

  useEffect(() => {
    if (!pttMode) return;
    const onDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === pttKey) {
        e.preventDefault();
        setPttHeld(true);
      }
    };
    const onUp = (e: KeyboardEvent) => {
      if (e.code === pttKey) setPttHeld(false);
    };
    window.addEventListener('keydown', onDown);
    window.addEventListener('keyup', onUp);
    return () => {
      window.removeEventListener('keydown', onDown);
      window.removeEventListener('keyup', onUp);
    };
  }, [pttMode, pttKey, setPttHeld]);

  const [draft, setDraft] = useState('');
  const [pendingAttachments, setPendingAttachments] = useState<Attachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{
    fileName: string;
    pct: number;
    current: number;
    total: number;
  } | null>(null);
  const [uploadError, setUploadError] = useState('');
  const [failedUploads, setFailedUploads] = useState<File[]>([]);
  const [isDraggingFiles, setIsDraggingFiles] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; name: string } | null>(null);
  const [showAllPinned, setShowAllPinned] = useState(false);

  const [viewTab, setViewTab] = useState<ViewTab>('voice');

  const [createChannelModal, setCreateChannelModal] = useState<{ open: boolean; kind: 'voice' | 'text' }>({
    open: false,
    kind: 'voice',
  });
  const [editingChannelId, setEditingChannelId] = useState<string | null>(null);
  const [deleteConfirmChannel, setDeleteConfirmChannel] = useState<Channel | null>(null);
  const [deletingChannel, setDeletingChannel] = useState(false);
  const [deleteChannelError, setDeleteChannelError] = useState('');
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; channel: Channel } | null>(null);
  const [memberCtx, setMemberCtx] = useState<MemberContextTarget | null>(null);
  const [passwordModal, setPasswordModal] = useState<{ channel: Channel | null; error: string }>({ channel: null, error: '' });
  const [instanceModalOpen, setInstanceModalOpen] = useState(false);
  const [settingsModalOpen, setSettingsModalOpen] = useState(false);

  const activeChannel = channels.find((c) => c.id === activeChannelId);
  const editingChannel = editingChannelId ? channels.find((c) => c.id === editingChannelId) ?? null : null;
  const sortCh = (a: Channel, b: Channel) => (a.position || 0) - (b.position || 0) || a.name.localeCompare(b.name);
  const voiceChannels = channels.filter((c) => c.kind === 'voice').sort(sortCh);
  const textChannels = channels.filter((c) => c.kind === 'text').sort(sortCh);
  const activeMembers = activeChannelId ? voiceStates[activeChannelId] || [] : [];
  const activeMessages = activeChannelId ? messages[activeChannelId] || [] : [];
  const pinnedMessages = activeMessages.filter((m) => Boolean(m.pinned));
  const isAdmin = user?.role === 'owner' || user?.role === 'admin';
  const canModerate = isAdmin || user?.role === 'moderator';

  const [gameTicket, setGameTicket] = useState<MeshTicket | null>(null);
  const [gameMsg, setGameMsg] = useState('');
  const [gameToml, setGameToml] = useState('');
  const [sidecarStatus, setSidecarStatus] = useState<DesktopSidecarStatus | null>(null);
  const [dspStatus, setDspStatus] = useState<DesktopAudioDspStatus | null>(null);
  const [nativeMetrics, setNativeMetrics] = useState<NativeAudioMetrics | null>(null);
  const [nativeTestOn, setNativeTestOn] = useState(false);

  // Close context menu on outside click / Escape
  useEffect(() => {
    if (!ctxMenu) return;
    const onClick = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setCtxMenu(null); };
    window.addEventListener('click', onClick);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('click', onClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [ctxMenu]);

  // Close delete-channel confirm modal on Escape
  useEffect(() => {
    if (!deleteConfirmChannel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !deletingChannel) {
        setDeleteConfirmChannel(null);
        setDeleteChannelError('');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [deleteConfirmChannel, deletingChannel]);

  // Auto-close channel settings overlay if channel was deleted
  useEffect(() => {
    if (editingChannelId && !channels.some((c) => c.id === editingChannelId)) {
      setEditingChannelId(null);
    }
  }, [editingChannelId, channels]);

  const nativeNoiseMode = (): 'off' | 'rnnoise' | 'deepfilternet' =>
    noiseMode === 'deepfilternet' ? 'deepfilternet' : noiseMode === 'rnnoise' ? 'rnnoise' : 'off';

  useEffect(() => {
    if (!isDesktop) return;
    void getDesktopMeshStatus().then(setSidecarStatus).catch(() => undefined);
    void getDesktopAudioDspStatus().then(setDspStatus).catch(() => undefined);
  }, [isDesktop, activeMeshTicket, viewTab]);

  useEffect(() => {
    if (!isDesktop || !nativeTestOn) return;
    const id = window.setInterval(() => {
      void getNativeAudioMetrics().then((m) => {
        if (m) setNativeMetrics(m);
      }).catch(() => undefined);
    }, 80);
    return () => window.clearInterval(id);
  }, [isDesktop, nativeTestOn]);

  useEffect(() => {
    if (!isDesktop || !nativeTestOn) return;
    void updateNativeAudioTest({
      noiseMode: nativeNoiseMode(),
      highPassHz,
      gateEnabled,
      vadThreshold: Math.max(0.05, Math.min(0.95, (gateThresholdDb + 70) / 50)),
      hangoverMs: 250,
      musicBypass: (joinedVoiceId ? effectiveAudioTier : normalizeAudioTier(activeChannel?.audioProfile)) === 'music',
      loopback: true,
    }).catch(() => undefined);
  }, [isDesktop, nativeTestOn, noiseMode, highPassHz, gateEnabled, gateThresholdDb, activeChannel?.audioProfile, effectiveAudioTier, joinedVoiceId]);

  function openMemberCtx(
    e: React.MouseEvent,
    userId: string,
    displayName: string,
    channelId?: string | null,
    serverMuted?: boolean,
  ) {
    e.preventDefault();
    e.stopPropagation();
    setCtxMenu(null);
    const matched = onlineUsers.find((u) => u.id === userId);
    setMemberCtx({
      x: e.clientX,
      y: e.clientY,
      userId,
      displayName,
      role: matched?.role,
      channelId: channelId ?? null,
      serverMuted: Boolean(serverMuted),
    });
  }

  function handleMentionUser(displayName: string) {
    setDraft((prev) => `${prev}${prev && !prev.endsWith(' ') ? ' ' : ''}@${displayName} `);
    window.setTimeout(() => chatInputRef.current?.focus(), 20);
  }

  async function handleJoinVoiceClick(ch: Channel) {
    setViewTab('voice');
    if (ch.id === joinedVoiceId) {
      return;
    }
    if (ch.hasPassword) {
      setPasswordModal({ channel: ch, error: '' });
      return;
    }
    const res = await joinVoice(ch.id);
    if (!res.ok && res.needsPassword) {
      setPasswordModal({ channel: ch, error: res.error || '该频道需要密码' });
    }
  }

  async function handlePasswordJoin(ch: Channel, password: string) {
    const res = await joinVoice(ch.id, password);
    if (res.ok) {
      setPasswordModal({ channel: null, error: '' });
    } else {
      setPasswordModal({ channel: ch, error: res.error || '密码不正确' });
    }
  }

  useEffect(() => {
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
    setFailedUploads([]);
    setUploadError('');
  }, [activeChannelId]);

  async function uploadFiles(files: File[]) {
    if (files.length === 0 || !activeChannelId || uploading) return;
    setUploadError('');
    setFailedUploads([]);
    setUploading(true);
    const uploaded: Attachment[] = [];
    const failed: File[] = [];
    let lastError = '';
    try {
      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        setUploadProgress({ fileName: file.name, pct: 0, current: i + 1, total: files.length });
        try {
          const att = await api.uploadAttachment(activeChannelId, file, (pct) => {
            setUploadProgress({ fileName: file.name, pct, current: i + 1, total: files.length });
          });
          uploaded.push(att);
        } catch (err) {
          failed.push(file);
          lastError = err instanceof Error ? err.message : '附件上传失败';
        }
      }
      if (uploaded.length > 0) {
        setPendingAttachments((prev) => [...prev, ...uploaded]);
      }
      if (failed.length > 0) {
        setFailedUploads(failed);
        setUploadError(
          failed.length === 1
            ? `${failed[0].name} 上传失败：${lastError}`
            : `${failed.length} 个文件上传失败：${lastError}`,
        );
      }
    } finally {
      setUploading(false);
      setUploadProgress(null);
    }
  }

  async function handleFileSelect(e: ChangeEvent<HTMLInputElement>) {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (fileInputRef.current) fileInputRef.current.value = '';
    await uploadFiles(files);
  }

  function handleComposerPaste(e: ClipboardEvent<HTMLInputElement>) {
    const items = e.clipboardData?.items;
    if (!items || !activeChannelId) return;
    const imageFiles: File[] = [];
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const raw = item.getAsFile();
        if (!raw) continue;
        const ext = extFromImageMime(raw.type);
        const name = raw.name && raw.name !== 'image.png' ? raw.name : `paste-${stamp}-${i + 1}.${ext}`;
        imageFiles.push(new File([raw], name, { type: raw.type || `image/${ext}` }));
      }
    }
    if (imageFiles.length > 0) {
      e.preventDefault();
      void uploadFiles(imageFiles);
    }
  }

  function hasDraggedFiles(e: DragEvent<HTMLElement>): boolean {
    return Array.from(e.dataTransfer?.types || []).includes('Files');
  }

  function handleChatDragEnter(e: DragEvent<HTMLElement>) {
    if (!activeChannelId || !hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current += 1;
    setIsDraggingFiles(true);
  }

  function handleChatDragOver(e: DragEvent<HTMLElement>) {
    if (!activeChannelId || !hasDraggedFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  }

  function handleChatDragLeave(e: DragEvent<HTMLElement>) {
    if (!hasDraggedFiles(e)) return;
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFiles(false);
    }
  }

  function handleChatDrop(e: DragEvent<HTMLElement>) {
    if (!activeChannelId || !hasDraggedFiles(e)) return;
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFiles(false);
    const files = Array.from(e.dataTransfer.files || []);
    if (files.length > 0) {
      void uploadFiles(files);
    }
  }

  async function onSend(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim() && pendingAttachments.length === 0) return;
    const ids = pendingAttachments.map((a) => a.id);
    await sendMessage(draft, ids);
    setDraft('');
    setPendingAttachments([]);
    setFailedUploads([]);
    setUploadError('');
    window.setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 60);
  }

  async function joinGameLan() {
    if (!activeChannelId) return;
    setGameMsg('');
    try {
      const t = await api.joinGameLan(activeChannelId, privacyRelayOnly);
      setGameTicket(t);
      setGameMsg(`已获取隔离联机票据：${t.networkName} (${t.virtualIpv4})`);
    } catch (err) {
      setGameMsg(err instanceof Error ? err.message : '获取联机票据失败');
    }
  }

  function findMemberChannelName(uid: string): string | null {
    for (const ch of voiceChannels) {
      if ((voiceStates[ch.id] || []).some((m) => m.userId === uid)) {
        return ch.name;
      }
    }
    return null;
  }

  return (
    <div className="app-shell">
      <nav className="rail">
        {savedInstances.map((inst) => {
          const active = inst.id === activeInstanceId;
          const label = (active ? serverInfo?.name : inst.name) || inst.name || 'RH';
          return (
            <div key={inst.id} className={`rail-slot ${active ? 'active' : ''}`}>
              <button
                type="button"
                className={`rail-icon ${active ? '' : 'muted'}`}
                title={`${label}\n${inst.url}`}
                onClick={() => void switchServerInstance(inst.id)}
              >
                {label.slice(0, 2).toUpperCase()}
                {active && joinedVoiceId && <span className="rail-dot" />}
              </button>
            </div>
          );
        })}

        <div className="rail-divider" />

        <div className="rail-slot">
          <button
            type="button"
            className="rail-icon muted rail-add"
            title="添加服务器实例"
            onClick={() => setInstanceModalOpen(true)}
          >
            +
          </button>
        </div>
      </nav>

      <aside className="sidebar">
        <div className="side-head">
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {serverInfo?.name || 'RushHush'}
            </div>
            <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
              {wsConnected ? '信令已连接' : '重连中...'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
            <span className={`pill ${isDesktop ? 'pill-p2p' : 'pill-sfu'}`}>{isDesktop ? 'DESKTOP' : 'WEB'}</span>
            <button
              type="button"
              className="side-gear-btn"
              title="用户设置"
              aria-label="用户设置"
              onClick={() => setSettingsModalOpen(true)}
            >
              ⚙
            </button>
          </div>
        </div>

        <div className="ch-list">
          <div className="cat-head">
            <span className="cat-label">语音频道</span>
            {isAdmin && (
              <button
                type="button"
                className="cat-add-btn"
                title="创建语音频道"
                onClick={() => setCreateChannelModal({ open: true, kind: 'voice' })}
              >
                +
              </button>
            )}
          </div>
          {voiceChannels.map((ch) => {
            const members = voiceStates[ch.id] || [];
            const active = ch.id === activeChannelId;
            return (
              <div key={ch.id}>
                <div
                  className="ch-row"
                  onContextMenu={(e) => {
                    if (!isAdmin) return;
                    e.preventDefault();
                    setCtxMenu({ x: e.clientX, y: e.clientY, channel: ch });
                  }}
                >
                  <button
                    type="button"
                    className={`ch-btn ${active ? 'active' : ''}`}
                    title={ch.id === joinedVoiceId ? '单击查看文字信息（当前已在该语音频道）' : '单击查看文字信息 · 双击加入语音频道'}
                    onClick={() => {
                      setViewTab('voice');
                      void selectChannel(ch.id);
                    }}
                    onDoubleClick={() => void handleJoinVoiceClick(ch)}
                  >
                    <span className="ch-name-wrap">
                      {ch.hasPassword && <span className="ch-lock" title="需要密码">🔒</span>}
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{ch.name}</span>
                    </span>
                    <span className="mono" style={{ fontSize: 10, color: ch.transportMode === 'p2p' ? 'var(--status-p2p)' : 'var(--text-muted)', flexShrink: 0 }}>
                      {ch.transportMode === 'p2p' ? 'P2P' : `${members.length}${ch.userLimit > 0 ? `/${ch.userLimit}` : ''}`}
                    </span>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      className="ch-edit-btn"
                      title="频道设置"
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditingChannelId(ch.id);
                      }}
                    >
                      ⚙
                    </button>
                  )}
                </div>
                {members.map((m) => {
                  const speaking = speakingUserIds.includes(m.userId);
                  const isMuted = m.serverMuted || m.muted;
                  return (
                    <div
                      className={`member-mini ${speaking ? 'speaking' : ''}`}
                      key={m.userId}
                      onContextMenu={(e) => openMemberCtx(e, m.userId, m.displayName, ch.id, m.serverMuted)}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
                        <span className={`member-av ${speaking ? 'speaking' : isMuted ? 'muted' : ''}`}>
                          {m.displayName.slice(0, 2).toUpperCase()}
                        </span>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {m.displayName}
                        </span>
                      </span>
                      <span className="member-right">
                        <span className="mono member-badge" style={{ fontSize: 10, color: isMuted ? 'var(--status-danger)' : speaking ? 'var(--brand-text)' : 'var(--text-muted)' }}>
                          {m.serverMuted ? '禁言' : m.muted ? '静音' : m.deafened ? '闭麦' : m.platform.toUpperCase()}
                        </span>
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}

          <div className="cat-head" style={{ marginTop: 8 }}>
            <span className="cat-label">文字频道</span>
            {isAdmin && (
              <button
                type="button"
                className="cat-add-btn"
                title="创建文字频道"
                onClick={() => setCreateChannelModal({ open: true, kind: 'text' })}
              >
                +
              </button>
            )}
          </div>
          {textChannels.map((ch) => (
            <div
              key={ch.id}
              className="ch-row"
              onContextMenu={(e) => {
                if (!isAdmin) return;
                e.preventDefault();
                setCtxMenu({ x: e.clientX, y: e.clientY, channel: ch });
              }}
            >
              <button
                type="button"
                className={`ch-btn ${ch.id === activeChannelId ? 'active' : ''}`}
                onClick={() => {
                  setViewTab('voice');
                  void selectChannel(ch.id);
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}># {ch.name}</span>
              </button>
              {isAdmin && (
                <button
                  type="button"
                  className="ch-edit-btn"
                  title="频道设置"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingChannelId(ch.id);
                  }}
                >
                  ⚙
                </button>
              )}
            </div>
          ))}
        </div>

        {(joinedVoiceId !== null || activeChannel?.kind !== 'text') && (
          <VoiceDock
            onOpenAudioSettings={() => {
              window.setTimeout(() => inspectorRef.current?.scrollTo({ top: 0, behavior: 'smooth' }), 30);
            }}
            onOpenUserSettings={() => setSettingsModalOpen(true)}
            onOpenGameLan={isDesktop ? () => setViewTab('gamelan') : undefined}
          />
        )}
      </aside>

      <main className="center">
        <header className="center-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <strong style={{ fontSize: 16, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {activeChannel ? (activeChannel.kind === 'text' ? `# ${activeChannel.name}` : activeChannel.name) : '请选择频道'}
            </strong>
            {activeChannel?.kind === 'voice' && (
              <>
                <span className="pill pill-p2p">{activeMembers.length}{activeChannel.userLimit > 0 ? ` / ${activeChannel.userLimit}` : ''} 人</span>
                <span style={{ fontSize: 12, color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                  {isDesktop ? '原生端 · EasyTier P2P' : '同源 Web 端 · Server SFU'}
                </span>
              </>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
            {isAdmin && activeChannel && (
              <button
                type="button"
                className="btn"
                style={{ padding: '5px 10px', fontSize: 12 }}
                onClick={() => setEditingChannelId(activeChannel.id)}
                title="编辑当前频道设置"
              >
                ⚙ 频道设置
              </button>
            )}
            {activeChannel?.kind !== 'text' && (
              <div className="seg" style={{ width: 'auto', flexShrink: 0 }}>
                <button type="button" className={viewTab === 'voice' ? 'active' : ''} onClick={() => setViewTab('voice')}>
                  语音与聊天
                </button>
                <button
                  type="button"
                  className={viewTab === 'topo' ? 'active' : ''}
                  disabled={!isDesktop}
                  onClick={() => setViewTab('topo')}
                  title={isDesktop ? '查看 EasyTier Mesh 连接拓扑' : '原生 EasyTier Mesh 拓扑仅在 Desktop 端提供'}
                  style={!isDesktop ? { opacity: 0.5, cursor: 'not-allowed' } : undefined}
                >
                  {isDesktop ? '连接拓扑' : '拓扑 (桌面)'}
                </button>
                {isDesktop && (
                  <button type="button" className={viewTab === 'gamelan' ? 'active' : ''} onClick={() => setViewTab('gamelan')}>
                    游戏联机
                  </button>
                )}
              </div>
            )}
          </div>
        </header>

        {audioPlaybackBlocked && (
          <div style={{ padding: '10px 22px 0' }}>
            <div className="notice" style={{ borderColor: 'var(--status-relay)', background: 'var(--status-relay-soft)', color: 'var(--status-relay)' }}>
              <span>浏览器阻止了自动播放音频，请点击右侧按钮启用语音声音。</span>
              <button type="button" className="btn btn-p2p" onClick={() => void unlockAudioPlayback()} style={{ padding: '4px 10px' }}>
                点击启用声音
              </button>
            </div>
          </div>
        )}
        {notice && (
          <div style={{ padding: '10px 22px 0' }}>
            <div className="notice">
              <span>{notice}</span>
              <button type="button" className="btn" onClick={clearNotice} style={{ padding: '2px 8px' }}>关闭</button>
            </div>
          </div>
        )}

        {viewTab === 'voice' && (
          <>
            {activeChannel?.kind === 'voice' && (
              <section className="stage-wrap">
                <div style={{ fontSize: 11, color: 'var(--text-muted)', fontWeight: 600 }}>实时语音成员</div>
                <div className="stage-grid">
                  {activeMembers.length === 0 ? (
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>当前房间暂无成员，双击左侧语音频道即可加入。</div>
                  ) : (
                    activeMembers.map((m) => {
                      const speaking = speakingUserIds.includes(m.userId);
                      const isMuted = m.serverMuted || m.muted;
                      return (
                        <div
                          className={`tile ${speaking ? 'speaking' : ''}`}
                          key={m.userId}
                          onContextMenu={(e) => openMemberCtx(e, m.userId, m.displayName, activeChannelId, m.serverMuted)}
                        >
                          <div className={`avatar ${speaking ? 'speaking' : isMuted ? 'muted' : ''}`}>
                            {m.displayName.slice(0, 2).toUpperCase()}
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{m.displayName}</div>
                          <div className="mono" style={{ fontSize: 10, color: isMuted ? 'var(--status-danger)' : speaking ? 'var(--status-p2p)' : 'var(--text-muted)' }}>
                            {m.platform}
                            {m.audioBitrateKbps ? ` · ${m.audioBitrateKbps}k` : ''}
                            {' · '}
                            {m.serverMuted ? '服务端禁言' : m.muted ? '已静音' : speaking ? '说话中' : `${peerGains[m.userId] ?? 100}%`}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            )}

            {pinnedMessages.length > 0 && (
              <div className="pinned-bar">
                <div className="pinned-bar-head">
                  <div className="pinned-bar-label">
                    <span className="pill pill-relay">置顶 {pinnedMessages.length}</span>
                    <span className="pinned-preview">
                      <strong>{pinnedMessages[pinnedMessages.length - 1].authorDisplayName}：</strong>
                      {pinnedMessages[pinnedMessages.length - 1].content || '（含附件）'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                    {pinnedMessages.length > 1 && (
                      <button type="button" className="btn" style={{ padding: '2px 8px', fontSize: 11 }} onClick={() => setShowAllPinned((v) => !v)}>
                        {showAllPinned ? '收起' : '查看全部'}
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn"
                      style={{ padding: '2px 8px', fontSize: 11 }}
                      onClick={() => {
                        const target = pinnedMessages[pinnedMessages.length - 1];
                        if (activeChannelId) void pinMessage(activeChannelId, target.id, false);
                      }}
                    >
                      取消置顶
                    </button>
                  </div>
                </div>
                {showAllPinned && (
                  <div className="pinned-list">
                    {pinnedMessages.map((pm) => (
                      <div key={pm.id} className="pinned-item">
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <span style={{ fontWeight: 600, fontSize: 12 }}>{pm.authorDisplayName}</span>
                          <span style={{ fontSize: 12, color: 'var(--text-secondary)', marginLeft: 8 }}>
                            {pm.content || '（附件消息）'}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="msg-action-btn"
                          onClick={() => activeChannelId && void pinMessage(activeChannelId, pm.id, false)}
                        >
                          取消置顶
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div
              className="chat-drop-zone"
              onDragEnter={handleChatDragEnter}
              onDragOver={handleChatDragOver}
              onDragLeave={handleChatDragLeave}
              onDrop={handleChatDrop}
            >
              {isDraggingFiles && (
                <div className="chat-dropzone-overlay">
                  <div className="chat-dropzone-card">
                    <strong style={{ fontSize: 15 }}>松开鼠标即可上传文件</strong>
                    <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      支持图片与常见附件（上传后可随消息发送）
                    </span>
                  </div>
                </div>
              )}

              <section className="chat-stream">
                {activeMessages.length === 0 ? (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>还没有消息，发第一条消息打个招呼吧（支持拖拽文件或 Ctrl+V 粘贴截图）。</div>
                ) : (
                  activeMessages.map((m) => (
                    <div key={m.id} className={`msg-row ${m.pinned ? 'is-pinned' : ''}`}>
                      <div className="avatar avatar-sm">{m.authorDisplayName.slice(0, 2).toUpperCase()}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <strong style={{ fontSize: 13 }}>{m.authorDisplayName}</strong>
                          <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                            {new Date(m.createdAt).toLocaleTimeString()}
                          </span>
                          {m.pinned && <span className="pill pill-relay" style={{ padding: '1px 6px', fontSize: 10 }}>置顶</span>}
                        </div>
                        {m.content && <SafeMarkdown text={m.content} />}
                        {m.attachments && m.attachments.length > 0 && (
                          <div className="att-grid">
                            {m.attachments.map((att) => {
                              const rawUrl = att.url || `/api/v1/attachments/${att.id}`;
                              const fullUrl = resolveAttachmentUrl(rawUrl);
                              const thumbUrl = resolveAttachmentUrl(rawUrl, { thumb: true });
                              if (isImageAttachment(att)) {
                                return (
                                  <button
                                    key={att.id}
                                    type="button"
                                    className="att-img-btn"
                                    onClick={() => setPreviewImage({ url: fullUrl, name: att.filename })}
                                    title="点击放大查看原图"
                                  >
                                    <img src={thumbUrl} alt={att.filename} loading="lazy" />
                                  </button>
                                );
                              }
                              return (
                                <a
                                  key={att.id}
                                  href={fullUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="att-file-card"
                                >
                                  <span className="att-file-icon">FILE</span>
                                  <span style={{ minWidth: 0 }}>
                                    <div className="att-file-name">{att.filename}</div>
                                    <div className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                                      {formatBytes(att.size)}
                                    </div>
                                  </span>
                                </a>
                              );
                            })}
                          </div>
                        )}
                      </div>
                      <div className="msg-actions">
                        <button
                          type="button"
                          className="msg-action-btn"
                          title={m.pinned ? '取消置顶' : '置顶消息'}
                          onClick={() => activeChannelId && void pinMessage(activeChannelId, m.id, !m.pinned)}
                        >
                          {m.pinned ? '取消置顶' : '置顶'}
                        </button>
                      </div>
                    </div>
                  ))
                )}
                <div ref={chatEndRef} />
              </section>

              <div className="composer-wrap">
                {uploadProgress && (
                  <div className="upload-progress-wrap">
                    <div className="upload-progress-head">
                      <span className="upload-progress-name">
                        正在上传 {uploadProgress.total > 1 ? `(${uploadProgress.current}/${uploadProgress.total}) ` : ''}
                        {uploadProgress.fileName}
                      </span>
                      <span className="mono" style={{ color: 'var(--brand-text)' }}>{uploadProgress.pct}%</span>
                    </div>
                    <div className="upload-progress-track">
                      <div className="upload-progress-fill" style={{ width: `${uploadProgress.pct}%` }} />
                    </div>
                  </div>
                )}

                {(pendingAttachments.length > 0 || uploadError) && (
                  <div className="pending-att-bar">
                    {pendingAttachments.map((att) => {
                      const rawUrl = att.url || `/api/v1/attachments/${att.id}`;
                      const thumbUrl = resolveAttachmentUrl(rawUrl, { thumb: true });
                      return (
                        <div key={att.id} className="pending-att-chip">
                          {isImageAttachment(att) && <img src={thumbUrl} alt={att.filename} />}
                          <span className="pending-att-name">{att.filename}</span>
                          <button
                            type="button"
                            className="pending-att-rm"
                            onClick={() => setPendingAttachments((prev) => prev.filter((x) => x.id !== att.id))}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })}
                    {uploadError && (
                      <div className="upload-error-chip">
                        <span className="error-text">{uploadError}</span>
                        {failedUploads.length > 0 && (
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '2px 8px', fontSize: 11 }}
                            disabled={uploading}
                            onClick={() => void uploadFiles(failedUploads)}
                          >
                            重试
                          </button>
                        )}
                        <button
                          type="button"
                          className="pending-att-rm"
                          title="关闭提示"
                          onClick={() => {
                            setUploadError('');
                            setFailedUploads([]);
                          }}
                        >
                          ×
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <form className="composer" onSubmit={onSend}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept=".png,.jpg,.jpeg,.gif,.webp,.txt,.pdf,.zip"
                    style={{ display: 'none' }}
                    onChange={(e) => void handleFileSelect(e)}
                  />
                  <button
                    type="button"
                    className="btn composer-upload-btn"
                    disabled={!activeChannelId || uploading}
                    title="上传图片或文件（支持拖拽与 Ctrl+V 粘贴截图）"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploading ? `${uploadProgress?.pct ?? 0}%` : '附件'}
                  </button>
                  <input
                    ref={chatInputRef}
                    className="input"
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    onPaste={handleComposerPaste}
                    placeholder={`发送消息到 ${activeChannel?.name || '当前频道'} ...（支持 **粗体**、\`代码\`、链接、Ctrl+V 粘贴截图）`}
                  />
                  <button className="btn btn-primary" type="submit" disabled={uploading}>发送</button>
                </form>
              </div>
            </div>
          </>
        )}

        {viewTab === 'topo' && isDesktop && (
          <section style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong>EasyTier Mesh 实时状态</strong>
                <span className="pill pill-p2p">{activeMeshTicket ? `rev ${activeMeshTicket.keyRevision} · private-mode` : sidecarStatus?.running ? '运行中' : '未入房'}</span>
              </div>
              <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                <div>隔离网络：{activeMeshTicket?.networkName || sidecarStatus?.activeNetwork || '—'}</div>
                <div>本机虚拟 IP：{activeMeshTicket?.virtualIpv4 || sidecarStatus?.virtualIpv4 || '—'}</div>
                <div>引导节点：{activeMeshTicket?.bootstrapPeers.join(', ') || '—'}</div>
                <div>Sidecar 路径：{sidecarStatus?.sidecarPath || '—'}（{sidecarStatus?.sidecarAvailable ? '已就绪' : '未找到'}）</div>
                <div>TUN 模式：{sidecarStatus?.enableTun ? '已开启（游戏联机）' : '关闭（纯用户态语音）'}</div>
              </div>
              <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
                <button type="button" className="btn" onClick={() => void getDesktopMeshStatus().then(setSidecarStatus)}>刷新状态</button>
                <button type="button" className="btn btn-danger" onClick={() => void stopDesktopMesh().then(setSidecarStatus)} disabled={!sidecarStatus?.running}>停止 Sidecar</button>
              </div>
            </div>
            {dspStatus && (
              <div className="card">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <strong>原生 Rust 降噪引擎（cpal 实机回环）</strong>
                  <span className="pill pill-p2p">{dspStatus.defaultBackend.toUpperCase()} · {dspStatus.sampleRateHz / 1000}kHz</span>
                </div>
                <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                  <div>可用后端：{dspStatus.backends.join(', ')}</div>
                  <div>帧长：{dspStatus.frameSamples} samples（10ms，与 RNNoise / DeepFilterNet3 / Opus 对齐）</div>
                  {nativeMetrics?.active && (
                    <>
                      <div>当前设备：{nativeMetrics.inputDevice} → {nativeMetrics.outputDevice}</div>
                      <div>VAD 语音概率：{Math.round(nativeMetrics.vadProb * 100)}% · 门限：{nativeMetrics.gateOpen ? '开启' : '静音关闭'}</div>
                    </>
                  )}
                  {nativeMetrics?.lastError && (
                    <div style={{ color: 'var(--status-danger)' }}>错误：{nativeMetrics.lastError}</div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, marginTop: 12, alignItems: 'center' }}>
                  <button
                    type="button"
                    className={`btn ${nativeTestOn ? 'btn-danger' : 'btn-p2p'}`}
                    onClick={async () => {
                      if (nativeTestOn) {
                        const m = await stopNativeAudioTest();
                        setNativeTestOn(false);
                        setNativeMetrics(m);
                      } else {
                        const m = await startNativeAudioTest({
                          noiseMode: nativeNoiseMode(),
                          highPassHz,
                          gateEnabled,
                          vadThreshold: Math.max(0.05, Math.min(0.95, (gateThresholdDb + 70) / 50)),
                          hangoverMs: 250,
                          musicBypass: (joinedVoiceId ? effectiveAudioTier : normalizeAudioTier(activeChannel?.audioProfile)) === 'music',
                          loopback: true,
                        });
                        setNativeMetrics(m);
                        setNativeTestOn(true);
                      }
                    }}
                  >
                    {nativeTestOn ? '停止原生回环' : '启动原生降噪回环'}
                  </button>
                  <span className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    在右侧切换 关闭 / RNNoise / DeepFilterNet3 可实时热切听感
                  </span>
                </div>
              </div>
            )}
          </section>
        )}

        {viewTab === 'gamelan' && isDesktop && (
          <section style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div>
                  <strong style={{ fontSize: 15 }}>游戏局域网联机（EasyTier TUN）</strong>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    仅 Desktop / Mobile 支持（Web 端不启用）。按当前语音频道自动隔离网络。
                  </div>
                </div>
                <button className="btn btn-p2p" type="button" onClick={() => void joinGameLan()}>
                  加入当前频道联机网
                </button>
              </div>
              {gameMsg && <div className="notice">{gameMsg}</div>}
              {gameTicket && (
                <div className="mono" style={{ fontSize: 11, color: 'var(--text-secondary)', background: 'var(--bg-rail)', padding: 12, borderRadius: 6 }}>
                  <div>networkName: {gameTicket.networkName}</div>
                  <div>virtualIpv4: {gameTicket.virtualIpv4}</div>
                  <div>kcpProxy: {String(gameTicket.kcpProxy)} | mtu: {gameTicket.mtu}</div>
                  <div style={{ marginTop: 10, display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="btn btn-p2p"
                      onClick={async () => {
                        try {
                          const st = await startDesktopGameLan(
                            {
                              enabled: true,
                              allowGuests: false,
                              isolateByChannel: true,
                              whitelistMode: 'prefix',
                              cidr: '10.144.20.0/24',
                              mtu: gameTicket.mtu || 1380,
                              dhcp: true,
                              kcpProxy: Boolean(gameTicket.kcpProxy),
                              latencyFirst: Boolean(gameTicket.latencyFirst),
                              enableRelay: true,
                              subnetProxies: gameTicket.subnetProxies || [],
                            },
                            gameTicket,
                          );
                          setSidecarStatus(st);
                          setGameMsg(`已启动 EasyTier TUN 联机：${st.activeNetwork || ''}`);
                        } catch (e) {
                          setGameMsg(e instanceof Error ? e.message : '启动 TUN 失败（可能需要管理员权限）');
                        }
                      }}
                    >
                      启动联机 TUN
                    </button>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        try {
                          const toml = await exportDesktopGameLanToml(
                            {
                              enabled: true,
                              allowGuests: false,
                              isolateByChannel: true,
                              whitelistMode: 'prefix',
                              cidr: '10.144.20.0/24',
                              mtu: gameTicket.mtu || 1380,
                              dhcp: true,
                              kcpProxy: Boolean(gameTicket.kcpProxy),
                              latencyFirst: Boolean(gameTicket.latencyFirst),
                              enableRelay: true,
                              subnetProxies: gameTicket.subnetProxies || [],
                            },
                            gameTicket,
                          );
                          setGameToml(toml);
                          setGameMsg('已生成 easytier.toml 预览');
                        } catch (e) {
                          setGameMsg(e instanceof Error ? e.message : '导出失败');
                        }
                      }}
                    >
                      导出 easytier.toml
                    </button>
                  </div>
                  {gameToml && (
                    <pre style={{ marginTop: 10, whiteSpace: 'pre-wrap', fontSize: 11, color: 'var(--text-primary)', background: 'var(--bg-surface)', padding: 10, borderRadius: 6 }}>
                      {gameToml}
                    </pre>
                  )}
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      <aside className="inspector" ref={inspectorRef}>
        {activeChannel?.kind === 'text' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>在线成员 — {onlineUsers.length}</div>
            {onlineUsers.length === 0 ? (
              <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>暂无在线成员数据</div>
            ) : (
              onlineUsers.map((u) => {
                const inVoice = findMemberChannelName(u.id);
                return (
                  <div
                    key={u.id}
                    className="online-member-row"
                    onContextMenu={(e) => {
                      const voiceEntry = Object.entries(voiceStates).find(([, list]) =>
                        list.some((m) => m.userId === u.id),
                      );
                      const vState = voiceEntry?.[1].find((m) => m.userId === u.id);
                      openMemberCtx(e, u.id, u.displayName, voiceEntry?.[0] ?? null, vState?.serverMuted);
                    }}
                  >
                    <div className="dock-me-av">
                      {u.displayName.slice(0, 2).toUpperCase()}
                    </div>
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.displayName}</span>
                        {u.role === 'owner' && <span className="pill pill-relay" style={{ padding: '1px 6px', fontSize: 9 }}>OWNER</span>}
                        {u.role === 'admin' && <span className="pill pill-sfu" style={{ padding: '1px 6px', fontSize: 9 }}>ADMIN</span>}
                        {u.role === 'moderator' && <span className="pill pill-p2p" style={{ padding: '1px 6px', fontSize: 9 }}>MOD</span>}
                      </div>
                      <div className="mono" style={{ fontSize: 10, color: inVoice ? 'var(--brand-text)' : 'var(--text-muted)' }}>
                        {inVoice ? `语音中 · ${inVoice}` : `@${u.username}`}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        ) : (
          <>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-primary)' }}>音频与连接设置</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--text-muted)' }}>
                输入设备（麦克风）
                <select className="input" style={{ padding: '7px 8px', fontSize: 12 }} value={inputDeviceId} onChange={(e) => void setInputDevice(e.target.value)}>
                  <option value="">系统默认麦克风</option>
                  {audioInputs.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>{d.label || `麦克风 ${i + 1}`}</option>
                  ))}
                </select>
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 11, color: 'var(--text-muted)' }}>
                输出设备（扬声器）
                <select className="input" style={{ padding: '7px 8px', fontSize: 12 }} value={outputDeviceId} onChange={(e) => void setOutputDevice(e.target.value)}>
                  <option value="">系统默认扬声器</option>
                  {audioOutputs.map((d, i) => (
                    <option key={d.deviceId || i} value={d.deviceId}>{d.label || `扬声器 ${i + 1}`}</option>
                  ))}
                </select>
              </label>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>麦克风实时电平</span>
                <div style={{ display: 'flex', gap: 2, height: 10, alignItems: 'center' }}>
                  {Array.from({ length: 18 }).map((_, i) => {
                    const lvl = nativeTestOn ? (nativeMetrics?.rmsLevel ?? 0) : micLevel;
                    const active = lvl * 18 > i;
                    return (
                      <div
                        key={i}
                        style={{
                          flex: 1,
                          height: '100%',
                          borderRadius: 2,
                          background: active ? (i > 13 ? 'var(--status-relay)' : 'var(--status-p2p)') : 'var(--bg-surface)',
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 9, borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>音频处理与隐私</div>
              {[
                ['回声消除 (AEC)', echoCancellation, (v: boolean) => setAudioOpt('echoCancellation', v)],
                ['自动增益 (AGC)', autoGainControl, (v: boolean) => setAudioOpt('autoGainControl', v)],
                ['AI 降噪', noiseMode !== 'off', () => toggleNoiseSuppression()],
                ['隐私模式（隐藏公网 IP）', privacyRelayOnly, setPrivacyRelayOnly],
              ].map(([label, val, setter]) => (
                <label key={label as string} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer' }}>
                  <span>{label as string}</span>
                  <input type="checkbox" checked={val as boolean} onChange={(e) => (setter as (b: boolean) => void)(e.target.checked)} />
                </label>
              ))}
            </div>

            <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>成员独立音量（本地 0–150%）</div>
              {activeMembers.filter((m) => m.userId !== user?.id).length === 0 ? (
                <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>加入有其他成员的语音频道后可单独调节音量。</div>
              ) : (
                activeMembers
                  .filter((m) => m.userId !== user?.id)
                  .map((m) => {
                    const gain = Math.min(150, peerGains[m.userId] ?? 100);
                    return (
                      <label key={m.userId} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{m.displayName}</span>
                          <span className="mono" style={{ color: gain === 0 ? 'var(--status-danger)' : 'var(--brand-text)' }}>{gain}%</span>
                        </div>
                        <input className="op-range" type="range" min={0} max={150} value={gain} onChange={(e) => setPeerGain(m.userId, Number(e.target.value))} />
                      </label>
                    );
                  })
              )}
            </div>
          </>
        )}
      </aside>

      <ChannelModal
        open={createChannelModal.open}
        initialKind={createChannelModal.kind}
        onClose={() => setCreateChannelModal((s) => ({ ...s, open: false }))}
        onCreate={async (payload) => {
          await createChannel(payload);
        }}
      />

      <ChannelSettingsOverlay
        channel={editingChannel}
        onClose={() => setEditingChannelId(null)}
        onUpdate={async (id, payload) => {
          await updateChannel(id, payload);
        }}
        onDelete={async (id) => {
          await deleteChannel(id);
        }}
      />

      <MemberContextMenu
        target={memberCtx}
        currentUserId={user?.id}
        isAdmin={isAdmin}
        canModerate={canModerate}
        voiceChannels={voiceChannels}
        gainPct={memberCtx ? peerGains[memberCtx.userId] ?? 100 : 100}
        onClose={() => setMemberCtx(null)}
        onMention={handleMentionUser}
        onChangeGain={setPeerGain}
        onMute={muteMember}
        onMove={moveMember}
        onKick={kickMember}
        onAdminUpdateUser={adminUpdateUser}
      />

      {ctxMenu && (
        <div
          className="ch-ctx-menu"
          style={{ left: Math.min(ctxMenu.x, window.innerWidth - 180), top: Math.min(ctxMenu.y, window.innerHeight - 140) }}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="ch-ctx-item"
            onClick={() => {
              const target = ctxMenu.channel;
              setCtxMenu(null);
              setEditingChannelId(target.id);
            }}
          >
            编辑频道
          </button>
          <button
            type="button"
            className="ch-ctx-item"
            onClick={() => {
              const k = ctxMenu.channel.kind === 'text' ? 'text' : 'voice';
              setCtxMenu(null);
              setCreateChannelModal({ open: true, kind: k });
            }}
          >
            创建频道
          </button>
          <div className="ch-ctx-div" />
          <button
            type="button"
            className="ch-ctx-item danger"
            onClick={() => {
              const target = ctxMenu.channel;
              setCtxMenu(null);
              setDeleteChannelError('');
              setDeleteConfirmChannel(target);
            }}
          >
            删除频道
          </button>
        </div>
      )}

      {deleteConfirmChannel && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 150 }}
          onClick={() => {
            if (!deletingChannel) {
              setDeleteConfirmChannel(null);
              setDeleteChannelError('');
            }
          }}
        >
          <div className="modal-card modal-card-sm" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <strong>删除频道</strong>
              <button
                type="button"
                className="modal-close"
                aria-label="关闭"
                disabled={deletingChannel}
                onClick={() => {
                  setDeleteConfirmChannel(null);
                  setDeleteChannelError('');
                }}
              >
                ×
              </button>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.55 }}>
              确定删除{deleteConfirmChannel.kind === 'text' ? '文字' : '语音'}频道{' '}
              <strong style={{ color: 'var(--text-primary)' }}>「{deleteConfirmChannel.name}」</strong>{' '}
              吗？房内成员将被自动断开，此操作无法撤销。
            </div>
            {deleteChannelError && <div className="error-text">{deleteChannelError}</div>}
            <div className="modal-foot" style={{ justifyContent: 'flex-end' }}>
              <button
                type="button"
                className="btn"
                disabled={deletingChannel}
                onClick={() => {
                  setDeleteConfirmChannel(null);
                  setDeleteChannelError('');
                }}
              >
                取消
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={deletingChannel}
                onClick={async () => {
                  setDeletingChannel(true);
                  setDeleteChannelError('');
                  try {
                    await deleteChannel(deleteConfirmChannel.id);
                    setDeleteConfirmChannel(null);
                  } catch (err) {
                    setDeleteChannelError(err instanceof Error ? err.message : '删除频道失败');
                  } finally {
                    setDeletingChannel(false);
                  }
                }}
              >
                {deletingChannel ? '删除中...' : '确认删除'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ChannelPasswordModal
        channel={passwordModal.channel}
        error={passwordModal.error}
        onClose={() => setPasswordModal({ channel: null, error: '' })}
        onSubmit={handlePasswordJoin}
      />

      <InstanceModal
        open={instanceModalOpen}
        onClose={() => setInstanceModalOpen(false)}
        onAdd={(name, url) => {
          const inst = addServerInstance(name, url);
          void switchServerInstance(inst.id);
        }}
      />

      <UserSettingsModal
        open={settingsModalOpen}
        onClose={() => setSettingsModalOpen(false)}
      />

      {previewImage && (
        <div className="modal-backdrop" onClick={() => setPreviewImage(null)}>
          <div className="lightbox-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <strong style={{ fontSize: 13 }}>{previewImage.name}</strong>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <a className="btn" style={{ textDecoration: 'none', padding: '4px 10px' }} href={previewImage.url} target="_blank" rel="noopener noreferrer">
                  原图
                </a>
                <button type="button" className="modal-close" onClick={() => setPreviewImage(null)}>×</button>
              </div>
            </div>
            <img src={previewImage.url} alt={previewImage.name} className="lightbox-img" />
          </div>
        </div>
      )}
    </div>
  );
}
