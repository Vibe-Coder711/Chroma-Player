import React, { useEffect, useMemo, useState } from 'react';
import Cover from './Cover.jsx';
import Icon from './Icon.jsx';

const PAGE = 60;
// Pick songs for a playlist: search, tick, add.
export default function AddSongs({ playlist, songs, onAdd, onClose }) {
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState(() => new Set());
  const [limit, setLimit] = useState(PAGE);
  useEffect(() => { setQ(''); setPicked(new Set()); setLimit(PAGE); }, [playlist && playlist.id]);
  const have = useMemo(() => new Set(playlist ? playlist.ids : []), [playlist]);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return songs.filter((s) => !have.has(s.id) && (!t || `${s.title} ${s.artist} ${s.album}`.toLowerCase().includes(t))).sort((a, b) => a.title.localeCompare(b.title));
  }, [songs, q, have]);
  if (!playlist) return null;
  const flip = (id) => setPicked((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });
  return (
    <div className="scrim" onPointerDown={onClose}>
      <div className="sheet pop" onPointerDown={(e) => e.stopPropagation()} role="dialog" aria-label="Add songs">
        <header>
          <div><i>add to</i><h3>{playlist.name}</h3></div>
          <button className="round" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>
        <label className="search"><Icon name="search" size={16} /><input type="text" placeholder="Search your songs" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} /></label>
        <div className="sheet-list" onScroll={(e) => { const el = e.currentTarget; if (el.scrollTop + el.clientHeight > el.scrollHeight - 200 && limit < list.length) setLimit(limit + PAGE); }}>
          {!list.length && <p className="hint">{q ? 'No matches.' : 'Every song is already in this playlist.'}</p>}
          {list.slice(0, limit).map((s) => (
            <button key={s.id} className={'pick' + (picked.has(s.id) ? ' on' : '')} onClick={() => flip(s.id)} aria-pressed={picked.has(s.id)}>
              <Cover song={s} size={96} icon={18} />
              <span><b>{s.title}</b><i>{s.artist}</i></span>
              <u>{picked.has(s.id) && <Icon name="check" size={15} />}</u>
            </button>
          ))}
        </div>
        <footer>
          <button className="btn" onClick={() => setPicked(new Set(list.map((s) => s.id)))}>Select all</button>
          <button className="btn solid" disabled={!picked.size} onClick={() => { onAdd(playlist.id, [...picked]); onClose(); }}>Add {picked.size || ''} songs</button>
        </footer>
      </div>
    </div>
  );
}
