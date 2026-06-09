import { BrowserWindow, app } from 'electron';
import path from 'path';
import { AppConfig } from '../shared/types';
import { ConfigManager } from './config';

export class WindowManager {
  private mainWindow: BrowserWindow | null = null;
  private isQuitting = false;

  constructor(private configManager: ConfigManager) {}

  createWindow(): BrowserWindow {
    const config = this.configManager.get();
    const { window: winConfig } = config;

    this.mainWindow = new BrowserWindow({
      width: winConfig.width,
      height: winConfig.height,
      x: winConfig.x,
      y: winConfig.y,
      show: false,
      autoHideMenuBar: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        preload: path.join(__dirname, '../preload/index.js'),
      },
    });
    this.mainWindow.setMenu(null);

    if (winConfig.maximized) {
      this.mainWindow.maximize();
    }

    this.mainWindow.once('ready-to-show', () => {
      this.mainWindow?.show();
    });

    // Save window state on close
    this.mainWindow.on('close', () => {
      this.saveWindowState();
    });

    // Minimize to tray instead of quitting
    this.mainWindow.on('close', (event) => {
      if (!this.isQuitting && config.preferences.minimizeToTray) {
        event.preventDefault();
        this.mainWindow?.hide();
      }
    });

    return this.mainWindow;
  }

  getWindow(): BrowserWindow | null {
    return this.mainWindow;
  }

  showWindow(): void {
    if (this.mainWindow) {
      if (this.mainWindow.isMinimized()) {
        this.mainWindow.restore();
      }
      this.mainWindow.show();
      this.mainWindow.focus();
    }
  }

  loadUrl(url: string): void {
    this.mainWindow?.loadURL(url);
  }

  setQuitting(value: boolean): void {
    this.isQuitting = value;
  }

  private saveWindowState(): void {
    if (!this.mainWindow) return;

    const isMaximized = this.mainWindow.isMaximized();
    const bounds = isMaximized
      ? this.mainWindow.getNormalBounds()
      : this.mainWindow.getBounds();

    this.configManager.update({
      window: {
        x: bounds.x,
        y: bounds.y,
        width: bounds.width,
        height: bounds.height,
        maximized: isMaximized,
      },
    });
  }
}
