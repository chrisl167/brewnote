#!/bin/sh
# BrewNote 一键部署（Cloudflare Tunnel 版）
# 在路由器上跑：sh deploy-tunnel.sh
# 会先自检，缺什么直接告诉你，不会闷头报错。

set -e

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$1"; }
bad() { printf '\033[1;31m!! %s\033[0m\n' "$1"; }
ok()  { printf '\033[1;32mok %s\033[0m\n' "$1"; }

say "1/5 检查 Docker"
if ! command -v docker >/dev/null 2>&1; then
  bad "没装 docker。先跑：opkg update && opkg install dockerd docker-compose"
  exit 1
fi
ok "docker $(docker -v | awk '{print $3}' | tr -d ,)"

if docker compose version >/dev/null 2>&1; then
  DC="docker compose"
elif command -v docker-compose >/dev/null 2>&1; then
  DC="docker-compose"
else
  bad "没有 compose 插件。装：opkg install docker-compose"
  exit 1
fi
ok "compose 可用：$DC"

say "2/5 检查 .env"
if [ ! -f .env ]; then
  bad "没有 .env。先 cp .env.example .env 然后填三项"
  exit 1
fi
for k in CF_TUNNEL_TOKEN APP_PASSWORD JWT_SECRET; do
  v=$(grep -E "^${k}=" .env | head -1 | cut -d= -f2-)
  if [ -z "$v" ]; then
    bad ".env 里 $k 是空的"
    exit 1
  fi
done
ok "三项必填都有值"

DP=$(grep -E '^DATA_PATH=' .env | head -1 | cut -d= -f2-)
[ -z "$DP" ] && DP=./data
mkdir -p "$DP"
ok "数据目录：$DP"

say "3/5 检查端口占用（不该有任何端口被这个项目占用）"
if netstat -ltn 2>/dev/null | grep -qE ':(80|443) '; then
  printf '  80/443 已被占用（可能是 LuCI 或你别的服务），本方案不需要它们，忽略。\n'
fi

say "4/5 构建并启动"
$DC up -d --build

say "5/5 等隧道连上"
i=0
while [ $i -lt 30 ]; do
  if $DC logs --tail=40 tunnel 2>&1 | grep -q "Registered tunnel connection"; then
    ok "隧道已建立"
    break
  fi
  i=$((i+1)); sleep 2
done
if [ $i -ge 30 ]; then
  bad "30 秒内没看到 Registered tunnel connection，把下面这段发我："
  $DC logs --tail=60 tunnel
  exit 1
fi

printf '\n容器状态：\n'
$DC ps
printf '\n现在打开 https://coffee.health172.top 试试。\n'
