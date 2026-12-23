const hre = require('hardhat');

async function main() {
  const [pengirim] = await hre.ethers.getSigners();
  if (!pengirim) throw new Error('PRIVATE_KEY di blockchain/.env belum diisi (64 karakter hex, dompet khusus uji)');
  const kontrak = await hre.ethers.deployContract('WargaLapor');
  await kontrak.waitForDeployment();
  console.log(`CONTRACT_ADDRESS=${await kontrak.getAddress()}`);
}

main().catch((e) => { console.error('Gagal:', e.message); process.exitCode = 1; });
