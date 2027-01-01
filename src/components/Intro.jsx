import React, { useEffect, useState } from 'react';
import svg from '../assets/logo.js';

// Quiet opening: the rings draw themselves, the script C and the name fade in.
export default function Intro({ onDone }) {
  const [out, setOut] = useState(false);
  useEffect(() => { const t = setTimeout(() => setOut(true), 1900); return () => clearTimeout(t); }, []);
  useEffect(() => { if (out) { const t = setTimeout(onDone, 420); return () => clearTimeout(t); } }, [out]);
  return (
    <div className={'intro' + (out ? ' out' : '')} onClick={() => setOut(true)} role="presentation">
      <div className="intro-mark" dangerouslySetInnerHTML={{ __html: svg }} />
      <div className="intro-name">Chroma</div>
      <div className="intro-line">music, <em>beautifully</em> kept</div>
    </div>
  );
}
