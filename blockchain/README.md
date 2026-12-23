# Kontrak uji (opsional)

LaporIn tidak butuh blockchain atau dompet. Catatan anti-ubah berjalan di database lokal
(`backend/services/ledgerService.js`). Folder ini hanya untuk menitipkan **hash** catatan itu ke jaringan uji,
supaya ada salinan di luar server. Isi laporan dan nama orang tidak pernah dikirim.

## Coba di komputer sendiri

```bash
npm ci
npm run node           # terminal 1: jaringan lokal, menampilkan akun uji
npm run deploy:local   # terminal 2: mencetak CONTRACT_ADDRESS
```

Isi `BLOCKCHAIN_RPC_URL=http://127.0.0.1:8545`, `PRIVATE_KEY` (salah satu akun uji), dan `CONTRACT_ADDRESS` di `backend/.env`.

## Polygon Amoy

Isi `.env` dari `.env.example` dengan dompet khusus uji, ambil koin uji dari https://faucet.polygon.technology/,
lalu `npm run deploy`. Backend hanya menerima jaringan 80002 (Amoy) dan 31337 (lokal); jaringan utama ditolak.
