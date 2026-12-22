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

export function isDesktopRuntime(): boolean {
  return typeof window !== 'undefined' && typeof window.__TAURI_INTERNALS__?.invoke === 'function';
}

export async function startDesktopMesh(ticket: MeshTicket): Promise<void> {
  if (!isDesktopRuntime()) return;
  await window.__TAURI_INTERNALS__!.invoke!('mesh_start', { ticket });
}

export async function stopDesktopMesh(): Promise<void> {
  if (!isDesktopRuntime()) return;
  await window.__TAURI_INTERNALS__!.invoke!('mesh_stop');
}

export async function exportDesktopGameLanToml(settings: GameLanSettings, ticket: MeshTicket): Promise<string> {
  if (!isDesktopRuntime()) {
    throw new Error('Game LAN EasyTier config export is only available in the Desktop client.');
  }
  return window.__TAURI_INTERNALS__!.invoke!<string>('game_lan_export_toml', { settings, ticket });
}
