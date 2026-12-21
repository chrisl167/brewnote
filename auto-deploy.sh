#!/bin/sh
# ─────────────────────────────────────────────────────────────────────
# BrewNote 自动发布脚本（服务器主动拉取版）
#
# 为什么是这个形态：
#   1. 这台路由器是二级路由，WAN 口是内网地址（192.168.31.x），
#      外网没有入口，云端 CI 根本 SSH 不进来。
#   2. 官方 opkg 源已失效，装不上 git；所以改用 GitHub API + 源码包。
#   3. 机器拉不动 Docker Hub，所以镜像只在本机构建，不去镜像仓库绕一圈。
#
# 工作方式：定时问 GitHub「main 分支最新提交是哪个」，和上次部署过的
# 比对，不一样就下载源码包、重建镜像、重启容器。全程只走 HTTPS 出站。
# ─────────────────────────────────────────────────────────────────────

# ══════ 需要你填的两行 ══════
GH_OWNER="YOUR_GITHUB_USERNAME"   # GitHub 用户名或组织名
GH_REPO="brewnote"                # 仓库名
GH_BRANCH="main"                  # 分支名
# ═══════════════════════════════

# 私有仓库需要 token，放在这个文件里（一行，别带空格换行）
TOKEN_FILE=/mnt/sata2-4/brewnote/.gh_token

APP_DIR=/mnt/sata2-4/brewnote/brewnote
BASE_DIR=/mnt/sata2-4/brewnote
STAGING=$BASE_DIR/.staging
STATE=$BASE_DIR/.deploy_sha
LOG=$BASE_DIR/auto-deploy.log
LOCK=$BASE_DIR/.deploy.lock

FORCE=0
[ "$1" = "-f" ] && FORCE=1

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*" >> "$LOG"; }

# 占位符没填就别跑了
case "$GH_OWNER" in
  YOUR_GITHUB_USERNAME)
    log "仓库地址还没配置（GH_OWNER 仍是占位符），跳过"
    exit 0
    ;;
esac

# 防止上一轮没跑完就叠加
if [ -f "$LOCK" ]; then
  OLDPID=$(cat "$LOCK" 2>/dev/null)
  if [ -n "$OLDPID" ] && kill -0 "$OLDPID" 2>/dev/null; then
    exit 0
  fi
fi
echo $$ > "$LOCK"
trap 'rm -f "$LOCK"' EXIT

# 鉴权头
AUTH=""
if [ -f "$TOKEN_FILE" ]; then
  TK=$(tr -d ' \r\n' < "$TOKEN_FILE")
  [ -n "$TK" ] && AUTH="Authorization: Bearer $TK"
fi

# 取最新提交 SHA
API="https://api.github.com/repos/$GH_OWNER/$GH_REPO/commits?sha=$GH_BRANCH&per_page=1"
if [ -n "$AUTH" ]; then
  RESP=$(curl -sS -m 20 -H "$AUTH" -H "Accept: application/vnd.github+json" "$API" 2>/dev/null)
else
  RESP=$(curl -sS -m 20 -H "Accept: application/vnd.github+json" "$API" 2>/dev/null)
fi

REMOTE=$(echo "$RESP" | grep -m1 '"sha"' | sed 's/.*"sha"[[:space:]]*:[[:space:]]*"\([a-f0-9]*\)".*/\1/')

if [ -z "$REMOTE" ]; then
  log "取远端提交失败（返回前 120 字符：$(echo "$RESP" | head -c 120 | tr -d '\n')）"
  exit 0
fi

LAST=$(cat "$STATE" 2>/dev/null)
if [ "$FORCE" = "0" ] && [ "$REMOTE" = "$LAST" ]; then
  exit 0
fi

log "===== 发现新提交 ${REMOTE}，开始部署 ====="

# 下载源码包
rm -rf "$STAGING"
mkdir -p "$STAGING"
TARBALL=$BASE_DIR/.download.tar.gz
URL="https://codeload.github.com/$GH_OWNER/$GH_REPO/tar.gz/refs/heads/$GH_BRANCH"

if [ -n "$AUTH" ]; then
  CODE=$(curl -sSL -m 120 -H "$AUTH" -o "$TARBALL" -w "%{http_code}" "$URL" 2>/dev/null)
else
  CODE=$(curl -sSL -m 120 -o "$TARBALL" -w "%{http_code}" "$URL" 2>/dev/null)
fi

if [ "$CODE" != "200" ] || [ ! -s "$TARBALL" ]; then
  log "下载源码包失败（HTTP $CODE）"
  rm -f "$TARBALL"
  exit 1
fi

if ! tar -xzf "$TARBALL" -C "$STAGING" 2>>"$LOG"; then
  log "解压失败"
  rm -f "$TARBALL"
  exit 1
fi
rm -f "$TARBALL"

SRC=$(find "$STAGING" -mindepth 1 -maxdepth 1 -type d | head -1)
if [ ! -d "$SRC" ]; then
  log "源码包解压后目录结构异常"
  exit 1
fi

# 同步文件：清掉旧代码，但保留 .env（密码和密钥在这里）和 data
if [ -d "$APP_DIR" ]; then
  for item in "$APP_DIR"/* "$APP_DIR"/.[!.]*; do
    [ -e "$item" ] || continue
    case "$(basename "$item")" in
      .env|data) continue ;;
    esac
    rm -rf "$item"
  done
else
  mkdir -p "$APP_DIR"
fi

cp -a "$SRC"/. "$APP_DIR"/ 2>>"$LOG" || { log "复制文件失败"; exit 1; }
chmod +x "$APP_DIR"/*.sh 2>/dev/null

cd "$APP_DIR" || { log "进不去 $APP_DIR"; exit 1; }

# 前端用仓库里预构建好的 dist（本机 musl + SSL 问题，npm 装不上依赖）
COMPOSE="-f docker-compose.yml -f docker-compose.prebuilt.yml"

log "构建镜像..."
if ! docker compose $COMPOSE build >>"$LOG" 2>&1; then
  log "构建失败，保留旧容器继续运行"
  exit 1
fi

log "重启容器..."
if ! docker compose $COMPOSE up -d --remove-orphans >>"$LOG" 2>&1; then
  log "容器启动失败"
  exit 1
fi

sleep 8
STATUS=$(docker compose $COMPOSE ps 2>/dev/null)
echo "$STATUS" | grep -qi "unhealthy" && log "警告：容器健康检查未通过"

docker image prune -f >>"$LOG" 2>&1

echo "$REMOTE" > "$STATE"
log "===== 部署完成，版本 ${REMOTE} ====="

rm -rf "$STAGING"
tail -n 400 "$LOG" > "$LOG.tmp" && mv "$LOG.tmp" "$LOG"
