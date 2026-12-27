'use strict';

const { randomUUID } = require('node:crypto');

// Main process only. The caller owns a private SQLite connection outside
// project storage. The claim is committed BEFORE starting a worker. A crash
// consumes the operation, never automatically retries an ambiguous dispatch.
function buildLedger(db) {
  db.exec(`PRAGMA synchronous=FULL;
 CREATE TABLE IF NOT EXISTS build_leases(project TEXT PRIMARY KEY, lease TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS build_claims(project TEXT NOT NULL, operation TEXT NOT NULL, lease TEXT NOT NULL, output TEXT, PRIMARY KEY(project,operation));`);
  // The dedicated connection must commit each statement independently.
  const standalone = () => {
    if (db.isTransaction !== false) throw Error('Independent build storage required.');
  };
  standalone();
  const rotate = db.prepare('INSERT OR REPLACE INTO build_leases VALUES (?,?)');
  const revoke = db.prepare('DELETE FROM build_leases WHERE project=? AND lease=?');
  const active = db.prepare('SELECT 1 FROM build_leases WHERE project=? AND lease=?');
  const claim = db.prepare(
    'INSERT OR IGNORE INTO build_claims(project,operation,lease) SELECT ?,?,? WHERE EXISTS(SELECT 1 FROM build_leases WHERE project=? AND lease=?)',
  );
  const finish = db.prepare(
    'UPDATE build_claims SET output=? WHERE project=? AND operation=? AND lease=? AND output IS NULL AND EXISTS(SELECT 1 FROM build_leases WHERE project=? AND lease=?)',
  );
  const check = (id) => {
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) throw Error('Invalid build identity.');
  };
  return function open(project) {
    check(project);
    const lease = randomUUID();
    standalone();
    rotate.run(project, lease);
    const valid = () => {
      if (!active.get(project, lease)) throw Error('Build session revoked.');
    };
    return {
      close: () => revoke.run(project, lease),
      async run(operation, generate) {
        standalone();
        check(operation);
        if (claim.run(project, operation, lease, project, lease).changes !== 1) throw Error('Build replay or revoked session.');
        const output = await generate(valid);
        if (typeof output !== 'string' || output.length > 1000000 || !output.isWellFormed()) throw Error('Invalid build output.');
        standalone();
        if (finish.run(output, project, operation, lease, project, lease).changes !== 1) throw Error('Build session revoked.');
        return output;
      },
    };
  };
}
module.exports = { buildLedger };
