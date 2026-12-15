// Arayüz ile ana süreç arasındaki güvenli köprü
'use strict';
const { contextBridge, ipcRenderer } = require('electron');

const on = (ch) => (fn) => { const h = (_e, d) => fn(d); ipcRenderer.on(ch, h); return () => ipcRenderer.removeListener(ch, h); };

contextBridge.exposeInMainWorld('ritim', {
  home: () => ipcRenderer.invoke('yt:home'),
  explore: () => ipcRenderer.invoke('yt:explore'),
  moods: () => ipcRenderer.invoke('yt:moods'),
  library: () => ipcRenderer.invoke('yt:library'),
  search: (q) => ipcRenderer.invoke('yt:search', q),
  page: (item) => ipcRenderer.invoke('yt:page', item),
  track: (item) => ipcRenderer.invoke('yt:track', item),
  likeId: (a) => ipcRenderer.invoke('yt:likeId', a),
  play: (item) => ipcRenderer.invoke('player:play', item),
  cmd: (cmd, arg) => ipcRenderer.send('player:cmd', { cmd, arg }),
  videoRect: (r) => ipcRenderer.send('ui:videoRect', r),
  overlay: (on) => ipcRenderer.send('ui:overlay', on),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  account: (force) => ipcRenderer.invoke('account:get', force),
  setSettings: (p) => ipcRenderer.invoke('settings:set', p),
  login: () => ipcRenderer.send('app:login'),
  openDevice: (url) => ipcRenderer.send('app:openDevice', url),
  connectCookie: (txt) => ipcRenderer.invoke('auth:cookie', txt),
  openYtm: () => ipcRenderer.send('app:openYtm'),
  openUrl: (u) => ipcRenderer.send('app:openUrl', u),
  copy: (t) => ipcRenderer.invoke('clipboard:write', t),
  extPrepare: () => ipcRenderer.invoke('ext:prepare'),
  extStop: () => ipcRenderer.send('ext:stop'),
  extOpenFolder: () => ipcRenderer.send('ext:openFolder'),
  extCopyPath: () => ipcRenderer.send('ext:copyPath'),
  onLogin: on('login:status'),
  logout: () => ipcRenderer.send('app:logout'),
  mini: () => ipcRenderer.send('win:mini'),
  showMain: () => ipcRenderer.send('win:main'),
  showFull: () => ipcRenderer.send('win:full'),
  closeMini: () => ipcRenderer.send('win:closeMini'),
  onState: on('player:state'),
  onLevels: on('player:levels'),
  onQueue: on('player:queue'),
  onToast: on('ui:toast'),
  update: {
    get: () => ipcRenderer.invoke('update:get'),
    check: () => ipcRenderer.send('update:check'),
    install: () => ipcRenderer.send('update:install'),
    onStatus: on('update:status')
  },
  diagOpen: () => ipcRenderer.invoke('diag:open'),
  diagRead: () => ipcRenderer.invoke('diag:read'),
  pl: { list: (vid) => ipcRenderer.invoke('pl:list', vid), toggle: (a) => ipcRenderer.invoke('pl:toggle', a), create: (a) => ipcRenderer.invoke('pl:create', a), onChanged: (f) => ipcRenderer.on('ui:libChanged', () => f()) },
  sp: {
    status: () => ipcRenderer.invoke('sp:status'),
    login: (clientId) => ipcRenderer.invoke('sp:login', clientId),
    logout: () => ipcRenderer.invoke('sp:logout'),
    list: (kind, id) => ipcRenderer.invoke('sp:list', { kind, id }),
    play: (tracks, index) => ipcRenderer.invoke('sp:play', { tracks, index }),
    onChanged: on('sp:changed'),
    onQueue: on('sp:queue')
  },
  onAuth: on('auth:changed'),
  onRelayout: on('ui:relayout'),
  onReload: on('ui:reload'),
  onSettings: on('settings:changed')
});
