import React from 'react';

export const EQ_FREQS = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
export const PRESETS = {
  Flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  'Bass Boost': [7, 6, 4, 2, 0, 0, 0, 0, 0, 0],
  Vocal: [-2, -2, -1, 1, 3, 4, 3, 1, 0, -1],
  Treble: [0, 0, 0, 0, 0, 1, 3, 5, 6, 7],
  Rock: [5, 4, 2, -1, -2, -1, 2, 4, 5, 5],
  Electronic: [6, 5, 1, 0, -2, 2, 1, 3, 5, 6],
};
const label = (f) => (f >= 1000 ? f / 1000 + 'k' : f);

export default function Equalizer({ eq, setEq }) {
  const setGain = (i, v) => setEq({ ...eq, preset: 'Custom', gains: eq.gains.map((g, k) => (k === i ? v : g)) });
  return (
    <div className="eqwrap">
      <div className="eqtop">
        <button className={'chip' + (eq.on ? ' on' : '')} onClick={() => setEq({ ...eq, on: !eq.on })}>{eq.on ? 'EQ on' : 'EQ off'}</button>
        <div className="presets">
          {Object.keys(PRESETS).map((p) => (
            <button key={p} className={'chip' + (eq.preset === p ? ' sel' : '')} onClick={() => setEq({ on: true, preset: p, gains: PRESETS[p] })}>{p}</button>
          ))}
        </div>
      </div>
      <div className={'eqs' + (eq.on ? '' : ' off')}>
        {EQ_FREQS.map((f, i) => (
          <div key={f} className="band">
            <span className="db tnum">{eq.gains[i] > 0 ? '+' : ''}{eq.gains[i]}</span>
            <input type="range" className="rng v" min="-12" max="12" step="1" value={eq.gains[i]} aria-label={`${label(f)} Hz`} onChange={(e) => setGain(i, Number(e.target.value))} />
            <span className="hz">{label(f)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
