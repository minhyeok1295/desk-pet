// 화면(renderer)이 쓸 수 있는 기능만 골라서 열어 둠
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
});
