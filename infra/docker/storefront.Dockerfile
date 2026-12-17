FROM node:24-bookworm-slim AS base
RUN npm install --global pnpm@11.25.0
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY backend/api/package.json backend/api/package.json
COPY frontend/admin/package.json frontend/admin/package.json
COPY frontend/storefront/package.json frontend/storefront/package.json
COPY packages/api-client/package.json packages/api-client/package.json
RUN pnpm install --frozen-lockfile --filter @halora/storefront...
COPY frontend/storefront frontend/storefront
COPY packages/api-client packages/api-client
RUN pnpm --filter @halora/api-client build

FROM base AS development
CMD ["pnpm", "--filter", "@halora/storefront", "dev", "--host", "0.0.0.0"]

FROM base AS build
RUN pnpm --filter @halora/storefront build

FROM nginx:stable-alpine AS runtime
COPY infra/docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/frontend/storefront/dist /usr/share/nginx/html
EXPOSE 8080
