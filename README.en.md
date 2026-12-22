# RushHush Web

[简体中文](./README.md) · **English**

The Web / PWA client and `/admin` console for **RushHush** (React 19 + TypeScript + Vite + Zustand). Built assets are embedded directly into the `rushhush-server` single binary for zero-install browser access.

## Key Features

- **Multi-Instance Switcher**: Add, save, and switch between multiple self-hosted RushHush servers (`instances.ts`).
- **Native WebRTC SFU + RNNoise WASM**: Uses browser-native `RTCPeerConnection` and `@sapphi-red/web-noise-suppressor` with an `80Hz HPF -> RNNoise WASM -> VAD` pipeline and 4-tier bitrate coexistence (`32k / 64k / 96k / 128k` + adaptive downgrade).
- **3-Segment VoiceDock (`VoiceDock.tsx`)**:
  - Independent toggles for **Denoise / Input (mic mute) / Output (speaker deafen)** with no forced cross-toggle.
  - Hover popovers for device selection, send quality, input/output gain sliders, and AI noise suppression options (disabled-state guard prevents accidental hover menus).
- **Admin Channel Settings & Member Context Menu**:
  - `owner / admin` users can create, edit, and delete channels with password cards, transport modes, and 4-tier audio ceilings (`ChannelSettingsOverlay.tsx`).
  - Right-click context menu for `@mention`, per-user local volume (`0–150%`), server mute, move, kick, role/nickname edits, and ban (`MemberContextMenu.tsx`).
- **Attachments & Multi-Backend Storage**:
  - Presigned direct upload (OSS/S3) and proxy fallback with `XMLHttpRequest` progress bars and retry support.
  - `Ctrl+V` clipboard image paste, drag-and-drop uploads, `?thumb=1` thumbnails, and lightbox full-resolution preview.
- **`/admin` Console (`AdminConsole.tsx` / `AdminStorageTab.tsx`)**: System overview, channels & invites, users & RBAC, subprocess logs, Game LAN, and the **Storage** tab for live `local / aliyun_oss / s3` configuration and connection probing.

## Directory Structure

```text
src/
├── main.tsx
├── App.tsx
├── styles.css
├── components/
│   ├── AdminConsole.tsx           # /admin management console
│   ├── AdminStorageTab.tsx        # Multi-backend storage config tab
│   ├── ChannelModal.tsx           # Create channel modal
│   ├── ChannelPasswordModal.tsx   # Channel password prompt/setup modal
│   ├── ChannelSettingsOverlay.tsx # Two-column admin channel settings
│   ├── ClientWorkspace.tsx        # Main workspace (rail/sidebar/stage/chat)
│   ├── InstanceModal.tsx          # Multi-server instance modal
│   ├── LoginView.tsx              # Guest/account login & registration
│   ├── MemberContextMenu.tsx      # Member right-click menu
│   ├── UserSettingsModal.tsx      # Audio & privacy settings modal
│   └── VoiceDock.tsx              # 3-segment VoiceDock + 3 hover popovers
└── lib/
    ├── api.ts                     # REST API client (presign & attachments)
    ├── audioPipeline.ts           # Web Audio + RNNoise WASM pipeline
    ├── audioQuality.ts            # 4-tier Opus bitrate & adaptive logic
    ├── desktopBridge.ts           # Optional bridge helper
    ├── instances.ts               # Local multi-instance store
    ├── protocol.ts                # TS types synced with rushhush-docs/specs/
    ├── safeMarkdown.tsx           # Safe Markdown renderer
    ├── sfu.ts                     # Native WebRTC SFU session wrapper
    ├── soundCues.ts               # Audio cue synthesis
    ├── transport.ts               # TransportAdapter abstraction
    └── ws.ts                      # WebSocket signaling client
```

## Development & Build

```bash
# Install dependencies
pnpm install

# Start dev server (proxies /api and /ws to http://127.0.0.1:8080)
pnpm dev

# Type-check and build production bundle
pnpm build

# Build Vite static bundle directly to dist/
pnpm exec vite build --outDir dist

# Preview production build
pnpm preview
```

> To embed into `rushhush-server`, copy the built static assets into `rushhush-server/internal/webui/dist/`.

## GitHub Actions & Releases

- `.github/workflows/ci.yml` — Uses pnpm 10 to install dependencies, type-check, and run `vite build --outDir dist`.
- `.github/workflows/release.yml` — Packages the static Web bundle and publishes GitHub Releases on `v*` tags.

## Ecosystem

[`rushhush-docs`](https://github.com/RushHush/rushhush-docs) · [`rushhush-server`](https://github.com/RushHush/rushhush-server) · [`rushhush-web`](https://github.com/RushHush/rushhush-web) · [`rushhush-desktop`](https://github.com/RushHush/rushhush-desktop) · [`rushhush-mobile`](https://github.com/RushHush/rushhush-mobile) · [`rushhush-website`](https://github.com/RushHush/rushhush-website)

## Specifications

See [`rushhush-docs`](https://github.com/RushHush/rushhush-docs) for protocol contracts, design tokens, and interaction specs.
