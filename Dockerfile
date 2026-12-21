ARG NODE_IMAGE=node:24-bookworm-slim
ARG NGINX_IMAGE=nginx:stable-alpine

FROM ${NODE_IMAGE} AS node-base
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app

FROM node-base AS dependencies
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY packages/shared/package.json packages/shared/
RUN npm ci --no-audit --no-fund

FROM dependencies AS api-build
COPY apps/api apps/api
COPY packages/shared packages/shared
RUN npm run db:generate && npm run build -w @newsroom/api

FROM dependencies AS web-build
COPY apps/web apps/web
COPY packages/shared packages/shared
RUN npm run build -w @newsroom/web

FROM node-base AS api
ENV NODE_ENV=production
COPY --from=api-build /app/node_modules ./node_modules
COPY --from=api-build /app/apps/api/package.json apps/api/
COPY --from=api-build /app/apps/api/dist apps/api/dist
COPY --from=api-build /app/apps/api/prisma apps/api/prisma
COPY apps/web/public/demo-tehran.jpg apps/web/public/demo-tehran.jpg
WORKDIR /app/apps/api
USER node
EXPOSE 3417
CMD ["sh", "-c", "node ../../node_modules/prisma/build/index.js migrate deploy && exec node dist/apps/api/src/main.js"]

FROM ${NGINX_IMAGE} AS web
COPY deploy/newsroom.nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /app/apps/web/dist /usr/share/nginx/html
EXPOSE 80
