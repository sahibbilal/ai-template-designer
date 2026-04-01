import { app, BrowserWindow, ipcMain, desktopCapturer, screen, shell } from 'electron';
import * as path from 'path';
import { pathToFileURL } from 'url';
import { startPreviewServer, stopPreviewServer } from './preview-server';
import { getConfig, setConfig } from './config';
import { analyzeWithVision, generateCode } from './ollama';
import { extractHtml, writeOutput } from './write-output';

let mainWindow: BrowserWindow | null = null;
let captureWindow: BrowserWindow | null = null;
let captureResolve: ((dataUrl: string) => void) | null = null;

const isDev = !app.isPackaged;

function getRendererPath(): string {
  return pathToFileURL(path.join(__dirname, '../dist-renderer/index.html')).href;
}

function createMainWindow(): void {
  mainWindow = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 800,
    minHeight: 560,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.loadURL(getRendererPath());
  if (isDev) mainWindow.webContents.openDevTools();

  mainWindow.on('closed', () => {
    mainWindow = null;
    stopPreviewServer();
  });
}

function createCaptureWindow(sources: Electron.DesktopCapturerSource[]): void {
  const { width, height } = screen.getPrimaryDisplay().size;
  captureWindow = new BrowserWindow({
    width,
    height,
    x: 0,
    y: 0,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload-capture.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  captureWindow.setFullScreen(false);
  captureWindow.setBounds({ x: 0, y: 0, width, height });

  const sourceList = sources.map((s) => ({
    id: s.id,
    name: s.name,
    thumbnail: s.thumbnail.toDataURL(),
    appIcon: s.appIcon ? s.appIcon.toDataURL() : null,
  }));
  captureWindow.webContents.on('did-finish-load', () => {
    captureWindow?.webContents.send('capture-set-sources', sourceList);
  });

  ipcMain.once('capture-result', (_e, dataUrl: string, bounds: { x: number; y: number; width: number; height: number }) => {
    const resolve = captureResolve;
    captureResolve = null;
    const win = captureWindow;
    captureWindow = null;
    if (resolve) resolve(typeof dataUrl === 'string' ? dataUrl : '');
    setImmediate(() => win?.close());
  });

  ipcMain.once('capture-cancel', () => {
    const resolve = captureResolve;
    captureResolve = null;
    const win = captureWindow;
    captureWindow = null;
    if (resolve) resolve('');
    setImmediate(() => win?.close());
  });

  captureWindow.loadURL(pathToFileURL(path.join(__dirname, 'capture.html')).href);
}

app.whenReady().then(() => {
  createMainWindow();

  ipcMain.handle('get-sources', async () => {
    const sources = await desktopCapturer.getSources({
      types: ['screen'],
      thumbnailSize: screen.getPrimaryDisplay().size,
    });
    return sources.map((s) => ({
      id: s.id,
      name: s.name,
      thumbnail: s.thumbnail.toDataURL(),
    }));
  });

  ipcMain.handle('start-capture', async () => {
    const { width, height } = screen.getPrimaryDisplay().size;
    const sources = await desktopCapturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: { width: Math.round(width * 0.2), height: Math.round(height * 0.2) },
      fetchWindowIcons: true,
    });
    return new Promise<string>((resolve) => {
      captureResolve = resolve;
      createCaptureWindow(sources);
    });
  });

  ipcMain.handle('get-config', () => getConfig());
  ipcMain.handle('set-config', (_e, config: Partial<ReturnType<typeof getConfig>>) => setConfig(config));

  ipcMain.handle('preview-start', async (_e, outputDir: string) => {
    const config = getConfig();
    const port = await startPreviewServer(outputDir, config.previewPort);
    return { port, url: `http://localhost:${port}` };
  });

  ipcMain.handle('preview-stop', () => stopPreviewServer());
  ipcMain.handle('open-external', (_e, url: string) => shell.openExternal(url));
  ipcMain.handle('open-output-folder', () => shell.openPath(getConfig().outputPath));

  ipcMain.handle('analyze-design', async (_e, imageBase64: string, model: string) => {
    const config = getConfig();
    return analyzeWithVision(imageBase64, {
      baseUrl: config.ollamaBaseUrl,
      model: model || config.modelFast,
    }, (chunk) => mainWindow?.webContents.send('analyze-progress', chunk));
  });

  ipcMain.handle('generate-code', async (_e, analysis: string, imageBase64: string, model: string) => {
    const config = getConfig();
    const genModel = model || (config.useBestForGenerationOnly ? config.modelBest : config.modelFast);
    const raw = await generateCode(analysis, imageBase64, {
      baseUrl: config.ollamaBaseUrl,
      model: genModel,
    }, (chunk) => mainWindow?.webContents.send('generate-progress', chunk));
    const html = extractHtml(raw);
    const { indexPath } = writeOutput(config.outputPath, html);
    return { html, indexPath };
  });
});

app.on('window-all-closed', () => app.quit());
