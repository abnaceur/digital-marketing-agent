FROM mwader/static-ffmpeg:7.1.1 AS ffmpeg

FROM node:20-bookworm-slim AS base
ARG CODEX_CLI_VERSION=0.147.0
RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
RUN npm install --global "@openai/codex@${CODEX_CLI_VERSION}" && codex --version
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    fonts-dejavu-core \
    fonts-noto-core \
    fontconfig \
  && fc-cache -f \
  && rm -rf /var/lib/apt/lists/*
COPY --from=ffmpeg /ffmpeg /usr/local/bin/ffmpeg
COPY --from=ffmpeg /ffprobe /usr/local/bin/ffprobe
RUN ffmpeg -version | grep -q "ffmpeg version 7.1.1"
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY prisma ./prisma
COPY apps/admin/package.json ./apps/admin/package.json
COPY apps/api/package.json ./apps/api/package.json
COPY apps/orchestrator/package.json ./apps/orchestrator/package.json
COPY apps/worker/package.json ./apps/worker/package.json
COPY packages/ai/package.json ./packages/ai/package.json
COPY packages/analytics/package.json ./packages/analytics/package.json
COPY packages/database/package.json ./packages/database/package.json
COPY packages/media/package.json ./packages/media/package.json
COPY packages/postiz-client/package.json ./packages/postiz-client/package.json
COPY packages/research/package.json ./packages/research/package.json
COPY packages/shared/package.json ./packages/shared/package.json
COPY packages/strategy/package.json ./packages/strategy/package.json
RUN pnpm install --frozen-lockfile

COPY tsconfig.base.json ./
COPY apps ./apps
COPY packages ./packages
COPY scripts ./scripts
COPY context ./context
COPY brand ./brand
COPY skills ./skills
COPY campaigns ./campaigns
COPY config ./config
ARG VITE_API_URL=http://localhost:4100
ARG VITE_POSTIZ_ADMIN_URL=http://localhost:4007
ENV VITE_API_URL=${VITE_API_URL}
ENV VITE_POSTIZ_ADMIN_URL=${VITE_POSTIZ_ADMIN_URL}
RUN pnpm db:generate && pnpm build

FROM base AS api
CMD ["node", "apps/api/dist/index.js"]

FROM base AS worker
CMD ["node", "apps/worker/dist/index.js"]

FROM base AS orchestrator
CMD ["node", "apps/orchestrator/dist/worker.js"]

FROM base AS admin
CMD ["pnpm", "--filter", "@1122/admin", "start"]
