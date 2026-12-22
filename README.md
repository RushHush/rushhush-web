# RushHush Web

**简体中文** · [English](./README.en.md)

**RushHush** 的 Web / PWA 客户端与 `/admin` 管理控制台（React 19 + TypeScript + Vite + Zustand）。构建产物默认内嵌到 `rushhush-server` 单二进制中，用户打开浏览器即可零安装接入语音频道与管理后台。

## 核心功能

- **多服务器实例管理**：支持添加、切换与保存多个自托管 RushHush 实例（`instances.ts`）。
- **原生 WebRTC 音频管线与 RNNoise WASM 降噪**：基于浏览器原生 `RTCPeerConnection` 与 `@sapphi-red/web-noise-suppressor`，内置 `80Hz HPF -> RNNoise WASM -> VAD` 管线与四档码率共存（`32k / 64k / 96k / 128k` + 弱网自适应降码率）。
- **黑盒风格三段式语音底座（`VoiceDock.tsx`）**：
  - 独立切换 **降噪 / 输入（禁用麦克风）/ 输出（禁用扬声器）**，输入与输出互不强制联动。
  - 鼠标悬停展开设备选择、发送音质、输入/输出音量与 AI 降噪参数浮层（禁用态防误触）。
- **频道管理与成员右键菜单**：
  - 管理员（`owner / admin`）可在客户端内直接创建、编辑、删除频道并配置密码、传输模式与四档音质上限（`ChannelSettingsOverlay.tsx`）。
  - 成员右键支持 `@TA`、本地独立音量（`0–150%`）、禁麦、移动、踢出、修改角色/昵称与封禁（`MemberContextMenu.tsx`）。
- **附件收发与多存储后端支持**：
  - 支持 `presign` 分流直传（OSS/S3）与服务端代理上传，带 `XMLHttpRequest` 进度条与失败重试。
  - 支持 `Ctrl+V` 粘贴剪贴板图片、拖拽文件上传、缩略图预览（`?thumb=1`）与点击灯箱查看原图。
- **`/admin` 管理控制台（`AdminConsole.tsx` / `AdminStorageTab.tsx`）**：提供系统概览、频道与邀请码、成员与权限、子进程日志、Game LAN、以及**「文件与对象存储」**多后端（`local / aliyun_oss / s3`）配置、连通性测试与热切换。

## 目录结构

```text
src/
├── main.tsx
├── App.tsx
├── styles.css
├── components/
│   ├── AdminConsole.tsx           # /admin 管理控制台
│   ├── AdminStorageTab.tsx        # 文件与对象存储多后端配置 Tab
│   ├── ChannelModal.tsx           # 创建频道弹窗
│   ├── ChannelPasswordModal.tsx   # 频道密码输入/设置弹窗
│   ├── ChannelSettingsOverlay.tsx # 管理员双栏频道设置覆盖页
│   ├── ClientWorkspace.tsx        # 主工作区（服务器栏/频道栏/聊天与语音舞台）
│   ├── InstanceModal.tsx          # 多服务器实例切换/新增弹窗
│   ├── LoginView.tsx              # 游客/账号登录与注册界面
│   ├── MemberContextMenu.tsx      # 成员右键菜单（本地音量与管控）
│   ├── UserSettingsModal.tsx      # 用户声音与隐私设置弹窗
│   └── VoiceDock.tsx              # 三段式语音底座与底部三弹窗
└── lib/
    ├── api.ts                     # REST API 封装（含 presign 上传与附件）
    ├── audioPipeline.ts           # Web Audio + RNNoise WASM 处理管线
    ├── audioQuality.ts            # 四档 Opus 码率策略与弱网自适应
    ├── desktopBridge.ts           # 可选桥接辅助
    ├── instances.ts               # 多实例本地存储
    ├── protocol.ts                # 对齐 rushhush-docs/specs/ 的 TS 类型
    ├── safeMarkdown.tsx           # 安全 Markdown 渲染
    ├── sfu.ts                     # 原生 WebRTC SFU 会话管理
    ├── soundCues.ts               # 进出房/静音提示音
    ├── transport.ts               # TransportAdapter 传输抽象
    └── ws.ts                      # WebSocket 信令客户端
```

## 本地开发与构建

```bash
# 安装依赖
pnpm install

# 启动开发服务器（默认将 /api 与 /ws 代理至 http://127.0.0.1:8080）
pnpm dev

# 类型检查并构建生产产物
pnpm build

# 仅输出 Vite 静态包至 dist/
pnpm exec vite build --outDir dist

# 本地预览生产构建
pnpm preview
```

> 同步至 `rushhush-server` 时，可将构建产物放入 `rushhush-server/internal/webui/dist/`。

## GitHub Actions 与 Release

- `.github/workflows/ci.yml`：安装 pnpm 10 依赖，执行 TypeScript 类型检查与 `vite build --outDir dist`。
- `.github/workflows/release.yml`：推送 `v*` 标签时打包静态前端发行包并发布至 GitHub Release。

## 生态仓库

[`rushhush-docs`](https://github.com/RushHush/rushhush-docs) · [`rushhush-server`](https://github.com/RushHush/rushhush-server) · [`rushhush-web`](https://github.com/RushHush/rushhush-web) · [`rushhush-desktop`](https://github.com/RushHush/rushhush-desktop) · [`rushhush-mobile`](https://github.com/RushHush/rushhush-mobile) · [`rushhush-website`](https://github.com/RushHush/rushhush-website)

## 规范参考

协议、设计 Token 与交互细节详见 [`rushhush-docs`](https://github.com/RushHush/rushhush-docs)。
