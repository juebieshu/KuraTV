<div align="center">

<img src="./public/readme/hero.png" alt="KuraTV Hero" width="100%" />

<p>
  <img src="https://img.shields.io/badge/Next.js-16-000000?logo=nextdotjs&logoColor=white" alt="Next.js 16" />
  <img src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white" alt="TypeScript 6" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Drizzle_%2B_libSQL-SQLite-C5F74F?logo=sqlite&logoColor=111113" alt="Drizzle + libSQL" />
  <img src="https://img.shields.io/badge/hls.js-Isomorphic_M3U8-18181B" alt="hls.js" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D24-339933?logo=nodedotjs&logoColor=white" alt="Node.js >= 24" />
  <img src="https://img.shields.io/badge/Docker-Self--Hosted-2496ED?logo=docker&logoColor=white" alt="Docker Self-Hosted" />
  <img src="https://img.shields.io/badge/PWA-Ready-111113" alt="PWA" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPLv3-blue" alt="License: AGPLv3" /></a>
</p>

</div>

<p align="center">
  <a href="#功能亮点">功能亮点</a> ·
  <a href="#部署方式对比">部署方式</a> ·
  <a href="#快速开始">快速开始</a> ·
  <a href="#配置说明">配置说明</a> ·
  <a href="#常见问题faq">常见问题</a> ·
  <a href="#开源协议">开源协议</a> ·
  <a href="#参与贡献">参与贡献</a>
</p>

<div align="center">
  <img src="./public/readme/responsive-showcase.png" alt="KuraTV 预览图展示" width="100%" />
</div>

**KuraTV** 是一款聚合自选媒体源（BYOS）的在线观影与个人片库应用，适配桌面端与手机 PWA。你可以把自己的影视源、网盘与订阅集中到一个简洁清晰的界面。
> [!WARNING]
> 项目正处于早期阶段。

---

## 功能亮点

- **多源聚合，边搜边出**
  支持 MacCMS、JSON 订阅、OpenList 网盘与 Stremio 扩展；搜索时多源并发返回，单个慢源或失效源不会拖慢整体结果。
- **干净顺畅的观影体验**
  自动过滤 M3U8 贴片广告，智能合并多线路与多季剧集，默认隐藏 NSFW 内容；支持一键唤起 IINA、Infuse、PotPlayer、VLC 等外部播放器，也支持导出 TVBox 订阅。
- **准确的影视信息**
  电影、剧集、动漫、综艺自动匹配 TMDB、豆瓣与 Bangumi 元数据，遇到单个信息源超时会自动切换备用来源。
- **免数据库即用，也能跨设备同步**
  不配数据库可直接用（数据保存在当前浏览器）；接入 SQLite 或云端数据库后即可跨设备同步收藏、片源与播放进度。
- **开箱即用的隐私与安全**
  支持免密使用、全站密码锁与多账号隔离；服务端保存的源配置自动加密，默认拦截异常的内网越权访问。

---

## 部署方式对比

| 对比项 | Docker 自托管（NAS / VPS） | 云端托管 |
| :--- | :--- | :--- |
| **数据保存** | 本地 SQLite 文件持久保存 | 默认使用 IndexedDB；接入 Turso 等云数据库后，可跨设备同步 |
| **播放链路** | 浏览器直连去广告；防盗链 / 跨域源可走本机代理 | 浏览器直连去广告，**不支持代理视频分片**；受限源需走外部反代或外链播放器 |
| **内网片源** | 白名单放行局域网 OpenList 等服务 | 仅支持公网 HTTPS 片源 |
| **访问控制** | 免密 / 全站密码 / 多账号 | 免密 / 全站密码 / 多账号 |


---

## 快速开始

### 方式一：Docker Compose（推荐）

**1. 获取源码并准备数据目录**

```bash
git clone https://github.com/juebieshu/KuraTV.git && cd KuraTV

# 容器以非 root 用户（UID 1000）运行，需要让它能写入数据目录
mkdir -p data && sudo chown -R 1000:1000 data

# 生成 32 字节加密密钥，写入 .env（Compose 会自动读取）
echo "APP_ENCRYPTION_KEY=$(openssl rand -base64 32)" > .env
```

**2. 新建 `docker-compose.yml`**

```yaml
services:
  kuratv:
    build:
      context: .
      dockerfile: docker/Dockerfile
    image: kuratv:local
    container_name: kuratv
    restart: unless-stopped
    ports:
      - "3000:3000"
    volumes:
      - ./data:/app/data
    environment:
      DEPLOYMENT_MODE: self-hosted
      DATABASE_URL: file:/app/data/kuratv.db
      APP_ENCRYPTION_KEY: ${APP_ENCRYPTION_KEY:?请先在 .env 中设置 APP_ENCRYPTION_KEY}
      # 暴露到公网时建议开启密码锁：AUTH_MODE=passcode + SITE_PASSCODE
      AUTH_MODE: none
      # SITE_PASSCODE: 换成你自己的密码
      # 放行局域网服务（精确到端口），例如 NAS 上的 OpenList
      # TRUSTED_LAN_HOSTS: nas.local:5244,192.168.1.10:5244
```

**3. 构建并启动**

```bash
docker compose up -d --build
```

浏览器打开 `http://<服务器 IP>:3000` 即可。

<details>
<summary><strong>使用 <code>docker run</code> 启动</strong></summary>

```bash
docker build -f docker/Dockerfile -t kuratv:local .

docker run -d \
  --name kuratv \
  --restart unless-stopped \
  -p 3000:3000 \
  -v "$(pwd)/data:/app/data" \
  -e DEPLOYMENT_MODE=self-hosted \
  -e DATABASE_URL=file:/app/data/kuratv.db \
  -e AUTH_MODE=none \
  -e APP_ENCRYPTION_KEY="$(openssl rand -base64 32)" \
  kuratv:local
```

> [!WARNING]
> 密钥生成后请自行妥善保存。更换 `APP_ENCRYPTION_KEY` 会导致之前加密保存的片源配置无法解密。

</details>

### 方式二：云端托管

1. 在任意支持 **Node.js `>= 24`** 的平台导入仓库，构建命令保持默认 `pnpm build`。
2. 按需选择：
   - **免数据库即用**：其他变量全部留空，片源与进度保存在浏览器中；
   - **跨设备同步 / 多账号**：额外填写 `DATABASE_URL=libsql://...`（如 [Turso](https://turso.tech/) 免费库）与 `APP_ENCRYPTION_KEY`。
3. 部署完成后打开站点，参照下方「首次使用」导入片源。


---

## 首次使用

KuraTV **不内置任何片源**，部署完成后是一个干净的空壳，只需三步就能开始观看：

1. **打开设置**：进入站点「设置」页。
2. **导入片源**：添加你有权使用的 MacCMS 兼容接口、JSON 订阅地址、OpenList 或 Stremio 扩展。
3. **搜索观看**：回到首页浏览或搜索影片，多个片源的结果会边搜边出，挑一个线路直接播放。

---

## 配置说明

### 环境变量

完整示例见 [`.env.example`](./.env.example)。

| 变量 | 默认值 | 何时需要 | 说明 |
| :--- | :--- | :--- | :--- |
| `DEPLOYMENT_MODE` | `cloud` | - | 部署模式：`cloud`与`host-self`；云端部署时若强行设置为`host-self`，**一切后果由用户自行承担** |
| `DATABASE_URL` | _(空)_ | 需要持久化 / 同步时 | 留空为浏览器本地存储；自托管填 `file:/app/data/kuratv.db`，云端填 `libsql://...` |
| `APP_ENCRYPTION_KEY` | _(空)_ | 配置了 `DATABASE_URL` 时 | 加密服务端保存的片源配置，用 `openssl rand -base64 32` 生成；空值或弱密钥会被拒绝 |
| `AUTH_MODE` | `none` | 需要访问控制时 | `none`（免密）、`passcode`（全站密码）或 `multi-user`（多账号，需配数据库） |
| `SITE_PASSCODE` | _(空)_ | `AUTH_MODE=passcode` | 全站访问密码 |
| `TRUSTED_LAN_HOSTS` | _(空)_ | 自托管连接内网服务时 | 逗号分隔、精确到端口的内网地址白名单，例如 `nas.local:5244,192.168.1.10:5244`；仅 `self-hosted` 可用 |

<details>
<summary><strong>进阶配置</strong></summary>

| 变量 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `TMDB_API_BASE` | _(空)_ | 自定义 TMDB API 镜像地址，需 `https://` |
| `TMDB_IMAGE_BASE` | _(空)_ | 自定义 TMDB 海报图片镜像地址，需 `https://` |
| `CUSTOM_PROXY_URL` | _(空)_ | 自定义外部播放反代地址，需 `https://`，云端部署受限 |
| `UPSTASH_REDIS_REST_URL` | _(空)_ | 可选的 Upstash Redis 共享缓存地址，需与 Token 成对填写 |
| `UPSTASH_REDIS_REST_TOKEN` | _(空)_ | Upstash Redis 访问令牌 |

</details>

### 支持的片源与播放器

| 类别 | 支持范围 |
| :--- | :--- |
| **片源与订阅** | MacCMS（JSON / XML）、声明式 JSON 订阅清单 |
| **网盘与扩展** | OpenList 关键词直搜与直链播放、Stremio Remote Addon（HTTP 流） |
| **影视信息与弹幕** | TMDB / 豆瓣 / Bangumi，标准 XML / JSON 弹幕源 |
| **播放与导出** | 网页内置播放、外部播放器唤起（IINA / Infuse / PotPlayer / VLC）、导出 TVBox 订阅 |

---

## 常见问题（FAQ）

<details>
<summary><strong>为什么部署好之后里面没有任何影片？</strong></summary>

KuraTV 是纯粹的播放器与片库工具，不内置任何片源或视频链接。请参考「[首次使用](#首次使用)」导入你自己有权使用的片源。

</details>

<details>
<summary><strong>我的数据保存在哪里？会被上传到别处吗？</strong></summary>

KuraTV 不包含任何遥测与第三方统计。

- **未配置数据库**：收藏、进度与片源配置全部保存在当前浏览器（IndexedDB）中。
- **配置数据库后**：数据保存在你自己的 SQLite 文件或 Turso 数据库中，片源凭据经 AES-256-GCM 加密后存储。

</details>

<details>
<summary><strong>Docker 启动后提示数据库无法写入？</strong></summary>

容器内以 UID `1000` 的非 root 用户运行。请确认宿主机挂载的数据目录可被该用户写入：

```bash
sudo chown -R 1000:1000 ./data
```

</details>

<details>
<summary><strong>自托管连接内网 OpenList 被拦截怎么办？</strong></summary>

为防止服务被利用来探测内网，KuraTV 默认拦截所有私网与本机地址。在自托管模式下，将内网服务地址（精确到端口）加入白名单即可：

```text
TRUSTED_LAN_HOSTS=nas.local:5244,192.168.1.10:5244
```

</details>

<details>
<summary><strong>怎么给站点加密码，或者分多账号使用？</strong></summary>

- **全站密码锁**：设置 `AUTH_MODE=passcode` 和 `SITE_PASSCODE`。
- **多账号隔离**：先配置 `DATABASE_URL` 与 `APP_ENCRYPTION_KEY`，再设置 `AUTH_MODE=multi-user`。管理员维护公共片源，成员各自的片源、收藏与进度互相隔离。

</details>

<details>
<summary><strong>手机上怎么像原生 App 一样使用？</strong></summary>

通过 HTTPS 打开站点后：

- **iOS Safari**：点击底部「分享」→「添加到主屏幕」
- **Android Chrome**：点击右上角菜单 →「安装应用 / 添加到主屏幕」

</details>

<details>
<summary><strong>如何升级和备份？</strong></summary>

- **升级**：在源码目录执行 `git pull && docker compose up -d --build`。
- **备份**：自托管只需备份 `./data` 目录，并妥善保存 `APP_ENCRYPTION_KEY`（丢失后已加密的片源配置无法恢复）。

</details>

---

## 开源协议

1. 本项目采用 [AGPL-3.0](./LICENSE) 协议开源。修改代码并通过网络对外提供服务的，须公开修改后的完整源码。
2. 本项目使用了 `gsap` 与 `@gsap/react`，并附带 [LICENSE-EXCEPTION](./LICENSE-EXCEPTION) 豁免条款，允许与上述库合并打包及网络分发。二次分发时，GSAP 仍须遵守其[官方许可协议](https://gsap.com/standard-license)。
3. 向本仓库提交代码，即视为同意按 [AGPL-3.0](./LICENSE) 协议与 [LICENSE-EXCEPTION](./LICENSE-EXCEPTION) 豁免条款一并授权。

## 免责声明

1. 本项目仅提供播放器与个人片库功能，不内置片源，不存储或分发任何音视频内容。
2. 软件内展示与播放的内容均来自用户自行配置的外部接口。请遵守所在地法律法规，相关责任由用户自行承担。
3. 公网部署请开启密码或账号保护，不得作为公开影视站对外传播，不得用于违法违规用途。

---

## 参与贡献

欢迎通过 [Issues](https://github.com/juebieshu/KuraTV/issues) 反馈问题、提出建议，或直接提交 Pull Request。

### 本地开发

需要 **Node.js `>= 24`** 与 **pnpm `12`**。

```bash
git clone https://github.com/juebieshu/KuraTV.git && cd KuraTV
corepack enable
pnpm install
cp .env.example .env.local
pnpm dev
```

提交前请确保以下检查全部通过：

```bash
pnpm check:core && pnpm typecheck && pnpm lint && pnpm test
```


### 技术栈

| 层级 | 选型 |
| :--- | :--- |
| **框架** | Next.js 16 · React 19 · TypeScript 6 |
| **界面** | Tailwind CSS v4 · GSAP · next-intl |
| **数据** | Drizzle ORM · libSQL（SQLite / Turso）· IndexedDB · Zustand · Zod |
| **播放** | hls.js |
| **质量** | Vitest · Playwright · ESLint · GitHub Actions |

### 致谢

- [TMDB](https://www.themoviedb.org/)、[豆瓣](https://movie.douban.com/) 提供影视元数据。_This product uses the TMDB API but is not endorsed or certified by TMDB._
- [hls.js](https://github.com/video-dev/hls.js)、[OpenList](https://github.com/OpenListTeam/OpenList)、[Stremio](https://www.stremio.com/) 等优秀开源项目与生态。
- 在使用同类项目 [LibreTV](https://github.com/LibreSpark/LibreTV)、[MoonTV](https://github.com/MoonTechLab/LunaTV) 时带来的启发。

<div align="center">

[![Star History Chart](https://api.star-history.com/svg?repos=juebieshu/KuraTV&type=Date)](https://star-history.com/#juebieshu/KuraTV&Date)

</div>
