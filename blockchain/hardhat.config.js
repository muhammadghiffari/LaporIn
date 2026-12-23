require('@nomicfoundation/hardhat-toolbox');
require('dotenv').config();

const kunci = (process.env.PRIVATE_KEY || '').trim().replace(/^0x/, '');

// Hanya jaringan uji. Backend juga menolak jaringan lain (backend/services/blockchainService.js).
module.exports = {
  solidity: { version: '0.8.19', settings: { optimizer: { enabled: true, runs: 200 } } },
  networks: {
    localhost: { url: 'http://127.0.0.1:8545', chainId: 31337 },
    amoy: {
      url: process.env.BLOCKCHAIN_RPC_URL || 'https://rpc-amoy.polygon.technology',
      accounts: /^[0-9a-fA-F]{64}$/.test(kunci) ? [`0x${kunci}`] : [],
      chainId: 80002,
    },
  },
};
