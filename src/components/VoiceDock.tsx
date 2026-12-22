import { useEffect, useRef, useState } from 'react';
import type { NoiseMode } from '../lib/audioPipeline';
import { AUDIO_TIERS, AUDIO_TIER_LIST, type UserBitratePref } from '../lib/audioQuality';
import { useAppStore } from '../store';

type DockPopover = 'denoise' | 'input' | 'output';

interface VoiceDockProps {
  onOpenAudioSettings: () => void;
  onOpenUserSettings?: () => void;
  onOpenGameLan?: () => void;
}

function WaveformIcon({ active }: { active: boolean }) {
  const gradId = 'rh-denoise-grad';
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {active && (
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#76EF7D" />
            <stop offset="50%" stopColor="#BBD53E" />
            <stop offset="100%" stopColor="#D6BD2E" />
          </linearGradient>
        </defs>
      )}
      <path
        stroke={active ? `url(#${gradId})` : 'currentColor'}
        d="M2 13a2 2 0 0 0 2-2V7a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0V4a2 2 0 0 1 4 0v13a2 2 0 0 0 4 0v-4a2 2 0 0 1 2-2"
      />
    </svg>
  );
}

function SparklesIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <linearGradient id="rh-sparkle-grad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#76EF7D" />
          <stop offset="50%" stopColor="#BBD53E" />
          <stop offset="100%" stopColor="#D6BD2E" />
        </linearGradient>
      </defs>
      <path stroke="url(#rh-sparkle-grad)" d="M12 3l1.9 5.8L20 10.7l-6.1 1.9L12 18.4l-1.9-5.8L4 10.7l6.1-1.9L12 3z" />
    </svg>
  );
}

function MicIcon({ off }: { off: boolean }) {
  return off ? (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="2" y1="2" x2="22" y2="22" />
      <path d="M18.89 13.23A7.12 7.12 0 0 0 19 12v-2" />
      <path d="M5 10v2a7 7 0 0 0 12 5" />
      <path d="M15 9.34V5a3 3 0 0 0-5.68-1.33" />
      <path d="M9 9v3a3 3 0 0 0 5.12 2.12" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="22" />
    </svg>
  );
}

function SpeakerIcon({ off }: { off: boolean }) {
  return off ? (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="22" y1="9" x2="16" y2="15" />
      <line x1="16" y1="9" x2="22" y2="15" />
    </svg>
  ) : (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
    </svg>
  );
}

function ChevronRightIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="6" x2="6" y2="18" />
      <line x1="6" y1="6" x2="18" y2="18" />
    </svg>
  );
}

export function VoiceDock({ onOpenAudioSettings, onOpenUserSettings, onOpenGameLan }: VoiceDockProps) {
  const {
    isDesktop,
    user,
    channels,
    joinedVoiceId,
    activeTransport,
    rtcConnected,
    connectionQuality,
    rttMs,
    muted,
    deafened,
    pttMode,
    pttKey,
    pttHeld,
    micTestActive,
    audioInputs,
    audioOutputs,
    inputDeviceId,
    outputDeviceId,
    inputVolume,
    outputVolume,
    noiseMode,
    highPassHz,
    gateEnabled,
    echoCancellation,
    autoGainControl,
    sendBitratePref,
    adaptiveBitrate,
    adaptiveTierCap,
    effectiveAudioTier,
    leaveVoice,
    toggleMute,
    toggleDeafen,
    toggleMicTest,
    toggleNoiseSuppression,
    setNoiseMode,
    setHighPassHz,
    setGateEnabled,
    setAudioOpt,
    setSendBitratePref,
    setAdaptiveBitrate,
    setPttMode,
    setInputDevice,
    setOutputDevice,
    setInputVolume,
    setOutputVolume,
  } = useAppStore();

  const [openPopover, setOpenPopover] = useState<DockPopover | null>(null);
  const [showEngineSub, setShowEngineSub] = useState(false);
  const hideTimerRef = useRef<number | null>(null);

  const clearHideTimer = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const enterPopover = (kind: DockPopover) => {
    clearHideTimer();
    setOpenPopover(kind);
    if (kind !== 'denoise') setShowEngineSub(false);
  };

  const scheduleHide = () => {
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setOpenPopover(null);
      setShowEngineSub(false);
    }, 300);
  };

  useEffect(() => () => clearHideTimer(), []);

  const joinedChannel = channels.find((c) => c.id === joinedVoiceId);
  const noiseOn = noiseMode !== 'off';

  const signalClass = !joinedVoiceId
    ? ''
    : connectionQuality === 'poor'
      ? 'poor'
      : activeTransport === 'p2p_relayed'
        ? 'warn'
        : activeTransport === 'sfu'
          ? 'sfu'
          : 'good';

  const connLabel = !joinedVoiceId
    ? '未加入语音频道'
    : activeTransport === 'p2p_direct'
      ? `P2P 直连${rttMs !== null ? ` · ${rttMs}ms` : ''}`
      : activeTransport === 'p2p_relayed'
        ? `EasyTier 中继${rttMs !== null ? ` · ${rttMs}ms` : ''}`
        : `Server SFU${rtcConnected ? (rttMs !== null ? ` · ${rttMs}ms` : ' · 已连') : ' · 信令'}`;

  const connColor = !joinedVoiceId
    ? 'var(--text-secondary)'
    : activeTransport === 'p2p_direct'
      ? 'var(--brand-text)'
      : activeTransport === 'p2p_relayed'
        ? 'var(--status-relay)'
        : 'var(--accent-sfu)';

  const subState = muted
    ? '麦克风已禁用'
    : deafened
      ? '扬声器已禁用'
      : pttMode
        ? pttHeld
          ? `发言中 [${pttKey}]`
          : `PTT [${pttKey}]`
        : '在线';

  const subColor = muted || deafened
    ? 'var(--status-danger)'
    : pttHeld
      ? 'var(--brand-text)'
      : 'var(--text-muted)';

  const engineOptions: { value: Exclude<NoiseMode, 'off'>; label: string }[] = isDesktop
    ? [
        { value: 'rnnoise', label: 'RNNoise (轻量)' },
        { value: 'deepfilternet', label: 'DeepFilterNet3' },
        { value: 'webrtc', label: '标准 NS (浏览器)' },
      ]
    : [
        { value: 'rnnoise', label: 'RNNoise WASM (推荐)' },
        { value: 'webrtc', label: '标准 NS (浏览器)' },
      ];

  return (
    <div className="dock">
      {/* Row 1: Connection status */}
      <div className="dock-status-row">
        <div style={{ minWidth: 0 }}>
          <div className="dock-conn-line" style={{ color: connColor }}>
            <div className={`signal-bars ${signalClass}`}>
              <span />
              <span />
              <span />
            </div>
            <span>{connLabel}</span>
          </div>
          <div className="dock-sub mono">
            {joinedChannel
              ? `${joinedChannel.name} · Opus ${AUDIO_TIERS[effectiveAudioTier].bitrateKbps}k${AUDIO_TIERS[effectiveAudioTier].frameMs === 40 ? '/40ms' : ''}${adaptiveTierCap ? ' · 弱网' : ''}`
              : '双击左侧语音频道加入'}
          </div>
        </div>
        <button
          type="button"
          className="dock-sq-btn hangup"
          title="断开语音频道"
          disabled={!joinedVoiceId}
          onClick={() => void leaveVoice()}
        >
          <CloseIcon />
        </button>
      </div>

      {/* Row 2: Quick feature strip */}
      <div className="dock-feat-row">
        <button
          type="button"
          className={`dock-feat-btn ${micTestActive ? 'active' : ''}`}
          onClick={() => void toggleMicTest()}
        >
          {micTestActive ? '停止测试' : '音频测试'}
        </button>
        {isDesktop && onOpenGameLan ? (
          <button type="button" className="dock-feat-btn" onClick={onOpenGameLan}>
            局域网联机
          </button>
        ) : (
          <button type="button" className="dock-feat-btn" onClick={onOpenAudioSettings}>
            声音设置
          </button>
        )}
      </div>

      <div className="dock-divider" />

      {/* Row 3: User bar + [Denoise, Input, Output] */}
      <div className="dock-user-row">
        {onOpenUserSettings ? (
          <button
            type="button"
            className="dock-me dock-me-btn"
            title="打开用户设置"
            onClick={onOpenUserSettings}
          >
            <div className="dock-me-av">
              {(user?.displayName || 'ME').slice(0, 2).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.displayName || '我'}
              </div>
              <div className="mono" style={{ fontSize: 9, color: subColor }}>
                {subState}
              </div>
            </div>
          </button>
        ) : (
          <div className="dock-me">
            <div className="dock-me-av">
              {(user?.displayName || 'ME').slice(0, 2).toUpperCase()}
            </div>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 12, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {user?.displayName || '我'}
              </div>
              <div className="mono" style={{ fontSize: 9, color: subColor }}>
                {subState}
              </div>
            </div>
          </div>
        )}

        <div className="dock-icon-group">
          {/* 1. Denoise */}
          <div
            className="dock-icon-slot"
            onMouseEnter={() => enterPopover('denoise')}
            onMouseLeave={scheduleHide}
          >
            <button
              type="button"
              className={`dock-icon-btn ${noiseOn ? 'is-active-green' : ''} ${openPopover === 'denoise' ? 'is-popover-open' : ''}`}
              title={noiseOn ? '单击关闭 AI 降噪' : '单击开启 AI 降噪'}
              onClick={toggleNoiseSuppression}
            >
              <WaveformIcon active={noiseOn} />
            </button>
          </div>

          {/* 2. Input (Microphone) */}
          <div
            className="dock-icon-slot"
            onMouseEnter={() => enterPopover('input')}
            onMouseLeave={scheduleHide}
          >
            <button
              type="button"
              className={`dock-icon-btn ${muted ? 'is-danger' : 'is-active-green'} ${openPopover === 'input' ? 'is-popover-open' : ''}`}
              title={muted ? '单击启用麦克风' : '单击禁用麦克风'}
              onClick={toggleMute}
            >
              <MicIcon off={muted} />
            </button>
          </div>

          {/* 3. Output (Speaker) */}
          <div
            className="dock-icon-slot"
            onMouseEnter={() => enterPopover('output')}
            onMouseLeave={scheduleHide}
          >
            <button
              type="button"
              className={`dock-icon-btn ${deafened ? 'is-danger' : ''} ${openPopover === 'output' ? 'is-popover-open' : ''}`}
              title={deafened ? '单击启用扬声器' : '单击禁用扬声器'}
              onClick={toggleDeafen}
            >
              <SpeakerIcon off={deafened} />
            </button>
          </div>
        </div>
      </div>

      {/* Hover Popover 1: AI Denoise */}
      {openPopover === 'denoise' && (
        <div
          className="op-popover denoise"
          onMouseEnter={clearHideTimer}
          onMouseLeave={scheduleHide}
        >
          <div className="op-block">
            <button type="button" className="op-row active-text" onClick={toggleNoiseSuppression}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <SparklesIcon />
                <strong style={{ fontSize: 13 }}>AI 降噪</strong>
              </span>
              <span className={`op-switch ${noiseOn ? 'on' : ''}`} />
            </button>
            <div className="op-weak">消除键盘与环境底噪，只保留清晰人声</div>

            <div
              style={{ position: 'relative' }}
              onMouseEnter={() => setShowEngineSub(true)}
              onMouseLeave={() => setShowEngineSub(false)}
            >
              <button type="button" className="op-row" onClick={() => setShowEngineSub((v) => !v)}>
                <span className="op-row-label">降噪引擎</span>
                <ChevronRightIcon />
              </button>
              {showEngineSub && (
                <div className="op-submenu">
                  <div className="op-title">选择降噪引擎</div>
                  {engineOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      className={`op-row radio ${noiseMode === opt.value ? 'active-text' : ''}`}
                      onClick={() => setNoiseMode(opt.value)}
                    >
                      <span className="op-row-label">{opt.label}</span>
                      <span className={`op-radio ${noiseMode === opt.value ? 'active' : ''}`} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="op-divider" />

          <div className="op-block">
            <button type="button" className="op-row" onClick={() => setAudioOpt('echoCancellation', !echoCancellation)}>
              <span className="op-row-label">回声消除 (AEC)</span>
              <span className={`op-switch ${echoCancellation ? 'on' : ''}`} />
            </button>
            <button type="button" className="op-row" onClick={() => setAudioOpt('autoGainControl', !autoGainControl)}>
              <span className="op-row-label">自动增益 (AGC)</span>
              <span className={`op-switch ${autoGainControl ? 'on' : ''}`} />
            </button>
            <button type="button" className="op-row" onClick={() => setHighPassHz(highPassHz > 0 ? 0 : 80)}>
              <span className="op-row-label">低切高通 (80Hz)</span>
              <span className={`op-switch ${highPassHz > 0 ? 'on' : ''}`} />
            </button>
            <button type="button" className="op-row" onClick={() => setGateEnabled(!gateEnabled)}>
              <span className="op-row-label">噪声门 (防漏麦)</span>
              <span className={`op-switch ${gateEnabled ? 'on' : ''}`} />
            </button>
            <button
              type="button"
              className="op-row"
              onClick={() => {
                setOpenPopover(null);
                onOpenAudioSettings();
              }}
            >
              <span className="op-row-label">更多声音设置</span>
            </button>
          </div>
        </div>
      )}

      {/* Hover Popover 2: Input Device & Mic Volume (suppressed when muted) */}
      {openPopover === 'input' && muted && (
        <div className="dock-disabled-tip">麦克风已禁用（单击恢复）</div>
      )}
      {openPopover === 'input' && !muted && (
        <div
          className="op-popover"
          onMouseEnter={clearHideTimer}
          onMouseLeave={scheduleHide}
        >
          <div className="op-block">
            <div className="op-title">输入设备</div>
            <button
              type="button"
              className={`op-row radio ${inputDeviceId === '' ? 'active-text' : ''}`}
              onClick={() => void setInputDevice('')}
            >
              <span className="op-row-label">系统默认麦克风</span>
              <span className={`op-radio ${inputDeviceId === '' ? 'active' : ''}`} />
            </button>
            {audioInputs.map((d, i) => {
              const id = d.deviceId || `in-${i}`;
              const active = inputDeviceId === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`op-row radio ${active ? 'active-text' : ''}`}
                  onClick={() => void setInputDevice(d.deviceId)}
                >
                  <span className="op-row-label">{d.label || `麦克风 ${i + 1}`}</span>
                  <span className={`op-radio ${active ? 'active' : ''}`} />
                </button>
              );
            })}
          </div>

          <div className="op-divider" />

          <div className="op-block">
            <div className="op-title">发送音质（多码率共存）</div>
            <div className="op-tier-row">
              {(['auto', ...AUDIO_TIER_LIST] as UserBitratePref[]).map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`op-tier-pill ${sendBitratePref === opt ? 'active' : ''}`}
                  onClick={() => setSendBitratePref(opt)}
                >
                  {opt === 'auto' ? '跟随' : AUDIO_TIERS[opt].shortLabel}
                </button>
              ))}
            </div>
            <button type="button" className="op-row" onClick={() => setAdaptiveBitrate(!adaptiveBitrate)}>
              <span className="op-row-label">弱网自动降码率</span>
              <span className={`op-switch ${adaptiveBitrate ? 'on' : ''}`} />
            </button>
            <button type="button" className="op-row" onClick={() => setPttMode(!pttMode)}>
              <span className="op-row-label">
                按键说话 <span className="mono" style={{ fontSize: 10, color: 'var(--text-muted)' }}>({pttKey})</span>
              </span>
              <span className={`op-switch ${pttMode ? 'on' : ''}`} />
            </button>
            <button
              type="button"
              className="op-row"
              onClick={() => {
                setOpenPopover(null);
                onOpenAudioSettings();
              }}
            >
              <span className="op-row-label">更多声音设置</span>
            </button>
          </div>

          <div className="op-divider" />

          <div className="op-slider-wrap">
            <div className="op-slider-head">
              <span>
                输入音量 <strong className="mono" style={{ color: 'var(--brand-text)' }}>{inputVolume}%</strong>
              </span>
              <button
                type="button"
                className="op-slider-mute"
                title="禁用麦克风"
                onClick={toggleMute}
              >
                <MicIcon off={muted} />
              </button>
            </div>
            <input
              type="range"
              className="op-range"
              min={0}
              max={150}
              value={inputVolume}
              onChange={(e) => setInputVolume(Number(e.target.value))}
            />
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>0–150%，超过 100% 可能增大底噪</div>
          </div>
        </div>
      )}

      {/* Hover Popover 3: Output Device & Speaker Volume (suppressed when deafened) */}
      {openPopover === 'output' && deafened && (
        <div className="dock-disabled-tip">扬声器已禁用（单击恢复）</div>
      )}
      {openPopover === 'output' && !deafened && (
        <div
          className="op-popover"
          onMouseEnter={clearHideTimer}
          onMouseLeave={scheduleHide}
        >
          <div className="op-block">
            <div className="op-title">输出设备</div>
            <button
              type="button"
              className={`op-row radio ${outputDeviceId === '' ? 'active-text' : ''}`}
              onClick={() => void setOutputDevice('')}
            >
              <span className="op-row-label">系统默认扬声器</span>
              <span className={`op-radio ${outputDeviceId === '' ? 'active' : ''}`} />
            </button>
            {audioOutputs.map((d, i) => {
              const id = d.deviceId || `out-${i}`;
              const active = outputDeviceId === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`op-row radio ${active ? 'active-text' : ''}`}
                  onClick={() => void setOutputDevice(d.deviceId)}
                >
                  <span className="op-row-label">{d.label || `扬声器 ${i + 1}`}</span>
                  <span className={`op-radio ${active ? 'active' : ''}`} />
                </button>
              );
            })}
          </div>

          <div className="op-divider" />

          <div className="op-slider-wrap">
            <div className="op-slider-head">
              <span>
                输出音量 <strong className="mono" style={{ color: 'var(--brand-text)' }}>{outputVolume}%</strong>
              </span>
              <button
                type="button"
                className="op-slider-mute"
                title="禁用扬声器"
                onClick={toggleDeafen}
              >
                <SpeakerIcon off={deafened} />
              </button>
            </div>
            <input
              type="range"
              className="op-range"
              min={0}
              max={100}
              value={outputVolume}
              onChange={(e) => setOutputVolume(Number(e.target.value))}
            />
            <div style={{ fontSize: 10, color: 'var(--text-muted)' }}>点击右侧图标或底栏按钮禁用扬声器</div>
          </div>
        </div>
      )}
    </div>
  );
}
