/**
 * after-pack.cjs — Windows only: writes the Orkosi icon and name into the program itself.
 *
 * electron-builder does this with a Windows tool (rcedit), which a Mac or Linux computer can only run through
 * Wine. This does the same in plain JavaScript (resedit), so every installer builds on any computer; the
 * electron-builder step is switched off in electron-builder.yml (`win.signAndEditExecutable: false`).
 */
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function afterPack(context) {
  if (context.electronPlatformName !== 'win32') return;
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
