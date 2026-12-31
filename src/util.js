export const mediaUrl = (p) => `media://f/${encodeURIComponent(p)}`;
// Cover art always comes as a small thumbnail (saves memory). s = longest side in px.
export const coverUrl = (p, s = 480) => `media://f/${encodeURIComponent(p)}?s=${s}`;

export const fmtTime = (s) => {
  if (!isFinite(s) || s < 0) s = 0;
  const m = Math.floor(s / 60);
  const sec = Math.floor(s % 60);
  return `${m}:${sec.toString().padStart(2, '0')}`;
};

export const fmtSize = (b) => {
  if (!b) return '—';
  const mb = b / 1048576;
  return mb >= 1024 ? `${(mb / 1024).toFixed(2)} GB` : `${mb.toFixed(1)} MB`;
};

export const qualityOf = (s) => {
  if (!s) return '';
  if (s.lossless && ((s.sampleRate || 0) > 48000 || (s.bitDepth || 0) > 16)) return 'Hi-Res';
  if (s.lossless) return 'Lossless';
  if ((s.bitrate || 0) >= 256) return 'High';
  return 'Standard';
};

export const codecLabel = (s) => {
  const c = (s.codec || s.container || '').toUpperCase();
  return c.replace(/\s+LAYER\s+/i, ' L').replace('MPEG 1 L3', 'MP3').replace('MPEG 1 L', 'MP').slice(0, 14) || '—';
};

// ---------- accent colour from cover art (only tints the background glow) ----------
export const DEFAULT_ACCENT = { a1: '#007AFF', a2: '#5E5CE6' };

const rgb2hsl = (r, g, b) => {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  const h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
};
const hsl = (h, s, l) => `hsl(${Math.round(((h % 1) + 1) % 1 * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;

export function accentFromImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 16;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0, 16, 16);
        const d = x.getImageData(0, 0, 16, 16).data;
        let best = null, bs = -1;
        for (let i = 0; i < d.length; i += 4) {
          const [h, s, l] = rgb2hsl(d[i], d[i + 1], d[i + 2]);
          const score = s * (1 - Math.abs(l - 0.5) * 1.5);
          if (score > bs) { bs = score; best = [h, s]; }
        }
        img.src = '';
        if (!best || bs < 0.1) return resolve(null);
        resolve({ a1: hsl(best[0], Math.max(best[1], 0.7), 0.56), a2: hsl(best[0] + 0.1, Math.max(best[1], 0.65), 0.6) });
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

// ---------- LRC lyrics ----------
export function parseLrc(text) {
  if (!text) return null;
  const lines = [];
  let plain = [];
  for (const raw of text.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)];
    const body = raw.replace(/\[[^\]]*\]/g, '').trim();
    if (stamps.length) stamps.forEach((m) => lines.push({ t: Number(m[1]) * 60 + Number(m[2]), text: body }));
    else if (raw.trim() && !/^\[[a-z]+:/i.test(raw.trim())) plain.push(raw.trim());
  }
  if (lines.length) return { synced: true, lines: lines.sort((a, b) => a.t - b.t) };
  return plain.length ? { synced: false, lines: plain.map((t) => ({ t: 0, text: t })) } : null;
}

export const cmp = (a, b) => String(a || '').localeCompare(String(b || ''), undefined, { sensitivity: 'base', numeric: true });
