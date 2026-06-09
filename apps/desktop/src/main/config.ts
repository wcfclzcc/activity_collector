import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import { AppConfig, DEFAULT_CONFIG } from '../shared/types';

export class ConfigManager {
  private config: AppConfig;
  private configPath: string;

  constructor(dataDir?: string) {
    const baseDir = dataDir ?? app.getPath('userData');
    this.configPath = path.join(baseDir, 'config.json');
    this.config = this.load();
  }

  private load(): AppConfig {
    try {
      if (fs.existsSync(this.configPath)) {
        const raw = fs.readFileSync(this.configPath, 'utf-8');
        const parsed = JSON.parse(raw) as Partial<AppConfig>;
        // Merge with defaults to handle missing fields
        return this.mergeWithDefaults(parsed);
      }
    } catch (err) {
      console.error('Failed to load config, using defaults:', err);
    }
    return { ...DEFAULT_CONFIG };
  }

  private mergeWithDefaults(partial: Partial<AppConfig>): AppConfig {
    return {
      version: partial.version ?? DEFAULT_CONFIG.version,
      window: { ...DEFAULT_CONFIG.window, ...partial.window },
      collector: { ...DEFAULT_CONFIG.collector, ...partial.collector },
      web: { ...DEFAULT_CONFIG.web, ...partial.web },
      preferences: { ...DEFAULT_CONFIG.preferences, ...partial.preferences },
      onboarding: { ...DEFAULT_CONFIG.onboarding, ...partial.onboarding },
    };
  }

  get(): AppConfig {
    return { ...this.config };
  }

  update(patch: Partial<AppConfig>): AppConfig {
    this.config = this.mergeWithDefaults({
      ...this.config,
      ...patch,
    });
    this.save();
    return this.get();
  }

  private save(): void {
    try {
      const dir = path.dirname(this.configPath);
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.writeFileSync(
        this.configPath,
        JSON.stringify(this.config, null, 2),
        'utf-8',
      );
    } catch (err) {
      console.error('Failed to save config:', err);
    }
  }
}
