# Analisis Fraud Detection untuk Duplikat Laporan

## Masalah yang Terjadi

Laporan duplikat tidak terdeteksi oleh sistem fraud detection, sehingga laporan yang sama bisa dibuat 2 kali.

## Root Cause Analysis

### 1. **Fraud Detection Tidak Dipanggil di Chat Route**

**Masalah:**
- Di `backend/routes/reports.routes.js` (POST `/api/reports`), fraud detection **DIPANGGIL** sebelum membuat laporan
- Di `backend/routes/chat.routes.js` (fungsi `buatLaporanDenganAI`), fraud detection **TIDAK DIPANGGIL**

**Dampak:**
- Ketika laporan dibuat via chatbot, fraud detection tidak dijalankan
- Laporan duplikat bisa dibuat tanpa pengecekan

### 2. **Threshold yang Terlalu Tinggi**

**Masalah:**
- Threshold untuk mendeteksi duplikat adalah **0.75 (75%)**
- Jika laporan dibuat dalam waktu yang sangat singkat (beberapa detik), similarity score mungkin tidak mencapai 0.75

**Contoh:**
- Laporan dibuat pada 10:00:00
- Laporan duplikat dibuat pada 10:00:05 (5 detik kemudian)
- Time similarity: 0.9 (sangat tinggi)
- Text similarity: 0.8 (sangat mirip)
- Location similarity: 1.0 (lokasi sama)
- **Combined score: (0.8 * 0.5) + (1.0 * 0.3) + (0.9 * 0.2) = 0.4 + 0.3 + 0.18 = 0.88**

**Tapi jika:**
- Text similarity hanya 0.6 (sedikit berbeda)
- Combined score: (0.6 * 0.5) + (1.0 * 0.3) + (0.9 * 0.2) = 0.3 + 0.3 + 0.18 = 0.78 ✅ (masih di atas threshold)

**Namun jika text similarity lebih rendah:**
- Text similarity: 0.5
- Combined score: (0.5 * 0.5) + (1.0 * 0.3) + (0.9 * 0.2) = 0.25 + 0.3 + 0.18 = 0.73 ❌ (di bawah threshold)

### 3. **Tidak Ada Penolakan Otomatis**

**Masalah:**
- Meskipun fraud detection dijalankan, hasilnya hanya di-log
- Laporan tetap dibuat meskipun terdeteksi sebagai duplikat
- Tidak ada mekanisme untuk menolak laporan yang terdeteksi sebagai fraud

## Solusi yang Sudah Diterapkan

### 1. **Menambahkan Fraud Detection di Chat Route**

**File:** `backend/routes/chat.routes.js`

**Perubahan:**
- Menambahkan `runFraudDetection` sebelum membuat laporan
- Jika duplikat terdeteksi dengan confidence > 0.7, laporan **DITOLAK**
- Jika fraud score > 0.8, laporan **DITOLAK**

```javascript
// Run Fraud Detection SEBELUM membuat laporan
const { runFraudDetection } = require('../services/fraudDetectionService');
let fraudResult = await runFraudDetection({...}, idUser);

// Jika duplikat terdeteksi, TOLAK
if (fraudResult.checks.duplicate.isDuplicate && fraudResult.checks.duplicate.confidence > 0.7) {
  throw new Error('Laporan duplikat terdeteksi!');
}

// Jika fraud score tinggi, TOLAK
if (fraudResult.isFraud && fraudResult.fraudScore > 0.8) {
  throw new Error('Laporan ditolak oleh sistem fraud detection.');
}
```

### 2. **Meningkatkan Sensitivitas Deteksi**

**Rekomendasi:**
- Threshold untuk duplikat: **0.7 (70%)** (sudah diterapkan)
- Jika time similarity sangat tinggi (< 1 menit), kurangi threshold menjadi **0.6 (60%)**

### 3. **Menambahkan Logging**

**Perubahan:**
- Fraud detection results di-log ke `fraudDetectionLog` table
- Memudahkan analisis dan debugging

## Cara Menggunakan

### Menghapus Laporan Duplikat

**Via Script:**
```bash
cd backend
npm run delete-report 57
```

**Via SSH (jika sudah setup):**
```bash
./backend/scripts/ssh-helper.sh delete-report 57
```

**Via Node.js langsung:**
```bash
node backend/scripts/delete-report.js 57
```

### Mengecek Fraud Detection Logs

```sql
SELECT * FROM fraud_detection_logs 
WHERE report_id IN (57, 58) 
ORDER BY created_at DESC;
```

## Testing

### Test Case 1: Duplikat dengan Waktu Berdekatan
1. Buat laporan pertama
2. Buat laporan kedua dengan judul/deskripsi/lokasi yang sama dalam 1 menit
3. **Expected:** Laporan kedua ditolak dengan error "Laporan duplikat terdeteksi"

### Test Case 2: Duplikat dengan Waktu Jauh
1. Buat laporan pertama
2. Buat laporan kedua dengan judul/deskripsi/lokasi yang sama setelah 2 jam
3. **Expected:** Laporan kedua mungkin diterima (time similarity rendah)

### Test Case 3: Laporan Berbeda
1. Buat laporan pertama
2. Buat laporan kedua dengan judul/deskripsi/lokasi yang berbeda
3. **Expected:** Laporan kedua diterima

## Monitoring

### Logs yang Perlu Dimonitor:
1. `[Fraud Detection] Running fraud detection for user X`
2. `[Fraud Detection] Result: FRAUD DETECTED / CLEAN`
3. Error messages untuk laporan yang ditolak

### Metrics:
- Jumlah laporan yang ditolak karena duplikat
- Confidence score rata-rata untuk duplikat
- False positive rate (laporan valid yang ditolak)

## Catatan Penting

1. **Fraud detection adalah non-blocking** - jika terjadi error, laporan tetap dibuat (untuk mencegah blocking)
2. **Threshold bisa disesuaikan** berdasarkan kebutuhan dan false positive rate
3. **Time window** untuk duplikat detection adalah 24 jam (bisa disesuaikan)
4. **Location similarity** menggunakan radius 50m untuk "sama lokasi"

## Perbaikan Selanjutnya

1. ✅ Menambahkan fraud detection di chat route
2. ✅ Menambahkan penolakan otomatis untuk duplikat
3. ⏳ Menambahkan UI untuk menampilkan fraud detection results
4. ⏳ Menambahkan notifikasi untuk admin jika fraud terdeteksi
5. ⏳ Menambahkan analytics dashboard untuk fraud detection

