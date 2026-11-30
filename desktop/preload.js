'use strict';
// Lo que la página de MixUp puede pedirle a la app de escritorio
const { contextBridge, ipcRenderer } = require('electron');
// macOS: the window has no system title bar; the page leaves room for the
// traffic lights (html.mac-frameless) from the first moment
if (process.platform === 'darwin') {
  const mark = () => document.documentElement.classList.add('mac-frameless');
  if (document.documentElement) mark();
  else { const mo = new MutationObserver(() => { if (document.documentElement) { mo.disconnect(); mark(); } }); mo.observe(document, { childList: true }); }
}
contextBridge.exposeInMainWorld('MixUpShell', {
  platform: process.platform,
  // macOS: the middle (px from the top) of the page's top bar, where the traffic lights go
  macBar: mid => ipcRenderer.send('shell-macbar', mid),
  info: () => ipcRenderer.invoke('shell', 'info'),
  setIcon: name => ipcRenderer.invoke('shell', 'icon', name),
  check: () => ipcRenderer.invoke('shell', 'check'),
  install: () => ipcRenderer.invoke('shell', 'install'),
  download: () => ipcRenderer.invoke('shell', 'download'),
  state: () => ipcRenderer.invoke('shell', 'state'),
  // window: 'min' | 'max' (toggle) | 'close' | '' (just the state) → { max, full }
  win: what => ipcRenderer.invoke('shell', 'win', what || ''),
  // moving the window from the page's top: 'start' | 'move' | 'end', screen x, y (and where across it was grabbed, 0..1)
  drag: (phase, x, y, rel) => ipcRenderer.send('shell-drag', phase, x, y, rel),
  onWin: cb => { const f = (_e, s) => cb(s); ipcRenderer.on('shell-win', f); return () => ipcRenderer.removeListener('shell-win', f); },
  onUpdate: cb => { const f = (_e, s) => cb(s); ipcRenderer.on('shell-update', f); return () => ipcRenderer.removeListener('shell-update', f); },
});
