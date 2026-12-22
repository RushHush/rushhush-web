import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type {
  AdminOverview,
  AuditLog,
  Channel,
  GameLanSettings,
  Invite,
  ProcessLogLine,
  Role,
  ServerSettings,
  TransportMode,
  UpstreamComponent,
  User,
} from '../lib/protocol';
import { useAppStore } from '../store';
import { AdminStorageTab } from './AdminStorageTab';
import { BrandMark } from './LoginView';

type AdminTab = 'overview' | 'channels' | 'users' | 'settings' | 'storage' | 'logs' | 'gamelan' | 'audit' | 'backup';

export function AdminConsole() {
  const user = useAppStore((s) => s.user);
  const logout = useAppStore((s) => s.logout);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [users, setUsers] = useState<User[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [gameLan, setGameLan] = useState<GameLanSettings | null>(null);
  const [settings, setSettings] = useState<ServerSettings | null>(null);
  const [bootstrapText, setBootstrapText] = useState('');

  // Process logs state
  const [logLines, setLogLines] = useState<ProcessLogLine[]>([]);
  const [logSource, setLogSource] = useState('');
  const [logLimit, setLogLimit] = useState(200);
  const [autoRefreshLogs, setAutoRefreshLogs] = useState(true);

  // Channel create & inline edit state
  const [newChName, setNewChName] = useState('');
  const [newChKind, setNewChKind] = useState<'voice' | 'text'>('voice');
  const [newChMode, setNewChMode] = useState<TransportMode>('auto');
  const [newChMaxPeers, setNewChMaxPeers] = useState(6);
  const [newChLimit, setNewChLimit] = useState(0);
  const [editingChId, setEditingChId] = useState<string | null>(null);
  const [editChDraft, setEditChDraft] = useState<{
    name: string;
    transportMode: TransportMode;
    p2pMaxPeers: number;
    userLimit: number;
    password: string;
  }>({ name: '', transportMode: 'auto', p2pMaxPeers: 6, userLimit: 0, password: '' });

  // User create & inline edit state
  const [newUsername, setNewUsername] = useState('');
  const [newDisplayName, setNewDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<Role>('member');
  const [editingUserId, setEditingUserId] = useState<string | null>(null);
  const [editUserDraft, setEditUserDraft] = useState<{ displayName: string; role: Role; banned: boolean }>({
    displayName: '',
    role: 'member',
    banned: false,
  });

  // Upstreams & backup
  const [upstreams, setUpstreams] = useState<UpstreamComponent[]>([]);
  const [backingUp, setBackingUp] = useState(false);
  const [msg, setMsg] = useState('');
  const [errMsg, setErrMsg] = useState('');

  async function refreshAll() {
    const [ov, ch, us, iv, lg, gl, st] = await Promise.all([
      api.adminOverview(),
      api.listChannels(),
      api.adminUsers(),
      api.adminInvites(),
      api.adminAuditLogs(),
      api.adminGetGameLan(),
      api.adminGetSettings(),
    ]);
    setOverview(ov);
    setChannels(ch.channels);
    setUsers(us.users);
    setInvites(iv.invites);
    setAuditLogs(lg.logs);
    setGameLan(gl);
    setSettings(st);
    setBootstrapText((st.extraBootstrapPeers || []).join('\n'));
  }

  async function fetchLogs(source = logSource, limit = logLimit) {
    try {
      const res = await api.adminLogs(source, limit);
      setLogLines(res.lines || []);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : '读取实时日志失败');
    }
  }

  useEffect(() => {
    void refreshAll().catch((e) => setErrMsg(e instanceof Error ? e.message : '加载管理数据失败'));
  }, []);

  useEffect(() => {
    if (tab !== 'logs') return;
    void fetchLogs(logSource, logLimit);
    void api.adminOverview().then(setOverview).catch(() => undefined);
    if (!autoRefreshLogs) return;
    const id = window.setInterval(() => {
      void fetchLogs(logSource, logLimit);
    }, 3000);
    return () => window.clearInterval(id);
  }, [tab, logSource, logLimit, autoRefreshLogs]);

  function startEditChannel(ch: Channel) {
    setEditingChId(ch.id);
    setEditChDraft({
      name: ch.name,
      transportMode: ch.transportMode,
      p2pMaxPeers: ch.p2pMaxPeers || 6,
      userLimit: ch.userLimit || 0,
      password: '',
    });
  }

  function startEditUser(u: User) {
    setEditingUserId(u.id);
    setEditUserDraft({
      displayName: u.displayName,
      role: u.role,
      banned: Boolean(u.banned),
    });
  }

  async function onCreateUser(e: FormEvent) {
    e.preventDefault();
    setErrMsg('');
    try {
      const created = await api.adminCreateUser({
        username: newUsername.trim(),
        displayName: newDisplayName.trim() || newUsername.trim(),
        password: newPassword,
        role: newRole,
      });
      setUsers((s) => [...s, created]);
      setNewUsername('');
      setNewDisplayName('');
      setNewPassword('');
      setNewRole('member');
      setMsg(`已新建账号：${created.username} (${created.role})`);
    } catch (err) {
      setErrMsg(err instanceof Error ? err.message : '创建用户失败');
    }
  }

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

  const logSources = Array.from(
    new Set(['server', 'sfu', 'easytier', ...(overview?.processes || []).map((p) => p.Name), ...logLines.map((l) => l.source)].filter(Boolean)),
  );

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
            ['settings', '系统设置与网络'],
            ['storage', '文件与对象存储'],
            ['logs', '子进程与实时日志'],
            ['gamelan', '游戏联机 (EasyTier)'],
            ['backup', '备份与升级'],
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
          <div className="notice" style={{ borderColor: 'var(--status-p2p)', background: 'var(--status-p2p-soft)', color: 'var(--status-p2p)' }}>
            <span>{msg}</span>
            <button className="btn" type="button" onClick={() => setMsg('')} style={{ padding: '2px 8px' }}>关闭</button>
          </div>
        )}
        {errMsg && (
          <div className="notice" style={{ borderColor: 'var(--status-danger)', background: 'var(--status-danger-soft)', color: 'var(--status-danger)' }}>
            <span>{errMsg}</span>
            <button className="btn" type="button" onClick={() => setErrMsg('')} style={{ padding: '2px 8px' }}>关闭</button>
          </div>
        )}

        {tab === 'overview' && overview && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: 22 }}>{overview.serverInfo.name} — 系统概览</h1>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  无 Docker 发行包 · 内嵌 Pion WebRTC 音频 SFU + Go Supervisor 托管 EasyTier
                </div>
              </div>
              <button
                className="btn btn-primary"
                type="button"
                onClick={async () => {
                  try {
                    const inv = await api.adminCreateInvite(10, 168);
                    setInvites((s) => [inv, ...s]);
                    setMsg(`已生成新邀请码：${inv.code}`);
                  } catch (e) {
                    setErrMsg(e instanceof Error ? e.message : '生成邀请码失败');
                  }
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
                <div style={{ fontSize: 14, fontWeight: 600 }}>托管子进程与快捷入口</div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="btn" type="button" onClick={() => setTab('logs')}>查看实时日志</button>
                  <button className="btn btn-p2p" type="button" onClick={() => setTab('backup')}>备份与升级</button>
                </div>
              </div>
              <table className="table">
                <thead><tr><th>进程</th><th>状态</th><th>备注</th><th>操作</th></tr></thead>
                <tbody>
                  {(overview.processes || []).map((p) => (
                    <tr key={p.Name}>
                      <td className="mono" style={{ color: 'var(--text-primary)' }}>{p.Name}</td>
                      <td><span className={`pill ${p.Running ? 'pill-p2p' : 'pill-relay'}`}>{p.Running ? '运行中' : '未启动'}</span></td>
                      <td className="mono">{p.LastErr || '正常'}</td>
                      <td>
                        <button
                          type="button"
                          className="btn"
                          style={{ padding: '4px 10px' }}
                          onClick={async () => {
                            try {
                              await api.adminRestartProcess(p.Name);
                              setMsg(`已发送重启指令：${p.Name}`);
                              window.setTimeout(() => void api.adminOverview().then(setOverview).catch(() => undefined), 800);
                            } catch (e) {
                              setErrMsg(e instanceof Error ? e.message : '重启进程失败');
                            }
                          }}
                        >
                          重启
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'channels' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
              <h1 style={{ margin: 0, fontSize: 22 }}>频道与邀请码</h1>
              <form
                style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!newChName.trim()) return;
                  try {
                    const ch = await api.createChannel({
                      name: newChName.trim(),
                      kind: newChKind,
                      transportMode: newChMode,
                      p2pMaxPeers: Math.max(2, Math.min(16, newChMaxPeers)),
                      userLimit: Math.max(0, newChLimit),
                    });
                    setChannels((s) => [...s, ch]);
                    setNewChName('');
                    setMsg(`已创建频道：${ch.name}`);
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : '创建频道失败');
                  }
                }}
              >
                <input className="input" style={{ width: 160 }} value={newChName} onChange={(e) => setNewChName(e.target.value)} placeholder="新频道名称" />
                <select className="input" style={{ width: 92 }} value={newChKind} onChange={(e) => setNewChKind(e.target.value as 'voice' | 'text')}>
                  <option value="voice">voice</option>
                  <option value="text">text</option>
                </select>
                <select className="input" style={{ width: 92 }} value={newChMode} onChange={(e) => setNewChMode(e.target.value as TransportMode)}>
                  <option value="auto">auto</option>
                  <option value="server">server</option>
                  <option value="p2p">p2p</option>
                </select>
                <input className="input mono" style={{ width: 72 }} type="number" min={2} max={16} value={newChMaxPeers} onChange={(e) => setNewChMaxPeers(Number(e.target.value))} title="P2P 上限" />
                <input className="input mono" style={{ width: 72 }} type="number" min={0} value={newChLimit} onChange={(e) => setNewChLimit(Number(e.target.value))} title="人数上限 (0=不限)" />
                <button className="btn btn-primary" type="submit">+ 创建</button>
              </form>
            </div>
            <div className="card">
              <table className="table">
                <thead><tr><th>频道</th><th>类型</th><th>传输模式</th><th>P2P 上限</th><th>人数上限</th><th>密码</th><th>操作</th></tr></thead>
                <tbody>
                  {channels.map((ch) => {
                    const editing = editingChId === ch.id;
                    return (
                      <tr key={ch.id}>
                        <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                          {editing ? (
                            <input
                              className="input"
                              style={{ padding: '4px 8px', width: 150 }}
                              value={editChDraft.name}
                              onChange={(e) => setEditChDraft({ ...editChDraft, name: e.target.value })}
                            />
                          ) : (
                            ch.name
                          )}
                        </td>
                        <td className="mono">{ch.kind}</td>
                        <td>
                          {editing ? (
                            <select
                              className="input"
                              style={{ padding: '4px 6px', width: 92 }}
                              value={editChDraft.transportMode}
                              onChange={(e) => setEditChDraft({ ...editChDraft, transportMode: e.target.value as TransportMode })}
                            >
                              <option value="auto">auto</option>
                              <option value="server">server</option>
                              <option value="p2p">p2p</option>
                            </select>
                          ) : (
                            <span className={`pill ${ch.transportMode === 'server' ? 'pill-sfu' : 'pill-p2p'}`}>{ch.transportMode}</span>
                          )}
                        </td>
                        <td className="mono">
                          {editing ? (
                            <input
                              className="input mono"
                              style={{ padding: '4px 6px', width: 64 }}
                              type="number"
                              min={2}
                              max={16}
                              value={editChDraft.p2pMaxPeers}
                              onChange={(e) => setEditChDraft({ ...editChDraft, p2pMaxPeers: Number(e.target.value) })}
                            />
                          ) : (
                            ch.p2pMaxPeers
                          )}
                        </td>
                        <td className="mono">
                          {editing ? (
                            <input
                              className="input mono"
                              style={{ padding: '4px 6px', width: 64 }}
                              type="number"
                              min={0}
                              value={editChDraft.userLimit}
                              onChange={(e) => setEditChDraft({ ...editChDraft, userLimit: Number(e.target.value) })}
                            />
                          ) : (
                            ch.userLimit || '不限'
                          )}
                        </td>
                        <td>
                          {editing ? (
                            <input
                              className="input"
                              style={{ padding: '4px 6px', width: 110 }}
                              type="password"
                              value={editChDraft.password}
                              onChange={(e) => setEditChDraft({ ...editChDraft, password: e.target.value })}
                              placeholder="留空不改"
                            />
                          ) : ch.hasPassword ? (
                            <span className="pill pill-relay">已加密</span>
                          ) : (
                            <span style={{ color: 'var(--text-muted)' }}>无</span>
                          )}
                        </td>
                        <td>
                          <div style={{ display: 'flex', gap: 6 }}>
                            {editing ? (
                              <>
                                <button
                                  type="button"
                                  className="btn btn-p2p"
                                  style={{ padding: '4px 10px' }}
                                  onClick={async () => {
                                    try {
                                      const updated = await api.updateChannel(ch.id, {
                                        name: editChDraft.name.trim() || ch.name,
                                        transportMode: editChDraft.transportMode,
                                        p2pMaxPeers: editChDraft.p2pMaxPeers,
                                        userLimit: editChDraft.userLimit,
                                        ...(editChDraft.password.trim() ? { password: editChDraft.password.trim() } : {}),
                                      });
                                      setChannels((s) => s.map((c) => (c.id === updated.id ? updated : c)));
                                      setEditingChId(null);
                                      setMsg(`已更新频道：${updated.name}`);
                                    } catch (err) {
                                      setErrMsg(err instanceof Error ? err.message : '更新频道失败');
                                    }
                                  }}
                                >
                                  保存
                                </button>
                                <button type="button" className="btn" style={{ padding: '4px 10px' }} onClick={() => setEditingChId(null)}>
                                  取消
                                </button>
                              </>
                            ) : (
                              <>
                                <button type="button" className="btn" style={{ padding: '4px 10px' }} onClick={() => startEditChannel(ch)}>
                                  编辑
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-danger"
                                  style={{ padding: '4px 10px' }}
                                  onClick={async () => {
                                    if (!window.confirm(`确认删除频道「${ch.name}」吗？`)) return;
                                    try {
                                      await api.deleteChannel(ch.id);
                                      setChannels((s) => s.filter((c) => c.id !== ch.id));
                                      setMsg(`已删除频道：${ch.name}`);
                                    } catch (err) {
                                      setErrMsg(err instanceof Error ? err.message : '删除频道失败');
                                    }
                                  }}
                                >
                                  删除
                                </button>
                              </>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <strong>邀请码管理</strong>
                <button className="btn btn-primary" type="button" onClick={async () => {
                  try {
                    const inv = await api.adminCreateInvite(10, 168);
                    setInvites((s) => [inv, ...s]);
                    setMsg(`已生成邀请码：${inv.code}`);
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : '生成邀请码失败');
                  }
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
            <form className="card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }} onSubmit={onCreateUser}>
              <label className="field-label" style={{ width: 150 }}>
                用户名
                <input className="input" value={newUsername} onChange={(e) => setNewUsername(e.target.value)} placeholder="new_user" required />
              </label>
              <label className="field-label" style={{ width: 150 }}>
                显示昵称
                <input className="input" value={newDisplayName} onChange={(e) => setNewDisplayName(e.target.value)} placeholder="新成员昵称" />
              </label>
              <label className="field-label" style={{ width: 160 }}>
                初始密码
                <input className="input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="至少 8 位" required />
              </label>
              <label className="field-label" style={{ width: 120 }}>
                角色
                <select className="input" value={newRole} onChange={(e) => setNewRole(e.target.value as Role)}>
                  <option value="member">member</option>
                  <option value="moderator">moderator</option>
                  <option value="admin">admin</option>
                  <option value="owner">owner</option>
                </select>
              </label>
              <button type="submit" className="btn btn-primary" style={{ height: 38 }}>+ 新建账号</button>
            </form>

            <div className="card">
              <table className="table">
                <thead><tr><th>昵称</th><th>用户名</th><th>角色</th><th>状态</th><th>访客</th><th>操作</th></tr></thead>
                <tbody>
                  {users.map((u) => {
                    const editing = editingUserId === u.id;
                    return (
                      <tr key={u.id}>
                        <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                          {editing ? (
                            <input
                              className="input"
                              style={{ padding: '4px 8px', width: 150 }}
                              value={editUserDraft.displayName}
                              onChange={(e) => setEditUserDraft({ ...editUserDraft, displayName: e.target.value })}
                            />
                          ) : (
                            u.displayName
                          )}
                        </td>
                        <td className="mono">{u.username}</td>
                        <td>
                          {editing ? (
                            <select
                              className="input"
                              style={{ padding: '4px 6px', width: 112 }}
                              value={editUserDraft.role}
                              onChange={(e) => setEditUserDraft({ ...editUserDraft, role: e.target.value as Role })}
                            >
                              <option value="member">member</option>
                              <option value="moderator">moderator</option>
                              <option value="admin">admin</option>
                              <option value="owner">owner</option>
                            </select>
                          ) : (
                            <span className={`pill ${u.role === 'owner' ? 'pill-relay' : u.role === 'admin' ? 'pill-sfu' : u.role === 'moderator' ? 'pill-p2p' : 'pill-muted'}`}>
                              {u.role}
                            </span>
                          )}
                        </td>
                        <td>
                          {editing ? (
                            <label className="inline-check" style={{ fontSize: 12 }}>
                              <input
                                type="checkbox"
                                checked={editUserDraft.banned}
                                onChange={(e) => setEditUserDraft({ ...editUserDraft, banned: e.target.checked })}
                              />
                              <span>封禁</span>
                            </label>
                          ) : u.banned ? (
                            <span className="pill pill-danger">已封禁</span>
                          ) : (
                            <span className="pill pill-p2p">正常</span>
                          )}
                        </td>
                        <td>{u.isGuest ? '是' : '否'}</td>
                        <td>
                          {editing ? (
                            <div style={{ display: 'flex', gap: 6 }}>
                              <button
                                type="button"
                                className="btn btn-p2p"
                                style={{ padding: '4px 10px' }}
                                onClick={async () => {
                                  try {
                                    const updated = await api.adminUpdateUser(u.id, {
                                      displayName: editUserDraft.displayName.trim() || u.displayName,
                                      role: editUserDraft.role,
                                      banned: editUserDraft.banned,
                                    });
                                    setUsers((s) => s.map((x) => (x.id === updated.id ? updated : x)));
                                    setEditingUserId(null);
                                    setMsg(`已更新成员：${updated.username}`);
                                  } catch (err) {
                                    setErrMsg(err instanceof Error ? err.message : '更新成员失败');
                                  }
                                }}
                              >
                                保存
                              </button>
                              <button type="button" className="btn" style={{ padding: '4px 10px' }} onClick={() => setEditingUserId(null)}>
                                取消
                              </button>
                            </div>
                          ) : (
                            <button type="button" className="btn" style={{ padding: '4px 10px' }} onClick={() => startEditUser(u)}>
                              编辑
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === 'settings' && settings && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div>
                <h1 style={{ margin: 0, fontSize: 22 }}>系统设置与网络</h1>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  配置实例公开信息、注册准入策略、默认语音传输模式与 EasyTier 引导节点。
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={async () => {
                  try {
                    const peers = bootstrapText
                      .split(/\r?\n|,/)
                      .map((s) => s.trim())
                      .filter(Boolean);
                    const saved = await api.adminUpdateSettings({
                      ...settings,
                      defaultP2pMaxPeers: Math.max(2, Math.min(16, settings.defaultP2pMaxPeers)),
                      extraBootstrapPeers: peers,
                    });
                    setSettings(saved);
                    setBootstrapText((saved.extraBootstrapPeers || []).join('\n'));
                    setMsg('系统设置已保存并生效。');
                    void api.adminOverview().then(setOverview).catch(() => undefined);
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : '保存系统设置失败');
                  }
                }}
              >
                保存设置
              </button>
            </div>

            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 680 }}>
              <label className="field-label">
                实例名称
                <input
                  className="input"
                  value={settings.name}
                  onChange={(e) => setSettings({ ...settings, name: e.target.value })}
                />
              </label>

              <div className="modal-row-2">
                <label className="field-label">
                  注册模式
                  <select
                    className="input"
                    value={settings.registrationMode}
                    onChange={(e) => setSettings({ ...settings, registrationMode: e.target.value as ServerSettings['registrationMode'] })}
                  >
                    <option value="open">open（开放注册）</option>
                    <option value="invite">invite（仅邀请码）</option>
                    <option value="closed">closed（关闭注册）</option>
                  </select>
                </label>

                <label className="field-label">
                  最大用户数
                  <input
                    className="input mono"
                    type="number"
                    min={1}
                    value={settings.maxUsers}
                    onChange={(e) => setSettings({ ...settings, maxUsers: Number(e.target.value) })}
                  />
                </label>
              </div>

              <label className="inline-switch-row">
                <div>
                  <div style={{ fontSize: 13 }}>允许访客临时加入</div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>关闭后客户端隐藏“访客加入”入口</div>
                </div>
                <input
                  type="checkbox"
                  checked={settings.allowGuest}
                  onChange={(e) => setSettings({ ...settings, allowGuest: e.target.checked })}
                />
              </label>

              <div className="modal-row-2">
                <label className="field-label">
                  默认语音传输模式
                  <select
                    className="input"
                    value={settings.defaultTransportMode}
                    onChange={(e) => setSettings({ ...settings, defaultTransportMode: e.target.value as TransportMode })}
                  >
                    <option value="auto">auto（智能双模）</option>
                    <option value="server">server（强制 Server SFU）</option>
                    <option value="p2p">p2p（优先 EasyTier P2P）</option>
                  </select>
                </label>

                <label className="field-label">
                  默认 P2P 上限人数 (2–16)
                  <input
                    className="input mono"
                    type="number"
                    min={2}
                    max={16}
                    value={settings.defaultP2pMaxPeers}
                    onChange={(e) => setSettings({ ...settings, defaultP2pMaxPeers: Number(e.target.value) })}
                  />
                </label>
              </div>

              <label className="field-label">
                额外 EasyTier 引导节点（每行一个 URI）
                <textarea
                  className="input mono"
                  rows={4}
                  value={bootstrapText}
                  onChange={(e) => setBootstrapText(e.target.value)}
                  placeholder="tcp://peer.example.com:11010"
                />
              </label>
            </div>
          </>
        )}

        {tab === 'storage' && (
          <AdminStorageTab
            onSuccess={(message) => {
              setErrMsg('');
              setMsg(message);
            }}
            onError={(message) => {
              if (message) setMsg('');
              setErrMsg(message);
            }}
          />
        )}

        {tab === 'logs' && (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
              <h1 style={{ margin: 0, fontSize: 22 }}>子进程与实时日志</h1>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <select className="input" style={{ width: 130 }} value={logSource} onChange={(e) => setLogSource(e.target.value)}>
                  <option value="">全部来源</option>
                  {logSources.map((src) => (
                    <option key={src} value={src}>{src}</option>
                  ))}
                </select>
                <select className="input mono" style={{ width: 96 }} value={logLimit} onChange={(e) => setLogLimit(Number(e.target.value))}>
                  <option value={100}>100 行</option>
                  <option value={200}>200 行</option>
                  <option value={500}>500 行</option>
                </select>
                <label className="inline-check" style={{ fontSize: 12 }}>
                  <input type="checkbox" checked={autoRefreshLogs} onChange={(e) => setAutoRefreshLogs(e.target.checked)} />
                  <span>自动刷新 (3s)</span>
                </label>
                <button type="button" className="btn" onClick={() => void fetchLogs(logSource, logLimit)}>
                  刷新日志
                </button>
              </div>
            </div>

            <div className="card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8 }}>托管子进程</div>
              <table className="table">
                <thead><tr><th>进程</th><th>状态</th><th>备注</th><th>操作</th></tr></thead>
                <tbody>
                  {(overview?.processes || []).length === 0 ? (
                    <tr><td colSpan={4} style={{ color: 'var(--text-muted)' }}>当前无托管子进程报告</td></tr>
                  ) : (
                    (overview?.processes || []).map((p) => (
                      <tr key={p.Name}>
                        <td className="mono" style={{ color: 'var(--text-primary)' }}>{p.Name}</td>
                        <td><span className={`pill ${p.Running ? 'pill-p2p' : 'pill-relay'}`}>{p.Running ? '运行中' : '未启动'}</span></td>
                        <td className="mono">{p.LastErr || '正常'}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-p2p"
                            style={{ padding: '4px 10px' }}
                            onClick={async () => {
                              try {
                                await api.adminRestartProcess(p.Name);
                                setMsg(`已触发平滑重启：${p.Name}`);
                                window.setTimeout(() => {
                                  void api.adminOverview().then(setOverview).catch(() => undefined);
                                  void fetchLogs(logSource, logLimit);
                                }, 800);
                              } catch (err) {
                                setErrMsg(err instanceof Error ? err.message : '重启失败');
                              }
                            }}
                          >
                            重启进程
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            <div className="card log-console mono">
              {logLines.length === 0 ? (
                <div style={{ color: 'var(--text-muted)', padding: 12 }}>暂无匹配的日志记录。</div>
              ) : (
                logLines.map((line, idx) => {
                  const lvl = (line.level || 'INFO').toUpperCase();
                  const color =
                    lvl.includes('ERR') || lvl.includes('FATAL')
                      ? 'var(--status-danger)'
                      : lvl.includes('WARN')
                        ? 'var(--status-relay)'
                        : 'var(--text-secondary)';
                  return (
                    <div key={`${line.ts}-${idx}`} className="log-line">
                      <span className="log-ts">{line.ts ? new Date(line.ts).toLocaleTimeString() : '--:--:--'}</span>
                      <span className="log-src">[{line.source || 'sys'}]</span>
                      <span className="log-lvl" style={{ color }}>{lvl}</span>
                      <span className="log-msg">{line.message}</span>
                    </div>
                  );
                })
              )}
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
                  try {
                    const saved = await api.adminUpdateGameLan(gameLan);
                    setGameLan(saved);
                    setMsg('游戏联机配置已保存并持久化。');
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : '保存失败');
                  }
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
              <label className="field-label">
                联机网段 CIDR
                <input className="input mono" value={gameLan.cidr} onChange={(e) => setGameLan({ ...gameLan, cidr: e.target.value })} />
              </label>
              <label className="field-label">
                MTU
                <input className="input mono" type="number" value={gameLan.mtu} onChange={(e) => setGameLan({ ...gameLan, mtu: Number(e.target.value) })} />
              </label>
            </div>
          </>
        )}

        {tab === 'backup' && (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>备份与升级</h1>

            <div className="card" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 15, fontWeight: 600 }}>一键数据备份</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
                  服务端实时生成一致性 SQLite 快照（VACUUM INTO）并打包 config.yaml 为 .tar.gz 下载。
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={backingUp}
                onClick={async () => {
                  setBackingUp(true);
                  setErrMsg('');
                  try {
                    const name = await api.adminDownloadBackup();
                    setMsg(`备份已开始下载：${name}`);
                  } catch (err) {
                    setErrMsg(err instanceof Error ? err.message : '生成备份失败');
                  } finally {
                    setBackingUp(false);
                  }
                }}
              >
                {backingUp ? '正在打包...' : '下载备份 (.tar.gz)'}
              </button>
            </div>

            <div className="card">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                <div>
                  <div style={{ fontSize: 15, fontWeight: 600 }}>上游组件检查与更新</div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>
                    检查并拉取 EasyTier 等独立托管二进制的最新官方 Release。
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button
                    className="btn"
                    type="button"
                    onClick={async () => {
                      try {
                        const res = await api.adminCheckUpstreams();
                        setUpstreams(res.components);
                        setMsg('已检查上游 EasyTier 最新版本。');
                      } catch (e) {
                        setErrMsg(e instanceof Error ? e.message : '检查上游更新失败');
                      }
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
                        setErrMsg(e instanceof Error ? e.message : '更新失败');
                      }
                    }}
                  >
                    一键拉取 / 更新上游
                  </button>
                </div>
              </div>
              {upstreams.length === 0 ? (
                <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '8px 0' }}>
                  点击上方“检查上游更新”查看当前组件版本与上游最新状态。
                </div>
              ) : (
                <table className="table">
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

        {tab === 'audit' && (
          <>
            <h1 style={{ margin: 0, fontSize: 22 }}>安全与管理审计日志</h1>
            <div className="card">
              <table className="table">
                <thead><tr><th>时间</th><th>操作者</th><th>事件</th><th>目标</th></tr></thead>
                <tbody>
                  {auditLogs.map((l) => (
                    <tr key={l.id}>
                      <td className="mono">{new Date(l.createdAt).toLocaleString()}</td>
                      <td className="mono">{l.actorId}</td>
                      <td><span className={`pill ${l.action.includes('kick') || l.action.includes('failed') || l.action.includes('ban') ? 'pill-danger' : 'pill-sfu'}`}>{l.action}</span></td>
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
