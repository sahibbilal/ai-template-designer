import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('captureApi', {
  onSetSources: (cb: (sources: { id: string; name: string; thumbnail: string }[]) => void) => {
    ipcRenderer.on('capture-set-sources', (_e, sources: { id: string; name: string; thumbnail: string }[]) => cb(sources));
  },
  submitResult: (dataUrl: string, bounds: { x: number; y: number; width: number; height: number }) => {
    ipcRenderer.send('capture-result', dataUrl, bounds);
  },
  cancel: () => ipcRenderer.send('capture-cancel'),
});
