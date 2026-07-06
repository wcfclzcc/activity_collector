const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ELECTRON_DIR = path.resolve(__dirname, '..');
const WEB_DIR = path.resolve(ELECTRON_DIR, '../web');
const ELECTRON_PACKAGE = require(path.join(ELECTRON_DIR, 'package.json'));
const NATIVE_BUILD_DIR = path.join(ELECTRON_DIR, '.native-build', 'electron');
const TESSERACT_RUNTIME_PACKAGES = ['tesseract.js', 'tesseract.js-core'];
const TESSERACT_REQUIRED_FILES = [
  path.join('node_modules', 'tesseract.js', 'src', 'worker-script', 'node', 'index.js'),
  path.join('node_modules', 'tesseract.js', 'src', 'worker-script', 'index.js'),
  path.join('node_modules', 'tesseract.js', 'src', 'worker-script', 'node', 'getCore.js'),
  path.join('node_modules', 'tesseract.js-core', 'tesseract-core-simd-lstm.wasm.js'),
  path.join('node_modules', 'tesseract.js-core', 'tesseract-core-simd-lstm.wasm'),
];

function prepareElectronNativeBuildDir() {
  const sourceModuleDir = path.join(WEB_DIR, 'node_modules', 'better-sqlite3');
  const stagedNodeModules = path.join(NATIVE_BUILD_DIR, 'node_modules');
  const stagedModuleDir = path.join(stagedNodeModules, 'better-sqlite3');

  if (!fs.existsSync(sourceModuleDir)) {
    throw new Error(`better-sqlite3 is not installed: ${sourceModuleDir}`);
  }

  fs.rmSync(NATIVE_BUILD_DIR, { recursive: true, force: true });
  fs.mkdirSync(stagedNodeModules, { recursive: true });
  fs.cpSync(sourceModuleDir, stagedModuleDir, { recursive: true });
  fs.writeFileSync(
    path.join(NATIVE_BUILD_DIR, 'package.json'),
    JSON.stringify({ private: true, dependencies: { 'better-sqlite3': 'file:node_modules/better-sqlite3' } }, null, 2),
    'utf-8',
  );
  return stagedModuleDir;
}

function rebuildElectronNativeModules() {
  console.log('Rebuilding better-sqlite3 for Electron runtime...');
  const stagedModuleDir = prepareElectronNativeBuildDir();
  execSync(
    `npx electron-rebuild -v ${ELECTRON_PACKAGE.devDependencies.electron} -m "${NATIVE_BUILD_DIR}" -w better-sqlite3 -f`,
    { cwd: ELECTRON_DIR, stdio: 'inherit' },
  );
  return path.join(stagedModuleDir, 'build', 'Release', 'better_sqlite3.node');
}

function findFiles(rootDir, fileName) {
  const matches = [];
  if (!fs.existsSync(rootDir)) {
    return matches;
  }

  const entries = fs.readdirSync(rootDir, { withFileTypes: true });
  for (const entry of entries) {
    const entryPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      matches.push(...findFiles(entryPath, fileName));
    } else if (entry.isFile() && entry.name === fileName) {
      matches.push(entryPath);
    }
  }
  return matches;
}

function syncBetterSqliteNativeBindings(standaloneDir, electronBinding) {
  if (!fs.existsSync(electronBinding)) {
    throw new Error(`Rebuilt better-sqlite3 binding not found: ${electronBinding}`);
  }

  const tracedBindings = findFiles(standaloneDir, 'better_sqlite3.node');

  for (const tracedBinding of tracedBindings) {
    fs.copyFileSync(electronBinding, tracedBinding);
  }

  console.log(`Synced Electron better-sqlite3 binding to ${tracedBindings.length} traced file(s)`);
}

function syncTesseractRuntimeAssets(standaloneDir) {
  const standaloneNodeModules = path.join(standaloneDir, 'node_modules');
  fs.mkdirSync(standaloneNodeModules, { recursive: true });

  for (const packageName of TESSERACT_RUNTIME_PACKAGES) {
    const sourcePackageDir = path.join(WEB_DIR, 'node_modules', packageName);
    const targetPackageDir = path.join(standaloneNodeModules, packageName);

    if (!fs.existsSync(sourcePackageDir)) {
      throw new Error(`Tesseract runtime package is not installed: ${sourcePackageDir}`);
    }

    fs.rmSync(targetPackageDir, { recursive: true, force: true });
    fs.cpSync(sourcePackageDir, targetPackageDir, { recursive: true });
  }

  const missingFiles = TESSERACT_REQUIRED_FILES
    .map((relativeFile) => path.join(standaloneDir, relativeFile))
    .filter((absoluteFile) => !fs.existsSync(absoluteFile));

  if (missingFiles.length > 0) {
    throw new Error(`Tesseract runtime assets missing from standalone build:\n${missingFiles.join('\n')}`);
  }

  console.log('Synced Tesseract.js runtime assets to standalone node_modules');
}

function buildWeb() {
  console.log('Building Next.js standalone output...');

  // Step 1: Install dependencies if needed
  if (!fs.existsSync(path.join(WEB_DIR, 'node_modules'))) {
    console.log('Installing web app dependencies...');
    execSync('npm install', { cwd: WEB_DIR, stdio: 'inherit' });
  }

  // Step 2: Build Next.js with the normal local Node.js dependencies.
  console.log('Running next build...');
  execSync('npx next build', { cwd: WEB_DIR, stdio: 'inherit' });

  // Step 4: Verify standalone output
  const standaloneDir = path.join(WEB_DIR, '.next', 'standalone');
  if (!fs.existsSync(standaloneDir)) {
    console.error('Error: Standalone output not found. Check next.config.ts has output: "standalone"');
    process.exit(1);
  }

  // Step 5: Fix monorepo nested structure
  // Next.js standalone in monorepo creates nested structure like:
  // standalone/activity_collector/apps/web/server.js
  // We need server.js at standalone/server.js
  const nestedWebDir = path.join(standaloneDir, 'activity_collector', 'apps', 'web');
  if (fs.existsSync(nestedWebDir)) {
    console.log('Detected monorepo nested structure, flattening...');

    // Copy server.js to standalone root
    const serverJsSrc = path.join(nestedWebDir, 'server.js');
    const serverJsDest = path.join(standaloneDir, 'server.js');
    if (fs.existsSync(serverJsSrc)) {
      fs.copyFileSync(serverJsSrc, serverJsDest);
      console.log('Copied server.js to standalone root');
    }

    // Copy node_modules to standalone root if not exists
    const nestedNodeModules = path.join(nestedWebDir, 'node_modules');
    const standaloneNodeModules = path.join(standaloneDir, 'node_modules');
    if (fs.existsSync(nestedNodeModules) && !fs.existsSync(standaloneNodeModules)) {
      fs.cpSync(nestedNodeModules, standaloneNodeModules, { recursive: true });
      console.log('Copied node_modules to standalone root');
    }

    // Clean up nested directory
    fs.rmSync(path.join(standaloneDir, 'activity_collector'), { recursive: true, force: true });
    console.log('Cleaned up nested directory');
  }

  // Step 6: Copy .next directory (including BUILD_ID, manifests, etc.)
  const nextSrc = path.join(WEB_DIR, '.next');
  const nextDest = path.join(standaloneDir, '.next');
  if (fs.existsSync(nextSrc)) {
    // Ensure destination .next directory exists
    fs.mkdirSync(nextDest, { recursive: true });

    // Copy all files and directories from .next except 'standalone' (to avoid recursion)
    const items = fs.readdirSync(nextSrc);
    for (const item of items) {
      if (item === 'standalone') continue; // Skip standalone to avoid recursion

      const srcPath = path.join(nextSrc, item);
      const destPath = path.join(nextDest, item);
      const stat = fs.statSync(srcPath);

      if (stat.isDirectory()) {
        fs.cpSync(srcPath, destPath, { recursive: true });
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
    }
    console.log('Copied .next directory to standalone (excluding standalone subfolder)');
  }

  // Step 7: Rebuild native modules for Electron's embedded Node runtime.
  const electronBetterSqliteBinding = rebuildElectronNativeModules();

  // Step 8: Next traces native addons into hashed .next/node_modules folders.
  // Keep those copies on the Electron ABI too, otherwise runtime loading can
  // hit the system Node build instead of the Electron build.
  syncBetterSqliteNativeBindings(standaloneDir, electronBetterSqliteBinding);

  // Step 9: Tesseract.js starts a worker_threads script at OCR runtime.
  // Next output tracing does not reliably include that dynamic worker tree, so
  // keep the runtime packages beside server.js and fail the build if incomplete.
  syncTesseractRuntimeAssets(standaloneDir);

  const publicSrc = path.join(WEB_DIR, 'public');
  const publicDest = path.join(standaloneDir, 'public');
  if (fs.existsSync(publicSrc)) {
    fs.cpSync(publicSrc, publicDest, { recursive: true });
    console.log('Copied public to standalone directory');
  }

  console.log('Next.js standalone build complete!');
  console.log(`Output: ${standaloneDir}`);
}

if (require.main === module) {
  buildWeb();
}

module.exports = {
  syncTesseractRuntimeAssets,
  TESSERACT_REQUIRED_FILES,
};
