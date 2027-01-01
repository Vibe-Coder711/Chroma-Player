// The one place that decides all motion (fluid-motion skill): tokens, Character, Speed, one shared clock.
import { useEffect, useRef } from 'react';

const SPRINGS = { panel: [15, 0.78], retreat: [19, 1], follow: [22, 0.82], feedback: [32, 1], bounce: [25, 0.42] };
const TIMES = { content_in: 150, content_out: 80, popover: 140 };
const SPEEDS = { relaxed: 0.72, normal: 1, snappy: 1.4 };
const state = { character: 'springy', speed: 'normal' };
export const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const time = (name) => (reduced() ? 0 : Math.round(TIMES[name] / SPEEDS[state.speed]));
const params = (name) => { const [w, z] = SPRINGS[name]; return { w: w * SPEEDS[state.speed], z: state.character === 'calm' ? 1 : z }; };

function sample(x0, v0, T, { w, z }, t) {
  const d = x0 - T, e = Math.exp(-z * w * t);
  if (z >= 1) { const c = v0 + w * d; return [T + (d + c * t) * e, (c - w * (d + c * t)) * e]; }
  const wd = w * Math.sqrt(1 - z * z), b = (v0 + z * w * d) / wd;
  const x = T + e * (d * Math.cos(wd * t) + b * Math.sin(wd * t));
  return [x, -z * w * (x - T) + e * wd * (b * Math.cos(wd * t) - d * Math.sin(wd * t))];
}

// ---- one clock for every spring, running only while something is unsettled ----
const active = new Set();
let raf = 0;
function tick(now) {
  raf = 0;
  active.forEach((s) => s.frame(now));
  if (active.size && !raf) raf = requestAnimationFrame(tick);
}

export class Spring {
  constructor(value, apply, eps = 0.001) { this.x = value; this.v = 0; this.T = value; this.apply = apply; this.eps = eps; }
  set(x, v = 0) { active.delete(this); this.x = x; this.v = v; this.T = x; this.apply(x); }
  // new target: carry on from where it is now, at the speed it has now
  go(T, token = 'follow', velocity) {
    if (velocity !== undefined) this.v = velocity;
    this.T = T; this.p = params(token);
    if (reduced()) return this.set(T);
    this.last = performance.now();
    active.add(this);
    if (!raf) raf = requestAnimationFrame(tick);
  }
  frame(now) {
    const dt = Math.max(0, Math.min(0.05, (now - this.last) / 1000)); this.last = now;
    [this.x, this.v] = sample(this.x, this.v, this.T, this.p, dt);
    if (Math.abs(this.x - this.T) < this.eps && Math.abs(this.v) < this.eps * 20) { active.delete(this); this.x = this.T; this.v = 0; }
    this.apply(this.x);
  }
}

// turns a spring into a CSS easing + duration for compositor animations
export function cssSpring(name) {
  const p = params(name);
  const dur = reduced() ? 0 : Math.log(500) / (p.z * p.w);
  if (!dur) return { easing: 'linear', ms: 0 };
  const pts = Array.from({ length: 28 }, (_, i) => sample(0, 0, 1, p, (i / 27) * dur)[0].toFixed(3));
  pts[27] = '1';
  return { easing: `linear(${pts.join(',')})`, ms: Math.round(dur * 1000) };
}

export function setMotion(character, speed) {
  state.character = character; state.speed = speed;
  const root = document.documentElement.style;
  for (const name of Object.keys(SPRINGS)) { const s = cssSpring(name); root.setProperty(`--ease-${name}`, s.easing); root.setProperty(`--dur-${name}`, s.ms + 'ms'); }
  for (const name of Object.keys(TIMES)) root.setProperty(`--t-${name.replace('_', '-')}`, time(name) + 'ms');
}

// a few numbers that glide to new targets (the selection pill)
export function useSpring(targets, apply, token = 'follow') {
  const springs = useRef(null);
  const fn = useRef(apply); fn.current = apply;
  useEffect(() => {
    const paint = () => fn.current(springs.current.map((s) => s.x));
    if (!springs.current || springs.current[1].x === 0) { springs.current = targets.map((x) => new Spring(x, paint, 0.3)); paint(); return; }
    springs.current.forEach((s, i) => s.go(targets[i], token));
  }, targets);
}
