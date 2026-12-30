module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  globalSetup: './tests/helpers/globalSetup.js',
  globalTeardown: './tests/helpers/globalTeardown.js',
  setupFilesAfterEnv: ['./tests/helpers/bersihkanBatas.js'],
  testTimeout: 20000,
  maxWorkers: 1, // semua berkas memakai satu database
};
