# syntax=docker/dockerfile:1

# Production image for the Keza-Menu API (server workspace only).
# The client is deployed separately on Vercel and isn't needed here.

FROM node:22-slim
WORKDIR /app

# Prisma's query engine needs openssl on the slim image.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*

# Copy monorepo manifests first so layer caching survives source-only changes.
COPY package.json package-lock.json ./
COPY server/package.json ./server/
COPY client/package.json ./client/

# Install only the server workspace. Client deps would add ~300 MB for nothing.
# Keep devDeps in the image — `prisma` (CLI) is a devDep and we call it on boot
# for `migrate deploy`. A 100 MB slimmer image isn't worth special-casing that.
RUN npm ci --workspace=server

# Bring in the server source and build.
# `npm run build --workspace=server` is `prisma generate && tsc`, which writes
# the generated client to server/src/generated/prisma and JS to server/dist.
#
# Prisma 7's config loader eagerly resolves env("DATABASE_URL"), even during
# `generate` which doesn't connect to the DB. Provide a throwaway value only
# for this RUN (no ENV, so it doesn't leak into the running container);
# Railway injects the real DATABASE_URL at runtime.
COPY server ./server
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" \
    npm run build --workspace=server

ENV NODE_ENV=production
ENV PORT=5000
EXPOSE 5000

WORKDIR /app/server

# Apply any pending migrations, then start. `migrate deploy` is safe to run on
# every boot — it's a no-op when nothing is pending.
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/server.js"]
