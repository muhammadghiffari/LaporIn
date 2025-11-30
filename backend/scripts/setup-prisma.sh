#!/bin/bash

# Script untuk setup Prisma di server
# Usage: ./setup-prisma.sh

echo "🔧 Setting up Prisma Client..."

# Check if we're in the right directory
if [ ! -f "package.json" ]; then
    echo "❌ Error: package.json not found. Please run this script from backend directory."
    exit 1
fi

# Generate Prisma Client
echo "📦 Generating Prisma Client..."
npx prisma generate

if [ $? -eq 0 ]; then
    echo "✅ Prisma Client generated successfully!"
else
    echo "❌ Failed to generate Prisma Client"
    exit 1
fi

# Optional: Run migrations if needed
read -p "Do you want to run database migrations? (y/n) " -n 1 -r
echo
if [[ $REPLY =~ ^[Yy]$ ]]; then
    echo "🔄 Running database migrations..."
    npx prisma migrate deploy
    if [ $? -eq 0 ]; then
        echo "✅ Migrations completed successfully!"
    else
        echo "⚠️  Migration failed, but Prisma Client is ready"
    fi
fi

echo "✅ Setup complete!"

