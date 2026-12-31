import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

// Pop-up menu that grows out of the button it was opened from
export function Menu({ menu, onClose, items }) {
  const ref = useRef(null);
  const [pos, setPos] = useState({ left: -999, top: -999, origin: 'top right' });
  useLayoutEffect(() => {
    if (!menu || !ref.current) return;
    const w = ref.current.offsetWidth, h = ref.current.offsetHeight;
    const vw = window.innerWidth, vh = window.innerHeight;
    let left = menu.x - w, top = menu.y + 6, origin = 'top right';
    if (left < 8) left = Math.min(8, vw - w - 8);
    if (top + h > vh - 8) { top = menu.y - h - 6; origin = 'bottom right'; }
    setPos({ left, top: Math.max(8, top), origin });
  }, [menu]);
  useEffect(() => {
    if (!menu) return;
    const close = () => onClose();
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('blur', close);
    window.addEventListener('resize', close);
    window.addEventListener('keydown', key);
    window.addEventListener('wheel', close, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', close); window.removeEventListener('blur', close);
      window.removeEventListener('resize', close); window.removeEventListener('keydown', key);
      window.removeEventListener('wheel', close);
    };
  }, [menu]);
  if (!menu) return null;
  return (
    <div ref={ref} className="menu glass-pop" style={{ left: pos.left, top: pos.top, transformOrigin: pos.origin }} onPointerDown={(e) => e.stopPropagation()} role="menu">
      <div className="menu-title">{menu.song.title}</div>
      {items.map(([key, label, icon, danger]) => (
        <button key={key} role="menuitem" className={'menu-item' + (danger ? ' danger' : '')} onClick={() => onClose(key)}>{icon}<span>{label}</span></button>
      ))}
    </div>
  );
}

export function Toast({ toast, onAction, onDone }) {
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(onDone, 6000);
    return () => clearTimeout(t);
  }, [toast]);
  if (!toast) return null;
  return (
    <div className="toast glass-pop" role="status">
      <span className="toast-text">{toast.text}</span>
      {toast.action && <button className="toast-act" onClick={onAction}>{toast.action}</button>}
    </div>
  );
}

// Small glass window for typing a name (playlists)
export function Dialog({ dialog, onClose }) {
  const [text, setText] = useState('');
  useEffect(() => { setText((dialog && dialog.value) || ''); }, [dialog]);
  if (!dialog) return null;
  const ok = () => { if (dialog.input && !text.trim()) return; dialog.onOk(text.trim()); onClose(); };
  return (
    <div className="scrim" onPointerDown={onClose}>
      <div className="dialog glass-pop" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label={dialog.title}>
        <h3>{dialog.title}</h3>
        {dialog.body && <p>{dialog.body}</p>}
        {dialog.input && <input type="text" autoFocus value={text} maxLength={60} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') ok(); if (e.key === 'Escape') onClose(); }} />}
        <div className="dialog-btns">
          <button className="pill" onClick={onClose}>Cancel</button>
          <button className="pill on" onClick={ok}>{dialog.ok || 'OK'}</button>
        </div>
      </div>
    </div>
  );
}
