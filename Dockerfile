# ============================================
# OneRing MCP Hub - Production Dockerfile
# ============================================
# Multi-stage build for optimized production image
# - Build stage: Compile TypeScript
# - Production stage: Minimal runtime image
# ============================================

# ============================================
# Build Stage
# ============================================
FROM node:22-alpine AS builder

# Install build dependencies
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    sqlite

# Set working directory
WORKDIR /build

# Copy package files
COPY package*.json ./

# Install all dependencies (including devDependencies for build)
RUN npm ci --include=dev

# Copy TypeScript configuration and source code
COPY tsconfig.json ./
COPY src ./src

# Build TypeScript
RUN npm run build

# Prune devDependencies for production
RUN npm prune --production

# ============================================
# Production Stage
# ============================================
FROM node:22-alpine

# Install runtime dependencies only
RUN apk add --no-cache \
    sqlite \
    dumb-init \
    && rm -rf /var/cache/apk/*

# Create non-root user and group
RUN addgroup -g 1001 -S onering && \
    adduser -u 1001 -S onering -G onering

# Set working directory
WORKDIR /app

# Copy package files
COPY package*.json ./

# Copy production node_modules from builder
COPY --from=builder /build/node_modules ./node_modules

# Copy compiled application from builder
COPY --from=builder /build/dist ./dist

# Create data directory with proper permissions
RUN mkdir -p /app/data && \
    chown -R onering:onering /app

# Switch to non-root user
USER onering

# Expose application port
EXPOSE 9000

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
    CMD node -e "require('http').get('http://localhost:9000/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})" || exit 1

# Use dumb-init to handle signals properly
ENTRYPOINT ["/usr/bin/dumb-init", "--"]

# Start the application
CMD ["node", "dist/server.js"]
