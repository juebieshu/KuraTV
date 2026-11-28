<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENT.md — KuraTV AI 协作开发与架构约束规范

> 本文件为所有 AI 编程助手（Cursor / Claude Code / Codex / Copilot 等）在 **KuraTV** 仓库中的最高行为准则。任何代码生成、重构、修 Bug 均须严格遵守本文件与 `ARCHITECTURE.md`（v3.2）。

---

## 1. 权威真值与开工前必做动作

1. **先读文档再动手**：开始任何任务前，必须先核对 `ARCHITECTURE.md`（v3.2）的模块边界与 `CHECKLIST.md` 的当前阶段进度。
2. **先搜复用再新建**：新建任何组件、Hook、工具函数或类型前，必须先扫描 `src/shared/`、`src/core/` 与目标 `src/features/` 目录，**禁止造轮子或复制粘贴已有实现**。
3. **禁止擅自改架构栈**：
   * 仅面向 **Docker/NAS 自托管** 与 **Vercel Node.js** 双部署形态，**严禁引入 Cloudflare Workers / D1 / Edge Runtime 兼容代码**。
   * 数据库驱动全量统一使用 **`@libsql/client` + Drizzle（`drizzle-orm/sqlite-core`）**，**严禁引入 `better-sqlite3`、`prisma` 或手写第二套 Redis 主库仓储**。
   * 样式统一使用 **Tailwind CSS v4**（通过 `src/app/globals.css` 的 `@theme` 管理 Token，**禁止新建 `tailwind.config.ts`**）。
   * 状态管理全量统一使用 **Zustand**，**严禁手写 `Set<listener>` + `localStorage` 发布订阅器**，禁止在页面 Hook 中维护与 Store 重复的镜像 `useState`。
4. **BYOS 合规红线**：源码、默认配置、注释、`.env.example` 与 `tests/fixtures/` 中**绝对禁止出现任何真实第三方盗版采集站域名或受版权保护的媒体直链**，测试样本必须彻底脱敏。

---

## 2. 四层架构边界与导入铁律

严格遵守单向依赖：`app -> features -> stores / shared -> core`，服务端：`app/api -> server/services -> server/providers & server/storage & server/gateway -> core`。

| 目录 | 职责定位 | 严格禁令（违反即不合格） |
| :--- | :--- | :--- |
| **`src/core/`** | 纯 TypeScript 领域内核（模型、归一化、匹配、M3U8） | **零外部框架与 I/O 依赖**：禁止导入 `react`、`next/*`、`node:*`、`fs`、`drizzle-orm`、`@libsql/client`、`zustand` 或 `src/server/`。 |
| **`src/server/`** | 服务端 BFF、存储、防腐层、媒体网关与安全守卫 | 顶部必须声明 `import 'server-only'`；严禁导入 `react`、`src/features/` 或 `src/stores/`。 |
| **`src/app/`** | Next.js App Router 薄壳路由与 API 入口 | 页面文件只负责布局组合与数据装配，**禁止在 `page.tsx` 中堆砌复杂状态与长段 JSX**；API Route 只做 `Zod 校验 -> Auth -> Service 调用 -> 统一响应`，禁止直写 SQL 或核心业务逻辑。 |
| **`src/features/`** | 按业务域划分的前端交互与组合组件 | 禁止直接 `import` 任何 `src/server/` 代码；禁止跨 feature 随意互相引用私有子组件（需共享时必须上提至 `src/shared/`）。 |
| **`src/shared/`** | 领域无关的 UI 原语、通用 Hooks 与纯工具函数 | **零业务耦合**：禁止导入 `src/features/`、`src/stores/` 或业务特定类型（如 `MediaWork`、`Provider`）。 |

---

## 3. UI 组件化与高复用硬性规范（核心约束）

> **核心原则**：杜绝“一个页面写到底”的巨型 TSX 文件。能复用的视觉结构、交互原语与业务卡片，必须第一时间抽离为职责单一、接口清晰的独立组件。

### 3.1 强制两级组件分层
所有 UI 组件必须严格落入以下两层之一：

1. **基础 UI 原语层（`src/shared/ui/`）** — 领域无关，100% 可复用
   * 涵盖：`Button`、`IconButton`、`Badge`、`Tag`、`Card`、`Modal`、`Drawer`、`Input`、`Select`、`Switch`、`Tabs`、`Skeleton`、`EmptyState`、`ErrorState`、`Tooltip`、`Toast`、`ScrollRow` 等。
   * **设计规范**：通过清晰的 `variant`、`size`、`disabled`、`loading` Props 控制表现；必须透传原生 HTML 属性与 `className`（用统一 `cn()` 合并）；必须支持 `ref` 透传以便焦点与键盘导航接管。
   * **零业务逻辑**：不得在 `src/shared/ui/` 内调用 API、读取 Zustand Store 或硬编码业务文案。

2. **业务复合组件层（`src/features/<domain>/components/`）** — 面向领域实体，内部复用原语
   * 示例：`WorkCard`（统一服务发现页、搜片页、片库页）、`PosterImage`（统一处理海报加载、骨架屏、比例锁定与镜像失败回退）、`QualityBadgeGroup`、`SourceListItem`、`EpisodeGrid`、`SeasonTabs`、`ConfirmActionDialog`。
   * **组合优先**：业务组件必须由 `src/shared/ui/` 拼装而成，禁止在业务组件里重新手写原生 `<button className="px-3 py-1.5 rounded-lg bg-...">` 来替代已有的 `<Button>`。

### 3.2 抽取与复用触发红线（Rule of Two）
* **二次出现即抽取**：同一段 UI 结构、样式组合（例如卡片容器、带图标的状态胶囊、设置项行布局 `SettingRow`、分段标题栏 `SectionHeader`）只要在 **2 处及以上**出现，必须立刻抽离为共享组件，禁止复制粘贴 JSX。
* **同一实体单一视图**：例如作品卡片（发现页、搜索结果、收藏列表、历史记录）必须共用同一个 `WorkCard` 组件，通过 `variant="grid" | "compact" | "history"` 或插槽 Props（如 `badgeSlot`、`footerSlot`）区分差异，**禁止写出 `SearchWorkCard`、`FavoriteWorkCard`、`HistoryWorkCard` 三套雷同代码**。
* **严禁平行复制页面**：不同访问模式或权限态通过 `WorkspacePolicy` 与条件插槽控制，严禁复制整套页面或 Hook（避免历史债务重演）。

### 3.3 文件体积与关注点分离上限
* **单组件文件建议 `<= 180` 行，硬上限 `250` 行**；任何超过 `250` 行的组件或 Hook 必须拆分子组件或抽离无头逻辑 Hook（`useXxx.ts`）与纯计算工具函数。
* **JSX 浅层化**：单个组件的 `return` 渲染树嵌套超过 4 层、或出现多个长条件分支时，必须将子区块拆分为命名清晰的局部/同级组件。
* **逻辑与视图分离**：复杂数据转换、排序、过滤、格式化不得内联写在 JSX 表达式里；状态编排收口至 `useXxx` Hook 或 Zustand Store，纯数据计算放进 `core/` 或 `shared/utils/`。

### 3.4 视觉与交互克制规范
* **Token 驱动**：所有颜色、圆角、字号与过渡曲线必须引用 `src/app/globals.css` 中定义的 Tailwind v4 `@theme` Token，**禁止在组件里散落硬编码色值（如 `bg-[#141C2F]`）**。
* **极简扁平与去噪**：保持界面干净克制，避免无意义的嵌套边框、厚重投影和冗余装饰文案；保持适度圆角、清晰层级与平滑的过渡动画；也不要出现多余的解释性文字，让整体布局进行解释，除必要解释外，不要将用户当成傻子。
* **TV 遥控器与键盘友好**：所有可点击的交互原语和业务卡片必须使用语义化标签（`<button>` / `<a>`，而非 `<div onClick>`），具备清晰的 `focus-visible` 焦点环，并预留 `data-focusable` 属性以兼容 `features/tv-nav/` 空间方向键导航。

---

## 4. 数据防腐、安全与运行时红线

### 4.1 外部数据防腐层（ACL + Zod）
* 所有外部响应（TMDB / Douban / Bangumi / MacCMS / Remote Addon / OpenList / 弹幕）必须在 `src/server/providers/` 入口立即经过 **Zod Schema 校验并映射为标准领域类型**。
* **彻底消灭脏字段**：`vod_id`、`vod_name`、`vod_pic`、`vod_remarks`、`vod_play_url` 等外部字段严禁穿透出 `MacCmsAdapter` 之外。

### 4.2 数据库与 L0/L1 存储红线
* 所有 SQL 查询必须走 `src/server/storage/schema.ts` 定义的 Drizzle 类型安全查询与索引列，**严禁依赖 SQLite `FTS5`**（确保本地与 Turso 100% 兼容）。
* 本地 `file:` 数据库初始化时必须执行 `PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;`。
* 严禁将高频缓存、接口限流或熔断状态写入 L1 SQL 主库；仓储层必须捕获云端配额超限异常并优雅降级至 L0 提示。

### 4.3 SSE、代理与安全铁律
* **SSE Route Handler**：必须**立即返回 `new Response(stream, { headers })`**，不得在返回前 `await` 上游搜源；固定携带 `Cache-Control: no-cache, no-transform` 与 `X-Accel-Buffering: no`；每 12 秒发送 `: ping\n\n` 心跳；必须将 `request.signal` 级联绑定至所有下游 `fetch()` 与定时器。
* **云端回源保护**：`DEPLOYMENT_MODE === 'cloud'` 下严禁代理大体积媒体切片（`.ts` / `.mp4` / `.mkv`），仅允许重写几 KB 的 `.m3u8` 清单。
* **SSRF 与凭据加密**：一切用户提交或动态解析的外部 URL 必须经过 `src/server/security/ssrf.ts`（校验 DNS 解析后的真实 IP）；`providers.encryptedConfig` 必须经 `src/server/security/crypto.ts`（`AES-256-GCM` + 随机 12 字节 IV）加解密，严禁明文落库或写死默认密钥。

---

## 5. TypeScript 与工程编码标准

1. **零 `any` 纪律**：严禁使用 `any`、`as any`、`@ts-ignore`；不确定结构统一用 `unknown` + Zod 校验或类型守卫收窄。确实无法避免的类型断言必须附带单行注释说明理由。
2. **明确错误处理**：后端 API 统一返回规范化的 `{ ok: true, data }` / `{ ok: false, error: { code, message } }` 结构，禁止吞掉异常（空 `catch {}`）或向前端泄露堆栈与内部路径。
3. **纯逻辑必配单测**：在 `src/core/` 或 `src/server/security/` 新增或修改任何算法、解析器、校验规则时，**必须在同一轮提交中补充或更新 `tests/unit/` 下的 Vitest 单测**。
4. **严禁顺手改无关代码**：聚焦当前任务范围，不修改无关文件的格式、注释或架构；如需重构共享组件，先说明影响范围再执行。

## 6. Web Standards & MDN Compliance Rules

1. **先查后写**：在编写涉及浏览器原生 API（如 MediaSource / MSE、Fullscreen API、Picture-in-Picture、IndexedDB、Web Crypto、Fetch / AbortController、SSE）或现代 CSS 特性（如 View Transitions、Anchor Positioning、Container Queries）的代码前，必须优先调用 `mdn` MCP 工具检索最新 MDN 文档与 Browser Compatibility Data。
2. **Baseline 兼容性红线**：优先采用达到 MDN "Baseline Widely Available" 标准的 API；若使用 "Newly Available" 或实验性特性，必须先核对 Safari (WebKit) 与 Chromium 支持情况，并提供降级方案。
3. **语义化与无障碍（ARIA）**：所有自定义播放器控件、海报卡片、模态弹窗必须符合 MDN HTML 语义化标签与 WAI-ARIA 键盘无障碍规范，禁止用纯 `<div>` 替代原生交互元素。
4. **禁止过时 API**：严禁使用 MDN 已标记为 Deprecated 的属性或方法（如 `document.execCommand`、旧版全屏前缀属性等）。

---

## 7. AI 执行流程与验收打勾协议

每次接收开发任务时，按以下固定闭环执行：

1. **方案对齐**：简短确认改动涉及的目录与复用的已有组件（若需新增 `src/shared/ui/` 原语，明确命名与 Props 契约）。
2. **编码实现**：遵守架构分层、组件抽取与文件行数红线。
3. **强制自检**：完成编码后，必须运行并确认以下检查全部通过：
   ```bash
   pnpm typecheck
   pnpm lint
   pnpm test
   ```
4. **诚实维护验收清单**：
   * 仅当某一步骤**实际开发完成且通过对应验证**后，才允许在 `CHECKLIST.md` 中将其从 `- [ ]` 更新为 `- [x]`。
   * **严禁未运行测试或仅凭推理就勾选验收门禁（`*-QA-*`）**；若某项门禁依赖手动/真机/云端部署验证，必须保持 `- [ ]` 并明确告知用户具体待验步骤。

---

## 8. 高频反模式速查（严禁触犯）

- ❌ 在 `page.tsx` 里直接写 300+ 行包含卡片、弹窗、表单和请求逻辑的代码。
- ❌ 在两个不同页面复制粘贴相同的 `<div className="rounded-xl border ...">` 卡片或徽章 JSX。
- ❌ 在 `src/core/` 里引入 `next/headers`、`node:fs` 或 `react`。
- ❌ 将 MacCMS 的 `vod_*` 字段直接塞进前端 Component Props 或 Zustand Store。
- ❌ 绕过 `src/shared/ui/` 直接在业务组件里散写硬编码颜色和重复按钮样式。
- ❌ 在 SSE 接口中把所有源 `Promise.all` 等完再一次性推给前端，或忘记监听 `request.signal` 释放上游请求。
- ❌ 为省事写 `any`、跳过 Zod 校验、或在测试夹具中贴入真实采集站域名。