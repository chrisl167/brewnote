FROM node:22-bookworm-slim

WORKDIR /app

# 国内网络：npm 源与 better-sqlite3 预编译包都走 npmmirror
ENV npm_config_registry=https://registry.npmmirror.com \
    npm_config_better_sqlite3_binary_host=https://registry.npmmirror.com/-/binary/better-sqlite3

# better-sqlite3 官方预编译包在 glibc 环境下可直接用，无需编译工具链
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund

COPY src ./src

ENV NODE_ENV=production \
    PORT=8080 \
    DATA_DIR=/app/data

RUN mkdir -p /app/data/uploads
VOLUME ["/app/data"]
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s \
  CMD node -e "fetch('http://127.0.0.1:8080/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "src/server.js"]
