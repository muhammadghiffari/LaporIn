# Railway Build Fix - Prisma Client Generation

## Masalah
Build di Railway gagal dengan error:
```
Error: Could not find Prisma Schema that is required for this command.
```

## Solusi yang Sudah Diterapkan

### 1. Dockerfile Update
- Copy Prisma schema **SEBELUM** npm install
- Install dependencies dengan `npm ci --omit=dev`
- Generate Prisma client dengan `npx prisma generate`

### 2. Database Prisma Client Fallback
- Fallback ke default `@prisma/client` jika generated folder tidak tersedia
- Error handling yang lebih baik

### 3. Package.json Scripts
- `postinstall`: Otomatis generate Prisma client setelah npm install
- `setup-prisma`: Script manual untuk generate Prisma client

## Jika Build Masih Error

### Clear Railway Build Cache
1. Buka Railway Dashboard
2. Pilih service backend
3. Settings → Clear Build Cache
4. Redeploy

### Atau Force Rebuild
```bash
# Di Railway CLI atau Dashboard
railway up --detach
```

### Manual Fix di Production (SSH)
Jika build berhasil tapi Prisma client belum ter-generate:

```bash
# SSH ke Railway
railway ssh

# Generate Prisma client
cd /app
npx prisma generate

# Verify
ls -la generated/prisma/
```

## Verifikasi

Setelah deploy, verifikasi Prisma client:

```bash
# SSH ke Railway
railway ssh

# Test script
npm run delete-report 57

# Atau test langsung
node -e "const prisma = require('./database/prisma'); console.log('Prisma client loaded:', !!prisma);"
```

## Current Dockerfile Structure

```dockerfile
# Copy package files
COPY package*.json ./

# Copy Prisma schema (dibutuhkan untuk postinstall script)
COPY prisma ./prisma/

# Install dependencies (postinstall akan generate Prisma client)
RUN npm ci --omit=dev

# Generate Prisma Client (pastikan ter-generate dengan benar)
RUN npx prisma generate

# Copy application files
COPY . .
```

## Notes

- Dockerfile menggunakan `npm ci --omit=dev` (bukan `--only=production`)
- Prisma schema di-copy sebelum npm install
- Prisma client di-generate setelah npm install
- Fallback mechanism di `database/prisma.js` untuk handle edge cases

