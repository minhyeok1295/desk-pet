// Expose only the functions the renderer is allowed to use
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desk', {
  load: () => ipcRenderer.sendSync('state:load'),
  save: s => ipcRenderer.send('state:save', s),
  saveNow: s => ipcRenderer.sendSync('state:saveSync', s),
  info: () => ipcRenderer.sendSync('app:info'),
  ignoreMouse: on => ipcRenderer.send('win:ignore', on),
  setSize: size => ipcRenderer.send('win:size', size),
  resetPos: () => ipcRenderer.send('win:resetPos'),
  hide: () => ipcRenderer.send('win:hide'),
  quit: () => ipcRenderer.send('app:quit'),
  onCommand: fn => ipcRenderer.on('cmd', (_e, c) => fn(c)),
  loginItem: () => ipcRenderer.sendSync('login:get'),
  setLoginItem: on => ipcRenderer.send('login:set', on),
  updateStatus: () => ipcRenderer.sendSync('update:get'),
  checkUpdate: () => ipcRenderer.send('update:check'),
  installUpdate: () => ipcRenderer.send('update:install'),
  onUpdate: fn => ipcRenderer.on('update', (_e, s) => fn(s)),
});
