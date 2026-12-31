import React, { useEffect, useRef, useState } from 'react';
import { fmtTime, qualityOf } from '../util.js';
import Icon from './Icon.jsx';

const ROW = 58;

// Windowed list: only the rows you can see exist, so it stays light with tens of thousands of songs.
export default function SongList({ songs, currentId, playing, favs, onPlay, onFav, onMore }) {
  const box = useRef(null);
  const [top, setTop] = useState(0);
  const [h, setH] = useState(600);

  useEffect(() => {
    const el = box.current;
    const ro = new ResizeObserver(() => setH(el.clientHeight));
    ro.observe(el); setH(el.clientHeight);
    return () => ro.disconnect();
  }, []);

  const start = Math.max(0, Math.floor(top / ROW) - 4);
  const end = Math.min(songs.length, Math.ceil((top + h) / ROW) + 4);
  const rows = [];
  for (let i = start; i < end; i++) {
    const s = songs[i];
    const active = s.id === currentId;
    const q = qualityOf(s);
    const fav = favs.has(s.id);
    rows.push(
      <div key={s.id} className={'row' + (active ? ' active' : '')} style={{ transform: `translateY(${i * ROW}px)`, height: ROW }} onClick={() => onPlay(s.id)} role="button" tabIndex={-1}>
        <div className="idx tnum">{active && playing ? <span className="eq"><i /><i /><i /></span> : i + 1}</div>
        <div className="titles"><div className="t">{s.title}</div><div className="a">{s.artist}</div></div>
        <div className="alb">{s.album}</div>
        <div className={'badge q-' + q.toLowerCase().replace('-', '')}>{q}</div>
        <button className={'ico fav' + (fav ? ' on keep' : '')} onClick={(e) => { e.stopPropagation(); onFav(s.id); }} title="Favorite" aria-label="Favorite"><Icon name="heart" size={16} active={fav} /></button>
        <div className="dur tnum">{fmtTime(s.duration)}</div>
        <button className="ico more" onClick={(e) => { e.stopPropagation(); onMore(e, s); }} title="More" aria-label="More options"><Icon name="ellipsis" /></button>
      </div>
    );
  }
  return (
    <div className="list" ref={box} onScroll={(e) => setTop(e.currentTarget.scrollTop)}>
      <div style={{ height: songs.length * ROW, position: 'relative' }}>{rows}</div>
    </div>
  );
}
