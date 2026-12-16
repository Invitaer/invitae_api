# Production image: compile once at build time, run plain Node at runtime.
# (`nest start --watch` compiles in memory and runs out of heap on small instances.)
FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@11.2.2 --activate
WORKDIR /app
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile --ignore-scripts
COPY . .
RUN pnpm run build && pnpm prune --prod --ignore-scripts

FROM node:22-alpine
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
EXPOSE 3000
# tsc emits under dist/src because drizzle.config.ts and scripts/ sit at the root.
CMD ["node", "dist/src/main"]
