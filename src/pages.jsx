import React, { useEffect, useMemo, useRef, useState } from 'react';
import DepthCarousel from './components/bits/DepthCarousel.jsx';
import AccordionGallery from './components/bits/AccordionGallery.jsx';
import ElasticSlider from './components/bits/ElasticSlider.jsx';
import SongList from './components/SongList.jsx';
import Cover from './components/Cover.jsx';
import Icon from './components/Icon.jsx';
import Lyrics from './components/Lyrics.jsx';
import Visualizer from './components/Visualizer.jsx';
import Equalizer from './components/Equalizer.jsx';
import { Segmented } from './components/Glass.jsx';
import { api, isAndroid } from './platform.js';
import { fmtTime, fmtSize, qualityOf, codecLabel, cmp } from './util.js';
import icon from './assets/icon.png';

export const TITLES = { home: 'Home', songs: 'All Songs', albums: 'Albums', artists: 'Artists', folders: 'Folders', playlists: 'Playlists', favorites: 'Favorites', recent: 'Recently Played', queue: 'Queue', playing: 'Now Playing', settings: 'Settings' };
const SORTS = [['title', 'Title'], ['artist', 'Artist'], ['album', 'Album'], ['added', 'Newest']];

export function sortSongs(list, sort) {
  const l = list.slice();
  if (sort === 'added') l.sort((a, b) => b.addedAt - a.addedAt || cmp(a.title, b.title));
  else if (sort === 'title') l.sort((a, b) => cmp(a.title, b.title));
  else if (sort === 'artist') l.sort((a, b) => cmp(a.artist, b.artist) || cmp(a.album, b.album) || (a.track || 0) - (b.track || 0));
  else l.sort((a, b) => cmp(a.album, b.album) || (a.track || 0) - (b.track || 0) || cmp(a.title, b.title));
  return l;
}
export function groupBy(songs, key) {
  const m = new Map();
  for (const s of songs) {
    let g = m.get(s[key]);
    if (!g) m.set(s[key], (g = { name: s[key], songs: [], cover: null, artist: s.artist, added: 0 }));
    g.songs.push(s);
    if (!g.cover && s.cover) g.cover = s;
    if (g.artist !== s.artist) g.artist = 'Various artists';
    g.added = Math.max(g.added, s.addedAt);
  }
  return [...m.values()];
}

// picture links for the image-based React Bits components (brand-coloured stand-in when a song has no art)
const stand = (i) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="${['#3B1C09', '#213120', '#8a5a34'][i % 3]}"/><circle cx="200" cy="200" r="120" fill="none" stroke="#E9D1B9" stroke-width="3"/><circle cx="200" cy="200" r="44" fill="#E9D1B9"/></svg>`);
function usePictures(groups) {
  const [pics, setPics] = useState({});
  const sig = groups.map((g) => g.name).join('|');
  useEffect(() => {
    let dead = false;
    Promise.all(groups.map((g) => (g.cover ? api.getCover(g.cover, 480) : null))).then((u) => { if (!dead) setPics(Object.fromEntries(groups.map((g, i) => [g.name, u[i]]))); });
    return () => { dead = true; };
  }, [sig]);
  return groups.map((g, i) => pics[g.name] || stand(i));
}
function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => { const ro = new ResizeObserver(() => ref.current && setW(ref.current.clientWidth)); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  return [ref, w];
}

const Empty = ({ text, children }) => <div className="empty"><div><p>{text}</p>{children}</div></div>;

export function Tracks({ ctx, songs, empty, sortable = false }) {
  const list = useMemo(() => (sortable ? sortSongs(songs, ctx.sort) : songs), [songs, ctx.sort, sortable]);
  return (
    <>
      <div className="toolbar">
        {sortable && <Segmented items={SORTS} value={ctx.sort} onChange={ctx.setSort} label="Sort by" />}
        <span className="count">{list.length.toLocaleString()} songs</span>
        {list.length > 0 && <div className="toolbar-end"><button className="pill on" onClick={() => ctx.playList(list, list[0].id)}><Icon name="play" size={15} active /> Play</button>
          <button className="pill" onClick={() => ctx.playList(list, list[Math.floor(Math.random() * list.length)].id, true)}><Icon name="shuffle" size={15} /> Shuffle</button></div>}
      </div>
      {list.length ? <SongList songs={list} currentId={ctx.currentId} playing={ctx.playing && ctx.active} favs={ctx.favs} onPlay={(id) => ctx.playList(list, id)} onFav={ctx.toggleFav} onMore={ctx.openMenu} /> : <Empty text={empty} />}
    </>
  );
}

function Home({ ctx }) {
  const [box, w] = useWidth();
  const albums = useMemo(() => groupBy(ctx.lib, 'album').sort((a, b) => b.added - a.added).slice(0, 10), [ctx.lib]);
  const artists = useMemo(() => groupBy(ctx.lib, 'artist').sort((a, b) => b.songs.length - a.songs.length).slice(0, 6), [ctx.lib]);
  const albumPics = usePictures(albums);
  const artistPics = usePictures(artists);
  const carouselItems = useMemo(() => albums.map((a, i) => ({ image: albumPics[i], alt: a.name, title: a.name })), [albums, albumPics.join('')]);
  const galleryItems = useMemo(() => artists.map((a, i) => ({ image: artistPics[i], label: a.name })), [artists, artistPics.join('')]);
  const [front, setFront] = useState(0);
  const size = Math.round(Math.max(150, Math.min(250, w * 0.34)));
  const recent = ctx.recentSongs.slice(0, 6);
  return (
    <div className="scroll" ref={box}>
      {!ctx.lib.length && <Empty text={ctx.scanning ? 'Looking for your music…' : 'Your library is empty.'}><button className="pill on" onClick={() => ctx.go('folders')}>Add music</button></Empty>}
      {albums.length > 0 && (
        <section className="block">
          <h2>Recently added</h2>
          <div className="carousel" style={{ height: size + 90 }}>
            <DepthCarousel items={carouselItems} cardWidth={size} cardHeight={size} radius={20} tint="#3B1C09" depth={150} spread={Math.round(size * 0.42)} visibleCards={w < 520 ? 2 : 4} blur={2} showIndicators={false} onChange={(i) => setFront(i)} onSelect={(i) => ctx.openGroup('album', albums[i].name)} />
          </div>
          <button className="caption" onClick={() => albums[front] && ctx.openGroup('album', albums[front].name)}><b>{albums[front]?.name}</b><span>{albums[front]?.artist}</span></button>
        </section>
      )}
      {artists.length > 1 && (
        <section className="block">
          <h2>Top artists</h2>
          <AccordionGallery key={artists.length + (w < 560 ? 'v' : 'h')} items={galleryItems} defaultIndex={0} accentColor="#E9D1B9" overlayColor="#3B1C09" textColor="#fff4e6" grayscale={false} height={w < 560 ? 380 : 260} orientation={w < 560 ? 'vertical' : 'horizontal'} radius={18} tilt={4} trigger={isAndroid ? 'click' : 'hover'} onSelect={(i) => ctx.openGroup('artist', artists[i].name)} />
        </section>
      )}
      {recent.length > 0 && (
        <section className="block">
          <h2>Jump back in</h2>
          <div className="tiles">
            {recent.map((s) => (
              <button key={s.id} className="tile" onClick={() => ctx.playList(ctx.recentSongs, s.id)}>
                <Cover song={s} size={96} icon={20} />
                <span><b>{s.title}</b><i>{s.artist}</i></span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Groups({ ctx, kind }) {
  const groups = useMemo(() => groupBy(ctx.lib, kind).sort((a, b) => cmp(a.name, b.name)), [ctx.lib, kind]);
  if (!groups.length) return <Empty text="Nothing here yet." />;
  return (
    <div className="scroll">
      <div className={'grid ' + kind}>
        {groups.map((g) => (
          <button key={g.name} className="card" onClick={() => ctx.openGroup(kind, g.name)}>
            <Cover song={g.cover} size={200} />
            <b>{g.name}</b>
            <i>{kind === 'album' ? `${g.artist} · ${g.songs.length}` : `${g.songs.length} songs`}</i>
          </button>
        ))}
      </div>
    </div>
  );
}

function Folders({ ctx }) {
  return (
    <div className="scroll">
      {!isAndroid && (
        <div className="toolbar">
          <button className="pill on" onClick={ctx.addFolder}><Icon name="folder-plus" size={15} /> Add folder</button>
          <button className="pill" onClick={ctx.useMusicFolder}>Use my Music folder</button>
          <button className="pill" onClick={ctx.scanAll}>Search whole PC</button>
          <button className="pill" onClick={ctx.rescan}><Icon name="refresh-cw" size={15} /> Rescan</button>
        </div>
      )}
      {isAndroid && <div className="toolbar"><button className="pill on" onClick={ctx.rescan}><Icon name="refresh-cw" size={15} /> Rescan phone</button></div>}
      {!ctx.folders.length && <Empty text="No music folders yet. Add one to start." />}
      {ctx.folders.map((f) => (
        <div key={f} className="line">
          <Icon name="folder" />
          <button className="line-main" onClick={() => ctx.openGroup('folder', f)}>{f === '*' ? 'Whole PC' : f}</button>
          {!isAndroid && <button className="ico keep" title="Remove this folder from Chroma (files are not deleted)" onClick={() => ctx.removeFolder(f)}><Icon name="x" size={16} /></button>}
        </div>
      ))}
    </div>
  );
}

function Playlists({ ctx }) {
  return (
    <div className="scroll">
      <div className="toolbar"><button className="pill on" onClick={() => ctx.newPlaylist()}><Icon name="plus" size={15} /> New playlist</button></div>
      {!ctx.playlists.length && <Empty text="Make a playlist, then add songs from the ⋯ menu." />}
      {ctx.playlists.map((p) => (
        <div key={p.id} className="line">
          <Icon name="list-music" />
          <button className="line-main" onClick={() => ctx.openGroup('playlist', p.id)}>{p.name}<i>{p.ids.length} songs</i></button>
          <button className="ico keep" title="Rename" onClick={() => ctx.renamePlaylist(p)}><Icon name="pencil" size={16} /></button>
          <button className="ico keep" title="Delete playlist" onClick={() => ctx.deletePlaylist(p)}><Icon name="trash-2" size={16} /></button>
        </div>
      ))}
    </div>
  );
}

function Queue({ ctx }) {
  const { queue, byId } = ctx;
  return (
    <div className="scroll">
      <div className="toolbar"><span className="count">{queue.length} up next</span>{queue.length > 0 && <div className="toolbar-end"><button className="pill" onClick={() => ctx.setQueue([])}>Clear</button></div>}</div>
      {ctx.current && <div className="line now"><Icon name="audio-lines" /><span className="line-main">{ctx.current.title}<i>Playing now</i></span></div>}
      {!queue.length && <Empty text="Nothing queued. Use “Play next” or “Add to queue” in a song’s ⋯ menu." />}
      {queue.map((id, i) => {
        const s = byId.get(id);
        if (!s) return null;
        return (
          <div key={id} className="line">
            <Cover song={s} size={96} icon={18} />
            <button className="line-main" onClick={() => ctx.playQueued(id)}>{s.title}<i>{s.artist}</i></button>
            <button className="ico keep" disabled={!i} title="Move up" onClick={() => ctx.moveQueue(i, -1)}><Icon name="chevron-up" size={16} /></button>
            <button className="ico keep" disabled={i === queue.length - 1} title="Move down" onClick={() => ctx.moveQueue(i, 1)}><Icon name="chevron-down" size={16} /></button>
            <button className="ico keep" title="Remove from queue" onClick={() => ctx.setQueue(queue.filter((x) => x !== id))}><Icon name="x" size={16} /></button>
          </div>
        );
      })}
    </div>
  );
}

function Playing({ ctx }) {
  const s = ctx.current;
  const [panel, setPanel] = useState('lyrics');
  if (!s) return <Empty text="Nothing playing. Pick a song first." />;
  const q = qualityOf(s);
  const spec = [['Format', codecLabel(s)], ['Bitrate', s.bitrate && s.bitrate + ' kbps'], ['Sample rate', s.sampleRate && (s.sampleRate / 1000) + ' kHz'], ['Bit depth', s.bitDepth && s.bitDepth + '-bit'], ['Genre', s.genre], ['Year', s.year], ['Length', fmtTime(s.duration)], ['Size', fmtSize(s.size)]];
  return (
    <div className="playing">
      <div className="p-left">
        <Cover song={s} size={480} className="p-art" icon={60} />
        <h2 title={s.title}>{s.title}</h2>
        <button className="p-artist" onClick={() => ctx.openGroup('artist', s.artist)}>{s.artist}</button>
        <button className="p-album" onClick={() => ctx.openGroup('album', s.album)}>{s.album}</button>
        <span className="badge">{q}</span>
      </div>
      <div className="p-right">
        <Visualizer analyser={ctx.analyser} playing={ctx.playing} active={ctx.active} />
        <Segmented items={[['lyrics', 'Lyrics'], ['details', 'Details'], ['eq', 'Equalizer']]} value={panel} onChange={setPanel} />
        <div className="p-body">
          {panel === 'lyrics' && <Lyrics song={s} audioRef={ctx.audioRef} onSeek={ctx.seek} />}
          {panel === 'details' && <div className="specs">{spec.map(([k, v]) => <div key={k} className="spec"><span>{k}</span><b>{v || '—'}</b></div>)}<div className="path">{s.path}</div></div>}
          {panel === 'eq' && <Equalizer eq={ctx.eq} setEq={ctx.setEq} />}
        </div>
      </div>
    </div>
  );
}

function Row({ title, hint, children }) {
  return <div className="setting"><div><b>{title}</b>{hint && <i>{hint}</i>}</div><div className="setting-ctl">{children}</div></div>;
}
function Settings({ ctx }) {
  const [tab, setTab] = useState('library');
  const s = ctx.settings;
  const set = (k, v) => ctx.setSettings({ ...s, [k]: v });
  const tabs = [['library', 'Library'], ['playback', 'Playback'], ['audio', 'Audio & EQ'], ['look', 'Appearance'], ['keys', 'Shortcuts'], ['data', 'Data'], ['about', 'About']];
  return (
    <>
      <div className="toolbar"><Segmented items={tabs} value={tab} onChange={setTab} /></div>
      <div className="scroll">
        {tab === 'library' && <>
          <Row title="Music folders" hint={`${ctx.folders.length} folders, ${ctx.lib.length} songs`}><button className="pill" onClick={() => ctx.go('folders')}>Manage</button></Row>
          <Row title="Missing files" hint="Songs whose file was moved or deleted">{ctx.missing}</Row>
          <Row title="Hidden songs" hint="Hidden only inside Chroma. Your files are untouched.">{ctx.hidden.length}</Row>
          {ctx.hidden.map((h) => <div key={h.id} className="line"><span className="line-main">{h.title}<i>{h.artist}</i></span><button className="pill" onClick={() => ctx.setRemoved(h, false)}><Icon name="undo-2" size={15} /> Restore</button></div>)}
        </>}
        {tab === 'playback' && <>
          <Row title="Volume"><div className="eslider"><ElasticSlider value={Math.round(ctx.volume * 100)} onChange={(v) => ctx.setVolume(v / 100)} ariaLabel="Volume" /></div></Row>
          <Row title="Resume last song" hint="Open where you stopped (paused)"><button className={'pill' + (s.resume ? ' on' : '')} onClick={() => set('resume', !s.resume)}>{s.resume ? 'On' : 'Off'}</button></Row>
          <Row title="Sleep timer" hint="Pause music after a while"><button className="pill" onClick={ctx.cycleSleep}><Icon name="timer" size={15} /> {ctx.sleepLeft ? ctx.sleepLeft + ' min' : 'Off'}</button></Row>
        </>}
        {tab === 'audio' && <div className="eq-page"><Equalizer eq={ctx.eq} setEq={ctx.setEq} /></div>}
        {tab === 'look' && <>
          <Row title="Theme"><Segmented items={[['light', 'Light'], ['dark', 'Dark']]} value={s.theme} onChange={(v) => set('theme', v)} /></Row>
          <Row title="Glass effects" hint="Lite turns off blur and light bending (cooler device)"><Segmented items={[['full', 'Full'], ['lite', 'Lite']]} value={s.glass} onChange={(v) => set('glass', v)} /></Row>
          <Row title="Motion" hint="Springy bounces a little, Calm never overshoots"><Segmented items={[['springy', 'Springy'], ['calm', 'Calm']]} value={s.character} onChange={(v) => set('character', v)} /></Row>
          <Row title="Animation speed"><Segmented items={[['relaxed', 'Relaxed'], ['normal', 'Normal'], ['snappy', 'Snappy']]} value={s.speed} onChange={(v) => set('speed', v)} /></Row>
          <Row title="Opening animation" hint="The glass logo when the app starts"><button className={'pill' + (s.intro ? ' on' : '')} onClick={() => set('intro', !s.intro)}>{s.intro ? 'On' : 'Off'}</button></Row>
        </>}
        {tab === 'keys' && [['Space', 'Play or pause'], ['← / →', 'Back or forward 5 seconds'], ['↑ / ↓', 'Volume'], ['N / P', 'Next / previous'], ['F', 'Favorite'], ['L', 'Now Playing'], ['Ctrl + F', 'Search'], ['Ctrl + M', 'Mini player (Windows)']].map(([k, v]) => <Row key={k} title={v}><kbd>{k}</kbd></Row>)}
        {tab === 'data' && <>
          <Row title="Listening history"><button className="pill" onClick={ctx.clearRecent}>Clear</button></Row>
          <Row title="Favorites and playlists" hint="Copy a backup as text"><button className="pill" onClick={ctx.exportData}>Copy backup</button></Row>
        </>}
        {tab === 'about' && <div className="about"><img src={icon} alt="" /><h2>Chroma</h2><p>Version 2.0 · Offline music player. No accounts, no internet needed.</p><p>UI parts: React Bits, Hairline Icons (MIT), ReactDrops Glass Slab Logo.</p></div>}
      </div>
    </>
  );
}

export default function Page({ ctx }) {
  const { view } = ctx;
  if (view.query) return <Tracks ctx={ctx} songs={view.songs} sortable empty="No matches." />;
  if (view.group) return <Tracks ctx={ctx} songs={view.songs} empty="No songs here." />;
  switch (view.page) {
    case 'home': return <Home ctx={ctx} />;
    case 'albums': return <Groups ctx={ctx} kind="album" />;
    case 'artists': return <Groups ctx={ctx} kind="artist" />;
    case 'folders': return <Folders ctx={ctx} />;
    case 'playlists': return <Playlists ctx={ctx} />;
    case 'favorites': return <Tracks ctx={ctx} songs={view.songs} sortable empty="No favorites yet. Tap the heart on a song." />;
    case 'recent': return <Tracks ctx={ctx} songs={view.songs} empty="Songs you play show up here." />;
    case 'queue': return <Queue ctx={ctx} />;
    case 'playing': return <Playing ctx={ctx} />;
    case 'settings': return <Settings ctx={ctx} />;
    default: return <Tracks ctx={ctx} songs={view.songs} sortable empty={ctx.scanning ? 'Looking for your music…' : 'No songs yet. Add a folder from the Folders page.'} />;
  }
}
