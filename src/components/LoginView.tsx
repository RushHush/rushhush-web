import { useEffect, useState, type FormEvent } from 'react';
import { api, getServerBaseUrl, saveDesktopRefreshToken, setServerBaseUrl } from '../lib/api';
import { isDesktopRuntime } from '../lib/desktopBridge';
import { useAppStore } from '../store';
import { InstanceModal } from './InstanceModal';

type Mode = 'login' | 'register' | 'guest';

export function BrandMark() {
  return (
    <img
      src="/logo.png"
      alt="RushHush"
      style={{ width: 40, height: 40, borderRadius: 10, display: 'block', flexShrink: 0 }}
    />
  );
}

export function LoginView({ isAdmin }: { isAdmin: boolean }) {
  const serverInfo = useAppStore((s) => s.serverInfo);
  const setSession = useAppStore((s) => s.setSession);
  const addServerInstance = useAppStore((s) => s.addServerInstance);
  const switchServerInstance = useAppStore((s) => s.switchServerInstance);

  const desktop = isDesktopRuntime();
  const initialInvite = new URLSearchParams(window.location.search).get('invite') || '';
  const [serverUrl, setServerUrl] = useState(() => getServerBaseUrl() || 'http://127.0.0.1:8080');
  const [instanceModalOpen, setInstanceModalOpen] = useState(false);
  const allowGuest = serverInfo ? serverInfo.allowGuest : true;
  const [mode, setMode] = useState<Mode>(isAdmin ? 'login' : initialInvite ? 'register' : allowGuest ? 'guest' : 'login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState(initialInvite);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!desktop) return;
    const trimmed = serverUrl.trim();
    if (!/^https?:\/\/[^/\s]+/i.test(trimmed)) return;
    const timer = window.setTimeout(async () => {
      setServerBaseUrl(trimmed);
      try {
        const info = await api.serverInfo();
        useAppStore.setState({ serverInfo: info });
        setError('');
      } catch {
        useAppStore.setState({ serverInfo: null });
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [desktop, serverUrl]);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (desktop) setServerBaseUrl(serverUrl);
      const res =
        mode === 'login'
          ? await api.login(username, password)
          : mode === 'register'
            ? await api.register(username, displayName || username, password, inviteCode)
            : await api.guest(displayName, inviteCode || undefined);
      saveDesktopRefreshToken(res.tokens.refreshToken);
      setSession(res.user, res.tokens.accessToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : '操作失败');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="login-shell">
      <section className="login-left">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <BrandMark />
          <div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>RushHush</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {isAdmin ? '自托管服务端控制台 (/admin)' : desktop ? 'RushHush 桌面端（Pion SFU + EasyTier P2P）' : '自托管 Web 语音客户端（内嵌于服务端）'}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h1 style={{ fontSize: 34, lineHeight: 1.24, margin: 0 }}>
            {isAdmin ? '一套发行包，\n零依赖开箱管理。' : desktop ? '低延迟开黑语聊，\n支持 AI 降噪与 P2P。' : '打开链接就能聊，\n无需填写服务器地址。'}
          </h1>
          <p style={{ margin: 0, color: 'var(--text-secondary)', fontSize: 13, lineHeight: 1.6, maxWidth: 440 }}>
            {desktop
              ? '输入任意自托管 RushHush 服务端地址即可连接，内置 DeepFilterNet3 / RNNoise 原生降噪、EasyTier 直连与游戏联机。'
              : '当前页面由 rushhush-server 同源直出，自动继承 HTTPS 麦克风权限与 WSS 信令，零跨域、零版本偏差。'}
          </p>

          <div className="origin-card">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
                <div className="origin-badge-42" aria-hidden="true">
                  {(serverInfo?.name || 'RH').slice(0, 2).toUpperCase()}
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 15, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {serverInfo?.name || 'RushHush Server'}
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {desktop ? serverUrl : window.location.origin}
                  </div>
                </div>
              </div>
              <span className={`pill ${serverInfo ? 'pill-p2p' : 'pill-relay'}`}>
                {serverInfo ? '当前站点 · 在线' : '未连接'}
              </span>
            </div>
            <div className="meta-grid">
              <div className="meta-box">
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>Web 通道</span>
                <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: 'var(--accent-sfu)' }}>
                  {serverInfo?.sfuEnabled ? 'Server SFU' : '未启用'}
                </span>
              </div>
              <div className="meta-box">
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>原生端 P2P</span>
                <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: 'var(--status-p2p)' }}>
                  {serverInfo?.p2pEnabled ? 'EasyTier 可用' : '未启用'}
                </span>
              </div>
              <div className="meta-box">
                <span style={{ fontSize: 10, color: 'var(--text-muted)' }}>游戏联机</span>
                <span className="mono" style={{ fontSize: 12, fontWeight: 600, color: serverInfo?.gameLanEnabled ? 'var(--status-p2p)' : 'var(--text-muted)' }}>
                  {serverInfo?.gameLanEnabled ? '桌面/移动' : '关闭'}
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: 'var(--text-muted)' }} className="mono">
              <span>/ 客户端 · /api/v1 接口 · /ws 信令</span>
              <a href={isAdmin ? '/' : '/admin'} style={{ color: 'var(--accent-sfu)', textDecoration: 'none' }}>
                {isAdmin ? '← 返回客户端' : '管理端 /admin ↗'}
              </a>
            </div>
          </div>
        </div>

        <div className="login-left-foot">
          <button
            type="button"
            className="login-link-btn"
            onClick={() => setInstanceModalOpen(true)}
          >
            ↗ 连接到其他自托管实例
          </button>
          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            {serverInfo?.version || '0.1.0-dev'} · go:embed 同源发布
          </div>
        </div>
      </section>

      <section className="login-right">
        <form className="auth-card" onSubmit={onSubmit}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <div style={{ fontSize: 20, fontWeight: 700 }}>
                {isAdmin ? '登录管理控制台' : `加入 ${serverInfo?.name || 'RushHush'}`}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                {desktop ? '桌面端可连接任意自托管 RushHush 实例。' : '已自动锁定当前服务器，无需手动输入地址。'}
              </div>
            </div>
            {serverInfo?.allowGuest && !isAdmin && <span className="pill pill-p2p">允许访客</span>}
          </div>

          {desktop && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
              服务器地址
              <div style={{ display: 'flex', gap: 6 }}>
                <input
                  className="input mono"
                  value={serverUrl}
                  onChange={(e) => setServerUrl(e.target.value)}
                  placeholder="http://127.0.0.1:8080"
                  required
                />
                <button
                  type="button"
                  className="btn"
                  onClick={async () => {
                    setError('');
                    setServerBaseUrl(serverUrl);
                    try {
                      const info = await api.serverInfo();
                      useAppStore.setState({ serverInfo: info });
                    } catch (err) {
                      setError(err instanceof Error ? err.message : '连接服务器失败');
                    }
                  }}
                >
                  探测
                </button>
              </div>
            </label>
          )}

          {!isAdmin && (
            <div className="seg">
              <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>账号登录</button>
              <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => setMode('register')}>邀请码注册</button>
              {allowGuest && (
                <button type="button" className={mode === 'guest' ? 'active' : ''} onClick={() => setMode('guest')}>访客加入</button>
              )}
            </div>
          )}

          {initialInvite && !isAdmin && (
            <div className="notice" style={{ borderColor: 'var(--status-p2p)', background: 'var(--status-p2p-soft)', color: 'var(--status-p2p)' }}>
              <span className="mono">已自动填入邀请码：{initialInvite}</span>
            </div>
          )}

          {(mode === 'login' || mode === 'register') && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
              用户名
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="admin / linche" required />
            </label>
          )}

          {(mode === 'register' || mode === 'guest') && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
              {mode === 'guest' ? '临时显示昵称' : '显示昵称'}
              <input className="input" value={displayName} onChange={(e) => setDisplayName(e.target.value)} placeholder="你的昵称" required />
            </label>
          )}

          {(mode === 'login' || mode === 'register') && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
              密码
              <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="至少 8 位密码" required />
            </label>
          )}

          {(mode === 'register' || (mode === 'guest' && serverInfo?.registrationMode === 'invite')) && (
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
              邀请码{mode === 'guest' ? '（可选）' : ''}
              <input className="input mono" value={inviteCode} onChange={(e) => setInviteCode(e.target.value)} placeholder="RH-XXXX-XX" />
            </label>
          )}

          {error && <div className="error-text">{error}</div>}

          <button className="btn btn-primary" type="submit" disabled={submitting} style={{ padding: 12, fontSize: 13 }}>
            {submitting ? '连接中...' : mode === 'login' ? '登录进入' : mode === 'register' ? '注册并进入' : '以访客身份进入'}
          </button>

          {!isAdmin && (
            <div style={{ background: 'var(--bg-rail)', borderRadius: 6, padding: '9px 12px', fontSize: 11, color: 'var(--text-secondary)', display: 'flex', justifyContent: 'space-between' }}>
              <span>需要 EasyTier P2P 直连或游戏联机？</span>
              <span style={{ color: 'var(--status-p2p)', fontWeight: 600 }}>请使用桌面 / 移动端</span>
            </div>
          )}
        </form>
      </section>

      <InstanceModal
        open={instanceModalOpen}
        onClose={() => setInstanceModalOpen(false)}
        onAdd={(name, url) => {
          const inst = addServerInstance(name, url);
          if (desktop) {
            setServerUrl(inst.url);
          }
          void switchServerInstance(inst.id);
        }}
      />
    </div>
  );
}
