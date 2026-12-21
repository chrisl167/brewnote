#!/usr/bin/env bash
# 在服务器上执行：一键拉取最新镜像并重启
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "缺少 .env，先 cp .env.example .env 并填写"
  exit 1
fi

docker compose pull
docker compose up -d --remove-orphans
docker image prune -f
docker compose ps
