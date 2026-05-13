# ---- Base image ----
FROM hmctsprod.azurecr.io/base/node:20-alpine AS base

USER root
RUN corepack enable
USER hmcts

# ---- Dependencies image ----
FROM base AS dependencies

WORKDIR /app
USER root
RUN chown -R hmcts:hmcts /app
USER hmcts

COPY --chown=hmcts:hmcts package.json yarn.lock .yarnrc.yml ./
COPY --chown=hmcts:hmcts .yarn ./.yarn

RUN yarn install --immutable

# ---- Build image ----
FROM dependencies AS build

WORKDIR /app

COPY --chown=hmcts:hmcts tsconfig.json vite.config.ts vitest.config.ts biome.json ./
COPY --chown=hmcts:hmcts src ./src
COPY --chown=hmcts:hmcts config ./config
COPY --chown=hmcts:hmcts prisma ./prisma

RUN npx prisma generate
RUN yarn build

# ---- Development image ----
FROM dependencies AS development

WORKDIR /app
USER root
RUN apk add --no-cache bash
USER hmcts

COPY --chown=hmcts:hmcts . .

ENV NODE_ENV=development

# ---- Runtime image ----
FROM base AS runtime

WORKDIR /app
USER root
RUN chown -R hmcts:hmcts /app
USER hmcts

COPY --chown=hmcts:hmcts package.json yarn.lock .yarnrc.yml ./
COPY --chown=hmcts:hmcts .yarn ./.yarn

ENV NODE_ENV=production
RUN yarn workspaces focus --production 2>/dev/null || yarn install --immutable

COPY --from=build /app/dist ./dist
COPY --from=build /app/src/main/views ./dist/main/views
COPY --from=build /app/config ./config
COPY --from=build /app/prisma ./prisma
COPY --chown=hmcts:hmcts charts ./charts

ENV NODE_ENV=production

EXPOSE 3209

CMD ["node", "dist/main/server.js"]
