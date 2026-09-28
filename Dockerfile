# ==============================================================================
# EDCLIPSE — PRODUCTION DOCKERFILE (OVH VPS-2 / Ubuntu 24.04 Target)
# Multi-stage build optimized for Next.js 15 Standalone output.
# Target specs: 4 vCores, 8 GB RAM, 75 GB NVMe SSD.
# ==============================================================================

# Stage 1: Dependency resolution and caching
FROM node:22-alpine AS deps
WORKDIR /app

# Install libc6-compat for Alpine Prisma support
RUN apk add --no-cache libc6-compat

# Copy package files
COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml* package-lock.json* ./
COPY prisma ./prisma/

# Install dependencies deterministically
RUN if [ -f pnpm-lock.yaml ]; then \
      corepack enable && pnpm install --frozen-lockfile --ignore-scripts; \
    elif [ -f package-lock.json ]; then \
      npm ci; \
    else \
      npm install; \
    fi

# Generate Prisma Client
RUN npx prisma generate

# Stage 2: Production Build
FROM node:22-alpine AS builder
WORKDIR /app
RUN mkdir -p /app/public

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Enable standalone output for minimal production image footprint
ENV NEXT_OUTPUT_STANDALONE=true
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

# Build Next.js application
RUN npm run build

# Stage 3: Minimal Production Runner
FROM node:22-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Sensible production memory limit for OVH VPS-2 (8 GB RAM total system)
ENV NODE_OPTIONS="--max-old-space-size=2048"

# Security: Run as non-privileged system user
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

# Copy public static assets and standalone server artifacts
COPY --from=builder /app/public ./public
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma

USER nextjs

EXPOSE 3000

# Health check using lightweight /api/health endpoint
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
