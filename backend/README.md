# Backend

Express, Prisma, PostgreSQL. Cara menjalankan ada di [README utama](../README.md); hak akses di [docs/AKSES.md](../docs/AKSES.md).

| Perintah | Fungsi |
| --- | --- |
| `npm run secrets` | membuat `.env` dengan kunci acak (berkas yang ada tidak disentuh) |
| `npm run db` | PostgreSQL lokal di port 5433, tanpa Docker, dan memasang skema |
| `npm run seed` | akun dan laporan fiktif, kata sandi acak tampil sekali |
| `npm run dev` | server di port 3001 |
| `npm test` | semua test, memakai database sementara sendiri |
| `node scripts/buat-admin.js` | admin pertama di database baru, tanpa akun contoh |

Memakai PostgreSQL sendiri: isi `DATABASE_URL`, lalu `npx prisma db push`.

Pemasangan di Vercel: [docs/DEPLOYMENT.md](../docs/DEPLOYMENT.md). `api/index.js` dan `vercel.json` di folder ini dipakai oleh Vercel.
