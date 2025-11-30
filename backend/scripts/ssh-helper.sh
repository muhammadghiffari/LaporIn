#!/bin/bash

# SSH Helper Script untuk LaporIn Backend
# Script ini membantu eksekusi command di server via SSH

# Konfigurasi (sesuaikan dengan server Anda)
SSH_HOST="${SSH_HOST:-your-server.com}"
SSH_USER="${SSH_USER:-ubuntu}"
SSH_KEY="${SSH_KEY:-~/.ssh/id_rsa}"
REMOTE_DIR="${REMOTE_DIR:-/var/www/laporin/backend}"

# Colors untuk output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# Function untuk print dengan warna
print_info() {
    echo -e "${GREEN}[INFO]${NC} $1"
}

print_error() {
    echo -e "${RED}[ERROR]${NC} $1"
}

print_warning() {
    echo -e "${YELLOW}[WARNING]${NC} $1"
}

# Function untuk execute command via SSH
ssh_execute() {
    local command="$1"
    print_info "Executing: $command"
    ssh -i "$SSH_KEY" "$SSH_USER@$SSH_HOST" "cd $REMOTE_DIR && $command"
}

# Function untuk delete report via SSH
delete_report() {
    local report_id="$1"
    if [ -z "$report_id" ]; then
        print_error "Report ID tidak boleh kosong!"
        echo "Usage: ./ssh-helper.sh delete-report <reportId>"
        exit 1
    fi
    
    print_info "Menghapus laporan dengan ID: $report_id"
    ssh_execute "node scripts/delete-report.js $report_id"
}

# Function untuk run seeder
run_seeder() {
    print_info "Menjalankan seeder..."
    ssh_execute "npm run seed"
}

# Function untuk clear location and reports
clear_location_reports() {
    print_info "Membersihkan data lokasi dan laporan..."
    ssh_execute "npm run clear-location-reports"
}

# Function untuk check logs
check_logs() {
    local lines="${1:-50}"
    print_info "Menampilkan log terakhir ($lines lines)..."
    ssh_execute "tail -n $lines logs/app.log 2>/dev/null || pm2 logs --lines $lines"
}

# Function untuk restart service
restart_service() {
    print_info "Restarting service..."
    ssh_execute "pm2 restart laporin-backend || systemctl restart laporin-backend || npm run start:prod"
}

# Function untuk check service status
check_status() {
    print_info "Checking service status..."
    ssh_execute "pm2 status || systemctl status laporin-backend || ps aux | grep node"
}

# Function untuk show database stats
show_db_stats() {
    print_info "Menampilkan statistik database..."
    ssh_execute "node scripts/db-stats.js 2>/dev/null || echo 'Script db-stats.js tidak ditemukan'"
}

# Main menu
case "$1" in
    delete-report)
        delete_report "$2"
        ;;
    seeder)
        run_seeder
        ;;
    clear-reports)
        clear_location_reports
        ;;
    logs)
        check_logs "$2"
        ;;
    restart)
        restart_service
        ;;
    status)
        check_status
        ;;
    db-stats)
        show_db_stats
        ;;
    *)
        echo "LaporIn SSH Helper"
        echo ""
        echo "Usage: ./ssh-helper.sh <command> [options]"
        echo ""
        echo "Commands:"
        echo "  delete-report <id>    - Hapus laporan dengan ID tertentu"
        echo "  seeder                - Jalankan seeder"
        echo "  clear-reports          - Bersihkan data lokasi dan laporan"
        echo "  logs [lines]           - Tampilkan log (default: 50 lines)"
        echo "  restart                - Restart service"
        echo "  status                 - Check service status"
        echo "  db-stats               - Tampilkan statistik database"
        echo ""
        echo "Environment Variables:"
        echo "  SSH_HOST       - Server hostname/IP (default: your-server.com)"
        echo "  SSH_USER       - SSH username (default: ubuntu)"
        echo "  SSH_KEY        - Path to SSH key (default: ~/.ssh/id_rsa)"
        echo "  REMOTE_DIR     - Remote backend directory (default: /var/www/laporin/backend)"
        echo ""
        echo "Example:"
        echo "  SSH_HOST=example.com SSH_USER=admin ./ssh-helper.sh delete-report 57"
        echo "  ./ssh-helper.sh logs 100"
        exit 1
        ;;
esac

