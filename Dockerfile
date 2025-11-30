# Dockerfile untuk LaporIn Backend
# Railway akan menggunakan Dockerfile ini untuk build backend
FROM node:20-alpine

# Install dependencies untuk canvas dan native modules
RUN apk add --no-cache \
    python3 \
    make \
    g++ \
    cairo-dev \
    jpeg-dev \
    pango-dev \
    giflib-dev \
    pixman-dev

# Set working directory
WORKDIR /app

# Copy package files dari backend
COPY backend/package*.json ./

# Copy Prisma schema (dibutuhkan untuk postinstall script)
COPY backend/prisma ./prisma/

# Install dependencies (postinstall akan generate Prisma client)
RUN npm ci --omit=dev

# Generate Prisma Client (pastikan ter-generate dengan benar)
RUN npx prisma generate

# Copy model files first (to ensure they're included)
RUN mkdir -p public/models
COPY backend/public/models/ ./public/models/

# Copy seluruh kode backend
COPY backend .

# Ensure models directory exists and verify model files are copied
RUN mkdir -p public/models && \
    if [ -d "public/models" ] && [ "$(ls -A public/models 2>/dev/null)" ]; then \
        echo "✅ Model files found:" && ls -lh public/models/; \
    else \
        echo "⚠️  Model files not found, will need to download manually"; \
    fi

# Create uploads directory
RUN mkdir -p uploads/faces

# Expose port (Railway akan auto-assign PORT via env)
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://localhost:' + (process.env.PORT || 3001) + '/api/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Start server backend
# Railway akan override dengan start command: node server.js
CMD ["node", "server.js"]

