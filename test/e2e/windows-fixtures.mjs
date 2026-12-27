// The same stand-in shell scripts run under Git for Windows. Generate a console entry point which forwards
// stdin and stdout (including a pty), arguments and the exit code. The app still starts an ordinary .exe.
// Compiled files live only in that test's private bin directory, never in the app or the checkout.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { gitCmd } from '../fixtures/posix-host.cjs';

export function windowsFixtures(bin, git = gitCmd(process.env)) {
  if (process.platform !== 'win32') return;
  if (!git) throw new Error('Tests with shell fixtures need Git for Windows');
  const sh = path.resolve(git, '..', 'bin', 'sh.exe');
  const scripts = fs
    .readdirSync(bin)
    .filter(
      (name) =>
        /^[\w-]+$/.test(name) &&
        fs.statSync(path.join(bin, name)).isFile() &&
        fs.readFileSync(path.join(bin, name), 'utf8').startsWith('#!/bin/sh'),
    );
  if (!scripts.length) return;
  if (!fs.existsSync(sh)) throw new Error('Tests with shell fixtures need Git for Windows');
  const launcher = path.join(bin, 'fixture-shell.exe');
  if (!fs.existsSync(launcher)) {
    const source = path.join(bin, 'fixture-shell.cs');
    // SSH carries quoted shell programs, which Windows and MSYS split differently. Have .NET decode
    // argv once, then let Git Bash rebuild it without parsing command text. The prefix also
    // preserves empty arguments, which Windows would otherwise remove from the environment.
    fs.writeFileSync(
      path.join(bin, 'fixture-shell.sh'),
      `#!/bin/sh
i=0
while [ "$i" -lt "$ORKOSI_FIXTURE_ARGC" ]; do
  key=ORKOSI_FIXTURE_ARG_$i
  arg=\${!key}
  set -- "$@" "\${arg#x}"
  unset "$key"
  i=$((i + 1))
done
unset ORKOSI_FIXTURE_ARGC
exec /bin/sh -- "$@"
`,
    );
    fs.writeFileSync(
      source,
      String.raw`
using System;
using System.IO;
using System.Diagnostics;
class FixtureShell {
  static int Main(string[] args) {
    string script = Path.ChangeExtension(System.Reflection.Assembly.GetExecutingAssembly().Location, null);
    var info = new ProcessStartInfo(@"${sh.replaceAll('"', '""')}");
    info.UseShellExecute = false;
    if (Path.GetFileName(script) == "ssh") {
      string wrapper = Path.Combine(Path.GetDirectoryName(script), "fixture-shell.sh");
      info.Arguments = "-- \"" + wrapper.Replace('\\', '/') + "\" \"" + script.Replace('\\', '/') + "\"";
      info.EnvironmentVariables["ORKOSI_FIXTURE_ARGC"] = args.Length.ToString();
      for (int i = 0; i < args.Length; i++)
        info.EnvironmentVariables["ORKOSI_FIXTURE_ARG_" + i] = "x" + args[i];
    } else {
      // Keep interactive tools attached directly to their shell and console, without an extra MSYS exec.
      string line = Environment.CommandLine.TrimStart();
      int end = line.StartsWith("\"") ? line.IndexOf('"', 1) + 1 : line.IndexOf(' ');
      string tail = end < 0 ? "" : line.Substring(end);
      info.Arguments = "-- \"" + script.Replace('\\', '/') + "\"" + tail;
    }
    info.EnvironmentVariables["PATH"] = @"${path.resolve(git, '..', 'usr', 'bin').replaceAll('"', '""')};" + Environment.GetEnvironmentVariable("PATH");
    using (var proc = Process.Start(info)) { proc.WaitForExit(); return proc.ExitCode; }
  }
}`,
    );
    const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    execFileSync(compiler, ['/nologo', '/target:exe', '/out:' + launcher, source]);
    fs.unlinkSync(source);
  }
  for (const script of scripts) {
    const dest = path.join(bin, script + '.exe');
    if (!fs.existsSync(dest)) fs.copyFileSync(launcher, dest);
  }
}
