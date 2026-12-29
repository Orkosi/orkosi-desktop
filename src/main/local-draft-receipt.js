'use strict';
const fs = require('node:fs/promises');
const { join } = require('node:path');
const { createHash } = require('node:crypto');

function hash(data) {
  return createHash('sha256').update(data).digest('hex');
}

// The renderer never chooses a source path or sees the saved location.
function receipt(origin, id, product, reservation, root = require('electron').app.getPath('userData')) {
  if (!origin || !product || !reservation) throw new Error('Missing document reservation.');
  const file = join(root, 'document-' + hash(JSON.stringify([origin, id, product, reservation])) + '.json');
  return {
    async remember(path, data, format) {
      const temp = file + '.tmp';
      await fs.writeFile(temp, JSON.stringify({ path, format, sha: hash(data) }), { mode: 0o600 });
      await fs.rename(temp, file);
    },
    async read() {
      try {
        const { path, format, sha } = JSON.parse(await fs.readFile(file, 'utf8'));
        const stat = await fs.lstat(path);
        if (stat.isFile() && stat.size <= 524288) {
          const data = await fs.readFile(path);
          if (hash(data) === sha) return { format, bytes: data.toString('base64') };
        }
      } catch {
        // A moved file or a different computer requires a fresh save.
      }
      throw new Error('The saved draft is missing or changed. Restore it or save a fresh draft.');
    },
    forget: () => fs.unlink(file).catch(() => {}),
  };
}
module.exports = { receipt };
