// speech-mac.mjs — builds orkosi-speech, the small macOS helper behind dictation (native/speech-mac/main.swift):
// Apple's own speech recogniser, held to recognition on the computer. It needs only the command-line swiftc of
// macOS (no Xcode project); the result is one program for Apple silicon and Intel in native/speech-mac/out/,
// which the app finds in development and `npm run dist -- mac` copies beside the app (electron-builder.yml).
//
//   node scripts/speech-mac.mjs            builds it (a few seconds)
//   node scripts/speech-mac.mjs --check    says whether it is there and what it answers, builds nothing
//
// On Windows and Linux, or a Mac without swiftc, it says so and exits 0: the app then shows no microphone.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = path.join(root, 'native', 'speech-mac');
const out = path.join(src, 'out');
const program = path.join(out, 'orkosi-speech');
const checkOnly = process.argv.includes('--check');

const run = (cmd, args) => {
  const r = spawnSync(cmd, args, { cwd: src, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')}\n${r.stderr || r.stdout}`);
  return r.stdout;
};

if (checkOnly) {
  if (!fs.existsSync(program)) {
    console.log('orkosi-speech is not built (node scripts/speech-mac.mjs builds it on a Mac).');
    process.exit(1);
  }
  console.log(run(program, ['--check']).trim());
  process.exit(0);
}
if (process.platform !== 'darwin') {
  console.log(`No speech helper is built for ${process.platform}: the app shows no microphone there.`);
  process.exit(0);
}
if (spawnSync('xcrun', ['--find', 'swiftc'], { encoding: 'utf8' }).status !== 0) {
  console.log('swiftc was not found (xcode-select --install puts it in place): the helper was not built.');
  process.exit(0);
}

fs.mkdirSync(out, { recursive: true });
const flags = [
  '-O',
  '-swift-version',
  '5',
  '-Xlinker',
  '-sectcreate',
  '-Xlinker',
  '__TEXT',
  '-Xlinker',
  '__info_plist',
  '-Xlinker',
  'Info.plist',
];
const slices = [];
for (const [arch, target] of [
  ['arm64', 'arm64-apple-macos13'],
  ['x64', 'x86_64-apple-macos13'],
]) {
  const slice = path.join(out, `orkosi-speech-${arch}`);
  try {
    run('swiftc', [...flags, '-target', target, '-o', slice, 'main.swift']);
    slices.push(slice);
  } catch (err) {
    // (a Mac whose SDK cannot build the other processor still gets its own)
    if (arch === 'arm64' || !slices.length) throw err;
    console.log(`The ${arch} slice was not built: ${String(err.message).split('\n')[0]}`);
  }
}
if (slices.length > 1) run('lipo', ['-create', '-output', program, ...slices]);
else fs.copyFileSync(slices[0], program);
fs.chmodSync(program, 0o755);
for (const slice of slices) fs.rmSync(slice);
console.log(`${path.relative(root, program)}: ${run('lipo', ['-archs', program]).trim()}`);
console.log(run(program, ['--check']).trim());
