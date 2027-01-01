import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StaggeredMenu } from './components/bits/StaggeredMenu.jsx';
import ElasticSlider from './components/bits/ElasticSlider.jsx';
import Page, { TITLES, ICONS, sortSongs } from './pages.jsx';
import Cover, { Backdrop } from './components/Cover.jsx';
import Icon from './components/Icon.jsx';
import Seek from './components/Seek.jsx';
import Intro from './components/Intro.jsx';
import Player, { Controls } from './components/Player.jsx';
import AddSongs from './components/AddSongs.jsx';
import { Menu, Toast, Dialog } from './components/Overlays.jsx';
import { EQ_FREQS, PRESETS } from './components/Equalizer.jsx';
import { api, isAndroid } from './platform.js';
import { setMotion, cssSpring, time } from './motion.js';
import icon from './assets/icon.png';

const load = (k, d) => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } };
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const DEFAULTS = { theme: 'dark', backdrop: true, character: 'springy', speed: 'normal', intro: true, resume: true };
const CHROME = { light: { color: '#f4eadf', symbol: '#24140a' }, dark: { color: '#0f0b08', symbol: '#f2e6d8' } };
const NAV = ['home', 'songs', 'albums', 'artists', 'folders', 'playlists', 'favorites', 'recent', 'queue', 'playing', 'settings'];
const MENU_ITEMS = NAV.map((p) => ({ label: TITLES[p], ariaLabel: TITLES[p], link: '#/' + p, icon: <Icon name={ICONS[p]} size={22} /> }));
const readRoute = () => {
  const [a, b, c] = window.location.hash.replace(/^#\/?/, '').split('/');
  if (a === 'group' && b && c !== undefined) return { page: b === 'playlist' ? 'playlists' : b === 'folder' ? 'folders' : b + 's', group: { kind: b, name: decodeURIComponent(c) } };
  return { page: NAV.includes(a) ? a : 'home', group: null };
};

export default function App() {
  const [songs, setSongs] = useState([]);
  const [folders, setFolders] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [needPermission, setNeedPermission] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [route, setRoute] = useState(readRoute);
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState('title');
  const [currentId, setCurrentId] = useState(null);
  const [playing, setPlaying] = useState(false);
  const [dur, setDur] = useState(0);
  const [volume, setVolume] = useState(() => Number(localStorage.getItem('nova.vol') ?? 0.8));
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState('off');
  const [analyser, setAnalyser] = useState(null);
  const [favs, setFavs] = useState(() => new Set(load('nova.favs', [])));
  const [playlists, setPlaylists] = useState(() => load('chroma.playlists', []));
  const [recent, setRecent] = useState(() => load('chroma.recent', []));
  const [queue, setQueue] = useState([]);
  const [eq, setEq] = useState(() => load('nova.eq', { on: true, preset: 'Flat', gains: PRESETS.Flat }));
  const [settings, setSettings] = useState(() => ({ ...DEFAULTS, ...load('chroma.look', {}) }));
  const [active, setActive] = useState(true);
  const [miniOpen, setMiniOpen] = useState(false);
  const [sleepEnd, setSleepEnd] = useState(null);
  const [menu, setMenu] = useState(null);
  const [toast, setToast] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [intro, setIntro] = useState(() => ({ ...DEFAULTS, ...load('chroma.look', {}) }).intro);
  const [, setTick] = useState(0);
  const [from, setFrom] = useState('Your library');
  const [adding, setAdding] = useState(null); // playlist id while picking songs

  const audioRef = useRef(null);
  const searchRef = useRef(null);
  const mainRef = useRef(null);
  const graph = useRef({ ctx: null, src: null, an: null, bands: [] });
  const playContext = useRef([]); // ids of the list the current song was started from
  const historyRef = useRef([]);
  const fails = useRef(0);
  const resumed = useRef(false);
  const eqRef = useRef(eq);
  eqRef.current = eq;

  // ---------- library ----------
  useEffect(() => {
    const offs = [
      api.on('scan:batch', (b) => setSongs((prev) => prev.concat(b))),
      api.on('scan:progress', () => setScanning(true)),
      api.on('scan:done', () => setScanning(false)),
      api.on('lib:reset', (d) => { setSongs(d.songs); setFolders(d.folders); setNeedPermission(false); }),
      api.on('need-permission', () => setNeedPermission(true)),
      api.on('mini:visible', setMiniOpen),
    ];
    api.load().then((d) => { setSongs(d.songs); setFolders(d.folders); setLoaded(true); });
    return () => offs.forEach((f) => f && f());
  }, []);

  const byId = useMemo(() => new Map(songs.map((s) => [s.id, s])), [songs]);
  const lib = useMemo(() => songs.filter((s) => !s.removed && !s.missing), [songs]);
  const hidden = useMemo(() => songs.filter((s) => s.removed), [songs]);
  const missing = useMemo(() => songs.filter((s) => s.missing && !s.removed).length, [songs]);
  const recentSongs = useMemo(() => recent.map((id) => byId.get(id)).filter((s) => s && !s.removed && !s.missing), [recent, byId]);
  const current = currentId ? byId.get(currentId) : null;

  // ---------- routing (the phone's back button works too) ----------
  useEffect(() => { const on = () => { setRoute(readRoute()); setQuery(''); }; window.addEventListener('hashchange', on); return () => window.removeEventListener('hashchange', on); }, []);
  const go = useCallback((page) => { setQuery(''); window.location.hash = '/' + page; }, []);
  const openGroup = useCallback((kind, name) => { setQuery(''); window.location.hash = `/group/${kind}/${encodeURIComponent(name)}`; }, []);
  const playerOpen = route.page === 'playing';
  const behind = useRef({ page: 'home', group: null });
  if (!playerOpen) behind.current = route;
  const { page, group } = behind.current;
  useEffect(() => { // content arrives with the panel spring
    const s = cssSpring('panel');
    if (!s.ms || !mainRef.current) return;
    mainRef.current.animate([{ transform: 'scale(.97)' }, { transform: 'scale(1)' }], { duration: s.ms, easing: s.easing });
    mainRef.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: time('content_in'), easing: 'ease-out' });
  }, [behind.current.page, behind.current.group && behind.current.group.name]);

  const view = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (q) return { page, query: q, songs: lib.filter((s) => `${s.title} ${s.artist} ${s.album} ${s.genre || ''} ${s.path}`.toLowerCase().includes(q)) };
    if (group) {
      let list = [];
      if (group.kind === 'album' || group.kind === 'artist') list = sortSongs(lib.filter((s) => s[group.kind] === group.name), 'album');
      else if (group.kind === 'folder') list = sortSongs(group.name === '*' ? lib : lib.filter((s) => s.path.startsWith(group.name) && /[\\/]/.test(s.path.charAt(group.name.replace(/[\\/]$/, '').length))), 'title');
      else list = ((playlists.find((p) => p.id === group.name) || {}).ids || []).map((id) => byId.get(id)).filter((s) => s && !s.removed && !s.missing);
      return { page, group, songs: list };
    }
    const list = page === 'favorites' ? lib.filter((s) => favs.has(s.id)) : page === 'recent' ? recentSongs : page === 'songs' ? lib : [];
    return { page, songs: list };
  }, [query, group, page, lib, favs, recentSongs, playlists, byId]);
  const title = query ? 'Search' : group ? (group.kind === 'playlist' ? (playlists.find((p) => p.id === group.name) || {}).name || 'Playlist' : group.name === '*' ? 'Whole PC' : group.name.split(/[\\/]/).filter(Boolean).pop() || group.name) : TITLES[page];

  // always-fresh values for event handlers
  const live = useRef({});
  live.current = { currentId, shuffle, repeat, queue, byId, favs, playing, dur, lib, view, group };

  // ---------- audio engine: source -> (10-band EQ, only when used) -> analyser -> speakers ----------
  const wire = () => {
    const g = graph.current;
    if (!g.ctx) return;
    const e = eqRef.current;
    g.src.disconnect(); g.bands.forEach((b) => b.disconnect());
    if (e.on && e.gains.some((x) => x !== 0)) {
      let node = g.src;
      g.bands.forEach((b, i) => { b.gain.value = e.gains[i]; node.connect(b); node = b; });
      node.connect(g.an);
    } else g.src.connect(g.an);
  };
  const ensureAudio = () => {
    const g = graph.current;
    if (!g.ctx) {
      g.ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' });
      g.src = g.ctx.createMediaElementSource(audioRef.current);
      g.an = g.ctx.createAnalyser(); g.an.fftSize = 256; g.an.smoothingTimeConstant = 0.82;
      g.bands = EQ_FREQS.map((f, i) => {
        const b = g.ctx.createBiquadFilter();
        b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
        b.frequency.value = f; b.Q.value = 1.1;
        return b;
      });
      g.an.connect(g.ctx.destination);
      wire();
      setAnalyser(g.an);
    }
    if (g.ctx.state === 'suspended') g.ctx.resume();
  };
  useEffect(() => { wire(); save('nova.eq', eq); }, [eq]);

  const playSong = useCallback((id, pushHistory = true) => {
    const song = live.current.byId.get(id);
    if (!song) return;
    if (pushHistory && live.current.currentId && live.current.currentId !== id) historyRef.current.push(live.current.currentId);
    if (historyRef.current.length > 200) historyRef.current.shift();
    ensureAudio();
    const a = audioRef.current;
    a.src = api.audioUrl(song);
    a.play().catch(() => {});
    live.current.currentId = id;
    setCurrentId(id);
    setRecent((r) => { const n = [id, ...r.filter((x) => x !== id)].slice(0, 100); save('chroma.recent', n); return n; });
  }, []);
  const playList = useCallback((list, id, shuffled, name) => {
    setFrom(name || 'Your library');
    playContext.current = list.map((s) => s.id);
    if (shuffled !== undefined) setShuffle(!!shuffled);
    playSong(id);
  }, [playSong]);

  const step = useCallback((dir) => {
    const { currentId, shuffle, repeat, queue, byId, lib } = live.current;
    if (dir > 0 && queue.length) {
      const [next, ...rest] = queue;
      live.current.queue = rest; setQueue(rest);
      return playSong(next);
    }
    const ok = (id) => byId.get(id) && !byId.get(id).removed && !byId.get(id).missing;
    let ids = playContext.current.filter(ok);
    if (!ids.length) ids = lib.map((s) => s.id);
    if (!ids.length) return;
    if (dir < 0) {
      if (audioRef.current.currentTime > 3) { audioRef.current.currentTime = 0; return; }
      const prev = historyRef.current.pop();
      if (prev && ok(prev)) return playSong(prev, false);
    }
    const i = ids.indexOf(currentId);
    let n;
    if (shuffle && ids.length > 1) { do { n = Math.floor(Math.random() * ids.length); } while (n === i); }
    else {
      n = i + dir;
      if (n >= ids.length) { if (repeat === 'all') n = 0; else { setPlaying(false); return; } }
      if (n < 0) n = 0;
    }
    playSong(ids[n], dir > 0);
  }, [playSong]);

  const toggle = useCallback(() => {
    const a = audioRef.current;
    if (!live.current.currentId) { const l = live.current.view.songs.length ? live.current.view.songs : live.current.lib; if (l[0]) playList(l, l[0].id); return; }
    ensureAudio();
    if (a.paused) a.play().catch(() => {}); else a.pause();
  }, [playList]);
  const seek = useCallback((t) => { audioRef.current.currentTime = t; }, []);

  useEffect(() => {
    const a = audioRef.current;
    const handlers = {
      play: () => setPlaying(true),
      playing: () => { fails.current = 0; },
      pause: () => setPlaying(false),
      loadedmetadata: () => setDur(a.duration),
      ended: () => { if (live.current.repeat === 'one') { a.currentTime = 0; a.play(); } else step(1); },
      error: () => {
        const s = live.current.byId.get(live.current.currentId);
        setToast({ text: `Can't play “${s ? s.title : 'this file'}”. It may be moved or damaged.` });
        if (++fails.current < 4) step(1);
      },
    };
    Object.entries(handlers).forEach(([n, f]) => a.addEventListener(n, f));
    return () => Object.entries(handlers).forEach(([n, f]) => a.removeEventListener(n, f));
  }, [step]);
  useEffect(() => { audioRef.current.volume = volume; localStorage.setItem('nova.vol', volume); }, [volume]);

  // ---------- favorites, queue, playlists, hiding ----------
  const toggleFav = useCallback((id) => {
    if (!id) return;
    setFavs((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); save('nova.favs', [...n]); return n; });
  }, []);
  const updatePlaylists = (fn) => setPlaylists((p) => { const n = fn(p); save('chroma.playlists', n); return n; });
  const newPlaylist = (firstId) => setDialog({ title: 'New playlist', input: true, ok: 'Create', onOk: (name) => updatePlaylists((p) => [...p, { id: 'p' + Date.now(), name, ids: firstId ? [firstId] : [] }]) });
  const renamePlaylist = (pl) => setDialog({ title: 'Rename playlist', input: true, value: pl.name, ok: 'Save', onOk: (name) => updatePlaylists((p) => p.map((x) => (x.id === pl.id ? { ...x, name } : x))) });
  const deletePlaylist = (pl) => setDialog({ title: `Delete “${pl.name}”?`, body: 'Your music files are not affected.', ok: 'Delete', onOk: () => updatePlaylists((p) => p.filter((x) => x.id !== pl.id)) });
  const setRemoved = useCallback((song, removed) => {
    api.setRemoved([song.id], removed);
    setSongs((prev) => prev.map((s) => (s.id === song.id ? { ...s, removed } : s)));
    setQueue((q) => q.filter((x) => x !== song.id));
    setToast(removed ? { text: `Hid “${song.title}”. The file stays on your device.`, action: 'Undo', undo: song } : { text: `Restored “${song.title}”.` });
  }, []);
  const moveQueue = (i, d) => setQueue((q) => { const n = q.slice(); [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const playQueued = (id) => { setQueue((q) => q.filter((x) => x !== id)); playSong(id); };

  // ---------- song menu ----------
  const openMenu = useCallback((e, song) => { const r = e.currentTarget.getBoundingClientRect(); setMenu({ song, x: r.right, y: r.bottom }); }, []);
  const inPlaylist = group && group.kind === 'playlist' ? group.name : null;
  const menuItems = menu ? [
    ['next', 'Play next', <Icon key="i" name="skip-forward" size={16} />],
    ['queue', 'Add to queue', <Icon key="i" name="list" size={16} />],
    ['fav', favs.has(menu.song.id) ? 'Remove favorite' : 'Add to favorites', <Icon key="i" name="heart" size={16} active={favs.has(menu.song.id)} />],
    ...playlists.slice(0, 6).map((p) => ['pl:' + p.id, 'Add to ' + p.name, <Icon key="i" name="list-music" size={16} />]),
    ['newpl', 'New playlist…', <Icon key="i" name="plus" size={16} />],
    ...(inPlaylist ? [['unpl', 'Remove from this playlist', <Icon key="i" name="x" size={16} />]] : []),
    ['hide', 'Hide from library', <Icon key="i" name="eye-off" size={16} />, true],
  ] : [];
  const onMenuClose = (key) => {
    const song = menu && menu.song;
    setMenu(null);
    if (!key || !song) return;
    if (key === 'next') setQueue((q) => [song.id, ...q.filter((x) => x !== song.id)]);
    else if (key === 'queue') setQueue((q) => (q.includes(song.id) ? q : [...q, song.id]));
    else if (key === 'fav') toggleFav(song.id);
    else if (key === 'newpl') newPlaylist(song.id);
    else if (key === 'unpl') updatePlaylists((p) => p.map((x) => (x.id === inPlaylist ? { ...x, ids: x.ids.filter((i) => i !== song.id) } : x)));
    else if (key === 'hide') setRemoved(song, true);
    else if (key.startsWith('pl:')) updatePlaylists((p) => p.map((x) => (x.id === key.slice(3) && !x.ids.includes(song.id) ? { ...x, ids: [...x.ids, song.id] } : x)));
  };

  // ---------- settings ----------
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = settings.theme;
    setMotion(settings.character, settings.speed);
    save('chroma.look', settings);
    api.send('theme:set', CHROME[settings.theme]);
  }, [settings]);
  useEffect(() => {
    const upd = () => setActive(document.visibilityState === 'visible' && (isAndroid || document.hasFocus()));
    window.addEventListener('focus', upd); window.addEventListener('blur', upd); document.addEventListener('visibilitychange', upd);
    upd();
    return () => { window.removeEventListener('focus', upd); window.removeEventListener('blur', upd); document.removeEventListener('visibilitychange', upd); };
  }, []);
  useEffect(() => { document.documentElement.dataset.active = active ? '1' : '0'; }, [active]);

  // ---------- resume last song (paused) ----------
  useEffect(() => {
    if (resumed.current || !songs.length) return;
    const id = localStorage.getItem('nova.last');
    const s = id && byId.get(id);
    if (!s) return;
    resumed.current = true;
    if (!settings.resume || live.current.currentId) return;
    const t = Number(localStorage.getItem('nova.lastT') || 0);
    const a = audioRef.current;
    a.src = api.audioUrl(s);
    a.addEventListener('loadedmetadata', () => { a.currentTime = t; }, { once: true });
    setCurrentId(id);
  }, [songs, byId]);
  useEffect(() => { if (currentId) localStorage.setItem('nova.last', currentId); }, [currentId]);
  useEffect(() => { const i = setInterval(() => { if (live.current.playing) localStorage.setItem('nova.lastT', audioRef.current.currentTime); }, 8000); return () => clearInterval(i); }, []);

  // ---------- sleep timer ----------
  useEffect(() => {
    if (!sleepEnd) return;
    const i = setInterval(() => { setTick((t) => t + 1); if (Date.now() >= sleepEnd) { audioRef.current.pause(); setSleepEnd(null); } }, 5000);
    return () => clearInterval(i);
  }, [sleepEnd]);
  const sleepLeft = sleepEnd ? Math.max(1, Math.ceil((sleepEnd - Date.now()) / 60000)) : 0;
  const cycleSleep = () => { const next = [15, 30, 60].find((m) => m > sleepLeft); setSleepEnd(next ? Date.now() + next * 60000 : null); };

  // ---------- media keys ----------
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    ms.setActionHandler('play', toggle); ms.setActionHandler('pause', toggle);
    ms.setActionHandler('nexttrack', () => step(1)); ms.setActionHandler('previoustrack', () => step(-1));
  }, [toggle, step]);
  useEffect(() => {
    if (!current) return;
    document.title = `${current.title} — ${current.artist}`;
    let url;
    api.getCover(current, 480).then(async (u) => {
      if (u && u.startsWith('media:')) { url = URL.createObjectURL(await (await fetch(u)).blob()); u = url; } // Windows media panel needs a blob link
      if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: current.title, artist: current.artist, album: current.album, artwork: u ? [{ src: u }] : [] });
    }).catch(() => {});
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [current && current.id]);

  // ---------- Windows mini player ----------
  const pushMini = () => {
    const s = live.current.byId.get(live.current.currentId);
    api.send('mini:state', { title: s && s.title, artist: s && s.artist, cover: s && s.cover, fav: !!(s && live.current.favs.has(s.id)), playing: live.current.playing, time: audioRef.current.currentTime, dur: live.current.dur, theme: document.documentElement.dataset.theme });
  };
  useEffect(() => { if (miniOpen) pushMini(); }, [miniOpen, current, playing, dur, favs]);
  useEffect(() => {
    if (!miniOpen) return;
    const a = audioRef.current; let last = 0;
    const on = () => { const n = Date.now(); if (n - last > 450) { last = n; pushMini(); } };
    a.addEventListener('timeupdate', on);
    return () => a.removeEventListener('timeupdate', on);
  }, [miniOpen]);
  useEffect(() => api.on('mini:cmd', (c) => {
    if (c.type === 'toggle') toggle(); else if (c.type === 'next') step(1); else if (c.type === 'prev') step(-1);
    else if (c.type === 'seek') seek(c.value); else if (c.type === 'fav') toggleFav(live.current.currentId);
  }), [toggle, step, seek, toggleFav]);

  // ---------- full-screen player ----------
  const pushed = useRef(false);
  const openPlayer = useCallback(() => { if (window.location.hash !== '#/playing') { pushed.current = true; window.location.hash = '/playing'; } }, []);
  const closePlayer = useCallback(() => { if (window.location.hash !== '#/playing') return; if (pushed.current) { pushed.current = false; window.history.back(); } else window.location.hash = '/home'; }, []);
  const addToPlaylist = (pid, ids) => { updatePlaylists((p) => p.map((x) => (x.id === pid ? { ...x, ids: [...x.ids, ...ids.filter((i) => !x.ids.includes(i))] } : x))); setToast({ text: `Added ${ids.length} song${ids.length > 1 ? 's' : ''}.` }); };

  // ---------- keyboard ----------
  useEffect(() => {
    const onKey = (e) => {
      const k = e.key.toLowerCase();
      if (e.ctrlKey && k === 'f') { e.preventDefault(); searchRef.current.focus(); return; }
      if (e.ctrlKey && k === 'm') { e.preventDefault(); api.send('mini:open'); return; }
      if (e.target.tagName === 'INPUT' || e.ctrlKey || e.altKey) { if (k === 'escape') e.target.blur(); return; }
      const a = audioRef.current;
      if (e.code === 'Space') { e.preventDefault(); toggle(); }
      else if (e.key === 'ArrowRight') a.currentTime = Math.min(a.duration || 0, a.currentTime + 5);
      else if (e.key === 'ArrowLeft') a.currentTime = Math.max(0, a.currentTime - 5);
      else if (e.key === 'ArrowUp') { e.preventDefault(); setVolume((v) => Math.min(1, +(v + 0.05).toFixed(2))); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setVolume((v) => Math.max(0, +(v - 0.05).toFixed(2))); }
      else if (k === 'n') step(1);
      else if (k === 'p') step(-1);
      else if (k === 'f') toggleFav(live.current.currentId);
      else if (k === 'l') openPlayer();
      else if (k === 'escape' && window.location.hash === '#/playing') closePlayer();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle, step, toggleFav, openPlayer, closePlayer]);

  // ---------- drag a folder onto the window ----------
  const onDrop = (e) => { e.preventDefault(); if (!isAndroid && e.dataTransfer.files.length) { api.dropPaths(e.dataTransfer.files); setToast({ text: 'Adding your folder…' }); } };

  const ctx = {
    lib, hidden, missing, byId, view, folders, playlists, favs, queue, setQueue, current, currentId, playing, active, scanning, recentSongs,
    sort, setSort, settings, setSettings, volume, setVolume, eq, setEq, analyser, audioRef, seek, sleepLeft, cycleSleep,
    playList, toggleFav, openMenu, openGroup, go, setRemoved, newPlaylist, renamePlaylist, deletePlaylist, moveQueue, playQueued,
    addFolder: () => api.addFolder(), useMusicFolder: () => api.useMusicFolder(), scanAll: () => api.scanAll(), removeFolder: (f) => api.removeFolder(f),
    rescan: () => { setScanning(true); api.scan(); },
    clearRecent: () => { setRecent([]); save('chroma.recent', []); setToast({ text: 'History cleared.' }); },
    exportData: () => navigator.clipboard.writeText(JSON.stringify({ favorites: [...favs], playlists }, null, 2)).then(() => setToast({ text: 'Backup copied. Paste it into a text file.' })),
    title, from, dur, step, toggle, shuffle, repeat, addSongs: setAdding,
    toggleShuffle: () => setShuffle(!shuffle), cycleRepeat: () => setRepeat(repeat === 'off' ? 'all' : repeat === 'all' ? 'one' : 'off'),
  };
  const isFav = !!(current && favs.has(current.id));
  ctx.isFav = isFav;
  const welcome = loaded && !isAndroid && !folders.length && !songs.length && !scanning;

  return (
    <div className={'app' + (isAndroid ? ' android' : '')} onDragOver={(e) => e.preventDefault()} onDrop={onDrop}>
      {settings.backdrop && <Backdrop song={current} />}
      <audio ref={audioRef} crossOrigin="anonymous" preload="metadata" />

      <header className="titlebar">
        <h1 className="tb-title">{title}</h1>
        <label className="search">
          <Icon name="search" size={15} />
          <input ref={searchRef} type="text" placeholder="Search music, artists…" value={query} onChange={(e) => setQuery(e.target.value)} />
          {query && <button onClick={() => setQuery('')} aria-label="Clear search"><Icon name="x" size={14} /></button>}
        </label>
        {scanning && <span className="pulse" title="Scanning for music" />}
      </header>

      <StaggeredMenu isFixed position="left" items={MENU_ITEMS} displaySocials={false} displayItemNumbering={false} colors={['#213120', '#3b1c09']} accentColor="#E9D1B9"
        logoUrl={icon} menuButtonColor={settings.theme === 'dark' ? '#f2e6d8' : '#24140a'} openMenuButtonColor="#f2e6d8" changeMenuColorOnOpen
        activeLink={'#/' + page} onItemClick={(it) => (it.link === '#/playing' ? openPlayer() : go(it.link.slice(2)))} />

      <main className="content">
        <div className="page" ref={mainRef}>
          <Page ctx={ctx} />
        </div>
      </main>

      <footer className="dock">
        <Backdrop song={current} />
        <div className="dk-in">
          <button className="dk-info" onClick={openPlayer} title="Open full-screen player (L)">
            <Cover song={current} size={96} icon={20} />
            <span><b>{current ? current.title : 'Nothing playing'}</b><i>{current ? current.artist : 'Pick a song'}</i></span>
          </button>
          <div className="dk-center">
            <Controls ctx={ctx} />
            <Seek audioRef={audioRef} dur={current ? dur : 0} onSeek={seek} />
          </div>
          <div className="dk-right">
            <button className={'ib' + (isFav ? ' on' : '')} onClick={() => toggleFav(currentId)} title="Like (F)"><Icon name="heart" active={isFav} /></button>
            <button className="ib" onClick={() => go('queue')} title="Queue"><Icon name="list" /></button>
            {!isAndroid && <button className="ib" onClick={() => api.send('mini:open')} title="Mini player (Ctrl+M)"><Icon name="picture-in-picture-2" /></button>}
            <div className="eslider"><ElasticSlider value={Math.round(volume * 100)} onChange={(v) => setVolume(v / 100)} ariaLabel="Volume" /></div>
            <button className="ib" onClick={openPlayer} title="Full-screen player"><Icon name="maximize-2" /></button>
          </div>
        </div>
      </footer>

      <Player ctx={ctx} open={playerOpen} onClose={closePlayer} />
      <AddSongs playlist={playlists.find((p) => p.id === adding)} songs={lib} onAdd={addToPlaylist} onClose={() => setAdding(null)} />
      {(welcome || needPermission) && (
        <div className="scrim solid">
          <div className="dialog pop welcome">
            <img src={icon} alt="" />
            <h3>Welcome to Chroma</h3>
            {needPermission ? <>
              <p>Chroma needs permission to see the music on your phone.</p>
              <button className="btn solid" onClick={() => api.scan()}>Allow and scan</button>
            </> : <>
              <p>Where is your music?</p>
              <button className="btn solid" onClick={() => api.addFolder()}><Icon name="folder-plus" size={15} /> Choose a folder</button>
              <button className="btn" onClick={() => api.useMusicFolder()}>Use my Music folder</button>
              <button className="btn" onClick={() => api.scanAll()}>Search the whole PC</button>
            </>}
          </div>
        </div>
      )}
      <Menu menu={menu} items={menuItems} onClose={onMenuClose} />
      <Dialog dialog={dialog} onClose={() => setDialog(null)} />
      <Toast toast={toast} onDone={() => setToast(null)} onAction={() => { if (toast && toast.undo) setRemoved(toast.undo, false); }} />
      {intro && <Intro onDone={() => setIntro(false)} />}
    </div>
  );
}
