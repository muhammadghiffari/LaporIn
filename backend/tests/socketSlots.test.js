const { once } = require('node:events');
const { server, io } = require('../server');
const { prisma, buatUser } = require('./helpers/factory');

beforeAll(async () => {
  // Server uji tidak menjalankan jadwal pembersihan produksi.
  server.removeAllListeners('listening');
  const siap = once(server, 'listening');
  server.listen(0, '127.0.0.1');
  await siap;
});

afterAll(async () => {
  await new Promise((resolve) => io.close(resolve));
  await prisma.$disconnect();
});

async function sambung(akun) {
  const alamat = `http://127.0.0.1:${server.address().port}/socket.io/?EIO=4&transport=polling`;
  const handshake = await (await fetch(alamat)).text();
  const { sid } = JSON.parse(handshake.slice(1));
  const sesi = `${alamat}&sid=${sid}`;
  const token = akun.auth.split(' ')[1];
  await fetch(sesi, { method: 'POST', body: `40${JSON.stringify({ token })}` });
  const paket = (await (await fetch(sesi)).text()).split(String.fromCharCode(30))[0];
  return { paket, sesi };
}

test('enam sambungan bersamaan berbagi lima slot dan putus mengembalikan slot', async () => {
  const akun = await buatUser();
  let pembaca = 0;
  let lanjut;
  const semuaMembaca = new Promise((resolve) => { lanjut = resolve; });
  // Pada penulis lama, enam pembaca dapat melihat daftar yang sama sebelum ada yang diterima.
  const daftar = jest.spyOn(io, 'fetchSockets').mockImplementation(async () => {
    pembaca += 1;
    if (pembaca === 6) lanjut();
    await semuaMembaca;
    return [];
  });
  let hasil;
  try {
    hasil = await Promise.all(Array.from({ length: 6 }, () => sambung(akun)));
  } finally {
    daftar.mockRestore();
  }

  const diterima = hasil.filter(({ paket }) => paket.startsWith('40'));
  expect(diterima).toHaveLength(5);
  expect(hasil.filter(({ paket }) => paket.startsWith('44'))).toHaveLength(1);
  const { sid } = JSON.parse(diterima[0].paket.slice(2));
  const soket = io.sockets.sockets.get(sid);
  const putus = once(soket, 'disconnect');
  soket.disconnect(true);
  await putus;
  expect((await sambung(akun)).paket).toMatch(/^40/);
  expect((await sambung(akun)).paket).toMatch(/^44/);
});

test('penutupan transport membebaskan tepat satu slot walaupun soket juga terputus', async () => {
  const akun = await buatUser();
  const hasil = await Promise.all(Array.from({ length: 5 }, () => sambung(akun)));
  expect(hasil.every(({ paket }) => paket.startsWith('40'))).toBe(true);

  await fetch(hasil[0].sesi, { method: 'POST', body: '1' }); // Paket close Engine.IO.
  expect((await sambung(akun)).paket).toMatch(/^40/);
  expect((await sambung(akun)).paket).toMatch(/^44/);
});
