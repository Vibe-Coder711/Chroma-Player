// One place decides all motion (fluid-motion skill): spring tokens + Character and Speed settings.
import { useEffect, useRef } from 'react';

const TOKENS = { panel: [15, 0.78], retreat: [19, 1], follow: [22, 0.82], feedback: [32, 1] };
const SPEEDS = { relaxed: 0.72, normal: 1, snappy: 1.4 };
const state = { character: 'springy', speed: 'normal' };
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const params = (name) => {
  const [w, z] = TOKENS[name];
  return { w: w * SPEEDS[state.speed], z: state.character === 'calm' ? 1 : z };
};

// position and velocity of a spring after t seconds, starting at x0 with velocity v0
function sample(x0, v0, target, { w, z }, t) {
  const d = x0 - target, e = Math.exp(-z * w * t);
  if (z >= 1) {
    const c = v0 + w * d;
    return [target + (d + c * t) * e, (c - w * (d + c * t)) * e];
  }
  const wd = w * Math.sqrt(1 - z * z), b = (v0 + z * w * d) / wd;
  const x = target + e * (d * Math.cos(wd * t) + b * Math.sin(wd * t));
  return [x, -z * w * (x - target) + e * wd * (b * Math.cos(wd * t) - d * Math.sin(wd * t))];
}

export const settleTime = (name) => { const { w, z } = params(name); return reduced() ? 0 : Math.log(500) / (z * w); };

// turns a spring into a CSS easing curve + duration
export function cssSpring(name) {
  const dur = settleTime(name);
  if (!dur) return { easing: 'linear', ms: 0 };
  const p = params(name);
  const pts = Array.from({ length: 24 }, (_, i) => sample(0, 0, 1, p, (i / 23) * dur)[0].toFixed(3));
  pts[23] = '1';
  return { easing: `linear(${pts.join(',')})`, ms: Math.round(dur * 1000) };
}

export function setMotion(character, speed) {
  state.character = character; state.speed = speed;
  const root = document.documentElement.style;
  for (const name of Object.keys(TOKENS)) {
    const s = cssSpring(name);
    root.setProperty(`--ease-${name}`, s.easing);
    root.setProperty(`--dur-${name}`, s.ms + 'ms');
  }
}

// Interruptible spring for a few numbers: a new target continues from the current position and speed.
export function useSpring(targets, apply, token = 'follow') {
  const cur = useRef(null);
  const raf = useRef(0);
  useEffect(() => {
    if (!cur.current || reduced()) { cur.current = targets.map((x) => ({ x, v: 0 })); apply(targets); return; }
    cancelAnimationFrame(raf.current);
    let last = performance.now();
    const p = params(token);
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      let moving = false;
      cur.current = cur.current.map((s, i) => {
        const [x, v] = sample(s.x, s.v, targets[i], p, dt);
        if (Math.abs(x - targets[i]) > 0.3 || Math.abs(v) > 2) moving = true;
        return { x, v };
      });
      apply(moving ? cur.current.map((s) => s.x) : targets);
      if (moving) raf.current = requestAnimationFrame(tick);
      else cur.current = targets.map((x) => ({ x, v: 0 }));
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, targets);
}
