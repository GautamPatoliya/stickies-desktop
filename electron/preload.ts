import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('stickies', {
  platform: process.platform,
  invoke: (channel: string, payload?: unknown) => ipcRenderer.invoke(channel, payload),
  sendSync: (channel: string, payload?: unknown) => ipcRenderer.sendSync(channel, payload),
  on: (channel: string, listener: (...args: unknown[]) => void) => {
    const wrapped = (_: Electron.IpcRendererEvent, ...args: unknown[]) => listener(...args);
    ipcRenderer.on(channel, wrapped);
    return () => ipcRenderer.removeListener(channel, wrapped);
  },
});
