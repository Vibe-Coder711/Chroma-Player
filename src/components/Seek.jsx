import React, { useState } from 'react';
import { fmtTime } from '../util.js';
import { useAudioTime } from '../hooks.js';

export default function Seek({ audioRef, dur, onSeek }) {
  const time = useAudioTime(audioRef);
  const [drag, setDrag] = useState(null);
  const v = drag ?? time;
  const pct = (dur ? Math.min(100, (v / dur) * 100) : 0) + '%';
  return (
    <div className="seekrow">
      <span className="tnum">{fmtTime(v)}</span>
      <input type="range" className="rng" min="0" max={dur || 0} step="0.1" value={v} style={{ '--p': pct }} aria-label="Seek"
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={() => { if (drag !== null) { onSeek(drag); setDrag(null); } }}
        onKeyUp={() => { if (drag !== null) { onSeek(drag); setDrag(null); } }} />
      <span className="tnum">{fmtTime(dur)}</span>
    </div>
  );
}
