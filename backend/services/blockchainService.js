/**
 * Opsional: menitipkan hash catatan (lihat ledgerService) ke jaringan UJI.
 * Tanpa BLOCKCHAIN_RPC_URL, PRIVATE_KEY, dan CONTRACT_ADDRESS, modul ini diam.
 */
const { ethers } = require('ethers');

const JARINGAN_UJI = new Map([[80002n, 'Polygon Amoy'], [31337n, 'Hardhat lokal']]);
const ABI = [
  'function logReportEvent(uint256 reportId, string status, string metaHash)',
  'event ReportEventCreated(uint256 indexed reportId, string status, address actor, uint256 timestamp, string metaHash)',
];

let kontrak;

function canUseBlockchain() {
  return Boolean(process.env.BLOCKCHAIN_RPC_URL && process.env.PRIVATE_KEY && process.env.CONTRACT_ADDRESS);
}

function pastikanJaringanUji(chainId) {
  if (!JARINGAN_UJI.has(BigInt(chainId))) {
    throw new Error(`Jaringan ${chainId} ditolak. LaporIn hanya memakai jaringan uji: ${[...JARINGAN_UJI.values()].join(', ')}`);
  }
}

async function ambilKontrak() {
  if (kontrak) return kontrak;
  const provider = new ethers.JsonRpcProvider(process.env.BLOCKCHAIN_RPC_URL);
  pastikanJaringanUji((await provider.getNetwork()).chainId);
  kontrak = new ethers.Contract(process.env.CONTRACT_ADDRESS, ABI, new ethers.Wallet(process.env.PRIVATE_KEY, provider));
  return kontrak;
}

async function logReportToBlockchain(reportId, status, metaHash) {
  const tx = await (await ambilKontrak()).logReportEvent(reportId, status, metaHash);
  const receipt = await tx.wait(1, 60_000);
  return receipt?.status === 1 ? tx.hash : null;
}

const ubahEvent = (e) => ({
  reportId: Number(e.args.reportId), status: e.args.status, actor: e.args.actor, metaHash: e.args.metaHash,
  timestamp: Number(e.args.timestamp), date: new Date(Number(e.args.timestamp) * 1000).toISOString(),
  txHash: e.transactionHash, blockNumber: e.blockNumber,
});

async function getReportBlockchainLogs(reportId) {
  if (!canUseBlockchain()) return [];
  const k = await ambilKontrak();
  return (await k.queryFilter(k.filters.ReportEventCreated(reportId))).map(ubahEvent);
}

async function getAllBlockchainLogs(limit = 100) {
  if (!canUseBlockchain()) return [];
  const k = await ambilKontrak();
  return (await k.queryFilter(k.filters.ReportEventCreated())).map(ubahEvent).reverse().slice(0, limit);
}

module.exports = { canUseBlockchain, pastikanJaringanUji, logReportToBlockchain, getReportBlockchainLogs, getAllBlockchainLogs };
