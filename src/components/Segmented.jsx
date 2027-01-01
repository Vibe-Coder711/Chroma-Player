import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSpring } from '../motion.js';

// A row of choices with a solid pill that glides to the chosen one.
export function Segmented({ items, value, onChange, label }) {
  const wrap = useRef(null);
  const pill = useRef(null);
  const [box, setBox] = useState([0, 0]);
  const sig = items.map((i) => i[1]).join('|');
  const measure = () => {
    const el = wrap.current && wrap.current.querySelector('[data-on="true"]');
    const next = el ? [el.offsetLeft, el.offsetWidth] : [0, 0];
    setBox((b) => (b[0] === next[0] && b[1] === next[1] ? b : next));
  };
  useLayoutEffect(measure, [value, sig]);
  useEffect(() => { const ro = new ResizeObserver(measure); ro.observe(wrap.current); document.fonts.ready.then(measure); return () => ro.disconnect(); }, []);
  useSpring(box, ([x, w]) => { if (pill.current) { pill.current.style.transform = `translateX(${x}px)`; pill.current.style.width = Math.max(0, w) + 'px'; } });
  return (
    <div className="seg" role="tablist" aria-label={label}>
      <div className="seg-in" ref={wrap}>
        <i className="seg-pill" ref={pill} />
        {items.map(([k, text]) => (
          <button key={k} role="tab" aria-selected={k === value} data-on={k === value} className={'seg-b' + (k === value ? ' on' : '')} onClick={() => onChange(k)}>{text}</button>
        ))}
      </div>
    </div>
  );
}
