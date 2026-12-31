import React, { useEffect, useState } from 'react';
import { GlassSlabLogo } from '../logo/glass-slab-logo/glass-slab-logo';
import logo from '../assets/chroma-logo.svg';

// If the 3D glass cannot run on this device, the plain logo underneath stays visible.
class Safe extends React.Component {
  constructor(p) { super(p); this.state = { bad: false }; }
  static getDerivedStateFromError() { return { bad: true }; }
  render() { return this.state.bad ? null : this.props.children; }
}
const hasWebGL = () => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } };

export default function Intro({ onDone }) {
  const [out, setOut] = useState(false);
  const [ready, setReady] = useState(false);
  const [gl] = useState(hasWebGL);
  useEffect(() => { const t = setTimeout(() => setOut(true), 3400); return () => clearTimeout(t); }, []);
  useEffect(() => { if (out) { const t = setTimeout(onDone, 420); return () => clearTimeout(t); } }, [out]);
  return (
    <div className={'intro' + (out ? ' out' : '')} onClick={() => setOut(true)} role="presentation">
      <div className="intro-stage">
        <img className={'intro-flat' + (ready ? ' hide' : '')} src={logo} alt="" />
        {gl && (
          <Safe>
            <GlassSlabLogo
              logo={logo} colors={['#c99a70', '#8a5a34', '#3B1C09', '#4d6a46', '#213120']}
              backgroundColor="#E9D1B9" lightColor="#fff4e6" slabs={20} samples={12} maxDpr={1} tilt={0} introDuration={1.5} logoScale={0.7}
              onLogoReady={() => setReady(true)} style={{ position: 'absolute', inset: 0, height: '100%', width: '100%' }} aria-label="Chroma"
            />
          </Safe>
        )}
      </div>
      <div className="intro-name">Chroma</div>
    </div>
  );
}
