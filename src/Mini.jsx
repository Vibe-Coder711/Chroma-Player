import React, { useEffect, useState } from 'react';
import Icon from './components/Icon.jsx';
import { GlassDefs } from './components/Glass.jsx';
import { fmtTime } from './util.js';

const coverUrl = (p, n) => `media://f/${encodeURIComponent(p)}?s=${n}`;

// Floating mini player (its own always-on-top window). The main window owns the audio;
// this window shows its state and sends button presses back.
export default function Mini() {
  const [s, setS] = useState({ playing: false, time: 0, dur: 0 });
  const [pinned, setPinned] = useState(true);
  const send = (type, value) => window.chroma.send('mini:cmd', { type, value });

  useEffect(() => {
    const off = window.chroma.on('mini:state', (d) => { setS(d); if (d.theme) document.documentElement.dataset.theme = d.theme; });
    window.chroma.send('mini:ready');
    const onStore = (e) => { if (e.key === 'nova.theme') document.documentElement.dataset.theme = e.newValue || 'light'; };
    window.addEventListener('storage', onStore);
    return () => { off(); window.removeEventListener('storage', onStore); };
  }, []);

  const pct = s.dur ? Math.min(100, (s.time / s.dur) * 100) + '%' : '0%';
  const cover = s.cover ? coverUrl(s.cover, 300) : null;

  return (
    <div className="mini-win">
      <GlassDefs />
      {cover && <div className="mbg" style={{ backgroundImage: `url("${cover}")` }} />}
      <div className="mcover">{cover ? <img src={cover} alt="" /> : <Icon name="disc-3" size={30} />}</div>
      <div className="mbody">
        <div className="mtop">
          <div className="mtext">
            <div className="mt">{s.title || 'Nothing playing'}</div>
            <div className="ma">{s.artist || 'Open Nova and pick a song'}</div>
          </div>
          <div className="mwin">
            <button title="Always on top" className={pinned ? 'on' : ''} onClick={() => { window.chroma.send('mini:pin', !pinned); setPinned(!pinned); }}><Icon name="pin" size={14} /></button>
            <button title="Back to full player" onClick={() => window.chroma.send('mini:close')}><Icon name="maximize-2" size={14} /></button>
            <button title="Close" onClick={() => window.chroma.send('mini:close')}><Icon name="x" size={14} /></button>
          </div>
        </div>
        <div className="mctl">
          <button className={'mib' + (s.fav ? ' on' : '')} onClick={() => send('fav')} title="Favorite"><Icon name="heart" active={s.fav} size={16} /></button>
          <button className="mib" onClick={() => send('prev')} title="Previous"><Icon name="skip-back" active /></button>
          <button className="mib mplay" onClick={() => send('toggle')} title="Play / Pause"><Icon name={s.playing ? 'pause' : 'play'} active size={20} /></button>
          <button className="mib" onClick={() => send('next')} title="Next"><Icon name="skip-forward" active /></button>
          <span className="mtime tnum">{fmtTime(s.time)} / {fmtTime(s.dur)}</span>
        </div>
        <input type="range" className="rng mseek" min="0" max={s.dur || 0} step="0.1" value={s.time || 0} style={{ '--p': pct }} aria-label="Seek" onChange={(e) => send('seek', Number(e.target.value))} />
      </div>
    </div>
  );
}
