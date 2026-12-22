import { useState, type FormEvent } from 'react';
import { normalizeServerUrl } from '../lib/instances';

interface InstanceModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (name: string, url: string) => void;
}

export function InstanceModal({ open, onClose, onAdd }: InstanceModalProps) {
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    const norm = normalizeServerUrl(url);
    if (!norm || !/^https?:\/\/[^/\s]+/i.test(norm)) {
      setError('请输入有效的服务器地址，例如 https://voice.example.com');
      return;
    }
    onAdd(name.trim() || norm.replace(/^https?:\/\//i, ''), norm);
    setName('');
    setUrl('');
    setError('');
    onClose();
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal-card modal-card-sm" onClick={(e) => e.stopPropagation()} onSubmit={onSubmit}>
        <div className="modal-head">
          <strong>添加服务器实例</strong>
          <button type="button" className="modal-close" onClick={onClose} aria-label="关闭">×</button>
        </div>
        <label className="field-label">
          实例名称
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例如：好友开黑服"
          />
        </label>
        <label className="field-label">
          服务器地址
          <input
            className="input mono"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://voice.example.com"
            autoFocus
            required
          />
        </label>
        {error && <div className="error-text">{error}</div>}
        <div className="modal-foot">
          <span />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn" onClick={onClose}>取消</button>
            <button type="submit" className="btn btn-primary">保存实例</button>
          </div>
        </div>
      </form>
    </div>
  );
}
