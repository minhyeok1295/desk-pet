// Expose only the functions the renderers (overlay, Tasks, Settings) are allowed to use
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  // Shared data store (lives in the main process)
  getState: () => ipcRenderer.sendSync('state:get'),
  patch: p => ipcRenderer.send('state:patch', p),
  patchNow: p => ipcRenderer.sendSync('state:patchSync', p),
  onState: fn => ipcRenderer.on('state:changed', (_e, p) => fn(p)),
  // Game actions are run by the overlay, which owns the game logic
  act: (type, payload) => ipcRenderer.send('act', type, payload),
  onAction: fn => ipcRenderer.on('action', (_e, type, payload) => fn(type, payload)),
  openWindow: kind => ipcRenderer.send('win:open', kind),

  info: () => ipcRenderer.sendSync('app:info'),
  ignoreMouse: on => ipcRenderer.send('win:ignore', on),
  setSize: size => ipcRenderer.send('win:size', size),
  resetPos: () => ipcRenderer.send('win:resetPos'),
  hide: () => ipcRenderer.send('win:hide'),
  toggleDog: () => ipcRenderer.send('win:toggle'),
  quit: () => ipcRenderer.send('app:quit'),
  loginItem: () => ipcRenderer.sendSync('login:get'),
  setLoginItem: on => ipcRenderer.send('login:set', on),
  updateStatus: () => ipcRenderer.sendSync('update:get'),
  checkUpdate: () => ipcRenderer.send('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  onUpdate: fn => ipcRenderer.on('update', (_e, s) => fn(s)),
});
