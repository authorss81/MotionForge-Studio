import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const REQUIRED_WIN_PACKAGES = [
  {
    name: '@typescript/typescript-win32-x64',
    file: 'node_modules/@typescript/typescript-win32-x64/lib/tsc.exe',
    parent: 'node_modules/typescript/package.json',
  },
  {
    name: '@rolldown/binding-win32-x64-msvc',
    file: 'node_modules/@rolldown/binding-win32-x64-msvc/rolldown-binding.win32-x64-msvc.node',
    parent: 'node_modules/rolldown/package.json',
  },
  {
    name: '@tailwindcss/oxide-win32-x64-msvc',
    file: 'node_modules/@tailwindcss/oxide-win32-x64-msvc/tailwindcss-oxide.win32-x64-msvc.node',
    parent: 'node_modules/@tailwindcss/oxide/package.json',
  },
  {
    name: 'lightningcss-win32-x64-msvc',
    file: 'node_modules/lightningcss-win32-x64-msvc/lightningcss.win32-x64-msvc.node',
    parent: 'node_modules/lightningcss/package.json',
  },
  {
    name: '@esbuild/win32-x64',
    file: 'node_modules/@esbuild/win32-x64/esbuild.exe',
    parent: 'node_modules/esbuild/package.json',
  },
];

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

function getPinnedVersion(lock, pkg) {
  const lockEntry = lock.packages?.[`node_modules/${pkg.name}`];
  if (lockEntry && typeof lockEntry.version === 'string' && lockEntry.version.length > 0) {
    return lockEntry.version;
  }
  if (fs.existsSync(pkg.parent)) {
    const parentPkg = readJson(pkg.parent);
    const optVer = parentPkg.optionalDependencies?.[pkg.name];
    if (typeof optVer === 'string' && optVer.length > 0) {
      return optVer;
    }
  }
  return null;
}

function runNpm(args) {
  const isWin = process.platform === 'win32';
  const result = isWin
    ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm', ...args], { stdio: 'inherit' })
    : spawnSync('npm', args, { stdio: 'inherit' });
  return result.status ?? 1;
}

function verifyLockfile() {
  if (!fs.existsSync('package-lock.json')) {
    console.error('package-lock.json is missing. Commit a valid lockfile before running CI.');
    process.exit(1);
  }
  const lock = readJson('package-lock.json');
  const packages = lock.packages ?? {};
  const missing = REQUIRED_WIN_PACKAGES
    .map((pkg) => `node_modules/${pkg.name}`)
    .filter((key) => !Object.prototype.hasOwnProperty.call(packages, key));

  if (missing.length > 0) {
    console.error(
      `package-lock.json is missing required Windows x64 packages: ${missing.join(', ')}. ` +
        'Regenerate package-lock.json in a clean directory without pre-existing node_modules.'
    );
    process.exit(1);
  }
  console.log(`Verified all ${REQUIRED_WIN_PACKAGES.length} Windows x64 native packages in package-lock.json.`);
}

async function verifyOnDisk() {
  const lock = fs.existsSync('package-lock.json') ? readJson('package-lock.json') : { packages: {} };
  const missingSpecs = [];

  for (const pkg of REQUIRED_WIN_PACKAGES) {
    if (!fs.existsSync(pkg.file)) {
      const ver = getPinnedVersion(lock, pkg);
      const spec = ver ? `${pkg.name}@${ver}` : pkg.name;
      console.warn(`Missing Windows native binary after npm ci: ${pkg.file} (will restore ${spec})`);
      missingSpecs.push(spec);
    }
  }

  if (missingSpecs.length > 0) {
    console.log(`Restoring ${missingSpecs.length} missing Windows x64 package(s): ${missingSpecs.join(', ')}`);
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const code = runNpm([
        'install',
        '--no-save',
        '--no-audit',
        '--no-fund',
        '--include=optional',
        '--os=win32',
        '--cpu=x64',
        '--force',
        ...missingSpecs,
      ]);
      if (code === 0) break;
      console.warn(`Restore attempt ${attempt} failed (exit ${code}); clearing npm cache and retrying...`);
      runNpm(['cache', 'clean', '--force']);
    }
  }

  const stillMissing = REQUIRED_WIN_PACKAGES.filter((pkg) => !fs.existsSync(pkg.file));
  if (stillMissing.length > 0) {
    console.error(
      `Required Windows x64 native binaries are still missing on disk: ${stillMissing
        .map((pkg) => `${pkg.name} (${pkg.file})`)
        .join(', ')}`
    );
    process.exit(1);
  }

  if (process.platform === 'win32') {
    const getExePathUrl = pathToFileURL(path.resolve('node_modules/typescript/lib/getExePath.js')).href;
    const { default: getExePath } = await import(getExePathUrl);
    const resolvedExe = getExePath();
    console.log(`Verified TypeScript native binary: ${resolvedExe}`);
  }

  console.log(`All ${REQUIRED_WIN_PACKAGES.length} Windows x64 native binaries verified on disk.`);
}

const modeArg = process.argv.find((arg) => arg.startsWith('--mode=')) ?? '--mode=lockfile';
const mode = modeArg.slice('--mode='.length);

if (mode === 'lockfile') {
  verifyLockfile();
} else if (mode === 'disk') {
  await verifyOnDisk();
} else {
  console.error(`Unknown mode: ${mode}. Expected --mode=lockfile or --mode=disk.`);
  process.exit(1);
}
