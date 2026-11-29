<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# AGENTS.md — KuraTV 工程协作与架构治理规范

> **定位**：本文件是所有 AI 编程助手（Antigravity / Claude Code / Codex / Cursor）与贡献者在 **KuraTV** 仓库中的权威工程契约。
> **分层导航**：**L1 速览与信源 → L2 合规与安全红线 → L3 架构接缝与不变量 → L4 编码/UI/测试标准 → L5 Skill/MCP/子 Agent 路由 → L6 交付闭环与反模式**。上方 `nextjs-agent-rules` 块由 `next dev` 托管校验，**严禁删改**。

---

## 1. 项目速览、权威信源与标准命令（Layer 1: Orientation & Truth）

### 1.1 项目定位与技术基线
**KuraTV** 是覆盖 **Docker 自托管** 与 **Vercel Hobby 免费云** 双 Node.js 部署形态的 **BYOS（Bring Your Own Sources）强工程化在线聚合媒体中心**。

| 维度 | 固定版本基线 | 关键工程约束 |
| :--- | :--- | :--- |
| **运行时与包管理** | **Node.js `>= 24` LTS** · **`pnpm@10.26.1`** | Docker 固定 `node:24-slim`（Debian glibc），**禁 Alpine musl**（防 `@libsql` 原生二进制缺失）；依赖锁定 `--frozen-lockfile`。 |
| **全栈与类型系统** | **Next.js `16.4.x`** · **React `19.3.x`** · **TS `6.0.x`** | App Router + `output: 'standalone'` + `cacheComponents: true` + `partialPrefetching: true`；开启 `strict` 与 `noUncheckedIndexedAccess`。 |
| **样式与动效** | **Tailwind CSS `v4`** · **`@iconify/tailwind4`** · **`<ViewTransition>`** · **GSAP** | CSS-first，设计 Token 统一定义于 `src/app/globals.css`（`@theme` / `@theme inline`），**严禁新建 `tailwind.config.*`**。 |
| **存储、状态与校验** | **`@libsql/client`** + **Drizzle ORM** · **Zustand `v5`** · **Zod `v4`** | 单一 SQLite Schema 兼容本地 `file:`（WAL）与 Turso `libsql://`；L0 无库自动落 IndexedDB；保留 `serverExternalPackages: ['@libsql/client']`。 |
| **播放与质量门禁** | **`hls.js`** · **Vitest `v5`** · **Playwright** · **ESLint `v10`** | 浏览器 `pLoader` 与服务端复用 `src/core/m3u8/` 同构逻辑；ESLint Flat Config + AST 扫描双重守护 `src/core/` 纯净度。 |

### 1.2 标准命令矩阵（对齐 `package.json` 与 `.github/workflows/ci.yml`）
```bash
pnpm dev           # 启动 Next.js 16 开发服（自动暴露 /_next/mcp 实时诊断端点）
pnpm check:core    # AST 扫描 src/core/ 同构纯净度（零框架、零 Node 内置模块、零越界导入）
pnpm typecheck     # 全量类型检查（tsc --noEmit --incremental false）
pnpm lint          # ESLint v10 规则与依赖边界检查
pnpm test          # Vitest 单元测试单次运行（tests/unit/**/*.test.ts）
pnpm test:watch    # Vitest 监听模式（TDD 垂直红绿循环）
pnpm test:e2e      # Playwright 端到端回归（tests/e2e/，Chromium）
pnpm build         # Next.js Standalone 生产构建校验
```

### 1.3 信源优先级（Conflict Resolution）
发生冲突时按此顺序裁决：**1. 本文件 §2 合规与安全红线** → **2. 代码契约与 CI 门禁**（`tsconfig.json` / `eslint.config.mjs` / `scripts/core-purity-rules.mjs` / `tests/`）→ **3. 架构与规格文档**（若工作区存在 `ARCHITECTURE.md` v3.4、`docs/specs/core-spine-and-plugins.md`、`GLOSSARY.md`、`docs/adr/`，开工前必读）→ **4. 阶段清单**（若存在 `CHECKLIST.md`，严格按当前 Milestone 范围交付）。

---

## 2. 合规、安全与范围红线（Layer 2: Non-Negotiable Guardrails）

1. **BYOS 零盗版源红线**：源码、默认配置、注释、`.env.example`、截图及 `tests/fixtures/`（含 `golden-dataset.json`）**严禁内置任何真实第三方盗版采集站域名、默认源清单或受版权保护的媒体链接**；测试样本必须彻底脱敏（使用 `.example.invalid` 等保留域名）。默认开启 NSFW 源级标记（`isNsfw`）与关键词过滤。
2. **禁止动态外部脚本**：仅支持声明式 JSON 订阅与受控协议适配器，**永久禁止加载或执行外部自定义 JS 采集/去广告脚本**（禁用 `eval`、`new Function`、`vm` 或远程代码注入）。
3. **明确不做清单与技术栈禁令**：
   - 不做 Web 端全盘本地媒体扫描队列；不做浏览器内客厅遥控器 D-Pad 焦点框架（大屏交由 `IINA/Infuse/PotPlayer/VLC` 外链、Cast、扫码接力及 `/api/v1/export/tvbox`）。
   - **禁止跨栈污染**：严禁引入 Cloudflare Workers / D1 / Edge Runtime 兼容层；严禁引入 `better-sqlite3`、`prisma` 或以 Redis 替代主库。
4. **强制出站 SSRF 防护**：服务端访问用户提交或外部动态 URL **必须统一调用 `src/server/security/ssrf.ts`（`safeFetch` / `assertSafeUrl`）**：
   - 仅限 `http:` / `https:` 且禁带 URL 凭据；拦截 `localhost`、环回、私网、链路本地、CGNAT、云元数据段与 `::ffff:` 映射地址。
   - 强制 `redirect: 'manual'` 逐跳重验（上限 5 跳，跨源剥离 `authorization` / `cookie` / `proxy-authorization`）+ `undici` 自定义 `lookup`（`createPinnedLookup`）锁定已验 IP 防 DNS Rebinding；`TRUSTED_LAN_HOSTS`（精确匹配主机+端口）仅在 `DEPLOYMENT_MODE=self-hosted` 下生效。
5. **凭据加密与分层鉴权**：
   - L1 持久化源配置必须经 `src/server/security/crypto.ts`（`AES-256-GCM`、12B 随机 IV、16B Tag、`iv:tag:ciphertext` 严格 Base64）加解密；强制 32B 高熵 `APP_ENCRYPTION_KEY`，空值/低熵/占位密钥直接抛错拒签。
   - 遵循 `AUTH_MODE = 'none' | 'passcode' | 'multi-user'`（默认 `none`）：开启鉴权时除 `/api/v1/health` 与登录接口外均校验 `httpOnly + SameSite=Lax` Cookie；`multi-user` 严格隔离 `admin`（管理 `SystemProvider` 与诊断）与 `member`（个人 `UserProvider` 与片库）。
6. **云端流量护栏与实验特性隔离**：
   - `DEPLOYMENT_MODE=cloud` 下**物理禁止代理大体积媒体分片（`.ts` / `.mp4` / `.mkv`）**，仅允许浏览器直连或重写轻量 `.m3u8` 清单。
   - Post-v1.0 实验功能（`EXPERIMENTAL_IPTV`、`EXPERIMENTAL_DOWNLOAD`、`EXPERIMENTAL_PUBLIC_REGISTER`）**默认关闭**（关闭态返回 `404`、零 UI 暴露、按需懒加载，`EXPERIMENTAL_DOWNLOAD` 在 `cloud` 模式物理禁用）。

---

## 3. 分层架构、模块接缝与核心不变量（Layer 3: Architecture, Seams & Invariants）

### 3.1 四层单向依赖与目录边界
- **客户端**：`src/app` → `src/features` → `src/stores` & `src/shared` → `src/core`
- **服务端**：`src/app/api` → `src/server/services` → `src/server/{providers,storage,gateway,security}` → `src/core`

| 目录 | 职责边界 | 强制导入禁令 |
| :--- | :--- | :--- |
| **`src/core/`** | 同构纯领域内核（模型、文本清洗、NSFW/分集解析、匹配器、M3U8 解析与去广告） | **零外部框架与 I/O**：禁导 `node:*`/Node 内置模块、`next`、`react`、`drizzle-orm`、`@libsql/*`、`zustand`、`server-only`、外部 `@/*` 别名及越出 `src/core/` 的相对路径（ESLint + `pnpm check:core` 双重拦截）。 |
| **`src/server/`** | 环境校验、Drizzle 存储与缓存、Provider 防腐层、业务编排、流网关、安全守卫 | 顶部**必须声明 `import 'server-only';`**；禁导 `react`、`src/features/`、`src/stores/`。 |
| **`src/app/`** | Next.js App Router 薄壳页面与 `/api/v1/*` Route Handlers | 页面仅做布局装配与数据传递；API 仅做 `Zod 校验 → 鉴权 → Service 调用 → 标准响应`，禁直写 SQL 或领域算法。 |
| **`src/stores/`** | Zustand 状态层（偏好、L0/L1 片库同步、播放状态机） | 禁手写 `localStorage` 发布订阅器替代 Store；禁导 `src/server/`。 |
| **`src/features/`** | 按业务域划分的前端模块与复合组件（`search`、`player`、`source-panel`、`settings`） | 禁导 `src/server/`；禁止跨 feature 深层互引私有子组件。 |
| **`src/shared/`** | 领域无关基础 UI 原语（`src/shared/ui/`）、通用 Hooks、NDJSON 解析器、纯工具 | **零业务耦合**：禁导 `src/features/`、`src/stores/`、`src/server/` 或业务实体类型。 |

> 若在 `src/` 下新增顶层目录，必须同步更新 `scripts/core-purity-rules.mjs`（`FORBIDDEN_CORE_ALIASES`）与 `tests/unit/core-purity.test.ts`。

### 3.2 核心骨架与深模块设计（Core Spine & Deep Modules）
采用 **Walking Skeleton + 编译期扩展接缝** 与 `codebase-design` **深模块（Deep Module）** 原则：
- **窄接口深实现**：以精简公开 **Interface** 封装复杂 **Implementation**，提升调用方 **Leverage** 与维护 **Locality**；拒绝无法通过 **Deletion Test** 的浅层透传包装，仅当存在 `>= 2` 个真实 **Adapter**（含测试替身）时设立 **Seam**；外部 I/O（DNS、Fetch、Env、Clock）通过参数显式注入。
- **四大扩展接缝**：主干打通「`Catalog` → `Source` → `Playback`」，增强能力挂载于 `CatalogProvider`、`SourceProvider`、`ResolverMiddleware`、`PlaylistTransform` / `PlayerAddon`，保证去广告等插件异常时可一键旁路回退裸播。

### 3.3 防腐层、三档存储与协议契约不变量
1. **ACL + Zod 防腐层**：外部接口响应在 `src/server/providers/` 入口立即经 **Zod v4** 校验并映射为 `src/core/model/` 领域类型，**严禁 `vod_*` 等第三方脏字段越界**。
2. **三档渐进存储（L0 / L1 / L2）**：
   - **L0（无 `DATABASE_URL`）**：IndexedDB 持久化；L0 源配置仅随 `POST` 请求体在内存瞬时读取，**严禁拼入 URL QueryString 或写日志**。
   - **L1（SQL 主库）**：`file:` 启动执行 `PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;`；统一 Drizzle 查询，**禁用 SQLite `FTS5`** 确保本地与 Turso 一致；Turso 超配额自动降级 L0。
   - **L2（缓存与熔断）**：Memory LRU + Singleflight（可选 Upstash Redis HTTPS）承接热缓存、限流与阶梯熔断（连败 2 次按 `30m → 24h → 停用` 升级，成功降级，7 天衰减清零）；**严禁高频写 L1 SQL 主库**。
3. **`POST + NDJSON` 流式搜源**：`POST /api/v1/sources/resolve` **立即返回 `ReadableStream`**（携带 `application/x-ndjson; charset=utf-8`、`Cache-Control: no-cache, no-transform`、`X-Accel-Buffering: no`），单源 `10s` 硬死线（区分 `timeout` 与 `error`）、`12s` `{"type":"ping"}\n` 心跳，并将 `request.signal` 级联绑定至下游请求与定时器。
4. **分品类路由与三层播控**：电影主 TMDB / 剧集·动漫·综艺主豆瓣，TMDB 搜索受 `TMDB_SEARCH_TIMEOUT_MS`（`1000~3000ms`）软超时控制切豆瓣（`degradedReason: 'tmdb_timeout'`）；播放按 **Tier 1** 浏览器 `hls.js` `pLoader` 同构去广告 → **Tier 2** 同源 `/api/v1/stream/[token]`（复用 Cookie 防 401）或 `CUSTOM_PROXY_URL` → **Tier 3** 外链/Cast/扫码三级降级。

---

## 4. 编码、UI 组件与测试标准（Layer 4: Code, UI & Testing Standards）

### 4.1 TypeScript 6、Next.js 16 与错误处理
- **零 `any` 铁律**：禁用 `any`、`as any`、`@ts-ignore`；不确定输入一律 `unknown` + Zod v4 或类型守卫收窄；兼容 `noUncheckedIndexedAccess: true`，不滥用 `!` 掩盖 `undefined`。
- **Next.js 16 约定**：使用内置 `LayoutProps` / `PageProps`，异步 `await` 读取 `params`、`searchParams`、`cookies()`、`headers()`，遵循 `cacheComponents: true`（`use cache`）语义。
- **错误与响应规范**：API 统一返回 `{ ok: true, data }` / `{ ok: false, error: { code, message } }`；禁止空 `catch {}` 吞错，禁止向前端泄露堆栈、内部路径或解析器细节。

### 4.2 React 19.3 两级组件、组合模式与性能规范
- **先搜复用 & 两级分层**：先检索 `src/shared/ui/` 与 `src/features/` 再新建：
  1. **基础原语（`src/shared/ui/`）**：支持 `variant`/`size`、透传原生属性与 `className`，采用 **React 19 直接 `ref` Prop（禁用 `forwardRef`）** 与 `use()`，零业务状态与零请求。
  2. **领域复合组件（`src/features/<domain>/`）**：由 `src/shared/ui/` 组合而成，禁重写散装原生按钮/输入框样式。
- **组合与复用红线**（对齐 `vercel-composition-patterns`）：遵循 **Rule of Two**（二次出现即抽取）；同一领域实体（如 `WorkCard`）单一组件多变体，用 Compound Components、`children` 插槽与显式 `variant` 替代布尔 Props 膨胀，禁平行复制卡片或整页。
- **文件粒度与渲染性能**（对齐 `vercel-react-best-practices`）：单组件/Hook 建议 `<= 180` 行、**硬上限 `250` 行**，JSX 嵌套 `<= 4` 层；**禁 Barrel 重导出文件**；重型客户端模块（弹幕 Canvas、二维码、实验特性）走 `next/dynamic`；render 期可直接派生的状态禁写镜像 `useEffect` + `useState`；含数值条件渲染用 `? : null` 防渲染 `0`。

### 4.3 样式 Token、动效与 Web 无障碍
- **Token 驱动与去噪**：仅引用 `src/app/globals.css` 的 `@theme` 语义类（`bg-background`、`bg-surface`、`text-muted-foreground`、`border-border`、`bg-brand` 等），**禁硬编码色值**；界面克制简洁，不堆砌多余说明文字。
- **动效与无障碍**：状态/路由过渡优先用 React 19 `<ViewTransition>`（置于 DOM 节点外层，合理声明 `default="none"` 与 `addTransitionType`）；复杂动效用 `useGSAP({ scope })` 自动清理；全局支持 `prefers-reduced-motion`；交互元素必须用原生 `<button>` / `<a>`（**禁 `<div onClick>`**），保留 `:focus-visible` 焦点环与标准 ARIA 属性。

### 4.4 测试工程标准（Seam-First & Vertical TDD）
- **面向公开接缝测行为**（对齐 `tdd`）：仅在模块公开 **Seam / Interface** 测外部可观测行为，不测私有实现，不写同义反复断言；坚持「1 个失败单测 → 最小通过实现」垂直切片。
- **必测同步纪律**：凡新增或修改 `src/core/`、`src/server/security/`、`src/server/env.ts`、超时竞速或阶梯熔断逻辑，**必须在同一提交附带 `tests/unit/*.test.ts` 单测**；解析与去广告样本脱敏沉淀至 `tests/fixtures/golden-dataset.json`。

---

## 5. Agent 工具链：Skill、MCP 与子 Agent 路由（Layer 5: Tooling & Progressive Disclosure）

### 5.1 反幻觉四级查证阶梯
涉及 Next.js 16.4、React 19.3、Tailwind v4、Zod v4 等高版本 API 或浏览器兼容性时，**严禁凭训练记忆盲写**，按序查证：
`1. 本地源码与架构规范` → `2. 按需读取对应项目 Skill` → `3. 调用 MCP 服务器` → `4. 网络搜索（Web Search 兜底）`

### 5.2 项目 Skills 按需激活路由表
遵循渐进式披露：仅当任务命中下列场景时，读取 `.agents/skills/<name>/SKILL.md` 及其按需引用的子规则文件，切勿全量预加载：

| 研发场景 | 激活 Skill | 核心职责与执行规范 |
| :--- | :--- | :--- |
| **需求澄清、多方案取舍、设计探询** | **`grilling`** | 按设计决策树前沿（Frontier）分轮提问并附推荐方案，事实自行查证、决策交由用户确认。 |
| **设计模块接口、评估边界与解耦** | **`codebase-design`** | 采用 `Module / Interface / Depth / Seam / Adapter / Leverage / Locality` 统一词汇与 Deletion Test。 |
| **测试先行开发、缺陷复现回归** | **`tdd`** | 先对齐受测 Seam，执行单切片「Red → Green」循环，杜绝耦合内部实现与同义反复测试。 |
| **存量架构摸底、浅模块加深重构** | **`improve-codebase-architecture`** | 扫描高频改动热点定位浅模块与跨接缝泄漏，产出模块加深方案。 |
| **分支 / PR / 阶段变更审查** | **`code-review`** | 并行启动两个独立子 Agent 分别审查 **Standards 轴**（仓库规范 + Fowler 12 坏味道）与 **Spec 轴**，分列输出。 |
| **抽离共享原语、治理复杂组件 API** | **`vercel-composition-patterns`** | Compound Components、状态提升、`children` 组合与显式变体；遵守 React 19 无 `forwardRef` 与 `use()`。 |
| **数据拉取去瀑布流、包体积与渲染优化** | **`vercel-react-best-practices`** | 并行异步拉取、禁 Barrel 导入、最小化 RSC 序列化、优化重渲染与过渡性能。 |
| **页面切换、共享海报变形、Suspense 过渡** | **`vercel-react-view-transitions`** | `<ViewTransition>` 边界放置、`addTransitionType`、`default="none"` 防串扰与减动效兼容。 |
| **UI 走查、无障碍（A11y）与交互审计** | **`web-design-guidelines`** | 对照内置 Web Interface Guidelines 审计焦点、表单、排版与语义化，按 `file:line` 报告。 |

### 5.3 MCP 服务器强制查证路由表
| 查证领域 | 必查 MCP 与工具 | 核验要求 |
| :--- | :--- | :--- |
| **Next.js 16 运行态诊断与路由现状** | **`next-devtools`**：`nextjs_index` → `nextjs_call` | 开发服运行时优先查询 `/_next/mcp` 获取实时编译/运行错误、路由树与缓存状态后再动手。 |
| **Next.js 16 框架特性与约定** | **`next-devtools`** `nextjs_docs` + `node_modules/next/dist/docs/` | 核对 `cacheComponents`、`use cache`、`partialPrefetching`、Route Handlers 等当前安装版本精确文档。 |
| **第三方库新版语法与破坏性变更** | **`context7`**：`resolve-library-id` → `query-docs` | 核对 **Tailwind v4**（`@theme`/`@plugin`/`@utility`）、**Zod v4**、**Drizzle**、`@libsql/client`、**Zustand v5**、**`@gsap/react`**、**`hls.js`**、Vitest、Playwright。 |
| **现代 CSS、Web API 与浏览器兼容性** | **`mdn`**：`search` → `get-doc` / `get-compat` | 核对 `light-dark()`、`oklab`、MSE、PiP、IndexedDB、Web Crypto、`ReadableStream` 等语法与 **BCD Baseline**（Newly Available 特性须核实 Safari/Chromium 并加 `@supports` 或特性探测降级；禁用 Deprecated API）。 |
| **真实浏览器渲染与播控交互验收** | 内置 **`browser`** 子 Agent / **`next-devtools`** `browser_eval` / Playwright | UI、主题、流式列表或播放器改动后，在真实浏览器验证交互与控制台零报错。 |

### 5.4 子 Agent 委派与单层调度铁律
- 大范围只读摸底派发 `research` 子 Agent；页面交互验证派发 `browser` 子 Agent；双轴代码审查派发并行子 Agent。
- **严禁嵌套（Max Depth = 1）**：子 Agent 仅允许主 Agent 单层扁平派生，**禁止子 Agent 内部再次派生新的子 Agent**。

---

## 6. 研发交付闭环、门禁与反模式速查（Layer 6: Workflow & DoD）

### 6.1 标准研发执行闭环
1. **对齐与查证**：确认目标分层与 `core / shared / features` 可复用模块 → 按 §5 触发对应 Skill 与 MCP 查证。
2. **聚焦实现**：按 Core Spine + 插件接缝小步垂直实现；不顺手改动无关文件格式或未对齐的重构，变更共享组件契约前须核查全站调用点。
3. **强制质量门禁（Definition of Done）**：交付前必须在工作区实跑并通过：
   ```bash
   pnpm check:core && pnpm typecheck && pnpm lint && pnpm test
   ```
   涉及路由、缓存、`next.config.ts` 或 RSC 边界改动须额外通过 **`pnpm build`**；涉及主链路交互回归须验证 **`pnpm test:e2e`** 或浏览器实测。
4. **诚实记录与提交**：若存在 `CHECKLIST.md`，仅在编码完成且对应测试实跑通过后勾选 `- [x]`（待真机/云端验证的 `*-QA-*` 门禁保持 `- [ ]` 并注明验证步骤）；保持顶部 `nextjs-agent-rules` 托管块完整；使用 Conventional Commits（`feat:` / `fix:` / `refactor:` / `test:` / `docs:` / `chore:`）清晰说明改动原因。

### 6.2 高频反模式速查（Anti-Patterns）
- ❌ `src/core/` 引入 `node:*`、`react`、`next`、DB 或越界相对路径 → ✅ 保持 100% 纯 TS 同构并通过 `pnpm check:core`。
- ❌ 服务端裸调 `fetch(externalUrl)` 或明文存储源凭据 → ✅ 统一经 `safeFetch()` 防 SSRF、经 `encryptSecret()` 加密落库。
- ❌ 让 `vod_*` 等外部字段穿透出 `providers/` → ✅ 在 Adapter 入口用 Zod v4 清洗为 `core/model` 类型。
- ❌ 流式搜源 `await Promise.all` 阻塞首包或漏绑 `request.signal` → ✅ 立即返回 `application/x-ndjson` 流并级联 `abort()`。
- ❌ `cloud` 模式代理音视频切片，或将热缓存/熔断状态写入 L1 SQL 库 → ✅ 云端走浏览器 `pLoader` 去广告，高频状态归 L2。
- ❌ 写 `> 250` 行巨型组件、平行复制卡片、`<div onClick>` 或硬编码色值 → ✅ 遵守两级组件分层、Rule of Two、`<button>`/`<a>` 与 `@theme` Token。
- ❌ 凭记忆盲写 Tailwind v4 / Next.js 16 / React 19 / Zod v4，或使用 `any` / 真实盗版域名 → ✅ 先查 MCP 文档、零 `any`、全量样本脱敏。
