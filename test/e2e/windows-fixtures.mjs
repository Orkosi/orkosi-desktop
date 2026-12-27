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
    // Keep quoting in the Windows runtime. Skip the executable name in the raw command line,
    // preserving quoted paths and empty arguments exactly as the caller supplied them.
    fs.writeFileSync(
      source,
      String.raw`
using System;
using System.IO;
using System.Diagnostics;
class FixtureShell {
  static int Main() {
    string script = Path.ChangeExtension(System.Reflection.Assembly.GetExecutingAssembly().Location, null);
    string line = Environment.CommandLine.TrimStart();
    int end = line.StartsWith("\"") ? line.IndexOf('"', 1) + 1 : line.IndexOf(' ');
    string tail = end < 0 ? "" : line.Substring(end);
    var info = new ProcessStartInfo(@"${sh.replaceAll('"', '""')}");
    info.UseShellExecute = false;
    info.Arguments = "-- \"" + script.Replace('\\', '/') + "\"" + tail;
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
