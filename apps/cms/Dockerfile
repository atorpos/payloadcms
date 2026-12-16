# syntax=docker/dockerfile:1.7
#
# Production image for the Payload CMS app. Payload and every other dependency come from npm, at
# the exact versions in pnpm-lock.yaml.
#
#   docker build -t payload-cms .
# (docker-compose.yml in this folder already does that.)
#
# Stages:
#   builder - install the dependencies and run `payload build` (next build). The deploy/import-*.sh
#             tools also run scripts in this stage, since it has the Payload CLI.
#   runner  - minimal runtime with only the Next.js standalone output

ARG NODE_IMAGE=node:24-slim
ARG PNPM_VERSION=11.9.0

FROM ${NODE_IMAGE} AS base
ARG PNPM_VERSION
RUN npm install -g pnpm@${PNPM_VERSION}
ENV CI=true \
    DO_NOT_TRACK=1 \
    NEXT_TELEMETRY_DISABLED=1

# -----------------------------------------------------------------------------
FROM base AS builder
WORKDIR /app

# The dependencies first, so a change to the app's code reuses the installed ones from the cache
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store \
    pnpm install --frozen-lockfile --store-dir /pnpm/store

COPY . .
RUN pnpm run build

# -----------------------------------------------------------------------------
FROM ${NODE_IMAGE} AS runner
WORKDIR /app

ENV HOSTNAME=0.0.0.0 \
    MEDIA_DIR=/app/media \
    NEXT_TELEMETRY_DISABLED=1 \
    NODE_ENV=production \
    PORT=3006

# The base image ships an unprivileged `node` user (uid 1000)
RUN mkdir -p .next media && chown node:node .next media

COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static

USER node
EXPOSE 3006

HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT || 3000}/api/health`).then((res) => process.exit(res.ok ? 0 : 1), () => process.exit(1))"]

CMD ["node", "server.js"]
