import { app } from 'electron';
import { UpdateInfo } from '../shared/types';
import { Logger } from './logger';

const GITHUB_REPO = 'activity-intelligence/activity-intelligence'; // TODO: Update with actual repo

export class Updater {
  constructor(private logger: Logger) {}

  async checkForUpdates(): Promise<UpdateInfo | null> {
    try {
      const currentVersion = app.getVersion();
      this.logger.info('main', `Checking for updates (current: ${currentVersion})...`);

      const response = await fetch(
        `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`,
        {
          headers: {
            Accept: 'application/vnd.github.v3+json',
          },
        },
      );

      if (!response.ok) {
        this.logger.warn('main', `Update check failed: ${response.status}`);
        return null;
      }

      const data = (await response.json()) as {
        tag_name: string;
        html_url: string;
      };

      const latestVersion = data.tag_name.replace(/^v/, '');

      if (this.isNewerVersion(latestVersion, currentVersion)) {
        this.logger.info('main', `New version available: ${latestVersion}`);
        return {
          version: latestVersion,
          downloadUrl: data.html_url,
        };
      }

      this.logger.info('main', 'Already on latest version');
      return null;
    } catch (err) {
      this.logger.warn('main', `Update check error: ${err}`);
      return null;
    }
  }

  private isNewerVersion(latest: string, current: string): boolean {
    const latestParts = latest.split('.').map(Number);
    const currentParts = current.split('.').map(Number);

    for (let i = 0; i < 3; i++) {
      const l = latestParts[i] ?? 0;
      const c = currentParts[i] ?? 0;
      if (l > c) return true;
      if (l < c) return false;
    }
    return false;
  }
}
