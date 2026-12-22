import { useEffect, useLayoutEffect, useRef, useState, type FormEvent } from 'react';
import type { AdminUpdateUserInput, Channel, Role } from '../lib/protocol';

export interface MemberContextTarget {
  x: number;
  y: number;
  userId: string;
  displayName: string;
  role?: Role;
  channelId?: string | null;
  serverMuted?: boolean;
}

interface MemberContextMenuProps {
  target: MemberContextTarget | null;
  currentUserId?: string;
  isAdmin: boolean;
  canModerate: boolean;
  voiceChannels: Channel[];
  gainPct: number;
  onClose: () => void;
  onMention: (displayName: string) => void;
  onChangeGain: (userId: string, pct: number) => void;
  onMute: (channelId: string, userId: string, serverMuted: boolean) => Promise<void>;
  onMove: (channelId: string, targetChannelId: string, userId: string) => Promise<void>;
  onKick: (channelId: string, userId: string) => Promise<void>;
  onAdminUpdateUser: (userId: string, payload: AdminUpdateUserInput) => Promise<void>;
}

function MiniMicIcon({ off }: { off: boolean }) {
  return off ? (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <line x1="2" y1="2" x2="22" y2="22" />
      <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
      <path d="M5 10v2a7 7 0 0 0 12 5" />
      <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
      <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  ) : (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  );
}

const ROLE_OPTIONS: { role: Role; label: string }[] = [
  { role: 'admin', label: 'admin · 管理员' },
  { role: 'moderator', label: 'moderator · 版主' },
  { role: 'member', label: 'member · 普通成员' },
];

export function MemberContextMenu({
  target,
  currentUserId,
  isAdmin,
  canModerate,
  voiceChannels,
  gainPct,
  onClose,
  onMention,
  onChangeGain,
  onMute,
  onMove,
  onKick,
  onAdminUpdateUser,
}: MemberContextMenuProps) {
  const [submenu, setSubmenu] = useState<'none' | 'move' | 'role'>('none');
  const [confirmBan, setConfirmBan] = useState(false);
  const [nickModalOpen, setNickModalOpen] = useState(false);
  const [nickInput, setNickInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const prevGainRef = useRef<number>(100);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [measuredHeight, setMeasuredHeight] = useState<number>(360);

  useEffect(() => {
    if (!target) return;
    setSubmenu('none');
    setConfirmBan(false);
    setNickModalOpen(false);
    setNickInput(target.displayName);
    setError('');
    setBusy(false);
    setMeasuredHeight(360);
    if (gainPct > 0) prevGainRef.current = gainPct;
  }, [target?.userId, target?.x, target?.y]);

  useLayoutEffect(() => {
    if (!target || nickModalOpen) return;
    const h = menuRef.current?.getBoundingClientRect().height;
    if (h && h > 0) {
      setMeasuredHeight((prev) => (Math.abs(prev - h) > 0.5 ? h : prev));
    }
  }, [target, nickModalOpen, confirmBan, submenu, error, isAdmin, canModerate]);

  useEffect(() => {
    if (!target) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (nickModalOpen) setNickModalOpen(false);
        else if (confirmBan) setConfirmBan(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [target, nickModalOpen, confirmBan, onClose]);

  if (!target) return null;

  const isSelf = Boolean(currentUserId && target.userId === currentUserId);
  const inVoice = Boolean(target.channelId);
  const moveTargets = target.channelId
    ? voiceChannels.filter((c) => c.id !== target.channelId)
    : [];

  const menuWidth = 232;
  const menuHeight = measuredHeight || 360;
  const left = Math.max(8, Math.min(target.x, window.innerWidth - menuWidth - 12));
  const top = Math.max(8, Math.min(target.y, window.innerHeight - menuHeight - 12));
  const subOnLeft = left + menuWidth + 220 > window.innerWidth;

  function toggleLocalMute() {
    if (!target) return;
    if (gainPct > 0) {
      prevGainRef.current = gainPct;
      onChangeGain(target.userId, 0);
    } else {
      onChangeGain(target.userId, prevGainRef.current > 0 ? prevGainRef.current : 100);
    }
  }

  async function runAction(fn: () => Promise<void>, closeAfter = true) {
    setBusy(true);
    setError('');
    try {
      await fn();
      if (closeAfter) onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setBusy(false);
    }
  }

  async function submitNickname(e: FormEvent) {
    e.preventDefault();
    if (!target) return;
    const trimmed = nickInput.trim();
    if (!trimmed || trimmed.length > 48) {
      setError('昵称须为 1–48 个字符');
      return;
    }
    await runAction(async () => {
      await onAdminUpdateUser(target.userId, { displayName: trimmed });
      setNickModalOpen(false);
    }, true);
  }

  return (
    <div
      className="member-ctx-backdrop"
      onClick={onClose}
      onContextMenu={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      {!nickModalOpen && (
        <div
          ref={menuRef}
          className="member-ctx-menu"
          style={{ left, top }}
          onClick={(e) => e.stopPropagation()}
        >
          <div className="member-ctx-head">
            <span className="member-ctx-name">{target.displayName}</span>
            {target.role && (
              <span className="member-ctx-role">{target.role.toUpperCase()}</span>
            )}
          </div>

          <div className="ch-ctx-div" />

          <button
            type="button"
            className="ch-ctx-item"
            onClick={() => {
              onMention(target.displayName);
              onClose();
            }}
          >
            @TA（插入聊天框）
          </button>

          {!isSelf && inVoice && (
            <>
              <div className="ch-ctx-div" />
              <div className="member-ctx-vol">
                <div className="member-ctx-vol-top">
                  <button
                    type="button"
                    className={`member-ctx-mute-btn ${gainPct === 0 ? 'muted' : ''}`}
                    onClick={toggleLocalMute}
                    title={gainPct === 0 ? '恢复本地音量' : '本地静音'}
                  >
                    <MiniMicIcon off={gainPct === 0} />
                    <span>{gainPct === 0 ? '本地已静音' : '设置用户音量'}</span>
                  </button>
                  <span
                    className="mono"
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: gainPct === 0 ? 'var(--status-danger)' : 'var(--brand-text)',
                    }}
                  >
                    {Math.round(gainPct)}%
                  </span>
                </div>
                <input
                  className="op-range"
                  type="range"
                  min={0}
                  max={150}
                  step={1}
                  value={gainPct}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (v > 0) prevGainRef.current = v;
                    onChangeGain(target.userId, v);
                  }}
                />
                <div className="member-ctx-vol-hint">0–150%，点击文字快速静音/恢复</div>
              </div>
            </>
          )}

          {!isSelf && canModerate && target.channelId && (
            <>
              <div className="ch-ctx-div" />
              <button
                type="button"
                className="ch-ctx-item member-ctx-row-spread"
                disabled={busy}
                onClick={() =>
                  void runAction(() =>
                    onMute(target.channelId!, target.userId, !target.serverMuted),
                  )
                }
              >
                <span>{target.serverMuted ? '解除频道内静音' : '频道内麦克风静音'}</span>
                <span className="member-ctx-tag">MOD+</span>
              </button>

              {moveTargets.length > 0 && (
                <div
                  className="member-ctx-sub-wrap"
                  onMouseEnter={() => setSubmenu('move')}
                  onMouseLeave={() => setSubmenu((cur) => (cur === 'move' ? 'none' : cur))}
                >
                  <button
                    type="button"
                    className={`ch-ctx-item member-ctx-row-spread ${submenu === 'move' ? 'sub-active' : ''}`}
                    onClick={() => setSubmenu(submenu === 'move' ? 'none' : 'move')}
                    onMouseEnter={() => setSubmenu('move')}
                  >
                    <span>移动成员至</span>
                    <span>›</span>
                  </button>
                  {submenu === 'move' && (
                    <div className={`member-ctx-submenu ${subOnLeft ? 'left' : ''}`}>
                      <div className="member-ctx-sub-title">选择目标语音频道</div>
                      {moveTargets.map((ch) => (
                        <button
                          key={ch.id}
                          type="button"
                          className="ch-ctx-item"
                          disabled={busy}
                          onClick={() =>
                            void runAction(() =>
                              onMove(target.channelId!, ch.id, target.userId),
                            )
                          }
                        >
                          {ch.name}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                className="ch-ctx-item member-ctx-row-spread"
                disabled={busy}
                onClick={() =>
                  void runAction(() => onKick(target.channelId!, target.userId))
                }
              >
                <span>移出频道</span>
                <span className="member-ctx-tag">MOD+</span>
              </button>
            </>
          )}

          {!isSelf && isAdmin && (
            <>
              <div className="ch-ctx-div" />
              <div
                className="member-ctx-sub-wrap"
                onMouseEnter={() => setSubmenu('role')}
                onMouseLeave={() => setSubmenu((cur) => (cur === 'role' ? 'none' : cur))}
              >
                <button
                  type="button"
                  className={`ch-ctx-item member-ctx-row-spread ${submenu === 'role' ? 'sub-active' : ''}`}
                  onClick={() => setSubmenu(submenu === 'role' ? 'none' : 'role')}
                  onMouseEnter={() => setSubmenu('role')}
                >
                  <span>设置成员角色</span>
                  <span>›</span>
                </button>
                {submenu === 'role' && (
                  <div className={`member-ctx-submenu ${subOnLeft ? 'left' : ''}`}>
                    <div className="member-ctx-sub-title">切换成员权限</div>
                    {ROLE_OPTIONS.map((opt) => {
                      const active = target.role === opt.role;
                      return (
                        <button
                          key={opt.role}
                          type="button"
                          className="ch-ctx-item member-ctx-row-spread"
                          disabled={busy}
                          onClick={() =>
                            void runAction(() =>
                              onAdminUpdateUser(target.userId, { role: opt.role }),
                            )
                          }
                        >
                          <span>{opt.label}</span>
                          <span className={`op-radio ${active ? 'active' : ''}`} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <button
                type="button"
                className="ch-ctx-item member-ctx-row-spread"
                onClick={() => {
                  setNickInput(target.displayName);
                  setError('');
                  setNickModalOpen(true);
                }}
              >
                <span>修改成员昵称</span>
                <span className="member-ctx-tag admin">ADMIN</span>
              </button>

              {!confirmBan ? (
                <button
                  type="button"
                  className="ch-ctx-item danger member-ctx-row-spread"
                  onClick={() => setConfirmBan(true)}
                >
                  <span>封禁并移出</span>
                  <span className="member-ctx-tag danger">ADMIN</span>
                </button>
              ) : (
                <div className="ch-del-confirm" style={{ marginTop: 4 }}>
                  <div className="ch-del-confirm-text">
                    确定封禁「{target.displayName}」？将立即踢出频道并吊销全部会话。
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn"
                      style={{ flex: 1, padding: '4px 6px', fontSize: 11 }}
                      onClick={() => setConfirmBan(false)}
                      disabled={busy}
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger"
                      style={{ flex: 1, padding: '4px 6px', fontSize: 11 }}
                      disabled={busy}
                      onClick={() =>
                        void runAction(() =>
                          onAdminUpdateUser(target.userId, { banned: true }),
                        )
                      }
                    >
                      {busy ? '处理中' : '确认封禁'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}

          {error && (
            <div className="error-text" style={{ padding: '4px 6px', fontSize: 11 }}>
              {error}
            </div>
          )}
        </div>
      )}

      {nickModalOpen && (
        <div
          className="modal-backdrop"
          style={{ zIndex: 150 }}
          onClick={() => setNickModalOpen(false)}
        >
          <form
            className="modal-card modal-card-sm"
            onClick={(e) => e.stopPropagation()}
            onSubmit={submitNickname}
          >
            <div className="modal-head">
              <strong>修改成员昵称</strong>
              <button
                type="button"
                className="modal-close"
                onClick={() => setNickModalOpen(false)}
                aria-label="关闭"
              >
                ×
              </button>
            </div>
            <label className="field-label">
              新显示名称（1–48 字符）
              <input
                className="input"
                value={nickInput}
                maxLength={48}
                onChange={(e) => {
                  setNickInput(e.target.value);
                  if (error) setError('');
                }}
                autoFocus
                required
              />
            </label>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              保存后将通过 WebSocket 实时同步刷新该成员在频道与列表中的昵称。
            </div>
            {error && <div className="error-text">{error}</div>}
            <div className="modal-foot" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn" onClick={() => setNickModalOpen(false)}>
                取消
              </button>
              <button type="submit" className="btn btn-primary" disabled={busy}>
                {busy ? '保存中...' : '保存昵称'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
