const path = require('path');
const fs = require('fs');
const { createRequire } = require('module');

/**
 * electron-builder afterPack hook:
 * Hardens the packaged Electron binary via @electron/fuses for Windows, Linux, and macOS.
 */
exports.default = async function afterPack(context) {
  if (process.env.SKIP_FUSES === '1') {
    console.log('[fuses] SKIP_FUSES=1 -> skipping Electron Fuses hardening.');
    return;
  }

  const desktopRequire = createRequire(path.join(context.packager.projectDir, 'package.json'));
  const { flipFuses, FuseVersion, FuseV1Options } = desktopRequire('@electron/fuses');

  const appOutDir = context.appOutDir;
  const platform = context.electronPlatformName;
  const productFilename = context.packager.appInfo.productFilename;
  const executableName = context.packager.executableName || productFilename;

  let binaryPath;
  if (platform === 'darwin') {
    binaryPath = path.join(appOutDir, `${productFilename}.app`);
  } else if (platform === 'win32') {
    binaryPath = path.join(appOutDir, `${productFilename}.exe`);
  } else {
    const linuxExe =
      (context.packager.platformSpecificBuildOptions && context.packager.platformSpecificBuildOptions.executableName) ||
      executableName;
    const candidates = [
      path.join(appOutDir, linuxExe),
      path.join(appOutDir, executableName),
      path.join(appOutDir, productFilename),
      path.join(appOutDir, 'talos-office'),
    ];
    binaryPath = candidates.find((p) => fs.existsSync(p)) || candidates[0];
  }

  if (!fs.existsSync(binaryPath)) {
    throw new Error(`[fuses] Packaged Electron binary not found at: ${binaryPath}`);
  }

  console.log(`[fuses] Applying Electron Fuses to: ${binaryPath}`);
  await flipFuses(binaryPath, {
    version: FuseVersion.V1,
    resetAdHocDarwinSignature: platform === 'darwin',
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });
  console.log('[fuses] Electron Fuses applied successfully.');
};
