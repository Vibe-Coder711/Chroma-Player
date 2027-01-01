const { app, BrowserWindow, ipcMain, protocol, net, Menu, screen, nativeImage, dialog } = require('electron');
const os = require('os');
const { Readable } = require('stream');
const path = require('path');
const fs = require('fs');
const fsp = fs.promises;
const crypto = require('crypto');
const { pathToFileURL } = require('url');

// Keep the library, covers and favorites from the earlier "Nova Player" version
for (const old of ['Nova Player', 'nova-player']) {
  const dir = path.join(app.getPath('appData'), old);
  if (fs.existsSync(path.join(dir, 'library.json'))) { app.setPath('userData', dir); break; }
}

// Same id as the installer's shortcuts, so the taskbar shows our icon
app.setAppUserModelId('com.faizullah.nova');
// The icon is a real file next to the app (Windows cannot reliably read it from inside the app package)
const APP_ICON = app.isPackaged ? path.join(process.resourcesPath, 'icon.ico') : path.join(__dirname, '..', 'build', 'icon.ico');

protocol.registerSchemesAsPrivileged([
  { scheme: 'media', privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true, bypassCSP: true } },
]);

// Only formats the built-in player engine can play
const AUDIO_EXT = new Set(['.mp3', '.flac', '.wav', '.m4a', '.aac', '.ogg', '.oga', '.opus']);
// Folders that never hold your music
const SKIP_DIRS = new Set([
  'windows', 'program files', 'program files (x86)', 'programdata', 'appdata',
  'system volume information', 'node_modules', 'windows.old', 'msocache',
  'recovery', 'perflogs', 'intel', 'amd', 'nvidia', 'steamapps', 'epic games', 'windowsapps',
  'temp', 'tmp', 'site-packages', '__pycache__', 'venv', 'miniconda3', 'anaconda3',
]);
const MIN_SIZE = 150 * 1024; // skip tiny clips (system sounds, notifications)

let win = null;
let library = { songs: {} };
let libFile, coverDir, thumbDir;
let scanning = false;
let again = false;
let saveTimer = null;

function loadLibrary() {
  try { library = JSON.parse(fs.readFileSync(libFile, 'utf8')); } catch { library = { songs: {} }; }
  if (!library.songs) library.songs = {};
  // the old version searched the whole PC, so keep doing that for an existing library
  if (!library.folders) library.folders = Object.keys(library.songs).length ? ['*'] : [];
}
function saveLibrary() {
  clearTimeout(saveTimer);
  try { fs.writeFileSync(libFile, JSON.stringify(library)); } catch (e) { console.error('save failed', e); }
}
function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(saveLibrary, 2000); }

function getDrives() {
  const out = [];
  for (let c = 67; c <= 90; c++) { // C..Z
    const root = String.fromCharCode(c) + ':\\';
    try { if (fs.existsSync(root)) out.push(root); } catch {}
  }
  return out;
}

const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };

async function parseSong(mm, file) {
  const st = await fsp.stat(file);
  if (st.size < MIN_SIZE) return null;
  const meta = await mm.parseFile(file, { duration: true, skipPostHeaders: true });
  const c = meta.common, f = meta.format;
  let cover = null;
  const pic = c.picture && c.picture[0];
  if (pic && pic.data) {
    const hash = crypto.createHash('sha1').update(pic.data).digest('hex').slice(0, 16);
    const cp = path.join(coverDir, hash + '.jpg');
    if (!fs.existsSync(cp)) {
      let out = null;
      try {
        const img = nativeImage.createFromBuffer(Buffer.from(pic.data));
        if (!img.isEmpty()) {
          const sz = img.getSize(), sc = Math.min(1, 640 / Math.max(sz.width, sz.height));
          out = (sc < 1 ? img.resize({ width: Math.round(sz.width * sc), height: Math.round(sz.height * sc), quality: 'good' }) : img).toJPEG(86);
        }
      } catch {}
      await fsp.writeFile(cp, out || Buffer.from(pic.data));
    }
    cover = cp;
  }
  const codec = (f.codec || f.container || path.extname(file).slice(1)).toString();
  return {
    id: crypto.createHash('sha1').update(file).digest('hex').slice(0, 12),
    path: file,
    title: c.title || path.basename(file, path.extname(file)),
    artist: c.artist || c.albumartist || 'Unknown Artist',
    album: c.album || 'Unknown Album',
    year: c.year || null,
    genre: (c.genre && c.genre[0]) || null,
    track: (c.track && c.track.no) || null,
    duration: f.duration || 0,
    codec,
    container: f.container || '',
    bitrate: f.bitrate ? Math.round(f.bitrate / 1000) : null,
    sampleRate: f.sampleRate || null,
    bitDepth: f.bitsPerSample || null,
    channels: f.numberOfChannels || null,
    lossless: !!f.lossless,
    size: st.size,
    cover,
    addedAt: Date.now(),
  };
}

const under = (file, root) => file.toLowerCase().startsWith(root.replace(/[\\/]*$/, path.sep).toLowerCase());
const snapshot = () => ({ songs: Object.values(library.songs), folders: library.folders });
const sendAll = () => send('lib:reset', snapshot());

function addFolders(list) {
  let added = false;
  for (const f of list) {
    try { if (!fs.statSync(f).isDirectory()) continue; } catch { continue; }
    if (!library.folders.includes(f)) { library.folders.push(f); added = true; }
  }
  if (!added) return;
  saveLibrary(); sendAll(); scan(true);
}
// Takes a folder out of Chroma. Nothing on the PC is deleted.
function removeFolder(f) {
  library.folders = library.folders.filter((x) => x !== f);
  const keep = library.folders;
  for (const [file] of Object.entries(library.songs)) {
    if (!keep.includes('*') && !keep.some((r) => under(file, r))) delete library.songs[file];
  }
  saveLibrary(); sendAll();
}

async function scan(force) {
  if (scanning) { if (force) again = true; return; }
  const fresh = Date.now() - (library.lastScan || 0) < 30 * 60 * 1000;
  if (!force && fresh && Object.keys(library.songs).length) { send('scan:done', { seen: 0, added: 0 }); return; }
  scanning = true;
  try { os.setPriority(process.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch {}
  let dirCount = 0;
  const mm = await import('music-metadata');
  const known = new Set(Object.keys(library.songs));
  const chosen = library.folders.includes('*') ? getDrives() : library.folders;
  const roots = chosen.filter((r) => fs.existsSync(r)); // an unplugged drive is left alone
  const stack = roots.slice();
  const found = new Set();
  let seen = 0, added = 0, lastProg = 0, lastFlush = Date.now();
  let batch = [];
  const pending = new Set();

  const flush = () => {
    if (batch.length) { send('scan:batch', batch); batch = []; saveSoon(); }
    lastFlush = Date.now();
  };
  const progress = (dir) => {
    const now = Date.now();
    if (now - lastProg > 150) { lastProg = now; send('scan:progress', { dir, seen, added }); }
  };

  const enqueue = async (file) => {
    const p = parseSong(mm, file)
      .then((s) => {
        if (s && !library.songs[file] && (library.folders.includes('*') || library.folders.some((r) => under(file, r)))) { library.songs[file] = s; batch.push(s); added++; }
      })
      .catch(() => {})
      .finally(() => pending.delete(p));
    pending.add(p);
    if (pending.size >= 4) await Promise.race(pending);
    if (batch.length >= 40 || Date.now() - lastFlush > 600) flush();
  };

  try {
    while (stack.length) {
      const dir = stack.pop();
      progress(dir);
      if (++dirCount % 40 === 0) await new Promise((r) => setTimeout(r, 2)); // be gentle on the disk/CPU
      let ents;
      try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of ents) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          const n = e.name.toLowerCase();
          if (SKIP_DIRS.has(n) || n.startsWith('$') || n.startsWith('.')) continue;
          stack.push(full);
        } else if (e.isFile() && AUDIO_EXT.has(path.extname(e.name).toLowerCase())) {
          seen++;
          found.add(full);
          if (!known.has(full)) await enqueue(full);
        }
      }
    }
    await Promise.all(pending);
    let changed = false;
    for (const s of Object.values(library.songs)) {
      if (!roots.some((r) => under(s.path, r))) continue;
      const gone = !found.has(s.path) && !fs.existsSync(s.path);
      if (!!s.missing !== gone) { s.missing = gone; changed = true; }
    }
    if (changed) { flush(); sendAll(); }
  } finally {
    flush();
    library.lastScan = Date.now();
    saveLibrary();
    scanning = false;
    try { os.setPriority(process.pid, os.constants.priority.PRIORITY_NORMAL); } catch {}
    send('scan:done', { seen, added });
    if (again) { again = false; setTimeout(() => scan(true), 0); }
  }
}

let mini = null;
let lastState = null;

function loadView(w, hash) {
  if (process.env.NOVA_DEV) w.loadURL('http://localhost:5173' + (hash ? '#' + hash : ''));
  else w.loadFile(path.join(__dirname, '..', 'dist', 'index.html'), hash ? { hash } : undefined);
}

// Small cached thumbnails: cover art in the lists never loads at full size (saves RAM)
async function getThumb(p, size) {
  try {
    const tp = path.join(thumbDir, path.basename(p, path.extname(p)) + '_' + size + '.jpg');
    if (fs.existsSync(tp)) return tp;
    const img = nativeImage.createFromPath(p);
    if (img.isEmpty()) return p;
    const sz = img.getSize(), sc = Math.min(1, size / Math.max(sz.width, sz.height));
    const out = sc < 1 ? img.resize({ width: Math.round(sz.width * sc), height: Math.round(sz.height * sc), quality: 'good' }) : img;
    await fsp.writeFile(tp, out.toJPEG(80));
    return tp;
  } catch { return p; }
}

const MIME = { '.mp3': 'audio/mpeg', '.flac': 'audio/flac', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg' };

// Sends the song with its exact size and supports "give me the part from here", so length and seeking work.
async function serveAudio(file, range) {
  const { size } = await fsp.stat(file);
  let start = 0, end = size - 1;
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])); }
    else if (m[2]) start = Math.max(0, size - Number(m[2]));
  }
  if (start > end) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  const headers = { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': String(end - start + 1), 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' };
  if (m) headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  return new Response(Readable.toWeb(fs.createReadStream(file, { start, end })), { status: m ? 206 : 200, headers });
}

function createWindow() {
  const d = screen.getPrimaryDisplay().size;
  // The window may shrink down to 1/4 of the display, both ways
  const minW = Math.max(240, Math.floor(d.width / 4));
  const minH = Math.max(160, Math.floor(d.height / 4));
  win = new BrowserWindow({
    width: Math.max(minW, Math.min(1320, Math.round(d.width * 0.85))),
    height: Math.max(minH, Math.min(820, Math.round(d.height * 0.85))),
    minWidth: minW, minHeight: minH,
    backgroundColor: '#0f0b08', autoHideMenuBar: true, title: 'Chroma', icon: APP_ICON,
    titleBarStyle: 'hidden', titleBarOverlay: { color: '#0f0b08', symbolColor: '#f2e6d8', height: 48 },
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  loadView(win);
  win.on('closed', () => { win = null; if (mini && !mini.isDestroyed()) mini.close(); });
}

function restoreMain() {
  if (win && !win.isDestroyed()) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); }
}

function openMini() {
  if (mini && !mini.isDestroyed()) { mini.show(); return; }
  const wa = screen.getPrimaryDisplay().workArea;
  const w = 380, h = 140;
  mini = new BrowserWindow({
    width: w, height: h, x: wa.x + wa.width - w - 16, y: wa.y + wa.height - h - 16,
    minWidth: 260, minHeight: 96, frame: false, alwaysOnTop: true, resizable: true,
    maximizable: false, fullscreenable: false, skipTaskbar: true, show: false,
    backgroundColor: '#0f0b08', title: 'Chroma Mini', icon: APP_ICON,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  mini.setAlwaysOnTop(true, 'floating');
  loadView(mini, 'mini');
  mini.once('ready-to-show', () => { mini.show(); send('mini:visible', true); });
  mini.on('closed', () => { mini = null; send('mini:visible', false); restoreMain(); });
  if (win && !win.isDestroyed()) win.minimize();
}

app.whenReady().then(() => {
  libFile = path.join(app.getPath('userData'), 'library.json');
  coverDir = path.join(app.getPath('userData'), 'covers');
  thumbDir = path.join(app.getPath('userData'), 'thumbs');
  fs.mkdirSync(coverDir, { recursive: true });
  fs.mkdirSync(thumbDir, { recursive: true });
  loadLibrary();
  Menu.setApplicationMenu(null);

  protocol.handle('media', async (req) => {
    try {
      const u = new URL(req.url);
      const p = decodeURIComponent(u.pathname.slice(1));
      const okAudio = AUDIO_EXT.has(path.extname(p).toLowerCase());
      const okCover = path.resolve(p).startsWith(path.resolve(coverDir));
      if (!okAudio && !okCover) return new Response('Forbidden', { status: 403 });
      if (!okCover) return serveAudio(p, req.headers.get('range'));
      let file = p, hdrs = req.headers;
      if (okCover) { file = await getThumb(p, Number(u.searchParams.get('s')) || 480); hdrs = {}; }
      const r = await net.fetch(pathToFileURL(file).toString(), { headers: hdrs });
      const h = new Headers(r.headers);
      h.set('Access-Control-Allow-Origin', '*');
      if (okCover) h.set('Cache-Control', 'max-age=31536000');
      return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  ipcMain.handle('lib:get', () => snapshot());
  ipcMain.on('folders:pick', async () => {
    const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'multiSelections'], title: 'Choose your music folders' });
    if (!r.canceled) addFolders(r.filePaths);
  });
  ipcMain.on('folders:music', () => addFolders([app.getPath('music')]));
  ipcMain.on('folders:all', () => { if (!library.folders.includes('*')) library.folders.push('*'); saveLibrary(); sendAll(); scan(true); });
  ipcMain.on('folders:drop', (_e, list) => addFolders(Array.isArray(list) ? list : []));
  ipcMain.on('folders:remove', (_e, f) => removeFolder(f));
  ipcMain.handle('lyrics:get', async (_e, p) => {
    try {
      if (!AUDIO_EXT.has(path.extname(p).toLowerCase())) return null;
      return await fsp.readFile(p.replace(/\.[^.\\/]+$/, '.lrc'), 'utf8');
    } catch { return null; }
  });
  ipcMain.on('mini:open', openMini);
  ipcMain.on('mini:close', () => { if (mini && !mini.isDestroyed()) mini.close(); });
  ipcMain.on('mini:state', (_e, st) => { lastState = st; if (mini && !mini.isDestroyed()) mini.webContents.send('mini:state', st); });
  ipcMain.on('mini:ready', () => { if (mini && !mini.isDestroyed() && lastState) mini.webContents.send('mini:state', lastState); });
  ipcMain.on('mini:cmd', (_e, c) => { if (win && !win.isDestroyed()) win.webContents.send('mini:cmd', c); });
  ipcMain.on('mini:pin', (_e, v) => { if (mini && !mini.isDestroyed()) mini.setAlwaysOnTop(!!v, 'floating'); });
  ipcMain.on('scan:start', () => scan(true));
  // "Remove from app" only hides the song inside Nova. The file on the PC is never touched.
  ipcMain.handle('lib:setRemoved', (_e, { ids, removed }) => {
    const set = new Set(ids); let n = 0;
    for (const s of Object.values(library.songs)) if (set.has(s.id)) { s.removed = !!removed; n++; }
    saveSoon(); return n;
  });
  ipcMain.on('theme:set', (_e, t) => {
    if (win && !win.isDestroyed() && win.setTitleBarOverlay) {
      try { win.setTitleBarOverlay({ color: t.color, symbolColor: t.symbol, height: 48 }); } catch {}
    }
    if (win && !win.isDestroyed()) win.setBackgroundColor(t.color);
  });

  createWindow();
  win.webContents.once('did-finish-load', () => setTimeout(() => scan(false), 2500));
});

app.on('before-quit', saveLibrary);
app.on('window-all-closed', () => app.quit());
