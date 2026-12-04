# syntax=docker/dockerfile:1
FROM node:24-slim AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable

FROM base AS build
WORKDIR /app

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/engine/package.json packages/engine/
COPY packages/api/package.json packages/api/
COPY packages/ui/package.json packages/ui/
COPY packages/demo/package.json packages/demo/

RUN pnpm install --frozen-lockfile

COPY packages/engine packages/engine
COPY packages/api packages/api
COPY packages/ui packages/ui
COPY workflows workflows

RUN pnpm --filter @durable/engine build \
 && pnpm --filter @durable/api build \
 && pnpm --filter @durable/ui build

FROM base AS api
WORKDIR /app
ENV NODE_ENV=production

COPY --from=build /app/package.json /app/pnpm-workspace.yaml /app/pnpm-lock.yaml ./
COPY --from=build /app/packages/engine/package.json packages/engine/
COPY --from=build /app/packages/api/package.json packages/api/
RUN pnpm install --prod --frozen-lockfile

COPY --from=build /app/packages/engine/dist packages/engine/dist
COPY --from=build /app/packages/engine/migrations packages/engine/migrations
COPY --from=build /app/packages/api/dist packages/api/dist
COPY --from=build /app/workflows workflows

EXPOSE 3000
USER node
CMD ["node", "packages/api/dist/server.js"]

FROM nginx:1.27-alpine AS ui
COPY --from=build /app/packages/ui/dist /usr/share/nginx/html
COPY deploy/nginx.docker.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
