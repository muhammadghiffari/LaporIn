const { pastikanJaringanUji, canUseBlockchain, getReportBlockchainLogs } = require('../services/blockchainService');

test.each([80002, 31337])('jaringan uji %s diterima', (id) => expect(() => pastikanJaringanUji(id)).not.toThrow());
test.each([1, 137])('jaringan utama %s ditolak', (id) => expect(() => pastikanJaringanUji(id)).toThrow('hanya memakai jaringan uji'));
test('tanpa dompet: tidak dipakai dan tidak menghubungi jaringan', async () => {
  expect(canUseBlockchain()).toBe(false);
  expect(await getReportBlockchainLogs(1)).toEqual([]);
});
