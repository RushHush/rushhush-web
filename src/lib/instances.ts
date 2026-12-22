import type { SavedServerInstance } from './protocol';

const INSTANCES_KEY = 'rushhush.savedInstances.v1';
const ACTIVE_INSTANCE_KEY = 'rushhush.activeInstanceId.v1';

export function normalizeServerUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function getDefaultInstanceUrl(isDesktop: boolean): string {
  if (isDesktop) return 'http://127.0.0.1:8080';
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return '';
}

export function loadSavedInstances(isDesktop: boolean, fallbackName = '当前实例'): SavedServerInstance[] {
  const defaultUrl = getDefaultInstanceUrl(isDesktop);
  try {
    const raw = localStorage.getItem(INSTANCES_KEY);
    const parsed = raw ? (JSON.parse(raw) as SavedServerInstance[]) : [];
    const list = Array.isArray(parsed)
      ? parsed.filter((item) => item && typeof item.id === 'string' && typeof item.url === 'string' && item.url.trim() !== '')
      : [];
    if (list.length === 0 && defaultUrl) {
      const first: SavedServerInstance = {
        id: 'default',
        name: fallbackName,
        url: defaultUrl,
        lastUsedAt: Date.now(),
      };
      saveInstances([first]);
      return [first];
    }
    return list;
  } catch {
    if (!defaultUrl) return [];
    return [{ id: 'default', name: fallbackName, url: defaultUrl, lastUsedAt: Date.now() }];
  }
}

export function saveInstances(list: SavedServerInstance[]) {
  try {
    localStorage.setItem(INSTANCES_KEY, JSON.stringify(list));
  } catch {
    // ignore storage errors
  }
}

export function getActiveInstanceId(): string {
  try {
    return localStorage.getItem(ACTIVE_INSTANCE_KEY) || 'default';
  } catch {
    return 'default';
  }
}

export function setActiveInstanceId(id: string) {
  try {
    localStorage.setItem(ACTIVE_INSTANCE_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function addInstanceToList(
  list: SavedServerInstance[],
  name: string,
  url: string,
): { list: SavedServerInstance[]; instance: SavedServerInstance } {
  const normalized = normalizeServerUrl(url);
  const existing = list.find((i) => normalizeServerUrl(i.url) === normalized);
  if (existing) {
    const updated: SavedServerInstance = {
      ...existing,
      name: name.trim() || existing.name,
      url: normalized,
      lastUsedAt: Date.now(),
    };
    const next = list.map((i) => (i.id === existing.id ? updated : i));
    saveInstances(next);
    return { list: next, instance: updated };
  }
  const instance: SavedServerInstance = {
    id: `srv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    name: name.trim() || normalized.replace(/^https?:\/\//i, ''),
    url: normalized,
    lastUsedAt: Date.now(),
  };
  const next = [...list, instance];
  saveInstances(next);
  return { list: next, instance };
}

export function removeInstanceFromList(list: SavedServerInstance[], id: string): SavedServerInstance[] {
  const next = list.filter((i) => i.id !== id);
  saveInstances(next);
  return next;
}
