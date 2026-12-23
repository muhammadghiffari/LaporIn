# 🚂 Railway Server Setup Guide

## Prerequisites

Pastikan Prisma Client sudah di-generate sebelum menjalankan script-script.

## Quick Setup

### 1. Setup Prisma Client

```bash
# Via npm script
npm run setup-prisma

# Atau langsung
npx prisma generate
```

### 2. Run Database Migrations (jika perlu)

```bash
npx prisma migrate deploy
```

## Common Issues

### Issue: Prisma Client Not Initialized

**Error:**
```
Error: @prisma/client did not initialize yet. Please run "prisma generate"
```

**Solution:**
```bash
npm run setup-prisma
```

### Issue: Script Tidak Bisa Dijalankan

**Solution:**
1. Pastikan berada di directory `/app` (Railway default)
2. Pastikan Prisma Client sudah di-generate:
   ```bash
   npm run setup-prisma
   ```
3. Coba jalankan script lagi

## Available Scripts

### Utility Scripts
```bash
# Delete report
npm run delete-report <reportId>

# Setup Prisma
npm run setup-prisma

# Clear location and reports
npm run clear-location-reports

# Seed data
npm run seed:real
```

### Setup Scripts
```bash
# Full setup (Prisma + dependencies)
npm run setup
```

## Railway-Specific Notes

1. **Working Directory**: Railway biasanya menggunakan `/app` sebagai working directory
2. **Prisma Client**: Harus di-generate setelah `npm install`
3. **Database**: Pastikan `DATABASE_URL` sudah di-set di Railway environment variables
4. **Build Process**: Railway akan otomatis run `npm install`, tapi tidak selalu run `prisma generate`

## Recommended Build Command (Railway)

Tambahkan di Railway build settings:
```bash
npm install && npm run setup-prisma
```

Atau di `package.json`:
```json
{
  "scripts": {
    "postinstall": "prisma generate"
  }
}
```

## Troubleshooting

### Prisma Client Not Found
```bash
# Check if Prisma is installed
npm list @prisma/client

# If not, install it
npm install @prisma/client

# Generate client
npm run setup-prisma
```

### Database Connection Issues
```bash
# Check DATABASE_URL
echo $DATABASE_URL

# Test connection
npx prisma db pull
```

### Permission Issues
```bash
# Make scripts executable
chmod +x scripts/*.sh
```

## Quick Commands Reference

```bash
# Setup everything
npm run setup

# Delete report ID 57
npm run delete-report 57

# Check Prisma status
npx prisma --version
npx prisma generate --help
```

