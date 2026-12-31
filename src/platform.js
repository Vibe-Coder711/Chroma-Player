// One interface for both apps: Windows (Electron) and Android (Capacitor).
import { Capacitor, registerPlugin } from '@capacitor/core';

export const isAndroid = Capacitor.isNativePlatform();
const desktop = typeof window !== 'undefined' ? window.chroma : null;

const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

function androidApi() {
  const Media = registerPlugin('ChromaMedia');
  const listeners = {};
  const emit = (ch, data) => (listeners[ch] || []).forEach((f) => f(data));
  const covers = new Map();
  let songs = [];

  const fetchSongs = async () => {
    const perm = await Media.ensurePermission();
    if (!perm.granted) throw new Error('permission');
    const { songs: raw } = await Media.getSongs();
    const removed = new Set(load('chroma.removed', []));
    songs = raw.map((s) => {
      const ext = (s.path.split('.').pop() || '').toLowerCase();
      return {
        id: 'a' + s.id, path: s.path, title: s.title, artist: s.artist && s.artist !== '<unknown>' ? s.artist : 'Unknown Artist',
        album: s.album || 'Unknown Album', year: s.year || null, genre: null, track: s.track ? s.track % 1000 : null,
        duration: s.duration / 1000, codec: ext.toUpperCase(), container: ext, size: s.size, bitrate: s.duration ? Math.round((s.size * 8) / s.duration) : null,
        sampleRate: null, bitDepth: null, channels: null, lossless: ext === 'flac' || ext === 'wav', cover: true,
        addedAt: s.added * 1000, removed: removed.has('a' + s.id),
      };
    });
    return songs;
  };
  const folders = () => [...new Set(songs.map((s) => s.path.slice(0, s.path.lastIndexOf('/'))))].sort();

  return {
    async load() {
      try { await fetchSongs(); } catch { emit('need-permission'); }
      return { songs, folders: folders() };
    },
    on(ch, cb) { (listeners[ch] ||= []).push(cb); return () => { listeners[ch] = listeners[ch].filter((f) => f !== cb); }; },
    async scan() {
      try { await fetchSongs(); emit('lib:reset', { songs, folders: folders() }); } catch { emit('need-permission'); }
      emit('scan:done', {});
    },
    async setRemoved(ids, removed) {
      const set = new Set(load('chroma.removed', []));
      ids.forEach((i) => (removed ? set.add(i) : set.delete(i)));
      localStorage.setItem('chroma.removed', JSON.stringify([...set]));
    },
    getLyrics: async () => null,
    audioUrl: (s) => Capacitor.convertFileSrc(s.path),
    getCover(s, size) {
      const key = s.path + size;
      if (!covers.has(key)) {
        if (covers.size > 120) covers.delete(covers.keys().next().value); // keep memory small
        covers.set(key, Media.getCover({ path: s.path, size }).then((r) => (r.data ? 'data:image/jpeg;base64,' + r.data : null)).catch(() => null));
      }
      return covers.get(key);
    },
    send() {},
  };
}

function desktopApi() {
  return {
    ...desktop,
    audioUrl: (s) => `media://f/${encodeURIComponent(s.path)}`,
    getCover: async (s, size) => (s.cover ? `media://f/${encodeURIComponent(s.cover)}?s=${size}` : null),
  };
}

export const api = isAndroid ? androidApi() : desktopApi();
