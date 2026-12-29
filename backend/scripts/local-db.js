/**
 * PostgreSQL lokal untuk development dan test, tanpa Docker dan tanpa instalasi sistem.
 * `npm run db` menjalankannya sampai Ctrl+C; datanya ada di backend/.local-db.
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

async function startLocalDb({ dir, port, persistent }) {
  const { default: EmbeddedPostgres } = await import('embedded-postgres');
  const pg = new EmbeddedPostgres({
    databaseDir: dir,
    user: 'postgres',
    password: 'postgres', // hanya mendengarkan di localhost
    port,
    persistent,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    onLog: () => {},
    onError: (e) => { if (e) console.error(String(e)); },
  });
  const baru = !fs.existsSync(path.join(dir, 'PG_VERSION'));
  if (baru) await pg.initialise();
  await pg.start();
  if (baru) await pg.createDatabase('laporin');
  const url = `postgresql://postgres:postgres@localhost:${port}/laporin`;
  execFileSync(
    process.execPath,
    [require.resolve('prisma/build/index.js'), 'db', 'push', '--skip-generate'],
    { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' }
  );
  return { url, stop: () => pg.stop() };
}

module.exports = { startLocalDb };

if (require.main === module) {
  startLocalDb({ dir: path.join(__dirname, '..', '.local-db'), port: 5433, persistent: true })
    .then(({ url, stop }) => {
      console.log(`Database lokal siap: ${url}`);
      const selesai = () => stop().then(() => process.exit(0));
      process.on('SIGINT', selesai);
      process.on('SIGTERM', selesai);
    })
    .catch((e) => { console.error(e.stderr ? String(e.stderr) : e); process.exit(1); });
}
