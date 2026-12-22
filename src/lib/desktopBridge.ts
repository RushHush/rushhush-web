import type { GameLanSettings, MeshTicket } from './protocol';

/**
 * Capability detection bridge so the exact same rushhush-web codebase
 * runs cleanly in both browser (Web SFU) and Tauri v2 (Desktop EasyTier P2P + Game LAN).
 */
declare global {
  interface Window {
    __TAURI_INTERNALS__?: {
      invoke?: <T = unknown>(cmd: string, args?: Record<string, unknown>) => Promise<T>;
    };
  }
}

export interface DesktopSidecarStatus {
  running: boolean;
  sidecarPath: string;
  sidecarAvailable: boolean;
  activeNetwork?: string | null;
  virtualIpv4?: string | null;
  enableTun: boolean;
  pttKey: string;
  overlayEnabled: boolean;
  trayEnabled: boolean;
}

export interface DesktopAudioDspStatus {
  backends: string[];
  defaultBackend: string;
  sampleRateHz: number;
  frameSamples: number;
}

export interface NativeAudioConfig {
  noiseMode: 'off' | 'rnnoise' | 'deepfilternet';
  highPassHz: number;
  gateEnabled: boolean;
  vadThreshold: number;
  hangoverMs: number;
  musicBypass: boolean;
  loopback: boolean;
  inputDeviceId?: string;
  outputDeviceId?: string;
}

export interface NativeAudioMetrics {
  active: boolean;
  noiseMode: 'off' | 'rnnoise' | 'deepfilternet';
  rmsLevel: number;
  vadProb: number;
  gateOpen: boolean;
  sampleRateHz: number;
  inputDevice: string;
  outputDevice: string;
  lastError?: string | null;
}

export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__?.invoke === 'function';
}

export async function startDesktopMesh(ticket: MeshTicket, enableTun = false): Promise<DesktopSidecarStatus | null> {
  if (!isDesktopRuntime()) return null;
  return window.__TAURI_INTERNALS__!.invoke!<DesktopSidecarStatus>('mesh_start', { ticket, enableTun });
}

export async function stopDesktopMesh(): Promise<DesktopSidecarStatus | null> {
  if (!isDesktopRuntime()) return null;
  return window.__TAURI_INTERNALS__!.invoke!<DesktopSidecarStatus>('mesh_stop');
}

export async function getDesktopMeshStatus(): Promise<DesktopSidecarStatus | null> {
  if (!isDesktopRuntime()) return null;
  return window.__TAURI_INTERNALS__!.invoke!<DesktopSidecarStatus>('mesh_status');
}

export async function getDesktopAudioDspStatus(): Promise<DesktopAudioDspStatus | null> {
  if (!isDesktopRuntime()) return null;
  return window.__TAURI_INTERNALS__!.invoke!<DesktopAudioDspStatus>('audio_dsp_status');
}

export async function startNativeAudioTest(config: NativeAudioConfig): Promise<NativeAudioMetrics | null> {
  if (!isDesktopRuntime()) return null;
  return window.__TAURI_INTERNALS__!.invoke!<NativeAudioMetrics>('native_audio_start', { config });
}

export async function updateNativeAudioTest(config: NativeAudioConfig): Promise<NativeAudioMetrics | null> {
  if (!isDesktopRuntime()) return null;
  return window.__TAURI_INTERNALS__!.invoke!<NativeAudioMetrics>('native_audio_update', { config });
}

export async function stopNativeAudioTest(): Promise<NativeAudioMetrics | null> {
  if (!isDesktopRuntime()) return null;
  return window.__TAURI_INTERNALS__!.invoke!<NativeAudioMetrics>('native_audio_stop');
}

export async function getNativeAudioMetrics(): Promise<NativeAudioMetrics | null> {
  if (!isDesktopRuntime()) return null;
  return window.__TAURI_INTERNALS__!.invoke!<NativeAudioMetrics>('native_audio_metrics');
}

export async function exportDesktopGameLanToml(settings: GameLanSettings, ticket: MeshTicket): Promise<string> {
  if (!isDesktopRuntime()) {
    throw new Error('Game LAN EasyTier config export is only available in the Desktop client.');
  }
  return window.__TAURI_INTERNALS__!.invoke!<string>('game_lan_export_toml', { settings, ticket });
}

export async function startDesktopGameLan(settings: GameLanSettings, ticket: MeshTicket): Promise<DesktopSidecarStatus> {
  if (!isDesktopRuntime()) {
    throw new Error('Game LAN EasyTier TUN is only available in the Desktop client.');
  }
  return window.__TAURI_INTERNALS__!.invoke!<DesktopSidecarStatus>('game_lan_start', { settings, ticket });
}
