import { Tray, Menu, nativeImage, BrowserWindow, app } from 'electron';
import path from 'path';
import { TrayIconState } from '../shared/types';

export type ToggleCollectionCallback = () => void;
export type ExitCallback = () => void;

export class TrayManager {
  private tray: Tray | null = null;
  private mainWindow: BrowserWindow | null = null;
  private currentState: TrayIconState = 'running';
  private toggleCallback: ToggleCollectionCallback | null = null;
  private exitCallback: ExitCallback | null = null;

  constructor(private iconDir: string) {}

  create(
    window: BrowserWindow,
    toggleCallback: ToggleCollectionCallback,
    exitCallback: ExitCallback,
  ): void {
    this.mainWindow = window;
    this.toggleCallback = toggleCallback;
    this.exitCallback = exitCallback;

    const iconPath = this.getIconPath('running');
    const icon = nativeImage.createFromPath(iconPath);

    this.tray = new Tray(icon);
    this.tray.setToolTip('Activity Intelligence');

    // Double-click shows window
    this.tray.on('double-click', () => {
      this.showWindow();
    });

    // Left-click shows window (Windows)
    this.tray.on('click', () => {
      this.showWindow();
    });

    this.updateContextMenu();
    this.setState('running');
  }

  setState(state: TrayIconState): void {
    if (!this.tray) return;
    this.currentState = state;

    const iconPath = this.getIconPath(state);
    const icon = nativeImage.createFromPath(iconPath);
    this.tray.setImage(icon);

    this.updateContextMenu();
  }

  private getIconPath(state: TrayIconState): string {
    // In dev mode, use resources dir; in packaged mode, use resourcesPath
    const iconFile = `tray-${state}.ico`;
    return path.join(this.iconDir, iconFile);
  }

  private updateContextMenu(): void {
    if (!this.tray) return;

    const contextMenu = Menu.buildFromTemplate([
      {
        label: '显示主窗口',
        click: () => this.showWindow(),
      },
      { type: 'separator' },
      {
        label: this.currentState === 'paused' ? '继续采集' : '暂停采集',
        click: () => {
          if (this.toggleCallback) this.toggleCallback();
        },
      },
      { type: 'separator' },
      {
        label: '退出',
        click: () => {
          if (this.exitCallback) this.exitCallback();
        },
      },
    ]);

    this.tray.setContextMenu(contextMenu);
  }

  private showWindow(): void {
    if (this.mainWindow) {
      if (this.mainWindow.isMinimized()) {
        this.mainWindow.restore();
      }
      this.mainWindow.show();
      this.mainWindow.focus();
    }
  }

  destroy(): void {
    if (this.tray) {
      this.tray.destroy();
      this.tray = null;
    }
  }
}
