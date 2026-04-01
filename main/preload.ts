import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('api', {
  getSources: () => ipcRenderer.invoke('get-sources'),
  startCapture: () => ipcRenderer.invoke('start-capture'),
  onCaptureComplete: (cb: (dataUrl: string) => void) => {
    ipcRenderer.on('capture-complete', (_e, dataUrl: string) => cb(dataUrl));
  },
  getConfig: () => ipcRenderer.invoke('get-config'),
  setConfig: (config: object) => ipcRenderer.invoke('set-config', config),
  previewStart: (outputDir: string) => ipcRenderer.invoke('preview-start', outputDir),
  previewStop: () => ipcRenderer.invoke('preview-stop'),
  analyzeDesign: (imageBase64: string, model: string) =>
    ipcRenderer.invoke('analyze-design', imageBase64, model),
  generateCode: (analysis: string, imageBase64: string, model: string) =>
    ipcRenderer.invoke('generate-code', analysis, imageBase64, model),
  onAnalyzeProgress: (cb: (chunk: string) => void) => {
    ipcRenderer.on('analyze-progress', (_e, chunk: string) => cb(chunk));
  },
  onGenerateProgress: (cb: (chunk: string) => void) => {
    ipcRenderer.on('generate-progress', (_e, chunk: string) => cb(chunk));
  },
  openExternal: (url: string) => ipcRenderer.invoke('open-external', url),
  openOutputFolder: () => ipcRenderer.invoke('open-output-folder'),
});
