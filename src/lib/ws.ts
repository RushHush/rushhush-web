import { getServerBaseUrl } from './api';
import { isDesktopRuntime } from './desktopBridge';
import type { WsEnvelope } from './protocol';

export class SignalingClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private retryMs = 500;
  private closedManually = false;

  constructor(
    private readonly getToken: () => string,
    private readonly onEvent: (ev: WsEnvelope) => void,
    private readonly onStatus: (connected: boolean) => void,
  ) {}

  connect() {
    this.closedManually = false;
    this.openSocket();
  }

  disconnect() {
    this.closedManually = true;
    this.cleanup();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.ws?.close();
    this.ws = null;
    this.onStatus(false);
  }

  send(type: string, payload: Record<string, unknown>) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return;
    const env: WsEnvelope = {
      id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      ts: Date.now(),
      payload,
    };
    this.ws.send(JSON.stringify(env));
  }

  private openSocket() {
    const token = this.getToken();
    if (!token || this.closedManually) return;
    const base = getServerBaseUrl();
    const wsUrl = base
      ? `${base.replace(/^http/i, 'ws')}/ws`
      : `${window.location.protocol === 'https:' ? 'wss:' : 'ws:'}//${window.location.host}/ws`;
    const ws = new WebSocket(wsUrl);
    this.ws = ws;

    ws.onopen = () => {
      this.retryMs = 500;
      const desktop = isDesktopRuntime();
      this.send('auth.hello', {
        accessToken: token,
        platform: desktop ? 'desktop' : 'web',
        supportsEasyTierP2p: desktop,
        privacyRelayOnly: !desktop,
      });
      this.onStatus(true);
      this.pingTimer = window.setInterval(() => {
        this.send('sys.ping', { clientTs: Date.now() });
      }, 15000);
    };

    ws.onmessage = (evt) => {
      try {
        const parsed = JSON.parse(String(evt.data)) as WsEnvelope;
        this.onEvent(parsed);
      } catch {
        // ignore malformed frames
      }
    };

    ws.onclose = () => {
      this.cleanup();
      this.onStatus(false);
      if (!this.closedManually) {
        const delay = this.retryMs;
        this.retryMs = Math.min(this.retryMs * 2, 15000);
        this.reconnectTimer = window.setTimeout(() => this.openSocket(), delay);
      }
    };
  }

  private cleanup() {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }
}
