# RushHush Web

React + TypeScript + Vite Web/PWA 客户端，同时作为 `rushhush-desktop`（Tauri v2）的共享前端界面。

## 开发

```powershell
pnpm install
pnpm dev
```

默认代理 `/api` 与 `/ws` 到 `http://127.0.0.1:8080`（`rushhush-server`）。

## 关键文件
- `src/lib/protocol.ts`：对齐 `../rushhush-docs/specs/` 的 TypeScript 类型定义
- `src/lib/transport.ts`：`TransportAdapter` 双模传输抽象接口
