/** Server yang meniru Groq dengan jawaban tetap, supaya test tidak butuh kunci atau internet. */
const http = require('http');

const DRAF = {
  title: 'Lampu Jalan Mati di Gang Melati Contoh',
  description: 'Lampu jalan di Gang Melati Contoh mati sejak kemarin dan jalan menjadi gelap pada malam hari.',
  location: 'Gang Melati Contoh', category: 'infrastruktur', urgency: 'medium',
};

function jawab(messages, balasanDraf, balasanChat) {
  const semua = messages.map((m) => m.content).join('\n');
  if (semua.includes('INTENTS yang tersedia')) {
    const laporan = /Pesan User:\*\* ".*lampu/i.test(semua);
    return JSON.stringify({ intent: laporan ? 'CREATE_REPORT' : 'GENERAL', confidence: 0.95, entities: {} });
  }
  if (semua.includes('struktur data laporan')) {
    if (balasanDraf) return JSON.stringify(balasanDraf);
    // Tanpa tempat di pesannya, model memakai cadangan yang disebut di perintahnya.
    const cadangan = /Jika tidak ada lokasi spesifik di pesan, gunakan '([^']*)'/.exec(semua)?.[1];
    return JSON.stringify(/melati/i.test(semua) ? DRAF : { ...DRAF, location: cadangan });
  }
  if (semua.includes('mendeteksi spam')) return JSON.stringify({ isSpam: false, confidence: 0.1, reason: '' });
  return balasanChat || 'Jawaban tetap dari model tiruan.';
}

async function startFakeGroq(port = 0) {
  const state = { mati: false, permintaan: 0, diterima: [] };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      state.permintaan += 1;
      state.diterima.push(body);
      if (state.mati) { res.writeHead(500).end('{}'); return; }
      const content = jawab(JSON.parse(body).messages, state.balasanDraf, state.balasanChat);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ id: 'tiruan', object: 'chat.completion', model: 'tiruan', choices: [{ index: 0, finish_reason: 'stop', message: { role: 'assistant', content } }] }));
    });
  });
  await new Promise((ok) => server.listen(port, '127.0.0.1', ok));
  return { state, url: `http://127.0.0.1:${server.address().port}`, stop: () => new Promise((ok) => server.close(ok)) };
}

module.exports = { startFakeGroq, DRAF };
