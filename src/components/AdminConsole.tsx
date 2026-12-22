import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { AdminOverview, AuditLog, Channel, GameLanSettings, Invite, User } from '../lib/protocol';
import { useAppStore } from '../store';
import { BrandMark } from './LoginView';

type AdminTab = 'overview' | 'channels' | 'users' | 'gamelan' | 'audit';

export function AdminConsole() {
  const user = useAppStore((s) => s.user);
  const logout = useAppStore((s) => s.logout);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [gameLan, setGameLan] = useState<GameLanSettings | null>(null);
  const [newChName, setNewChName] = useState('');
  const [newChMode, setNewChMode] = useState<'auto' | 'server' | 'p2p'>('auto');
  const [upstreams, setUpstreams] = useState<{ name: string; license: string; present: boolean; installedVersion: string; latestVersion?: string; updateAvailable: boolean; error?: string }[]>([]);
  const [msg, setMsg] = useState('');

  async function refreshAll() {
    const [ov, ch, us, iv, lg, gl] = await Promise.all([
      api.adminOverview(),
      api.listChannels(),
      api.adminUsers(),
      api.adminInvites(),
      api.adminAuditLogs(),
      api.adminGetGameLan(),
    ]);
    setOverview(ov);
    setChannels(ch.channels);
    setUsers(us.users);
    setInvites(iv.invites);
    setLogs(lg.logs);
    setGameLan(gl);
  }

  useEffect(() => {
    void refreshAll().catch((e) => setMsg(e instanceof Error ? e.message : '加载管理数据失败'));
  }, []);

  if (user && user.role !== 'owner' && user.role !== 'admin') {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100vh' }}>
        <div className="card" style={{ maxWidth: 420 }}>
          <h2 style={{ marginTop: 0 }}>需要管理员权限</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: 13 }}>当前账号角色为 {user.role}，无权访问 /admin 控制台。</p>
          <a href="/" className="btn btn-primary" style={{ textDecoration: 'none' }}>返回客户端</a>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-shell">
      <aside className="admin-nav">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <BrandMark />
          <div>
            <div style={{ fontWeight: 700 }}>RushHush</div>
            <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>自托管控制台</div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {([
            ['overview', '系统概览'],
            ['channels', '频道与邀请码'],
            ['users', '成员与权限'],
            ['gamelan', '游戏联机 (EasyTier)'],
            ['audit', '审计日志'],
          ] as [AdminTab, string][]).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`ch-btn ${tab === k ? 'active' : ''}`}
              onClick={() => setTab(k)}
            >
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div style={{ marginTop: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}>
          <a href="/" className="btn" style={{ textAlign: 'center', textDecoration: 'none' }}>前往客户端 (/)</a>
          <button type="button" className="btn btn-danger" onClick={() => void logout()}>退出登录</button>
        </div>
      </aside>

      <main className="admin-main">
        {msg && (
          <div className="notice">
            <span>{msg}</span>
            <button className="btn" type="button" onClick={() => setMsg('')} style={{ padding: '2px 8px' }}>关闭</button>
          </div>
        )}

        {tab === 'overview' && overview && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: 22 }}>{overview.serverInfo.name} — 系统概览</h1>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  无 Docker 发行包 · Go Supervisor 托管 LiveKit 与 EasyTier
                </div>
              </div>
              <button
                className="btn btn-primary"
                type="button"
                onClick={async () => {
                  const inv = await api.adminCreateInvite(10, 168);
                  setInvites((s) => [inv, ...s]);
                  setMsg(`已生成新邀请码：${inv.code}`);
                }}
              >
                + 生成邀请码
              </button>
            </div>

            <div className="kpi-grid">
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>在线成员</div>
                <div className="mono" style={{ fontSize: 24, fontWeight: 700, marginTop: 6 }}>{overview.onlineUsers}</div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>频道总数</div>
                <div className="mono" style={{ fontSize: 24, fontWeight: 700, marginTop: 6 }}>{overview.channelCount}</div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>活跃隔离网络</div>
                <div className="mono" style={{ fontSize: 24, fontWeight: 700, color: 'var(--status-p2p)', marginTop: 6 }}>
                  {overview.activeMesh?.length || 0}
                </div>
              </div>
              <div className="card">
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>游戏联机 (TUN)</div>
                <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: overview.serverInfo.gameLanEnabled ? 'var(--status-p2p)' : 'var(--text-muted)', marginTop: 8 }}>
                  {overview.serverInfo.gameLanEnabled ? '已启用' : '关闭'}
                </div>
              </div>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div style={{ fontSize: 14, fontWeight: 600 }}>托管子进程与上游组件</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn"
                    type="button"
                    onClick={async () => {
                      const res = await api.adminCheckUpstreams();
                      setUpstreams(res.components);
                      setMsg('已检查上游 LiveKit / EasyTier 最新版本。');
                    }}
                  >
                    检查上游更新
                  </button>
                  <button
                    className="btn btn-p2p"
                    type="button"
                    onClick={async () => {
                      setMsg('正在从官方 GitHub Release 拉取上游二进制...');
                      try {
                        const res = await api.adminUpdateUpstreams('all', 'latest');
                        setMsg(res.note || '更新完成，请重启服务生效。');
                        const check = await api.adminCheckUpstreams();
                        setUpstreams(check.components);
                      } catch (e) {
                        setMsg(e instanceof Error ? e.message : '更新失败');
                      }
                    }}
                  >
                    一键拉取 / 更新上游
                  </button>
                </div>
              </div>
              <table className="table">
                <thead><tr><th>进程</th><th>状态</th><th>备注</th></tr></thead>
                <tbody>
                  {(overview.processes || []).map((p) => (
                    <tr key={p.Name}>
                      <td className="mono" style={{ color: 'var(--text-primary)' }}>{p.Name}</td>
                      <td><span className={`pill ${p.Running ? 'pill-p2p' : 'pill-relay'}`}>{p.Running ? '运行中' : '未启动'}</span></td>
                      <td className="mono">{p.LastErr || '正常'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {upstreams.length > 0 && (
                <table className="table" style={{ marginTop: 12 }}>
                  <thead><tr><th>组件</th><th>许可证</th><th>本地状态</th><th>最新版本</th><th>结果</th></tr></thead>
                  <tbody>
                    {upstreams.map((u) => (
                      <tr key={u.name}>
                        <td className="mono" style={{ color: 'var(--text-primary)' }}>{u.name}</td>
                        <td className="mono">{u.license}</td>
                        <td>{u.present ? (u.installedVersion || '已存在') : '缺失'}</td>
                        <td className="mono">{u.latestVersion || '—'}</td>
                        <td>
                          {u.error ? (
                            <span className="pill pill-danger">{u.error.slice(0, 28)}</span>
                          ) : u.updateAvailable ? (
                            <span className="pill pill-relay">可更新</span>
                          ) : (
                            <span className="pill pill-p2p">最新</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </>
        )}

        {tab === 'channels' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <h1 style={{ margin: 0, fontSize: 22 }}>频道与邀请码</h1>
              <form
                style={{ display: 'flex', gap: 8 }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newChName.trim()) return;
                  const ch = await api.createChannel({ name: newChName.trim(), kind: 'voice', transportMode: newChMode, p2pMaxPeers: 6 });
                  setChannels((s) => [...s, ch]);
                  setNewChName('');
                  setMsg(`已创建语音频道：${ch.name}`);
                }}
              >
                <input className="input" style={{ width: 180 }} value={newChName} onChange={(e) => setNewChName(e.target.value)} placeholder="新语音频道名称" />
                <select className="input" style={{ width: 100 }} value={newChMode} onChange={(e) => setNewChMode(e.target.value as 'auto' | 'server' | 'p2p')}>
                  <option value="auto">auto</option>
                  <option value="server">server</option>
                  <option value="p2p">p2p</option>
                </select>
                <button className="btn btn-primary" type="submit">+ 创建</button>
              </form>
            </div>
            <div className="card">
              <table className="table">
                <thead><tr><th>频道</th><th>类型</th><th>传输模式</th><th>P2P 上限</th><th>人数上限</th><th>操作</th></tr></thead>
                <tbody>
                  {channels.map((ch) => (
                    <tr key={ch.id}>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{ch.name}</td>
                      <td className="mono">{ch.kind}</td>
                      <td><span className={`pill ${ch.transportMode === 'server' ? 'pill-sfu' : 'pill-p2p'}`}>{ch.transportMode}</span></td>
                      <td className="mono">{ch.p2pMaxPeers}</td>
                      <td className="mono">{ch.userLimit || '不限'}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger"
                          style={{ padding: '4px 10px' }}
                          onClick={async () => {
                            await api.deleteChannel(ch.id);
                            setChannels((s) => s.filter((c) => c.id !== ch.id));
                          }}
                        >
                          删除
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong>邀请码管理</strong>
                <button className="btn btn-primary" type="button" onClick={async () => {
                  const inv = await api.adminCreateInvite(10, 168);
                  setInvites((s) => [inv, ...s]);
                }}>+ 生成邀请码</button>
              </div>
              <table className="table">
                <thead><tr><th>邀请码</th><th>已使用</th><th>创建人</th></tr></thead>
                <tbody>
                  {invites.map((inv) => (
                    <tr key={inv.code}>
                      <td className="mono" style={{ color: 'var(--text-primary)' }}>{inv.code}</td>
                      <td className="mono">{inv.usedCount} / {inv.maxUses || '∞'}</td>
                      <td className="mono">{inv.createdBy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'users' && (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>成员与权限</h1>
            <div className="card">
              <table className="table">
                <thead><tr><th>昵称</th><th>用户名</th><th>角色</th><th>访客</th></tr></thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{u.displayName}</td>
                      <td className="mono">{u.username}</td>
                      <td><span className={`pill ${u.role === 'owner' ? 'pill-relay' : u.role === 'admin' ? 'pill-sfu' : 'pill-muted'}`}>{u.role}</span></td>
                      <td>{u.isGuest ? '是' : '否'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'gamelan' && gameLan && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: 22 }}>游戏局域网联机（EasyTier）</h1>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  仅下发 Desktop 与 Mobile 端（Web 客户端不启用）。默认一房一网隔离（--relay-network-whitelist + --private-mode）。
                </div>
              </div>
              <button
                className="btn btn-p2p"
                type="button"
                onClick={async () => {
                  const saved = await api.adminUpdateGameLan(gameLan);
                  setGameLan(saved);
                  setMsg('游戏联机配置已保存并持久化。');
                }}
              >
                保存配置
              </button>
            </div>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 680 }}>
              {[
                ['enabled', '允许游戏虚拟局域网联机 (TUN)'],
                ['isolateByChannel', '按语音频道隔离虚拟网（一房一网）'],
                ['allowGuests', '允许访客加入联机网段'],
                ['kcpProxy', '启用 KCP 弱网加速'],
                ['latencyFirst', '启用延迟优先路由 (latency_first)'],
              ].map(([key, label]) => (
                <label key={key} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={Boolean(gameLan[key as keyof GameLanSettings])}
                    onChange={(e) => setGameLan({ ...gameLan, [key]: e.target.checked })}
                  />
                </label>
              ))}
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                联机网段 CIDR
                <input className="input mono" value={gameLan.cidr} onChange={(e) => setGameLan({ ...gameLan, cidr: e.target.value })} />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: 'var(--text-secondary)' }}>
                MTU
                <input className="input mono" type="number" value={gameLan.mtu} onChange={(e) => setGameLan({ ...gameLan, mtu: Number(e.target.value) })} />
              </label>
            </div>
          </>
        )}

        {tab === 'audit' && (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>安全与管理审计日志</h1>
            <div className="card">
              <table className="table">
                <thead><tr><th>时间</th><th>操作者</th><th>事件</th><th>目标</th></tr></thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td className="mono">{new Date(l.createdAt).toLocaleString()}</td>
                      <td className="mono">{l.actorId}</td>
                      <td><span className={`pill ${l.action.includes('kick') || l.action.includes('failed') ? 'pill-danger' : 'pill-sfu'}`}>{l.action}</span></td>
                      <td className="mono">{l.targetId}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
