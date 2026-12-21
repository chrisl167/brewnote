# BrewNote · 手冲记录

一个自己用的手冲日志：把每一杯的参数、失误、主观感受和粉床照片留下来，一个月后能看见自己到底在往哪走。

前后端分离，Docker 部署，CircleCI 自动构建与发布，绑定自己的域名。

---

## 功能

**记录一杯（六格）**
- 豆子、配方（可一键带入参数）、时间
- 刻度 / 水温 / 粉量 / 总水 / 闷蒸克数与秒数，自动算粉水比
- 分段实况（一行一段）+ 撤杯时刻（填 `2'25"` 或 `145` 都认）
- 五维评分：酸 / 甜 / 苦 / 涩 / 余韵（1–5）
- 「锚」一句话（涩 ≈ 红茶 5 分钟）、整体一句话、**下次只改一件**
- 粉床照片上传（俯视 + 侧视）

**豆库**：豆名、烘焙商、产地、处理法、烘焙度、烘焙日期、规格、备注；显示每支豆冲了几杯。

**配方库**：把常冲的那套存成模板，记一杯时选中就自动填好参数和分段。

**趋势**
- 近 30 杯的甜 / 涩 / 酸折线，一眼看是往好还是往坏
- 撤杯时长折线（目标带 2'10"–2'30"）
- 近 10 杯平均分、按豆子分组的对比

**其他**
- 单用户密码登录，JWT 保持 30 天，手机上不用反复登
- 手机优先布局，加桌面浏览器都可用
- 数据全在自己服务器上：SQLite 单文件 + 照片目录，拷走即可备份

---

## 目录结构

```
brewnote/
├── backend/                 Express + better-sqlite3
│   ├── src/server.js        入口、鉴权、上传
│   ├── src/db.js            建表（首次启动自动建）
│   └── src/routes/          beans / recipes / brews / stats
├── frontend/                React + Vite + Recharts
│   ├── src/pages/           登录、记录、表单、豆库、配方、趋势
│   └── nginx.conf           静态托管 + 反代 /api /uploads
├── docker-compose.yml       api + web + tunnel（默认，Cloudflare Tunnel）
├── docker-compose.caddy.yml 备选：api + web + caddy（有真公网 IP 时）
├── Caddyfile                直连路线的自动 HTTPS
├── .circleci/config.yml     构建镜像 → SSH 部署
└── .github/workflows/       GitHub Actions 的等价方案（备选）
```

---

## 上线：Cloudflare Tunnel 路线（iStoreOS 192.168.31.242 实测可用）

不需要公网 IP、不需要开 80/443 入站。cloudflared 主动往外连 Cloudflare，公网走标准 443。

```
浏览器 → https://coffee.health172.top
           ↓  Cloudflare 边缘（证书 / CDN 都在这一层）
           ↓  命名隧道（cloudflared 从内网主动出站，NAT 后面也能通）
      路由器 192.168.31.242（iStoreOS 22.03.6 / musl / x86_64）
        ├─ cloudflared（宿主机常驻，token 模式）
        └─ docker compose
             ├─ web → 127.0.0.1:8899，nginx 托管静态页 + 反代 /api
             └─ api → Express + SQLite
```

**为什么隧道跑在宿主机、不跑容器里**：这台机器上已经有一条 `f18b30cb…` 的旧隧道进程常驻，再加容器版会出现两个连接器抢同一个隧道，请求随机落到解析不了 `web:80` 的那一头，表现为"时好时坏 502"。所以只保留宿主机一个入口，容器只出应用。

### 1. 建隧道、拿 token

Cloudflare → Zero Trust → Networks → Tunnels → Create a tunnel → **Cloudflared** → 起名（这次是 `coffee-brew`）→ 复制 `--token` 后面那串 `ey…`。

> 面板上的 Setup Environment 选哪个系统**只影响它给你的示例命令**，不影响隧道本身。选 Docker 或 Debian 都行，别选 Windows 然后去 Windows 上装——那样 cloudflared 会跑到你的 PC 上，指不到路由器里的服务。

### 2. 让隧道在路由器上常驻

```bash
mkdir -p /opt/brewnote
cat > /opt/brewnote/cloudflared-coffee.sh <<'SH'
#!/bin/sh
while true; do
  /root/cloudflared/cloudflared tunnel --no-autoupdate --protocol http2 \
    run --token "__TOKEN__" >> /mnt/sata2-4/brewnote/tunnel.log 2>&1
  sleep 10
done
SH
chmod +x /opt/brewnote/cloudflared-coffee.sh
nohup /opt/brewnote/cloudflared-coffee.sh >/dev/null 2>&1 &
```

挂开机自启：在 `/etc/rc.local` 的 `exit 0` 之前加一行

```sh
[ -x /opt/brewnote/cloudflared-coffee.sh ] && /opt/brewnote/cloudflared-coffee.sh &
```

### 3. 加 Public Hostname

隧道详情页 → Public Hostname → Add：

| 字段 | 值 |
|---|---|
| Subdomain | `coffee` |
| Domain | `health172.top` |
| Type | `HTTP` |
| URL | `127.0.0.1:8899` |

保存后 Cloudflare 自动建好 CNAME，不用去 DNS 页面手动加。

### 4. 部署应用

这台机器拉不动 Docker Hub，先手动从国内镜像站把基础镜像拉下来、改成官方 tag：

```bash
for img in library/node:22-bookworm-slim library/nginx:1.27-alpine cloudflare/cloudflared:latest; do
  docker pull docker.m.daocloud.io/$img
done
docker tag docker.m.daocloud.io/library/node:22-bookworm-slim node:22-bookworm-slim
docker tag docker.m.daocloud.io/library/nginx:1.27-alpine  nginx:1.27-alpine
docker tag docker.m.daocloud.io/cloudflare/cloudflared:latest cloudflare/cloudflared:latest
```

然后：

```bash
cd /mnt/sata2-4/brewnote && unzip -o brewnote.zip && cd brewnote
cp .env.example .env && vi .env      # 填三项
docker compose up -d --build
docker compose ps
curl -I http://127.0.0.1:8899
```

磁盘只剩 2.6 G，构建完清一下缓存：

```bash
docker builder prune -f && docker image prune -f
```

### 5. 更新

```bash
git pull && docker compose up -d --build
docker builder prune -f
```

数据在 `DATA_PATH` 里，重建容器不丢。


## 上线实录（2026-12-21，已跑通）

真实地址：**https://coffee.health172.top**

| 项 | 实测值 |
|---|---|
| 设备 | iStoreOS 22.03.6 / x86_64 / **musl libc** / 8 GB 内存 |
| Docker | 20.10.22 + compose v2.15.1，Root Dir 在 `/mnt/sata2-4/docker` |
| 隧道 | `coffee-brew`，ID `02de4313-4541-…`，http2 协议，lax/sjc 入站 |
| 路由 | `coffee.health172.top` → `http://127.0.0.1:8899` |
| 服务 | `brewnote-api` 249 MB + `brewnote-web` 48.8 MB，仅绑 127.0.0.1:8899 |
| 数据 | `/mnt/sata2-4/brewnote/data` |
| 常驻 | `/etc/init.d/brewnote-tunnel`（procd，`/etc/rc.d/S95brewnote-tunnel`） |

验证结果：DNS 解析到 Cloudflare（104.21.40.175 / 172.67.155.191）、HTTPS 200 且证书校验通过、`/api/health` 返回 `{"ok":true}`、`/api/auth/login` 拿到 JWT、`/api/beans` 带 token 返回 `[]`、不带 token 返回 401。

### 这一路上踩的四个坑

**1. 这台机器拉不动 Docker Hub**（`registry-1.docker.io` 8 秒超时），但国内镜像站通。解决：

```bash
docker pull docker.m.daocloud.io/library/node:22-bookworm-slim
docker tag  docker.m.daocloud.io/library/node:22-bookworm-slim node:22-bookworm-slim
```

`docker.m.daocloud.io/v2/` 返回 401 是正常现象（registry 未授权响应），不代表不可用。

**2. 是 musl，不是 glibc**。官方 node 二进制跑不了，better-sqlite3 的预编译包也要 glibc，所以**必须走容器**，不要在宿主机直接跑 node。

**3. 前端 `npm ci` 报 `ERR_SSL_DECRYPTION_FAILED_OR_BAD_RECORD_MAC`**。npmmirror 在这条链路上握手不稳定。可靠做法是跳过构建，直接用包里已构建好的 `dist`：

```bash
cd frontend && docker build -f Dockerfile.prebuilt -t brewnote-web:local .
```

**4. 通过 SSH 起的后台进程会被会话回收**。`nohup ... &` 在 `ssh host "命令"` 这种非交互模式下，连接一断就被杀。要么写成 procd 服务，要么用 `setsid`。这个项目最终用的是 `/etc/init.d/brewnote-tunnel`。

另外两个字段级的坑：Cloudflare 新版界面的 **Service URL 必须带协议**（`http://127.0.0.1:8899`，写裸 `127.0.0.1:8899` 会报 `Invalid service URL format`）；`.env` 里 `JWT_SECRET` 值不要留着 `$` 变量没展开，compose 会报 `invalid interpolation format`。

### 还没做的

- CircleCI 已配好「代码检查」流程，但要先建 GitHub 仓库才能接（见下面「自动发布」）
- 这台机器磁盘只剩 3.8 G（`/mnt/sata2-4` 用了 99%），构建后记得 `docker builder prune -f`
- 隧道有 2 个 replica（同机冗余），要看成一个就 `/etc/init.d/brewnote-tunnel restart`


## 备选：公网直连 + Caddy（只在你确认有真公网 IP 时用）

先确认路由器的 WAN 口 IP 等于 `14.212.30.38`（电信家宽很多是大内网，出口 IP 是运营商的，不是你路由器的）。是的话：

```bash
cp docker-compose.caddy.yml docker-compose.yml   # 换回 Caddy 版
# .env 里填 DOMAIN=coffee.health172.top，DNS 加 A 记录指向公网 IP
docker compose up -d --build
```

Caddy 会自动签 Let's Encrypt 证书。前提是 80/443 入站真的通。

### 不上 CI 的部署

```bash
docker compose up -d --build     # 直接在服务器上构建，不用镜像仓库
```

---

## 自动发布（适配本机实际网络）

先说清楚为什么没用「教科书式」的 CI/CD。

**这台机器的两个硬约束：**

| 约束 | 实测结果 |
|---|---|
| 有没有公网 IP | 没有。`ifstatus wan` 显示 WAN 口是 `192.168.31.242/24`（dhcp），它是一台二级路由，出口 `14.212.30.38` 属于上一跳 |
| 能不能拉 Docker Hub | 不能。`registry-1.docker.io` 8 秒超时，只能走 daocloud 镜像加速 |
| 能不能装 git | 不能。官方 opkg 源（cernet 镜像）`telephony` 包已 404，`git` 装不上 |

所以业界常见的「CI 构建镜像 → push 到 Docker Hub → SSH 进服务器 pull」这条链，在这里第二、三步都会断：外部 SS​​H 进不来，服务器也 pull 不下来。

**改成的结构：**

```
你改代码
   │  git push
   ▼
GitHub (main 分支)
   │
   ├──────────────► CircleCI：只做「守门员」
   │                 装依赖、语法检查、跑一遍 vite build
   │                 构建挂了在 GitHub 上直接标红
   │                 （不部署，因为部署不了）
   │
   └──────────────► 服务器 cron 每 2 分钟主动问一次
                     「main 最新提交是哪个？」
                       │ 变了
                       ▼
                     curl 下载源码包 → docker compose build → up -d
```

两条腿各行其道：CircleCI 管「代码质量」，服务器管「上线」。全走出站 HTTPS，不需要公网 IP，不需要镜像仓库。

### 你要做的三步

**第一步：建仓库并推代码**

在 GitHub 建一个仓库（建议 **Private**），然后在项目目录：

```bash
git init
git add -A
git commit -m "init"
git branch -M main
git remote add origin https://github.com/<你的用户名>/brewnote.git
git push -u origin main
```

> `frontend/dist` 要一起提交（`.gitignore` 已经放行）。服务器是 musl libc，npm 装依赖会报 SSL 握手失败，构建不了前端，只能用你本地构建好的 `dist`。改完前端记得先 `npm run build` 再提交。

**第二步：接 CircleCI**

1. 用 GitHub 账号登录 [circleci.com](https://circleci.com)，Authorize 授权
2. Projects → 找到 `brewnote` → **Set Up Project** → 选 `.circleci/config.yml` 已存在的分支 → Set Up
3. 不需要配任何环境变量（这个配置不推镜像、不连服务器）

之后每次 push 都会跑一遍 `verify-backend` + `verify-frontend`，两个绿勾才算代码没问题。

**第三步：在服务器上开启自动发布**

先确认仓库地址填对了，再装定时任务：

```bash
# 1. 上传 auto-deploy.sh 到 /mnt/sata2-4/brewnote/
# 2. 编辑开头的 GH_OWNER，改成你的 GitHub 用户名
vi /mnt/sata2-4/brewnote/auto-deploy.sh

# 3. 私有仓库要放一个 token（Settings → Developer settings → Personal access tokens
#    勾 repo 权限即可），一行写进去：
echo 'ghp_xxxxxxxx' > /mnt/sata2-4/brewnote/.gh_token
chmod 600 /mnt/sata2-4/brewnote/.gh_token

# 4. 手动跑一次，确认能通
/mnt/sata2-4/brewnote/auto-deploy.sh -f
cat /mnt/sata2-4/brewnote/auto-deploy.log

# 5. 没问题再挂 cron（每 2 分钟检查一次）
echo '*/2 * * * * /mnt/sata2-4/brewnote/auto-deploy.sh' >> /etc/crontabs/root
/etc/init.d/cron restart
```

之后 `git push` 完，最多 2 分钟自动上线。

### 排障

| 现象 | 原因 |
|---|---|
| `取远端提交失败` | 仓库名写错，或私有仓库没放 token / token 没 `repo` 权限 |
| `下载源码包失败（HTTP 404）` | 分支名不是 `main`，或仓库是空的 |
| `构建失败` | 看 `auto-deploy.log` 里的 docker 输出。旧容器会继续跑，线上不会挂 |
| 改了代码但没上线 | 先 `cat /mnt/sata2-4/brewnote/.deploy_sha` 看记录的版本，再手动 `-f` 跑一次看日志 |

### 想回滚

`auto-deploy.sh` 每次部署会记下 SHA。回滚就是把 `.deploy_sha` 写成目标提交的 SHA——但脚本会立刻比对到远端最新又升回去。真要回滚，直接在 GitHub 上 revert 那个提交更干净。

---

## 本地开发

```bash
# 后端
cd backend
npm install
PORT=8787 APP_PASSWORD=dev JWT_SECRET=devsecret npm run dev

# 前端（另开一个终端）
cd frontend
npm install
npm run dev      # http://localhost:5173，已配好 /api 代理到 8787
```

Vite 的 `server.proxy` 已经把 `/api` 和 `/uploads` 指向 8787，本地不需要 CORS 配置。

---

## 数据与备份

所有数据都在 `./data` 里（compose 里挂载到容器 `/app/data`）：

```
data/
├── brewnote.db         SQLite 主库（含 -wal / -shm）
└── uploads/            粉床照片
```

备份就一句：

```bash
tar czf brewnote-$(date +%F).tgz data/
```

想搬到别的机器，把 `data/` 一起拷过去，`docker compose up -d` 就能接着用。

---

## 安全

- 密码写在服务器 `.env` 里，**不要提交到仓库**；`.gitignore` 已经排除
- 只对外暴露 80 / 443，后端 8080 只在容器网络内，不映射到宿主机
- 密码建议 12 位以上随机串。想更稳可以再加一层：Caddy 的 `basic_auth`，或者只允许自己的 IP 段
- 上传限制单张 12 MB，只接受图片

---

## 下一步可以加的

- 微信 / Telegram 机器人：冲完发一句话就能记一杯
- 导出 CSV 做更深的统计
- 定时器：页面里直接跑 0'30" / 1'15" 的语音提示
- 粉床照片和评分的关联分析（照片多的时候才有意义）


先把记录这件事做顺，剩下的等你冲够三十杯再说。
