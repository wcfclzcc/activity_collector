import { app } from 'electron';

const HIDDEN_FLAG = '--hidden';
const APP_NAME = 'ActivityIntelligence';

export class AutoLaunchManager {
  isEnabled(): boolean {
    const settings = app.getLoginItemSettings();
    return settings.openAtLogin;
  }

  enable(): void {
    app.setLoginItemSettings({
      openAtLogin: true,
      path: app.getPath('exe'),
      args: [HIDDEN_FLAG],
      name: APP_NAME,
    });
  }

  disable(): void {
    app.setLoginItemSettings({
      openAtLogin: false,
      name: APP_NAME,
    });
  }

  toggle(): boolean {
    if (this.isEnabled()) {
      this.disable();
      return false;
    } else {
      this.enable();
      return true;
    }
  }

  isLaunchedAtStartup(): boolean {
    return process.argv.includes(HIDDEN_FLAG);
  }
}
