# Hasil: LaporIn

Cabang `final/safe-demo`, 24 Desember 2026. Di-push 25 Desember 2026 atas permintaan pemilik; belum ada pull request.

Laporan ini berisi keadaan **sebelum** masuk dengan wajah dibangun ulang. Yang dicoret sudah tidak berlaku; keadaan terbaru ada di [PROGRESS.md](PROGRESS.md).

## Yang jalan, dengan bukti

Semua perintah dijalankan dari clone baru di folder baru.

| Syarat | Hasil | Bukti |
| --- | --- | --- |
| R1 tidak ada kunci atau data pribadi asli di berkas sekarang | lulus | `npm run check:secrets`: bersih; kunci dan kata sandi palsu yang ditanam terdeteksi |
| R2 tidak hidup tanpa kunci | lulus | `npx jest secrets` |
| R3 masuk dengan wajah | ~~lulus, dihapus seluruhnya~~ dibangun ulang atas permintaan pemilik | ~~`npx jest access`: rutenya 404 dan tidak ada kolom wajah di database~~ `npx jest face` |
| R4 setiap peran hanya melihat bagiannya | lulus | `npx jest access endpoints wilayah`: 32 endpoint x 6 peran, dan isi angkanya |
| R5 satu perjalanan penuh di browser | lulus | `npm run e2e`: 3 lulus (chat sampai catatan cocok; model mati; ponsel 390 px dan papan ketik) |
| R6 jalan tanpa dompet blockchain | lulus | `npx jest ledger blockchain` |
| R7 README benar | lulus | langkahnya dijalankan dari clone baru: kunci, database, data contoh, server hidup |

Seluruh test backend: 146 lulus. Pemeriksaan tipe dan lint: 0 galat.

Peninjau yang tidak menulis kodenya menemukan 9 masalah penting. Semuanya dibuktikan dengan test yang gagal dulu, lalu diperbaiki.
Yang terberat: perubahan diam-diam pada laporan bisa tertutup oleh perubahan status berikutnya, dan statistik petugas memuat seluruh kota.

## "Done means" di PRD

- R1 sampai R7: **lulus**.
- CI hijau: **belum terbukti**. Berkasnya ada dan semua perintahnya lulus di komputer ini, tetapi GitHub baru menjalankannya setelah push.
- ~~`docs/HUMAN.md` memuat langkah ganti kata sandi dan riwayat git lama: **lulus**.~~ Syarat ini diganti pemilik.

## Yang tidak jalan atau belum diuji

- Aplikasi ponsel (`laporin_app/`) belum dikompilasi: Flutter tidak ada di komputer ini.
- Chat dengan model Groq asli belum dicoba: tidak ada kunci. Test memakai model tiruan.
- Peta Google belum dicoba: tidak ada kunci.
- Docker belum dicoba: Docker tidak menyala.

## Yang harus kamu lakukan

Langkah lengkap ada di [HUMAN.md](HUMAN.md). ~~**Yang mendesak: data pribadi dan sandi lama masih terbuka di `main` GitHub dan riwayatnya.**~~
Dicoret karena pemilik menyatakan kata sandinya palsu dan repo sudah private.

1. ~~Jadikan repo private, dan minta Abhi melakukan yang sama.~~
2. ~~Cabut sandi aplikasi email, dan ganti semua kata sandi akun lama.~~
3. ~~Beri tahu orang yang email atau fotonya pernah terbuka.~~
4. ~~Putuskan bersama Abhi soal riwayat git.~~ Sekarang pilihan, tidak mendesak.
5. Baca cabang ini, lalu push.
