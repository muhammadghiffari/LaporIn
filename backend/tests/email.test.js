/** Isi laporan dan nama ditulis orang, jadi tidak boleh menjadi HTML di email resmi. Tidak ada email yang terkirim. */
const terkirim = [];
jest.mock('nodemailer', () => ({ createTransport: () => ({ sendMail: async (surat) => { terkirim.push(surat); } }) }));
Object.assign(process.env, { EMAIL_HOST: 'localhost', EMAIL_USER: 'pengirim@example.com', EMAIL_PASS: 'x' });
const { prisma, buatUser } = require('./helpers/factory');
const email = require('../services/emailService');

const JAHAT = '<a href="https://contoh.invalid">Verifikasi & masuk</a>';
const RTRW = 'RT001/RW883';
const laporan = {
  id: 1, title: `${JAHAT}\r\nBcc: x`, description: `${JAHAT}\n$& {link_detail}`, location: `${JAHAT}\nbaris`, category: JAHAT, urgency: JAHAT,
  latitude: 1, longitude: JAHAT, createdAt: new Date(), user: { rtRw: RTRW },
};
let pelapor;
beforeAll(async () => {
  pelapor = { ...(await buatUser({ rtRw: RTRW })), name: `${JAHAT}\r\nBcc: x` };
  await buatUser({ role: 'ketua_rt', rtRw: RTRW, name: JAHAT });
  await buatUser({ role: 'admin', rtRw: null, name: JAHAT });
  await prisma.user.update({ where: { id: pelapor.id }, data: { name: JAHAT } });
});
afterAll(() => {
  for (const k of ['EMAIL_HOST', 'EMAIL_USER', 'EMAIL_PASS']) process.env[k] = '';
  return prisma.$disconnect();
});
beforeEach(() => { terkirim.length = 0; });

test.each([
  ['laporan baru', () => email.sendEmailLaporanBaru(laporan, pelapor)],
  ['laporan rahasia', () => email.sendEmailLaporanBaru({ ...laporan, isSensitive: true }, pelapor)],
  ['status berubah', () => email.sendEmailStatusUpdate(laporan, pelapor, 'pending', 'in_progress')],
  ['laporan selesai', () => email.sendEmailStatusUpdate(laporan, pelapor, 'pending', 'resolved')],
  ['di luar wilayah', () => email.sendEmailLocationMismatch(laporan, pelapor, 900)],
  ['pengumuman', () => email.broadcastEmailKeWarga(RTRW, `${JAHAT}\nBcc: x`, `Halo {nama_warga}\n${JAHAT}`)],
])('%s: HTML dari orang tampil sebagai teks, judul email satu baris', async (_, kirim) => {
  expect(await kirim()).toMatchObject({ success: true });
  expect(terkirim.length).toBeGreaterThan(0);
  for (const { subject, html, text } of terkirim) {
    expect(html).not.toContain('contoh.invalid">');
    expect(html).toContain('&lt;a href=&quot;https://contoh.invalid&quot;&gt;Verifikasi &amp; masuk&lt;/a&gt;');
    expect(subject).not.toMatch(/[\r\n]/);
    expect(text).not.toMatch(/^(Bcc: x|baris)/m); // satu isian tidak bisa meniru baris lain
    expect(text).not.toContain('{judul_laporan}');
  }
});

test('teks biasa memuat deskripsi apa adanya, juga tanda yang berarti khusus untuk replace', async () => {
  await email.sendEmailLaporanBaru({ ...laporan, title: 'Got', description: 'Air > 10 cm, biaya $& dan $1\nbaris dua' }, { ...pelapor, name: 'Uji' });
  expect(terkirim[0].text).toContain('Air > 10 cm, biaya $& dan $1\nbaris dua');
});
