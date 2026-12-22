import { useEffect, useState, type FormEvent } from 'react';
import type { Channel } from '../lib/protocol';

interface ChannelPasswordModalProps {
  channel: Channel | null;
  error?: string;
  onClose: () => void;
  onSubmit: (channel: Channel, password: string) => Promise<void>;
}

export function ChannelPasswordModal({ channel, error, onClose, onSubmit }: ChannelPasswordModalProps) {
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (channel) setPassword('');
  }, [channel]);

  useEffect(() => {
    if (!channel) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [channel, onClose]);

  if (!channel) return null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!channel || !password) return;
    setSubmitting(true);
    try {
      await onSubmit(channel, password);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal-card modal-card-sm" onClick={(e) => e.stopPropagation()} onSubmit={handleSubmit}>
        <div className="modal-head">
          <strong>输入频道密码</strong>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">×</button>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
          语音频道 <strong style={{ color: 'var(--text-primary)' }}>{channel.name}</strong> 已启用密码保护。
        </div>
        <label className="field-label">
          频道密码
          <input
            className="input"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="请输入访问密码"
            autoFocus
            required
          />
        </label>
        {error && <div className="error-text">{error}</div>}
        <div className="modal-foot">
          <span />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>取消</button>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              {submitting ? '校验中...' : '验证并加入'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
