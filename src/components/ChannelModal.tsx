import { useEffect, useState, type FormEvent } from 'react';
import type { AudioProfile, CreateChannelInput, TransportMode } from '../lib/protocol';

interface ChannelModalProps {
  open: boolean;
  initialKind?: 'voice' | 'text';
  onClose: () => void;
  onCreate: (payload: CreateChannelInput) => Promise<void>;
}

export function ChannelModal({
  open,
  initialKind = 'voice',
  onClose,
  onCreate,
}: ChannelModalProps) {
  const [name, setName] = useState('');
  const [kind, setKind] = useState<'voice' | 'text'>(initialKind);
  const [transportMode, setTransportMode] = useState<TransportMode>('auto');
  const [p2pMaxPeers, setP2pMaxPeers] = useState(6);
  const [userLimit, setUserLimit] = useState(0);
  const [audioProfile, setAudioProfile] = useState<AudioProfile>('voice');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setError('');
    setName('');
    setKind(initialKind);
    setTransportMode('auto');
    setP2pMaxPeers(6);
    setUserLimit(0);
    setAudioProfile('voice');
    setPassword('');
  }, [open, initialKind]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('请输入频道名称');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onCreate({
        name: trimmed,
        kind,
        ...(kind === 'voice'
          ? {
              transportMode,
              p2pMaxPeers: Math.max(2, Math.min(16, p2pMaxPeers)),
              userLimit: Math.max(0, Math.min(64, userLimit)),
              audioProfile,
              ...(password.trim() ? { password: password.trim() } : {}),
            }
          : {}),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : '创建失败');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal-card ch-create-416" onClick={(e) => e.stopPropagation()} onSubmit={onSubmit}>
        <div className="modal-head">
          <strong>创建频道</strong>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">×</button>
        </div>

        <div className="field-label">
          频道类型
          <div className="ch-radio-stack">
            <button
              type="button"
              className={`ch-radio-card ${kind === 'voice' ? 'active' : ''}`}
              onClick={() => setKind('voice')}
            >
              <div className="ch-radio-copy">
                <span className="ch-radio-title">语音频道</span>
                <span className="ch-radio-desc">支持 Server SFU 与 EasyTier P2P 双模</span>
              </div>
              <span className={`op-radio ${kind === 'voice' ? 'active' : ''}`} />
            </button>
            <button
              type="button"
              className={`ch-radio-card ${kind === 'text' ? 'active' : ''}`}
              onClick={() => setKind('text')}
            >
              <div className="ch-radio-copy">
                <span className="ch-radio-title"># 文字频道</span>
                <span className="ch-radio-desc">Markdown 聊天、附件上传与精华置顶</span>
              </div>
              <span className={`op-radio ${kind === 'text' ? 'active' : ''}`} />
            </button>
          </div>
        </div>

        <label className="field-label">
          频道名称
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder={kind === 'voice' ? '例如：周末五排房' : '例如：战利品分享'}
            maxLength={64}
            autoFocus
            required
          />
        </label>

        {kind === 'voice' && (
          <>
            <div className="modal-row-2">
              <label className="field-label">
                传输模式
                <select className="input" value={transportMode} onChange={(e) => setTransportMode(e.target.value as TransportMode)}>
                  <option value="auto">auto（智能双模）</option>
                  <option value="server">server（强制 SFU）</option>
                  <option value="p2p">p2p（优先 EasyTier）</option>
                </select>
              </label>
              <label className="field-label">
                音质上限（4 档）
                <select className="input" value={audioProfile} onChange={(e) => setAudioProfile(e.target.value as AudioProfile)}>
                  <option value="low">Low（省流 32k · 40ms）</option>
                  <option value="voice">Voice（标准人声 64k）</option>
                  <option value="high">High（高清语音 96k）</option>
                  <option value="music">Music（高保真音乐 128k）</option>
                </select>
              </label>
            </div>

            <div className="modal-row-2">
              <label className="field-label">
                P2P 上限人数 (2–16)
                <input
                  className="input mono"
                  type="number"
                  min={2}
                  max={16}
                  disabled={transportMode === 'server'}
                  value={p2pMaxPeers}
                  onChange={(e) => setP2pMaxPeers(Number(e.target.value))}
                />
              </label>
              <label className="field-label">
                人数上限 (0 = 不限，最多 64)
                <input
                  className="input mono"
                  type="number"
                  min={0}
                  max={64}
                  value={Math.min(64, Math.max(0, userLimit))}
                  onChange={(e) => setUserLimit(Math.max(0, Math.min(64, Number(e.target.value) || 0)))}
                />
              </label>
            </div>

            <label className="field-label">
              访问密码（可选）
              <input
                className="input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="留空则无需密码"
              />
            </label>
          </>
        )}

        {error && <div className="error-text">{error}</div>}

        <div className="modal-foot" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn" onClick={onClose}>取消</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? '创建中...' : '创建频道'}
          </button>
        </div>
      </form>
    </div>
  );
}
