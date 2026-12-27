'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { createMachine, cpuTimes, cpuShare, memoryOf, remoteOf, REMOTE_LINE } = require('../src/main/machine');

const cpu = (idle, busy) => ({ times: { user: busy, nice: 0, sys: 0, idle, irq: 0 } });
const GB = 1024 ** 3;
const VM = [
  'Mach Virtual Memory Statistics: (page size of 16384 bytes)',
  'Pages free:                                  5084735.',
  'Pages inactive:                              1343983.',
  'Pages wired down:                             430781.',
  'Pages purgeable:                               55857.',
  'File-backed pages:                            981735.',
  'Anonymous pages:                             1753594.',
  'Pages occupied by compressor:                 171102.',
].join('\n');
const VM_USED = (1753594 - 55857 + 430781 + 171102) * 16384;

test('the processors in use are what their counters moved between two looks', () => {
  const before = cpuTimes([cpu(100, 100), cpu(100, 100)]);
  assert.deepEqual(before, { idle: 200, total: 400 });
  assert.equal(cpuShare(before, cpuTimes([cpu(150, 150), cpu(150, 150)])), 0.5);
  assert.equal(cpuShare(before, cpuTimes([cpu(100, 200), cpu(100, 200)])), 1);
  assert.equal(cpuShare(before, cpuTimes([cpu(200, 100), cpu(200, 100)])), 0);
  assert.equal(cpuShare(before, before), null, 'no time passed: nothing can be said');
});

test('the memory in use is what the programs and the system hold, not what merely is not free', () => {
  // macOS: the system's own count (what Activity Monitor calls Memory Used); without it, what is not free
  assert.deepEqual(memoryOf({ platform: 'darwin', total: 128 * GB, free: 1 * GB, vm: VM }), { used: VM_USED, total: 128 * GB });
  assert.deepEqual(memoryOf({ platform: 'darwin', total: 16 * GB, free: 4 * GB, vm: null }), { used: 12 * GB, total: 16 * GB });
  assert.deepEqual(memoryOf({ platform: 'darwin', total: 16 * GB, free: 4 * GB, vm: 'nothing readable' }), {
    used: 12 * GB,
    total: 16 * GB,
  });
  // Linux: what the kernel says is available, not what is free
  const meminfo = 'MemTotal: 8388608 kB\nMemFree: 1048576 kB\nMemAvailable: 6291456 kB\n';
  assert.deepEqual(memoryOf({ platform: 'linux', total: 8 * GB, free: 1 * GB, meminfo }), { used: 2 * GB, total: 8 * GB });
  assert.deepEqual(memoryOf({ platform: 'win32', total: 8 * GB, free: 2 * GB }), { used: 6 * GB, total: 8 * GB });
  // never more than there is, never less than nothing
  assert.equal(memoryOf({ platform: 'linux', total: 8 * GB, free: 1 * GB, meminfo: 'MemAvailable: 99999999999 kB' }).used, 0);
  assert.equal(memoryOf({ platform: 'darwin', total: 1 * GB, free: 0, vm: VM }).used, 1 * GB);
});

test('this computer: a look gives the figures and keeps the last of them', async () => {
  let t = 0;
  let idle = 1000;
  let busy = 1000;
  const sys = {
    cpus: () => [cpu(idle, busy), cpu(idle, busy)],
    totalmem: () => 1000,
    freemem: () => 250,
  };
  const ran = [];
  const machine = createMachine({
    sys,
    platform: 'darwin',
    now: () => t,
    keep: 3,
    run: (file, args, options, done) => (
      ran.push([file, args]),
      done(null, 'page size of 10 bytes\nAnonymous pages: 50.\nPages wired down: 10.')
    ),
  });
  idle += 300;
  busy += 100;
  t = 2000;
  assert.deepEqual(await machine.sample(), { cpu: 0.25, cores: 2, memory: { used: 600, total: 1000 } });
  assert.deepEqual(ran, [['/usr/bin/vm_stat', []]]);
  // asked again at once: what it last saw, nothing is run again
  t = 2500;
  await machine.sample();
  assert.equal(ran.length, 1);
  for (let i = 0; i < 5; i += 1) {
    t += 2000;
    busy += 100;
    await machine.sample();
  }
  assert.equal(machine.history().length, 3);
  assert.deepEqual(machine.history().at(-1), { cpu: 1, memory: 0.6 });
});

test('a computer where the memory command fails is not asked for it again at once', async () => {
  let t = 10000;
  let runs = 0;
  const machine = createMachine({
    sys: { cpus: () => [cpu(1, 1)], totalmem: () => 1000, freemem: () => 250 },
    platform: 'darwin',
    now: () => t,
    run: (file, args, options, done) => ((runs += 1), done(new Error('not there'))),
  });
  assert.deepEqual((await machine.sample()).memory, { used: 750, total: 1000 });
  t += 5000;
  await machine.sample();
  assert.equal(runs, 1);
  t += 61000;
  await machine.sample();
  assert.equal(runs, 2);
});

test('another computer says how busy it is in one answer', () => {
  assert.match(REMOTE_LINE, /^echo "os=\$\(uname -s\)"/);
  assert.ok(!/\brm\b|sudo|>>|[^2]>/.test(REMOTE_LINE.replace(/2>\/dev\/null/g, '')), 'it only reads');
  const linux = remoteOf(
    [
      'Welcome to the server',
      'os=Linux',
      'cores=4',
      'load=1.00 0.80 0.70 2/345 6789',
      'total=8388608',
      'avail=6291456',
      'macmem=',
      'macvm=',
    ].join('\n'),
  );
  assert.deepEqual(linux, { system: 'Linux', cores: 4, load: 1, cpu: 0.25, memory: { used: 2 * GB, total: 8 * GB } });
  const idle = remoteOf('cores=4\nload=0.00 0.00 0.00');
  assert.equal(idle.load, 0);
  assert.equal(idle.cpu, 0);
  const mac = remoteOf(
    ['os=Darwin', 'cores=8', 'load={ 12,50 3,10 2,00 }', 'total=', 'avail=', 'macmem=137438953472', `macvm=${VM.replace(/\n/g, ';')}`].join(
      '\n',
    ),
  );
  assert.deepEqual([mac.system, mac.cores, mac.load, mac.cpu, mac.memory], ['Darwin', 8, 12.5, 1, { used: VM_USED, total: 128 * GB }]);
  // a computer that says nothing usable
  assert.deepEqual(remoteOf('os=$(rm -rf)\ncores=many'), { system: null, cores: null, load: null, cpu: null, memory: null });
});
