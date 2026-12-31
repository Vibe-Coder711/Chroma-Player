import React, { useEffect, useState } from 'react';
import { api } from '../platform.js';
import Icon from './Icon.jsx';

export function useCover(song, size) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let dead = false;
    setUrl(null);
    if (song) api.getCover(song, size).then((u) => { if (!dead) setUrl(u); });
    return () => { dead = true; };
  }, [song && song.id, size]);
  return url;
}

export default function Cover({ song, size = 200, className = '', icon = 30 }) {
  const url = useCover(song, size);
  return (
    <div className={'art ' + className}>
      {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <Icon name="disc-3" size={icon} />}
    </div>
  );
}
