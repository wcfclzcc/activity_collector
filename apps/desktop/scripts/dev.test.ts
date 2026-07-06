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
