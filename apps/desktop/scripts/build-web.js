const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const ELECTRON_DIR = path.resolve(__dirname, '..');
const WEB_DIR = path.resolve(ELECTRON_DIR, '../web');

function buildWeb() {
  console.log('Building Next.js standalone output...');

  // Step 1: Install dependencies if needed
  if (!fs.existsSync(path.join(WEB_DIR, 'node_modules'))) {
    console.log('Installing web app dependencies...');
    execSync('npm install', { cwd: WEB_DIR, stdio: 'inherit' });
  }

  // Step 2: Build Next.js
  console.log('Running next build...');
  execSync('npx next build', { cwd: WEB_DIR, stdio: 'inherit' });

  // Step 3: Verify standalone output
  const standaloneDir = path.join(WEB_DIR, '.next', 'standalone');
  if (!fs.existsSync(standaloneDir)) {
    console.error('Error: Standalone output not found. Check next.config.ts has output: "standalone"');
    process.exit(1);
  }

  // Step 4: Fix monorepo nested structure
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

  // Step 5: Copy .next directory (including BUILD_ID, manifests, etc.)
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

  const publicSrc = path.join(WEB_DIR, 'public');
  const publicDest = path.join(standaloneDir, 'public');
  if (fs.existsSync(publicSrc)) {
    fs.cpSync(publicSrc, publicDest, { recursive: true });
    console.log('Copied public to standalone directory');
  }

  console.log('Next.js standalone build complete!');
  console.log(`Output: ${standaloneDir}`);
}

buildWeb();
