# AXIOMORA cloud image: one image, two Railway services.
#   api    -> node dist/http.js    (pre-deploy: node dist/migrate.js)
#   runner -> node dist/runner.js  (Railway Cron, exits when done)

# ---- build stage: compile TypeScript ----
FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build && npm prune --omit=dev

# ---- runtime stage: Ubuntu 24.04 + FFmpeg (CPU only) + the same Node 24 binary, non-root ----
FROM ubuntu:24.04
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg ca-certificates tini \
 && rm -rf /var/lib/apt/lists/* \
 && useradd --create-home --uid 10001 app
COPY --from=build /usr/local/bin/node /usr/local/bin/node
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build --chown=app:app /app/package.json ./
COPY --from=build --chown=app:app /app/node_modules ./node_modules
COPY --from=build --chown=app:app /app/dist ./dist
USER app
EXPOSE 3000
# tini forwards SIGTERM so the servers shut down cleanly on redeploys.
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/http.js"]
