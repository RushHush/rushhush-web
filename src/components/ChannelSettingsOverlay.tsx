import { useEffect, useState, type FormEvent } from 'react';
import { AUDIO_TIERS, AUDIO_TIER_LIST, normalizeAudioTier } from '../lib/audioQuality';
import type { AudioProfile, Channel, TransportMode, UpdateChannelInput } from '../lib/protocol';

interface ChannelSettingsOverlayProps {
  channel: Channel | null;
  onClose: () => void;
  onUpdate: (channelId: string, payload: UpdateChannelInput) => Promise<void>;
  onDelete: (channelId: string) => Promise<void>;
}

type SettingsTab = 'overview' | 'media';

export function ChannelSettingsOverlay({
  channel,
  onClose,
  onUpdate,
  onDelete,
}: ChannelSettingsOverlayProps) {
  const [tab, setTab] = useState<SettingsTab>('overview');
  const [name, setName] = useState('');
  const [position, setPosition] = useState(0);
  const [transportMode, setTransportMode] = useState<TransportMode>('auto');
  const [p2pMaxPeers, setP2pMaxPeers] = useState(6);
  const [userLimit, setUserLimit] = useState(0);
  const [audioProfile, setAudioProfile] = useState<AudioProfile>('voice');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  // Secondary password dialog (Heybox-style)
  const [pwdDialogOpen, setPwdDialogOpen] = useState(false);
  const [pwdInput, setPwdInput] = useState('');
  const [pwdVisible, setPwdVisible] = useState(false);
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdError, setPwdError] = useState('');

  useEffect(() => {
    if (!channel) return;
    setTab('overview');
    setName(channel.name);
    setPosition(channel.position || 0);
    setTransportMode(channel.transportMode || 'auto');
    setP2pMaxPeers(channel.p2pMaxPeers || 6);
    setUserLimit(channel.userLimit || 0);
    setAudioProfile(normalizeAudioTier(channel.audioProfile));
    setError('');
    setConfirmDelete(false);
    setPwdDialogOpen(false);
    setPwdInput('');
    setPwdVisible(false);
    setPwdError('');
  }, [channel?.id]);

  // Keep draft aligned when remote update arrives and no conflicting local edit
  useEffect(() => {
    if (!channel) return;
    setPwdError('');
  }, [channel?.hasPassword]);

  useEffect(() => {
    if (!channel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (pwdDialogOpen) {
        setPwdDialogOpen(false);
      } else if (confirmDelete) {
        setConfirmDelete(false);
      } else {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [channel, pwdDialogOpen, confirmDelete, onClose]);

  if (!channel) return null;

  const isVoice = channel.kind === 'voice';
  const dirty =
    name.trim() !== channel.name ||
    Number(position) !== (channel.position || 0) ||
    (isVoice &&
      (transportMode !== (channel.transportMode || 'auto') ||
        Number(p2pMaxPeers) !== (channel.p2pMaxPeers || 6) ||
        Number(userLimit) !== (channel.userLimit || 0) ||
        audioProfile !== normalizeAudioTier(channel.audioProfile)));

  function resetDraft() {
    if (!channel) return;
    setName(channel.name);
    setPosition(channel.position || 0);
    setTransportMode(channel.transportMode || 'auto');
    setP2pMaxPeers(channel.p2pMaxPeers || 6);
    setUserLimit(channel.userLimit || 0);
    setAudioProfile(normalizeAudioTier(channel.audioProfile));
    setError('');
  }

  async function saveChanges() {
    if (!channel) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed.length > 64) {
      setError('频道名称须为 1–64 个字符');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload: UpdateChannelInput = {
        name: trimmed,
        position: Number.isFinite(Number(position)) ? Math.trunc(Number(position)) : 0,
      };
      if (isVoice) {
        payload.transportMode = transportMode;
        payload.p2pMaxPeers = Math.max(2, Math.min(16, Math.trunc(Number(p2pMaxPeers) || 6)));
        payload.userLimit = Math.max(0, Math.trunc(Number(userLimit) || 0));
        payload.audioProfile = audioProfile;
      }
      await onUpdate(channel.id, payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : '保存失败');
    } finally {
      setSaving(false);
    }
  }

  async function togglePasswordSwitch() {
    if (!channel || pwdSaving) return;
    if (!channel.hasPassword) {
      setPwdInput('');
      setPwdVisible(false);
      setPwdError('');
      setPwdDialogOpen(true);
      return;
    }
    setPwdSaving(true);
    setError('');
    try {
      await onUpdate(channel.id, { password: '' });
    } catch (err) {
      setError(err instanceof Error ? err.message : '清除密码失败');
    } finally {
      setPwdSaving(false);
    }
  }

  async function submitPasswordDialog(e: FormEvent) {
    e.preventDefault();
    if (!channel) return;
    const pw = pwdInput.trim();
    if (!pw) {
      setPwdError('请输入频道密码');
      return;
    }
    setPwdSaving(true);
    setPwdError('');
    try {
      await onUpdate(channel.id, { password: pw });
      setPwdDialogOpen(false);
      setPwdInput('');
    } catch (err) {
      setPwdError(err instanceof Error ? err.message : '设置密码失败');
    } finally {
      setPwdSaving(false);
    }
  }

  async function handleConfirmDelete() {
    if (!channel) return;
    setDeleting(true);
    setError('');
    try {
      await onDelete(channel.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '删除频道失败');
      setConfirmDelete(false);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="ch-settings-backdrop" onClick={onClose}>
      <div className="ch-settings-shell" onClick={(e) => e.stopPropagation()}>
        <aside className="ch-settings-nav">
          <div className="ch-settings-nav-head">
            <div className="ch-settings-kind">{isVoice ? '语音频道' : '文字频道'}</div>
            <div className="ch-settings-chname">{channel.name}</div>
          </div>

          <button
            type="button"
            className={`ch-settings-tab ${tab === 'overview' ? 'active' : ''}`}
            onClick={() => setTab('overview')}
          >
            频道概况
          </button>

          {isVoice && (
            <button
              type="button"
              className={`ch-settings-tab ${tab === 'media' ? 'active' : ''}`}
              onClick={() => setTab('media')}
            >
              传输与音质
            </button>
          )}

          <div className="ch-settings-nav-div" />

          {!confirmDelete ? (
            <button
              type="button"
              className="ch-settings-tab danger"
              onClick={() => setConfirmDelete(true)}
            >
              <span>删除频道</span>
              <span aria-hidden="true">×</span>
            </button>
          ) : (
            <div className="ch-del-confirm">
              <div className="ch-del-confirm-text">确定删除「{channel.name}」？房内成员将被自动断开。</div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="btn" style={{ flex: 1, padding: '4px 6px' }} onClick={() => setConfirmDelete(false)} disabled={deleting}>
                  取消
                </button>
                <button type="button" className="btn btn-danger" style={{ flex: 1, padding: '4px 6px' }} onClick={() => void handleConfirmDelete()} disabled={deleting}>
                  {deleting ? '删除中' : '确认删除'}
                </button>
              </div>
            </div>
          )}

          <div style={{ flex: 1 }} />
          <div className="ch-settings-meta">
            <div className="ch-settings-meta-title">实时同步提示</div>
            <div className="ch-settings-meta-desc">
              {isVoice
                ? '变更传输模式会重新评估全房链路并下发 transport.switch；密码变更仅影响新加入成员。'
                : '频道名称与排序将实时同步至所有在线客户端。'}
            </div>
          </div>
        </aside>

        <section className="ch-settings-body">
          <header className="ch-settings-head">
            <div>
              <h2>{tab === 'overview' ? '频道概况' : '传输与音质'}</h2>
              <p>仅管理员（owner / admin）可修改 · 实时同步至全端</p>
            </div>
            <button type="button" className="ch-esc-btn" onClick={onClose} title="关闭（ESC）">
              ESC
            </button>
          </header>

          <div className="ch-settings-scroll">
            {tab === 'overview' && (
              <>
                <div className="ch-name-pos-row">
                  <label className="field-label" style={{ flex: 1 }}>
                    频道名称（1–64 字符）
                    <input
                      className="input"
                      value={name}
                      maxLength={64}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="输入频道名称"
                    />
                  </label>
                  <label className="field-label" style={{ width: 132 }}>
                    排序权重
                    <input
                      className="input mono"
                      type="number"
                      value={position}
                      onChange={(e) => setPosition(Number(e.target.value))}
                    />
                  </label>
                </div>

                {isVoice && (
                  <div className="ch-settings-module">
                    <div className="ch-module-title">隐私</div>
                    <div className="ch-pwd-card">
                      <div className="ch-pwd-card-left">
                        <div className={`ch-pwd-icon ${channel.hasPassword ? 'on' : ''}`}>
                          {channel.hasPassword ? '🔒' : '🔓'}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div className="ch-pwd-title">
                            频道密码{channel.hasPassword ? '（已开启）' : '（未开启）'}
                          </div>
                          <div className="ch-pwd-desc">
                            开启后设置密码，仅影响新加入成员，不会踢出房内成员
                          </div>
                        </div>
                      </div>
                      <div className="ch-pwd-card-right">
                        {channel.hasPassword && (
                          <button
                            type="button"
                            className="btn"
                            style={{ padding: '4px 12px', fontSize: 12 }}
                            disabled={pwdSaving}
                            onClick={() => {
                              setPwdInput('');
                              setPwdVisible(false);
                              setPwdError('');
                              setPwdDialogOpen(true);
                            }}
                          >
                            重置
                          </button>
                        )}
                        <button
                          type="button"
                          className={`op-switch ch-pwd-switch ${channel.hasPassword ? 'on' : ''}`}
                          onClick={() => void togglePasswordSwitch()}
                          disabled={pwdSaving}
                          aria-label={channel.hasPassword ? '关闭频道密码' : '开启频道密码'}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}

            {tab === 'media' && isVoice && (
              <>
                <div className="ch-settings-module">
                  <div className="ch-module-title">传输模式（transportMode）</div>
                  <div className="ch-mode-grid">
                    {(
                      [
                        ['auto', 'auto · 智能双模', '原生端直连，大房或 Web 回退 SFU', 'p2p'],
                        ['server', 'server · 强制 SFU', '全员经服务器转发，隐藏公网 IP', 'sfu'],
                        ['p2p', 'p2p · 优先直连', 'EasyTier P2P 最低延迟（仅原生端）', 'p2p'],
                      ] as const
                    ).map(([val, title, desc, tone]) => {
                      const active = transportMode === val;
                      return (
                        <button
                          key={val}
                          type="button"
                          className={`ch-mode-card ${active ? `active ${tone}` : ''}`}
                          onClick={() => setTransportMode(val)}
                        >
                          <div className="ch-mode-top">
                            <span>{title}</span>
                            <span className={`op-radio ${active ? 'active' : ''}`} />
                          </div>
                          <div className="ch-mode-desc">{desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="ch-settings-sliders">
                  <div className="ch-settings-module">
                    <div className="ch-slider-top">
                      <span className="ch-module-title">频道最大人数</span>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--brand-text)' }}>
                        {userLimit === 0 ? '0 人（不限）' : `${userLimit} 人`}
                      </span>
                    </div>
                    <input
                      className="op-range"
                      type="range"
                      min={0}
                      max={64}
                      step={1}
                      value={Math.min(64, Math.max(0, userLimit))}
                      onChange={(e) => setUserLimit(Number(e.target.value))}
                    />
                    <div className="ch-slider-marks">
                      <span>0（不限）</span>
                      <span>64 人</span>
                    </div>
                  </div>

                  <div className="ch-settings-module" style={{ opacity: transportMode === 'server' ? 0.5 : 1 }}>
                    <div className="ch-slider-top">
                      <span className="ch-module-title">P2P 直连人数上限</span>
                      <span className="mono" style={{ fontSize: 12, color: 'var(--accent-sfu)' }}>
                        {p2pMaxPeers} 人（2–16）
                      </span>
                    </div>
                    <input
                      className="op-range"
                      type="range"
                      min={2}
                      max={16}
                      step={1}
                      disabled={transportMode === 'server'}
                      value={Math.min(16, Math.max(2, p2pMaxPeers))}
                      onChange={(e) => setP2pMaxPeers(Number(e.target.value))}
                    />
                    <div className="ch-slider-marks">
                      <span>2 人</span>
                      <span>16 人</span>
                    </div>
                  </div>
                </div>

                <div className="ch-settings-module">
                  <div className="ch-module-title">频道最高音质上限（支持同房多码率共存 · 在线热切换）</div>
                  <div className="ch-audio-grid">
                    {AUDIO_TIER_LIST.map((tierId) => {
                      const spec = AUDIO_TIERS[tierId];
                      const active = audioProfile === tierId;
                      return (
                        <button
                          key={tierId}
                          type="button"
                          className={`ch-mode-card ${active ? `active ${spec.tone}` : ''}`}
                          onClick={() => setAudioProfile(tierId)}
                        >
                          <div className="ch-mode-top">
                            <span>{spec.label}</span>
                            <span className={`op-radio ${active ? 'active' : ''}`} />
                          </div>
                          <div className="ch-mode-desc">{spec.desc}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {error && <div className="error-text">{error}</div>}
          </div>

          {dirty && (
            <div className="ch-unsaved-bar">
              <span className="ch-unsaved-tip">● 检测到未保存的频道配置更改</span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn" onClick={resetDraft} disabled={saving}>
                  放弃修改
                </button>
                <button type="button" className="btn btn-primary" onClick={() => void saveChanges()} disabled={saving}>
                  {saving ? '保存中...' : '保存更改'}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {pwdDialogOpen && (
        <div className="modal-backdrop" style={{ zIndex: 130 }} onClick={() => setPwdDialogOpen(false)}>
          <form className="modal-card modal-card-sm" onClick={(e) => e.stopPropagation()} onSubmit={submitPasswordDialog}>
            <div className="modal-head">
              <strong>{channel.hasPassword ? '重置频道密码' : '设置频道密码'}</strong>
              <button type="button" className="modal-close" onClick={() => setPwdDialogOpen(false)} aria-label="关闭">×</button>
            </div>
            <label className="field-label">
              访问密码
              <div className="ch-pwd-input-wrap">
                <input
                  className="input"
                  type={pwdVisible ? 'text' : 'password'}
                  value={pwdInput}
                  onChange={(e) => {
                    setPwdInput(e.target.value);
                    if (pwdError) setPwdError('');
                  }}
                  placeholder="输入新的频道密码"
                  autoFocus
                />
                <button
                  type="button"
                  className="ch-pwd-eye"
                  onClick={() => setPwdVisible((v) => !v)}
                  title={pwdVisible ? '隐藏密码' : '显示密码'}
                >
                  {pwdVisible ? '隐' : '显'}
                </button>
              </div>
            </label>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              保存后仅对新加入成员生效，不会踢出当前已在频道内的成员。
            </div>
            {pwdError && <div className="error-text">{pwdError}</div>}
            <div className="modal-foot" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setPwdDialogOpen(false)}>取消</button>
              <button type="submit" className="btn btn-primary" disabled={pwdSaving}>
                {pwdSaving ? '保存中...' : '确定'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
