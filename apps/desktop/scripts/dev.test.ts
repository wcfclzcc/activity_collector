import net from 'node:net';
import { describe, expect, it } from 'vitest';
import {
  findAvailablePort,
  startNextDev,
  type CollectorStoragePaths,
} from './dev';

const storagePaths: CollectorStoragePaths = {
  dataRoot: 'D:\\tmp\\activity-dev-test',
  dbPath: 'D:\\tmp\\activity-dev-test\\data\\activity.sqlite',
  captureRoot: 'D:\\tmp\\activity-dev-test\\captures',
  logPath: 'D:\\tmp\\activity-dev-test\\logs\\collector.log',
};

describe('startNextDev', () => {
  it('resolves when the selected port is listening before Next prints Ready', async () => {
    const port = await findAvailablePort(42140);

    await expect(
      startNextDev(port, storagePaths, {
        command: process.execPath,
        args: [
          '-e',
          "eval(Buffer.from('Y29uc3QgaHR0cD1yZXF1aXJlKCdub2RlOmh0dHAnKTtjb25zdCBwb3J0PU51bWJlcihwcm9jZXNzLmFyZ3ZbMV0pO2NvbnN0IHNlcnZlcj1odHRwLmNyZWF0ZVNlcnZlcigocmVxLHJlcyk9PnJlcy5lbmQoJ29rJykpO3NlcnZlci5saXN0ZW4ocG9ydCwnMTI3LjAuMC4xJywoKT0+c2V0VGltZW91dCgoKT0+Y29uc29sZS5sb2coJ1JlYWR5JyksMTAwMCkpO3NldFRpbWVvdXQoKCk9PnNlcnZlci5jbG9zZSgoKT0+cHJvY2Vzcy5leGl0KDApKSwxNTAwKTs=','base64').toString())",
          port.toString(),
        ],
        timeoutMs: 500,
      }),
    ).resolves.toBeUndefined();
  });

  it('rejects when the Next process exits before the selected port is listening', async () => {
    const port = await findAvailablePort(42100);

    await expect(
      startNextDev(port, storagePaths, {
        command: process.execPath,
        args: ['-e', 'process.exit(1);'],
        timeoutMs: 5000,
      }),
    ).rejects.toThrow(/exited before listening/);
  });

  it('rejects when Next reports another dev server on stdout', async () => {
    const port = await findAvailablePort(42120);

    await expect(
      startNextDev(port, storagePaths, {
        command: process.execPath,
        args: [
          '-e',
          "console.log(Buffer.from('QW5vdGhlciBuZXh0IGRldiBzZXJ2ZXIgaXMgYWxyZWFkeSBydW5uaW5nLiAtIExvY2FsOiBodHRwOi8vbG9jYWxob3N0OjMwMDI=','base64').toString());setTimeout(function(){},5000);",
        ],
        timeoutMs: 5000,
      }),
    ).rejects.toThrow(/another dev server is already running/);
  });
});

describe('findAvailablePort', () => {
  it('skips a port that is already accepting TCP connections', async () => {
    const occupiedPort = await findAvailablePort(42200);
    const server = net.createServer();

    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(occupiedPort, '::', () => resolve());
    });

    try {
      await expect(findAvailablePort(occupiedPort)).resolves.not.toBe(occupiedPort);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});
