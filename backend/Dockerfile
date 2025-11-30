# Dockerfile untuk LaporIn Backend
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

# Copy package files
COPY package*.json ./

# Copy Prisma schema (dibutuhkan untuk postinstall script dari @prisma/client)
COPY prisma ./prisma/

# Install dependencies (postinstall dari @prisma/client akan generate Prisma client)
# Gunakan --ignore-scripts untuk skip postinstall, lalu generate manual
RUN npm ci --omit=dev --ignore-scripts && npx prisma generate

# Copy application files
COPY . .

# Create uploads directory
RUN mkdir -p uploads/faces

# Expose port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=3s --start-period=40s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3001/health', (r) => {process.exit(r.statusCode === 200 ? 0 : 1)})"

# Start server
CMD ["node", "server.js"]

