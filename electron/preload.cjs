const { contextBridge, ipcRenderer, webUtils } = require('electron');
const SEND = new Set(['mini:open', 'mini:close', 'mini:state', 'mini:ready', 'mini:cmd', 'mini:pin', 'theme:set']);
contextBridge.exposeInMainWorld('chroma', {
  load: () => ipcRenderer.invoke('lib:get'),
  setRemoved: (ids, removed) => ipcRenderer.invoke('lib:setRemoved', { ids, removed }),
  getLyrics: (s) => ipcRenderer.invoke('lyrics:get', s.path),
  scan: () => ipcRenderer.send('scan:start'),
  addFolder: () => ipcRenderer.send('folders:pick'),
  useMusicFolder: () => ipcRenderer.send('folders:music'),
  scanAll: () => ipcRenderer.send('folders:all'),
  removeFolder: (f) => ipcRenderer.send('folders:remove', f),
  dropPaths: (files) => ipcRenderer.send('folders:drop', Array.from(files).map((f) => webUtils.getPathForFile(f))),
  send: (ch, data) => { if (SEND.has(ch)) ipcRenderer.send(ch, data); },
  on: (channel, cb) => {
    const fn = (_e, data) => cb(data);
    ipcRenderer.on(channel, fn);
    return () => ipcRenderer.removeListener(channel, fn);
  },
});
