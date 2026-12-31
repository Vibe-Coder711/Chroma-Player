import React, { useEffect, useRef, useState } from 'react';
import { parseLrc } from '../util.js';
import { api } from '../platform.js';
import { useAudioTime } from '../hooks.js';

export default function Lyrics({ song, audioRef, onSeek }) {
  const [data, setData] = useState(undefined); // undefined = loading, null = none
  const box = useRef(null);
  const time = useAudioTime(audioRef, !!(data && data.synced));

  useEffect(() => {
    let dead = false;
    setData(undefined);
    if (!song) return;
    Promise.resolve(api.getLyrics(song)).then((t) => { if (!dead) setData(parseLrc(t)); });
    return () => { dead = true; };
  }, [song && song.path]);

  let active = -1;
  if (data && data.synced) {
    for (let i = 0; i < data.lines.length; i++) { if (data.lines[i].t <= time + 0.15) active = i; else break; }
  }
  useEffect(() => {
    const el = box.current && box.current.querySelector('.ly.on');
    if (el) box.current.scrollTo({ top: el.offsetTop - box.current.clientHeight / 2 + el.clientHeight / 2, behavior: 'smooth' });
  }, [active]);

  if (!song) return <div className="lyempty">Nothing playing</div>;
  if (data === undefined) return <div className="lyempty">Loading…</div>;
  if (!data) return <div className="lyempty">No lyrics found.<br />On Windows, put a <b>.lrc</b> file with the same name next to the song<br />(example: <i>song.mp3</i> + <i>song.lrc</i>).</div>;
  return (
    <div className="lyrics" ref={box}>
      {data.lines.map((l, i) => (
        <div key={i} className={'ly' + (i === active ? ' on' : i < active ? ' past' : '')} onClick={() => data.synced && onSeek(l.t)}>{l.text || '♪'}</div>
      ))}
    </div>
  );
}
