import { useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import { exportDesktopGameLanToml } from '../lib/desktopBridge';
import type { MeshTicket } from '../lib/protocol';
import { useAppStore } from '../store';

type ViewTab = 'voice' | 'topo' | 'gamelan';

export function ClientWorkspace() {
  const {
    isDesktop,
    serverInfo,
    user,
    wsConnected,
    channels,
    voiceStates,
    speakingUserIds,
    rtcConnected,
    activeChannelId,
    joinedVoiceId,
    activeTransport,
    activeMeshTicket,
    muted,
    deafened,
    privacyRelayOnly,
    echoCancellation,
    autoGainControl,
    noiseSuppression,
    messages,
    peerGains,
    notice,
    selectChannel,
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
    setPrivacyRelayOnly,
    setAudioOpt,
    setPeerGain,
    sendMessage,
    logout,
    clearNotice,
  } = useAppStore();

  const [draft, setDraft] = useState('');
  const [viewTab, setViewTab] = useState<ViewTab>('voice');
  const [gameTicket, setGameTicket] = useState<MeshTicket | null>(null);
  const [gameMsg, setGameMsg] = useState('');

  const activeChannel = channels.find((c) => c.id === activeChannelId);
  const voiceChannels = channels.filter((c) => c.kind === 'voice');
  const textChannels = channels.filter((c) => c.kind === 'text');
  const activeMembers = activeChannelId ? voiceStates[activeChannelId] || [] : [];
  const activeMessages = activeChannelId ? messages[activeChannelId] || [] : [];
  const isAdmin = user?.role === 'owner' || user?.role === 'admin';

  async function onSend(e: FormEvent) {
    e.preventDefault();
    if (!draft.trim()) return;
    await sendMessage(draft);
    setDraft('');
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

  return (
    <div className="app-shell">
      <nav className="rail">
        <div className="rail-icon" title={serverInfo?.name || 'RushHush'}>
          {(serverInfo?.name || 'RH').slice(0, 2).toUpperCase()}
        </div>
        {isAdmin && (
          <a href="/admin" className="rail-icon muted" title="管理控制台 (/admin)">
            管
          </a>
        )}
        <div style={{ marginTop: 'auto' }}>
          <button className="rail-icon muted" type="button" title="退出登录" onClick={() => void logout()}>
            退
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
          <span className={`pill ${isDesktop ? 'pill-p2p' : 'pill-sfu'}`}>{isDesktop ? 'DESKTOP' : 'WEB'}</span>
        </div>

        <div className="ch-list">
          <div className="cat-label">语音频道</div>
          {voiceChannels.map((ch) => {
            const members = voiceStates[ch.id] || [];
            const active = ch.id === activeChannelId;
            return (
              <div key={ch.id}>
                <button
                  type="button"
                  className={`ch-btn ${active ? 'active' : ''}`}
                  onClick={() => void joinVoice(ch.id)}
                >
                  <span>{ch.name}</span>
                  <span className="mono" style={{ fontSize: 10, color: ch.transportMode === 'p2p' ? 'var(--status-p2p)' : 'var(--text-muted)' }}>
                    {ch.transportMode === 'p2p' ? 'P2P' : `${members.length}${ch.userLimit > 0 ? `/${ch.userLimit}` : ''}`}
                  </span>
                </button>
                {members.map((m) => (
                  <div className="member-mini" key={m.userId}>
                    <span>{m.displayName}</span>
                    <span className="mono" style={{ fontSize: 10, color: m.muted ? 'var(--status-danger)' : 'var(--text-muted)' }}>
                      {m.muted ? '静音' : m.platform.toUpperCase()}
                    </span>
                  </div>
                ))}
              </div>
            );
          })}

          <div className="cat-label">文字频道</div>
          {textChannels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              className={`ch-btn ${ch.id === activeChannelId ? 'active' : ''}`}
              onClick={() => {
                setViewTab('voice');
                void selectChannel(ch.id);
              }}
            >
              <span># {ch.name}</span>
            </button>
          ))}
        </div>

        <div className="dock">
          <div style={{ fontSize: 12, fontWeight: 600, color: joinedVoiceId ? 'var(--status-p2p)' : 'var(--text-secondary)' }}>
            {joinedVoiceId ? `已连接 · ${channels.find((c) => c.id === joinedVoiceId)?.name || ''}` : '未加入语音频道'}
          </div>
          {joinedVoiceId && (
            <span className={`pill ${activeTransport === 'sfu' ? 'pill-sfu' : activeTransport === 'p2p_direct' ? 'pill-p2p' : 'pill-relay'}`}>
              {activeTransport === 'sfu'
                ? `Server SFU${rtcConnected ? ' · 已连通' : ' · 信令'}`
                : activeTransport === 'p2p_direct'
                  ? 'EasyTier 直连'
                  : 'EasyTier 中继'}
            </span>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            <button className="btn" type="button" onClick={toggleMute} style={{ padding: '6px 0', color: muted ? 'var(--status-danger)' : undefined }}>
              {muted ? '已静音' : '静音'}
            </button>
            <button className="btn" type="button" onClick={toggleDeafen} style={{ padding: '6px 0', color: deafened ? 'var(--status-danger)' : undefined }}>
              {deafened ? '已闭麦' : '闭麦'}
            </button>
            <button className="btn btn-danger" type="button" onClick={() => void leaveVoice()} style={{ padding: '6px 0' }} disabled={!joinedVoiceId}>
              挂断
            </button>
          </div>
        </div>
      </aside>

      <main className="center">
        <header className="center-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <strong style={{ fontSize: 16 }}>{activeChannel ? activeChannel.name : '请选择频道'}</strong>
            {activeChannel?.kind === 'voice' && (
              <span className="pill pill-p2p">{activeMembers.length}{activeChannel.userLimit > 0 ? ` / ${activeChannel.userLimit}` : ''} 人</span>
            )}
            <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {isDesktop ? '原生端 · EasyTier P2P 用户态直连' : '同源 Web 端 · 自动走 Server SFU'}
            </span>
          </div>
          <div className="seg" style={{ width: 'auto' }}>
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
              {isDesktop ? '连接拓扑' : '连接拓扑 (仅桌面)'}
            </button>
            {isDesktop && (
              <button type="button" className={viewTab === 'gamelan' ? 'active' : ''} onClick={() => setViewTab('gamelan')}>
                游戏联机
              </button>
            )}
          </div>
        </header>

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
                    <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>当前房间暂无成员，点击左侧语音频道即可加入。</div>
                  ) : (
                    activeMembers.map((m) => {
                      const speaking = speakingUserIds.includes(m.userId);
                      return (
                        <div className="tile" key={m.userId} style={{ borderColor: speaking ? 'var(--status-p2p)' : undefined }}>
                          <div className="avatar" style={{ boxShadow: speaking ? '0 0 0 2px var(--status-p2p)' : undefined }}>
                            {m.displayName.slice(0, 2).toUpperCase()}
                          </div>
                          <div style={{ fontSize: 13, fontWeight: 600 }}>{m.displayName}</div>
                          <div className="mono" style={{ fontSize: 10, color: m.muted ? 'var(--status-danger)' : speaking ? 'var(--status-p2p)' : 'var(--text-muted)' }}>
                            {m.platform} · {m.muted ? '已静音' : speaking ? '说话中' : `${peerGains[m.userId] ?? 100}%`}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            )}

            <section className="chat-stream">
              {activeMessages.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>还没有消息，发第一条消息打个招呼吧。</div>
              ) : (
                activeMessages.map((m) => (
                  <div key={m.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
                    <div className="avatar avatar-sm">{m.authorDisplayName.slice(0, 2).toUpperCase()}</div>
                    <div>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                        <strong style={{ fontSize: 13 }}>{m.authorDisplayName}</strong>
                        <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>
                          {new Date(m.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginTop: 3, lineHeight: 1.5 }}>{m.content}</div>
                    </div>
                  </div>
                ))
              )}
            </section>

            <form className="composer" onSubmit={onSend}>
              <input className="input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder={`发送消息到 ${activeChannel?.name || '当前频道'} ...`} />
              <button className="btn btn-primary" type="submit">发送</button>
            </form>
          </>
        )}

        {viewTab === 'topo' && isDesktop && (
          <section style={{ padding: 22, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong>EasyTier Mesh 实时状态</strong>
                <span className="pill pill-p2p">{activeMeshTicket ? `rev ${activeMeshTicket.keyRevision} · private-mode` : '未入房'}</span>
              </div>
              <div className="mono" style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.8 }}>
                <div>隔离网络：{activeMeshTicket?.networkName || '—'}</div>
                <div>本机虚拟 IP：{activeMeshTicket?.virtualIpv4 || '—'}</div>
                <div>引导节点：{activeMeshTicket?.bootstrapPeers.join(', ') || '—'}</div>
              </div>
            </div>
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
                  <div style={{ marginTop: 10 }}>
                    <button
                      type="button"
                      className="btn"
                      onClick={async () => {
                        try {
                          await exportDesktopGameLanToml(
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
                          setGameMsg('已导出 easytier.toml');
                        } catch (e) {
                          setGameMsg(e instanceof Error ? e.message : '导出失败');
                        }
                      }}
                    >
                      导出 easytier.toml
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}
      </main>

      <aside className="inspector">
        <div style={{ fontSize: 14, fontWeight: 700 }}>成员音量与音频设置</div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {[
            ['回声消除 (AEC)', echoCancellation, (v: boolean) => setAudioOpt('echoCancellation', v)],
            ['自动增益 (AGC)', autoGainControl, (v: boolean) => setAudioOpt('autoGainControl', v)],
            ['浏览器降噪 (NS)', noiseSuppression, (v: boolean) => setAudioOpt('noiseSuppression', v)],
            ['隐私模式（隐藏公网 IP）', privacyRelayOnly, setPrivacyRelayOnly],
          ].map(([label, val, setter]) => (
            <label key={label as string} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 12, color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <span>{label as string}</span>
              <input type="checkbox" checked={val as boolean} onChange={(e) => (setter as (b: boolean) => void)(e.target.checked)} />
            </label>
          ))}
        </div>

        <div style={{ borderTop: '1px solid var(--border-subtle)', paddingTop: 14, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-muted)' }}>成员独立音量（本地 0–200%）</div>
          {activeMembers.filter((m) => m.userId !== user?.id).length === 0 ? (
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>加入有其他成员的语音频道后可单独调节音量。</div>
          ) : (
            activeMembers
              .filter((m) => m.userId !== user?.id)
              .map((m) => (
                <label key={m.userId} style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>{m.displayName}</span>
                    <span className="mono" style={{ color: 'var(--accent-sfu)' }}>{peerGains[m.userId] ?? 100}%</span>
                  </div>
                  <input type="range" min={0} max={200} value={peerGains[m.userId] ?? 100} onChange={(e) => setPeerGain(m.userId, Number(e.target.value))} />
                </label>
              ))
          )}
        </div>

        <div style={{ marginTop: 'auto', fontSize: 11, color: 'var(--text-muted)', borderTop: '1px solid var(--border-subtle)', paddingTop: 12 }}>
          当前用户：<strong style={{ color: 'var(--text-primary)' }}>{user?.displayName}</strong> ({user?.role})
        </div>
      </aside>
    </div>
  );
}
