import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useSpring } from '../motion.js';

// Light-bending map: edges push the picture behind the glass inwards, like a thick glass lens.
const mapSvg = (vw, vh, bx, by) => `<svg xmlns="http://www.w3.org/2000/svg" width="${vw}" height="${vh}" viewBox="0 0 ${vw} ${vh}" preserveAspectRatio="none">
<defs>
<linearGradient id="t" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(128,255,128)"/><stop offset="1" stop-color="rgb(128,128,128)"/></linearGradient>
<linearGradient id="b" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="rgb(128,0,128)"/><stop offset="1" stop-color="rgb(128,128,128)"/></linearGradient>
<linearGradient id="l" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="rgb(255,128,128)"/><stop offset="1" stop-color="rgb(128,128,128)"/></linearGradient>
<linearGradient id="r" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="rgb(0,128,128)"/><stop offset="1" stop-color="rgb(128,128,128)"/></linearGradient>
</defs>
<rect width="${vw}" height="${vh}" fill="rgb(128,128,128)"/>
<rect x="0" y="0" width="${vw}" height="${by}" fill="url(#t)"/>
<rect x="0" y="${vh - by}" width="${vw}" height="${by}" fill="url(#b)"/>
<rect x="0" y="0" width="${bx}" height="${vh}" fill="url(#l)"/>
<rect x="${vw - bx}" y="0" width="${bx}" height="${vh}" fill="url(#r)"/>
</svg>`;
const uri = (s) => 'data:image/svg+xml,' + encodeURIComponent(s);

export function GlassDefs() {
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true" focusable="false">
      <defs>
        <filter id="lg-lens" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={uri(mapSvg(100, 100, 34, 34))} preserveAspectRatio="none" result="map" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale="26" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="lg-wide" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage href={uri(mapSvg(600, 100, 44, 42))} preserveAspectRatio="none" result="map" />
          <feDisplacementMap in="SourceGraphic" in2="map" scale="34" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
    </svg>
  );
}

// Segmented control: a glass "lens" that slides between options on an interruptible spring.
export function Segmented({ items, value, onChange, label }) {
  const wrap = useRef(null);
  const lens = useRef(null);
  const [box, setBox] = useState([0, 0]);
  const sig = items.map((i) => i[1]).join('|');
  const measure = () => {
    const el = wrap.current && wrap.current.querySelector('[data-on="true"]');
    if (el) setBox((b) => (b[0] === el.offsetLeft && b[1] === el.offsetWidth ? b : [el.offsetLeft, el.offsetWidth]));
  };
  useLayoutEffect(measure, [value, sig]);
  useEffect(() => { const ro = new ResizeObserver(measure); ro.observe(wrap.current); return () => ro.disconnect(); }, []);
  useSpring(box, ([x, w]) => { if (lens.current) { lens.current.style.transform = `translateX(${x}px)`; lens.current.style.width = Math.max(0, w) + 'px'; } });
  return (
    <div className="seg" role="tablist" aria-label={label}>
      <div className="seg-in" ref={wrap}>
        <i className="lens" ref={lens} />
        {items.map(([k, text]) => (
          <button key={k} role="tab" aria-selected={k === value} data-on={k === value} className={'seg-b' + (k === value ? ' on' : '')} onClick={() => onChange(k)}>{text}</button>
        ))}
      </div>
    </div>
  );
}
