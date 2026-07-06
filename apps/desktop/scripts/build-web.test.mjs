import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { afterEach, describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);
const {
  syncTesseractRuntimeAssets,
  TESSERACT_REQUIRED_FILES,
} = require('./build-web');

let tempDir;

afterEach(() => {
  if (tempDir) {
    fs.rmSync(tempDir, { recursive: true, force: true });
    tempDir = undefined;
  }
});

describe('syncTesseractRuntimeAssets', () => {
  it('copies Tesseract worker and core assets into standalone node_modules', () => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'activity-standalone-'));

    syncTesseractRuntimeAssets(tempDir);

    for (const requiredFile of TESSERACT_REQUIRED_FILES) {
      expect(fs.existsSync(path.join(tempDir, requiredFile))).toBe(true);
    }
  });
});
