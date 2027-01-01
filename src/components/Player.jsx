import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import Cover, { Backdrop } from './Cover.jsx';
import Icon from './Icon.jsx';
import Seek from './Seek.jsx';
import Lyrics from './Lyrics.jsx';
import Equalizer from './Equalizer.jsx';
import Visualizer from './Visualizer.jsx';
import ElasticSlider from './bits/ElasticSlider.jsx';
import { QueueList } from '../pages.jsx';
import { Spring } from '../motion.js';
import { isAndroid, api } from '../platform.js';
import { fmtTime, fmtSize, codecLabel, qualityOf } from '../util.js';

export function Controls({ ctx }) {
  const { shuffle, repeat, playing } = ctx;
  return (
    <div className="btns">
      <button className={'ib extra' + (shuffle ? ' on' : '')} onClick={ctx.toggleShuffle} title="Shuffle"><Icon name="shuffle" /></button>
      <button className="ib prev" onClick={() => ctx.step(-1)} title="Previous (P)"><Icon name="skip-back" size={20} /></button>
      <button className="ib play" onClick={ctx.toggle} title="Play / Pause (Space)"><span key={String(playing)} className="swap"><Icon name={playing ? 'pause' : 'play'} size={22} active /></span></button>
      <button className="ib" onClick={() => ctx.step(1)} title="Next (N)"><Icon name="skip-forward" size={20} /></button>
      <button className={'ib extra' + (repeat !== 'off' ? ' on' : '')} onClick={ctx.cycleRepeat} title={'Repeat: ' + repeat}><Icon name={repeat === 'one' ? 'repeat-1' : 'repeat'} /></button>
    </div>
  );
}

// Full-screen player. It slides on one interruptible spring; drag the top down to minimize.
export default function Player({ ctx, open, onClose }) {
  const root = useRef(null);
  const spring = useRef(null);
  const drag = useRef(null);
  const [shown, setShown] = useState(open);
  const [view, setView] = useState('art'); // art | lyrics | queue | eq | info
  const openRef = useRef(open); openRef.current = open;

  useLayoutEffect(() => {
    if (open && !shown) { setShown(true); return; }
    if (!shown) return;
    if (!spring.current) {
      spring.current = new Spring(0, (p) => {
        const el = root.current;
        if (!el) return;
        el.style.transform = `translate3d(0, ${Math.max(0, 1 - p) * 100}%, 0)`;
        if (p <= 0.001 && !openRef.current) setShown(false);
      });
      spring.current.set(0);
    }
    spring.current.go(open ? 1 : 0, open ? 'panel' : 'retreat');
  }, [open, shown]);
  useEffect(() => { if (!shown) spring.current = null; }, [shown]);

  if (!shown) return null;
  const s = ctx.current;

  const down = (e) => {
    if (e.target.closest('button, input')) return;
    drag.current = { y: e.clientY, last: e.clientY, t: performance.now(), v: 0 };
    e.currentTarget.setPointerCapture(e.pointerId);
  };
  const move = (e) => {
    const d = drag.current;
    if (!d) return;
    const now = performance.now(), h = root.current.offsetHeight;
    d.v = -(e.clientY - d.last) / h / Math.max(0.001, (now - d.t) / 1000);
    d.last = e.clientY; d.t = now;
    spring.current.set(1 - Math.max(0, e.clientY - d.y) / h);
  };
  const up = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    if (spring.current.x < 0.72 || d.v < -1.2) { spring.current.go(0, 'retreat', d.v); onClose(); }
    else spring.current.go(1, 'panel', d.v);
  };

  const tabs = [['lyrics', 'mic', 'Lyrics'], ['queue', 'list', 'Queue'], ['eq', 'sliders-horizontal', 'Equalizer'], ['info', 'info', 'Details']];
  return (
    <div className={'player' + (view !== 'art' ? ' with-panel' : '')} ref={root} role="dialog" aria-label="Now playing">
      <Backdrop song={s} />
      <header className="pl-top" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <button className="round" onClick={onClose} title="Minimize player (Esc)" aria-label="Minimize player"><Icon name="chevron-down" /></button>
        <div className="pl-from"><i>Playing from</i><b>{ctx.from}</b></div>
        <button className="round" disabled={!s} onClick={(e) => s && ctx.openMenu(e, s)} title="More" aria-label="More options"><Icon name="ellipsis" /></button>
      </header>

      <div className="pl-stage">
        {view === 'art' && <div className="pl-art"><Cover song={s} size={480} icon={72} /></div>}
        {view === 'lyrics' && <Lyrics song={s} audioRef={ctx.audioRef} onSeek={ctx.seek} />}
        {view === 'queue' && <div className="pl-scroll"><QueueList ctx={ctx} /></div>}
        {view === 'eq' && <div className="pl-scroll"><Visualizer analyser={ctx.analyser} playing={ctx.playing} active={ctx.active} /><Equalizer eq={ctx.eq} setEq={ctx.setEq} /></div>}
        {view === 'info' && s && (
          <div className="pl-scroll specs">
            {[['Album', s.album], ['Format', codecLabel(s)], ['Quality', qualityOf(s)], ['Bitrate', s.bitrate && s.bitrate + ' kbps'], ['Sample rate', s.sampleRate && s.sampleRate / 1000 + ' kHz'], ['Genre', s.genre], ['Year', s.year], ['Length', fmtTime(s.duration)], ['Size', fmtSize(s.size)]].map(([k, v]) => <div key={k} className="spec"><span>{k}</span><b>{v || '—'}</b></div>)}
            <div className="path">{s.path}</div>
          </div>
        )}
      </div>

      <div className="pl-sheet">
        <div className="pl-title">
          <div><h2>{s ? s.title : 'Nothing playing'}</h2><button disabled={!s} onClick={() => ctx.openGroup('artist', s.artist)}>{s ? s.artist : 'Pick a song'}</button></div>
          <button className={'round' + (ctx.isFav ? ' on' : '')} disabled={!s} onClick={() => ctx.toggleFav(s.id)} aria-label="Like"><Icon name="heart" active={ctx.isFav} /></button>
        </div>
        <Seek audioRef={ctx.audioRef} dur={s ? ctx.dur : 0} onSeek={ctx.seek} />
        <Controls ctx={ctx} />
        <div className="pl-tools">
          {tabs.map(([k, ic, label]) => (
            <button key={k} className={'tool' + (view === k ? ' on' : '')} onClick={() => setView(view === k ? 'art' : k)} aria-label={label} title={label}><Icon name={ic} size={17} /><span>{label}</span></button>
          ))}
          <button className={'tool' + (ctx.sleepLeft ? ' on' : '')} onClick={ctx.cycleSleep} title="Sleep timer" aria-label="Sleep timer"><Icon name="timer" size={17} /><span>{ctx.sleepLeft ? ctx.sleepLeft + ' min' : 'Sleep'}</span></button>
          {!isAndroid && <button className="tool" onClick={() => api.send('mini:open')} title="Mini player" aria-label="Mini player"><Icon name="picture-in-picture-2" size={17} /><span>Mini</span></button>}
        </div>
        <div className="eslider"><ElasticSlider value={Math.round(ctx.volume * 100)} onChange={(v) => ctx.setVolume(v / 100)} ariaLabel="Volume" /></div>
      </div>
    </div>
  );
}
