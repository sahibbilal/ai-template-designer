import { app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';

export interface AppConfig {
  ollamaBaseUrl: string;
  modelFast: string;
  modelBest: string;
  outputPath: string;
  previewPort: number;
  useBestForGenerationOnly: boolean;
  autoGenerate: boolean;
  theme: 'dark' | 'light' | 'system';
  maxImageDimension: number;
}

const defaultConfig: AppConfig = {
  ollamaBaseUrl: 'http://host.docker.internal:11434',
  modelFast: 'llava:7b',
  modelBest: 'llama3.2-vision:11b',
  outputPath: path.join(app.getPath('userData'), 'output'),
  previewPort: 3847,
  useBestForGenerationOnly: false,
  autoGenerate: false,
  theme: 'dark',
  maxImageDimension: 1024,
};

const configPath = path.join(app.getPath('userData'), 'config.json');

function readConfig(): AppConfig {
  try {
    const data = fs.readFileSync(configPath, 'utf-8');
    return { ...defaultConfig, ...JSON.parse(data) };
  } catch {
    return { ...defaultConfig };
  }
}

let cached: AppConfig | null = null;

export function getConfig(): AppConfig {
  if (!cached) cached = readConfig();
  return { ...cached };
}

export function setConfig(partial: Partial<AppConfig>): void {
  const current = getConfig();
  const next = { ...current, ...partial };
  cached = next;
  try {
    fs.mkdirSync(path.dirname(configPath), { recursive: true });
    fs.writeFileSync(configPath, JSON.stringify(next, null, 2), 'utf-8');
  } catch (e) {
    console.error('Failed to write config', e);
  }
}
