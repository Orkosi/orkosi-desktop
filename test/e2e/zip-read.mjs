// zip-read.mjs — reads a zip the app wrote (src/main/zip.js), for the tests: the central directory from the end of
// the file, then each entry inflated. Enough for a zip made by the app; not a general reader.
import zlib from 'node:zlib';

/** @param {Buffer} buf @returns {Map<string, Buffer>} name → bytes */
export function readZip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= 0 && end < 0; i -= 1) if (buf.readUInt32LE(i) === 0x06054b50) end = i;
  if (end < 0) throw new Error('No end record: not a zip.');
  const count = buf.readUInt16LE(end + 10);
  let at = buf.readUInt32LE(end + 16);
  const files = new Map();
  for (let n = 0; n < count; n += 1) {
    if (buf.readUInt32LE(at) !== 0x02014b50) throw new Error('A central directory entry is missing.');
    const method = buf.readUInt16LE(at + 10);
    const csize = buf.readUInt32LE(at + 20);
    const nameLength = buf.readUInt16LE(at + 28);
    const extraLength = buf.readUInt16LE(at + 30);
    const commentLength = buf.readUInt16LE(at + 32);
    const offset = buf.readUInt32LE(at + 42);
    const name = buf.subarray(at + 46, at + 46 + nameLength).toString('utf8');
    if (buf.readUInt32LE(offset) !== 0x04034b50) throw new Error(`The local header of ${name} is missing.`);
    const localName = buf.readUInt16LE(offset + 26);
    const localExtra = buf.readUInt16LE(offset + 28);
    const start = offset + 30 + localName + localExtra;
    const body = buf.subarray(start, start + csize);
    files.set(name, method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body));
    at += 46 + nameLength + extraLength + commentLength;
  }
  return files;
}
