import React, { useEffect, useRef } from 'react';

// Thin spectrum lines. Runs at ~30 fps, only while music plays and the window is in front,
// and stops completely once the lines have settled (no idle CPU/GPU use).
export default function Visualizer({ analyser, playing, active }) {
  const ref = useRef(null);
  const levels = useRef(new Float32Array(40));

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas.getContext('2d');
    const lv = levels.current;
    const n = lv.length;
    let raf = 0, last = 0, grad = null, W = 0, H = 0;
    const data = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const css = getComputedStyle(document.documentElement);

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      const r = canvas.getBoundingClientRect();
      W = r.width; H = r.height;
      canvas.width = Math.max(1, W * dpr); canvas.height = Math.max(1, H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, css.getPropertyValue('--accent').trim() || '#213120');
      grad.addColorStop(1, css.getPropertyValue('--accent2').trim() || '#3B1C09');
    };
    resize();
    const ro = new ResizeObserver(resize); ro.observe(canvas);

    const draw = (ts) => {
      raf = requestAnimationFrame(draw);
      if (ts - last < 33) return; // ~30 fps
      last = ts;
      const live = playing && active && data;
      if (live) analyser.getByteFrequencyData(data);
      const gap = W / n, mid = H / 2;
      ctx.clearRect(0, 0, W, H);
      ctx.strokeStyle = grad; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
      let peak = 0;
      for (let i = 0; i < n; i++) {
        const t = live ? data[Math.floor(Math.pow(i / n, 1.6) * data.length * 0.7)] / 255 : 0;
        lv[i] += (t - lv[i]) * (t > lv[i] ? 0.5 : 0.14);
        peak = Math.max(peak, lv[i]);
        const h = Math.max(1.5, lv[i] * mid * 0.95);
        const x = Math.round(i * gap + gap / 2) + 0.5;
        ctx.globalAlpha = 0.4 + lv[i] * 0.6;
        ctx.beginPath(); ctx.moveTo(x, mid - h); ctx.lineTo(x, mid + h); ctx.stroke();
      }
      if (!live && peak < 0.012) { cancelAnimationFrame(raf); raf = 0; } // fully settled: stop the loop
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [analyser, playing, active]);

  return <canvas ref={ref} className="viz" aria-hidden="true" />;
}
