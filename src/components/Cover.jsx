import React, { useEffect, useState } from 'react';
import { api } from '../platform.js';
import Icon from './Icon.jsx';

export function useCover(song, size) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let dead = false;
    if (!song) { setUrl(null); return; }
    api.getCover(song, size).then((u) => { if (!dead) setUrl(u); });
    return () => { dead = true; };
  }, [song && song.id, size]);
  return url;
}

export default function Cover({ song, size = 200, className = '', icon = 24 }) {
  const url = useCover(song, size);
  return (
    <div className={'art ' + className}>
      {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <Icon name="music" size={icon} />}
    </div>
  );
}

// the album cover, blurred, as a backdrop (the picture itself is small, so this stays cheap)
export function Backdrop({ song }) {
  const url = useCover(song, 160);
  return <div className="backdrop" aria-hidden="true">{url && <img key={url} src={url} alt="" />}</div>;
}
