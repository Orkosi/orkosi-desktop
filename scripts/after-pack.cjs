/**
 * after-pack.cjs — what every build gets after electron-builder put the app together.
 *
 * Linux: the program is renamed orkosi-bin and `orkosi` becomes the small launcher build/linux-launcher.sh. A
 * program a person unpacked into their own folder may not build the sandbox its windows run in on some systems
 * (Ubuntu 24.04 and later) and stops before it shows anything; the launcher starts it in the way that system
 * allows and says how to turn the sandbox on. Seen on a real Ubuntu 24.04 with the 0.13.2 archive.
 *
 * Windows: writes the Orkosi icon and name into the program itself. electron-builder does this with a Windows
 * tool (rcedit), which a Mac or Linux computer can only run through Wine. This does the same in plain JavaScript
 * (resedit), so every installer builds on any computer; the electron-builder step is switched off in
 * electron-builder.yml (`win.signAndEditExecutable: false`).
 */
const fs = require('node:fs');
const path = require('node:path');

/** Linux: `orkosi` → `orkosi-bin`, and the launcher in its place. @param {string} dir the unpacked app @param {string} name */
function linuxLauncher(dir, name) {
  const program = path.join(dir, name);
  const real = path.join(dir, `${name}-bin`);
  if (fs.existsSync(real)) return; // (a second pass over the same folder changes nothing)
  fs.renameSync(program, real);
  fs.copyFileSync(path.join(__dirname, '..', 'build', 'linux-launcher.sh'), program);
  fs.chmodSync(program, 0o755);
}

exports.default = async function afterPack(context) {
  if (context.electronPlatformName === 'linux') linuxLauncher(context.appOutDir, context.packager.executableName);
  if (context.electronPlatformName !== 'win32') return;
  // A Windows signing build uses the builder's native metadata editor before it signs.
  if (context.packager.platformSpecificBuildOptions.signAndEditExecutable === true) return;
  const { NtExecutable, NtExecutableResource, Resource, Data } = await import('resedit');
  const info = context.packager.appInfo;
  const file = path.join(context.appOutDir, `${info.productFilename}.exe`);
  const exe = NtExecutable.from(fs.readFileSync(file), { ignoreCert: true });
  const res = NtExecutableResource.from(exe);

  const icon = Data.IconFile.from(fs.readFileSync(path.join(__dirname, '..', 'build', 'icon.ico')));
  const group = Resource.IconGroupEntry.fromEntries(res.entries)[0];
  Resource.IconGroupEntry.replaceIconsForResource(
    res.entries,
    group ? group.id : 1,
    group ? group.lang : 1033,
    icon.icons.map((item) => item.data),
  );

  const version = Resource.VersionInfo.fromEntries(res.entries)[0];
  const lang = version.getAllLanguagesForStringValues()[0] || { lang: 1033, codepage: 1200 };
  const [major = 0, minor = 0, patch = 0] = String(info.version)
    .split('.')
    .map((n) => parseInt(n, 10) || 0);
  version.setFileVersion(major, minor, patch, 0, lang.lang);
  version.setProductVersion(major, minor, patch, 0, lang.lang);
  version.setStringValues(lang, {
    ProductName: info.productName,
    FileDescription: info.productName,
    CompanyName: 'Orkosi',
    LegalCopyright: info.copyright,
    InternalName: info.productFilename,
    OriginalFilename: `${info.productFilename}.exe`,
    FileVersion: info.version,
    ProductVersion: info.version,
  });
  version.outputToResourceEntries(res.entries);

  res.outputResource(exe);
  fs.writeFileSync(file, Buffer.from(exe.generate()));
};
exports.linuxLauncher = linuxLauncher;
