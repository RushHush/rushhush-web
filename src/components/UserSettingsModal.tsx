import { useEffect, useState } from 'react';
import type { NoiseMode } from '../lib/audioPipeline';
import { AUDIO_TIERS, AUDIO_TIER_LIST, type UserBitratePref } from '../lib/audioQuality';
import { useAppStore } from '../store';

interface UserSettingsModalProps {
  open: boolean;
  onClose: () => void;
}

type SettingsTab = 'profile' | 'voice' | 'hotkeys' | 'instances';

const TAB_ITEMS: { id: SettingsTab; label: string }[] = [
  { id: 'profile', label: '个人资料' },
  { id: 'voice', label: '语音与音频测试' },
  { id: 'hotkeys', label: '快捷键与提示音' },
  { id: 'instances', label: '已保存实例' },
];

export function UserSettingsModal({ open, onClose }: UserSettingsModalProps) {
  const {
    isDesktop,
    user,
    displayNamePref,
    pttMode,
    pttKey,
    cuesEnabled,
    micTestActive,
    micLevel,
    audioInputs,
    audioOutputs,
    inputDeviceId,
    outputDeviceId,
    noiseMode,
    highPassHz,
    gateEnabled,
    gateThresholdDb,
    echoCancellation,
    autoGainControl,
    sendBitratePref,
    adaptiveBitrate,
    adaptiveTierCap,
    effectiveAudioTier,
    privacyRelayOnly,
    savedInstances,
    activeInstanceId,
    setDisplayNamePref,
    setPttMode,
    setPttKey,
    setCuesEnabled,
    toggleMicTest,
    setInputDevice,
    setOutputDevice,
    setNoiseMode,
    setHighPassHz,
    setGateEnabled,
    setGateThresholdDb,
    setAudioOpt,
    setSendBitratePref,
    setAdaptiveBitrate,
    setPrivacyRelayOnly,
    addServerInstance,
    removeServerInstance,
    switchServerInstance,
    logout,
  } = useAppStore();

  const isAdmin = user?.role === 'owner' || user?.role === 'admin';

  const [tab, setTab] = useState<SettingsTab>('profile');
  const [nick, setNick] = useState(displayNamePref || user?.displayName || '');
  const [recordingPtt, setRecordingPtt] = useState(false);
  const [newName, setNewName] = useState('');
  const [newUrl, setNewUrl] = useState('');
  const [savedTip, setSavedTip] = useState('');

  useEffect(() => {
    if (open) {
      setNick(displayNamePref || user?.displayName || '');
      setRecordingPtt(false);
      setSavedTip('');
    }
  }, [open, displayNamePref, user?.displayName]);

  // ESC closes overlay unless recording a PTT keycap
  useEffect(() => {
    if (!open || recordingPtt) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, recordingPtt, onClose]);

  useEffect(() => {
    if (!recordingPtt || !open) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setRecordingPtt(false);
        return;
      }
      setPttKey(e.code);
      setRecordingPtt(false);
      setSavedTip(`已绑定 PTT 热键：${e.code}`);
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recordingPtt, open, setPttKey]);

  if (!open) return null;

  const activeTitle = TAB_ITEMS.find((t) => t.id === tab)?.label || '用户设置';

  return (
    <div className="ch-settings-backdrop" onClick={onClose}>
      <div className="us-shell" onClick={(e) => e.stopPropagation()}>
        <aside className="us-nav">
          <div className="ch-settings-nav-head">
            <div className="ch-settings-kind">用户设置</div>
            <div className="ch-settings-chname">{user?.displayName || '当前账号'}</div>
          </div>

          {TAB_ITEMS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`ch-settings-tab ${tab === item.id ? 'active' : ''}`}
              onClick={() => {
                setTab(item.id);
                setSavedTip('');
              }}
            >
              {item.label}
            </button>
          ))}

          <div style={{ flex: 1 }} />
          <div className="ch-settings-nav-div" />
          {isAdmin && (
            <a
              href="/admin"
              className="ch-settings-tab"
              style={{ textDecoration: 'none' }}
            >
              <span>管理控制台</span>
              <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>/admin</span>
            </a>
          )}
          <button
            type="button"
            className="ch-settings-tab danger"
            onClick={() => {
              onClose();
              void logout();
            }}
          >
            <span>退出登录</span>
            <span aria-hidden="true">↗</span>
          </button>
          <div className="ch-settings-meta" style={{ marginTop: 4 }}>
            <div className="ch-settings-meta-title">本地配置说明</div>
            <div className="ch-settings-meta-desc">
              音频设备、降噪档位、快捷键与已保存实例保存在当前客户端本地，切换后立即生效。
            </div>
          </div>
        </aside>

        <section className="us-body">
          <header className="ch-settings-head">
            <div>
              <h2>{activeTitle}</h2>
              <p>RushHush · {isDesktop ? 'Desktop 原生端' : 'Web 同源客户端'}</p>
            </div>
            <button type="button" className="ch-esc-btn" onClick={onClose} title="关闭（ESC）">
              ESC
            </button>
          </header>

          <div className="us-scroll">
            {tab === 'profile' && (
              <>
                <div className="us-profile-card">
                  <div className="us-profile-av">
                    {(user?.displayName || 'RH').slice(0, 2).toUpperCase()}
                  </div>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <strong style={{ fontSize: 16 }}>{user?.displayName || '未命名用户'}</strong>
                      <span className="pill pill-sfu mono" style={{ padding: '2px 7px', fontSize: 10 }}>
                        {(user?.role || 'member').toUpperCase()}
                      </span>
                    </div>
                    <div className="mono" style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>
                      @{user?.username || 'guest'}
                    </div>
                  </div>
                </div>

                <div className="ch-settings-module">
                  <div className="ch-module-title">本地展示昵称偏好</div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={nick}
                      onChange={(e) => setNick(e.target.value)}
                      placeholder={user?.displayName || '你的昵称'}
                      maxLength={48}
                    />
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setDisplayNamePref(nick);
                        setSavedTip('已保存展示昵称偏好（保存在本地浏览器，用于后续快速填入）。');
                      }}
                    >
                      保存偏好
                    </button>
                  </div>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                    仅保存在本机浏览器，不覆盖服务端账号昵称（管理员可在成员菜单修改服务端昵称）。
                  </div>
                </div>
              </>
            )}

            {tab === 'voice' && (
              <>
                <div className="us-meter-card">
                  <div className="us-meter-top">
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 700 }}>麦克风回环测试</div>
                      <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>
                        实时监听经当前降噪 / 门限处理后的麦克风信号
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`btn ${micTestActive ? 'btn-danger' : 'btn-p2p'}`}
                      onClick={() => void toggleMicTest()}
                    >
                      {micTestActive ? '停止测试' : '开始测试'}
                    </button>
                  </div>
                  <div className="us-meter-36" aria-label="麦克风实时电平">
                    {Array.from({ length: 36 }).map((_, i) => {
                      const active = micLevel * 36 > i;
                      const isPeak = i >= 29;
                      const isMid = i >= 22 && i < 29;
                      return (
                        <span
                          key={i}
                          className={`us-meter-bar ${active ? (isPeak ? 'danger' : isMid ? 'warn' : 'on') : ''}`}
                        />
                      );
                    })}
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)' }} className="mono">
                    <span>-60 dB</span>
                    <span style={{ color: micTestActive ? 'var(--brand-text)' : 'var(--text-muted)' }}>
                      {micTestActive ? `实时电平 ${Math.round(micLevel * 100)}%` : '点击右侧「开始测试」检测麦克风'}
                    </span>
                    <span>0 dB</span>
                  </div>
                </div>

                <div className="modal-row-2">
                  <label className="field-label">
                    输入设备（麦克风）
                    <select className="input" value={inputDeviceId} onChange={(e) => void setInputDevice(e.target.value)}>
                      <option value="">系统默认麦克风</option>
                      {audioInputs.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `麦克风 ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field-label">
                    输出设备（扬声器）
                    <select className="input" value={outputDeviceId} onChange={(e) => void setOutputDevice(e.target.value)}>
                      <option value="">系统默认扬声器</option>
                      {audioOutputs.map((d, i) => (
                        <option key={d.deviceId || i} value={d.deviceId}>
                          {d.label || `扬声器 ${i + 1}`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="modal-row-2">
                  <label className="field-label">
                    降噪模式
                    <select
                      className="input"
                      value={noiseMode}
                      onChange={(e) => setNoiseMode(e.target.value as NoiseMode)}
                    >
                      <option value="off">关闭降噪</option>
                      <option value="webrtc">标准（浏览器内置 NS）</option>
                      <option value="rnnoise">AI 增强（RNNoise）</option>
                      {isDesktop && <option value="deepfilternet">AI 强力（DeepFilterNet3 原生）</option>}
                    </select>
                  </label>
                  <label className="field-label">
                    发送音质（4 档 · 多码率共存）
                    <select
                      className="input"
                      value={sendBitratePref}
                      onChange={(e) => setSendBitratePref(e.target.value as UserBitratePref)}
                    >
                      <option value="auto">跟随频道上限（默认）</option>
                      {AUDIO_TIER_LIST.map((tierId) => (
                        <option key={tierId} value={tierId}>
                          {AUDIO_TIERS[tierId].label}{AUDIO_TIERS[tierId].frameMs === 40 ? ' · 40ms' : ''}
                        </option>
                      ))}
                    </select>
                    <span className="mono" style={{ fontSize: 10.5, color: adaptiveTierCap ? 'var(--status-relay)' : 'var(--text-muted)' }}>
                      当前生效：{AUDIO_TIERS[effectiveAudioTier].bitrateKbps}k / {AUDIO_TIERS[effectiveAudioTier].frameMs}ms
                      {adaptiveTierCap ? '（弱网已自动降档）' : ''}
                    </span>
                  </label>
                </div>

                <div className="ch-settings-module">
                  <div className="ch-module-title">音频处理与隐私开关</div>
                  <div className="us-switch-grid">
                    <label className="inline-switch-row">
                      <span>回声消除 (AEC)</span>
                      <input type="checkbox" checked={echoCancellation} onChange={(e) => setAudioOpt('echoCancellation', e.target.checked)} />
                    </label>
                    <label className="inline-switch-row">
                      <span>自动增益 (AGC)</span>
                      <input type="checkbox" checked={autoGainControl} onChange={(e) => setAudioOpt('autoGainControl', e.target.checked)} />
                    </label>
                    <label className="inline-switch-row">
                      <span>低切高通 (80Hz 抗喷麦)</span>
                      <input type="checkbox" checked={highPassHz > 0} onChange={(e) => setHighPassHz(e.target.checked ? 80 : 0)} />
                    </label>
                    <label className="inline-switch-row">
                      <span>噪声门（防键盘漏麦）</span>
                      <input type="checkbox" checked={gateEnabled} onChange={(e) => setGateEnabled(e.target.checked)} />
                    </label>
                    <label className="inline-switch-row">
                      <span>弱网自动降码率</span>
                      <input type="checkbox" checked={adaptiveBitrate} onChange={(e) => setAdaptiveBitrate(e.target.checked)} />
                    </label>
                    <label className="inline-switch-row">
                      <span>隐私模式（隐藏公网 IP）</span>
                      <input type="checkbox" checked={privacyRelayOnly} onChange={(e) => setPrivacyRelayOnly(e.target.checked)} />
                    </label>
                  </div>
                  {gateEnabled && (
                    <div className="inline-switch-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span>噪声门阈值</span>
                        <span className="mono" style={{ color: 'var(--brand-text)' }}>{gateThresholdDb} dB</span>
                      </div>
                      <input
                        className="op-range"
                        type="range"
                        min={-70}
                        max={-20}
                        value={gateThresholdDb}
                        onChange={(e) => setGateThresholdDb(Number(e.target.value))}
                      />
                    </div>
                  )}
                </div>
              </>
            )}

            {tab === 'hotkeys' && (
              <div className="ch-settings-module" style={{ gap: 10 }}>
                <label className="inline-switch-row">
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>按键说话 (PTT)</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>开启后按住指定热键才会打开麦克风</div>
                  </div>
                  <input type="checkbox" checked={pttMode} onChange={(e) => setPttMode(e.target.checked)} />
                </label>

                <div className="inline-switch-row">
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>PTT 触发热键</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>点击右侧按钮后按下任意按键完成绑定（ESC 取消录制）</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <kbd className={`us-keycap mono ${recordingPtt ? 'recording' : ''}`}>
                      {recordingPtt ? '请按键...' : pttKey}
                    </kbd>
                    <button
                      type="button"
                      className={`btn ${recordingPtt ? 'btn-p2p' : ''}`}
                      onClick={() => setRecordingPtt((v) => !v)}
                    >
                      {recordingPtt ? '取消录制' : '录制热键'}
                    </button>
                  </div>
                </div>

                <label className="inline-switch-row">
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>提示音开关</div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>进出语音频道、静音或禁用扬声器时播放轻量提示音</div>
                  </div>
                  <input type="checkbox" checked={cuesEnabled} onChange={(e) => setCuesEnabled(e.target.checked)} />
                </label>
              </div>
            )}

            {tab === 'instances' && (
              <div className="ch-settings-module" style={{ gap: 10 }}>
                <div className="ch-module-title">已保存的服务器实例（{savedInstances.length}）</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {savedInstances.map((inst) => {
                    const active = inst.id === activeInstanceId;
                    return (
                      <div key={inst.id} className={`instance-row ${active ? 'active' : ''}`}>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span>{inst.name}</span>
                            {active && <span className="pill pill-p2p">当前</span>}
                          </div>
                          <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {inst.url}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                          {!active && (
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 10px' }}
                              onClick={() => void switchServerInstance(inst.id)}
                            >
                              切换
                            </button>
                          )}
                          {savedInstances.length > 1 && (
                            <button
                              type="button"
                              className="btn btn-danger"
                              style={{ padding: '4px 10px' }}
                              onClick={() => removeServerInstance(inst.id)}
                            >
                              移除
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="ch-settings-module" style={{ marginTop: 6 }}>
                  <div className="ch-module-title">添加新实例</div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      className="input"
                      style={{ flex: 1 }}
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="实例名称"
                    />
                    <input
                      className="input mono"
                      style={{ flex: 2 }}
                      value={newUrl}
                      onChange={(e) => setNewUrl(e.target.value)}
                      placeholder="https://voice.example.com"
                    />
                    <button
                      type="button"
                      className="btn btn-p2p"
                      onClick={() => {
                        if (!newUrl.trim()) return;
                        addServerInstance(newName, newUrl);
                        setNewName('');
                        setNewUrl('');
                        setSavedTip('已添加到服务器实例列表。');
                      }}
                    >
                      添加
                    </button>
                  </div>
                </div>
              </div>
            )}

            {savedTip && (
              <div className="notice" style={{ borderColor: 'var(--status-p2p)', background: 'var(--status-p2p-soft)', color: 'var(--status-p2p)' }}>
                <span>{savedTip}</span>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
