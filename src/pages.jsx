import React, { useEffect, useMemo, useRef, useState } from 'react';
import DepthCarousel from './components/bits/DepthCarousel.jsx';
import AccordionGallery from './components/bits/AccordionGallery.jsx';
import ElasticSlider from './components/bits/ElasticSlider.jsx';
import SongList from './components/SongList.jsx';
import Cover, { Backdrop } from './components/Cover.jsx';
import Icon from './components/Icon.jsx';
import Toggle from './components/Toggle.jsx';
import Equalizer from './components/Equalizer.jsx';
import { Segmented } from './components/Segmented.jsx';
import { api, isAndroid } from './platform.js';
import { cmp } from './util.js';
import icon from './assets/icon.png';

export const TITLES = { home: 'Home', songs: 'All Songs', albums: 'Albums', artists: 'Artists', folders: 'Folders', playlists: 'Playlists', favorites: 'Favorites', recent: 'Recently Played', queue: 'Queue', playing: 'Now Playing', settings: 'Settings' };
export const ICONS = { home: 'home', songs: 'music', albums: 'disc-3', artists: 'users', folders: 'folder', playlists: 'list-music', favorites: 'heart', recent: 'clock', queue: 'list', playing: 'audio-lines', settings: 'settings' };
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

// picture links for the image-based React Bits parts (a plain brand-colour sleeve when there is no art)
const stand = (i) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="${['#3B1C09', '#213120', '#5a3a22'][i % 3]}"/><circle cx="200" cy="200" r="120" fill="none" stroke="#E9D1B9" stroke-width="2"/><circle cx="200" cy="200" r="104" fill="none" stroke="#E9D1B9" stroke-width="1" opacity=".5"/><circle cx="200" cy="200" r="30" fill="#E9D1B9"/></svg>`);
function usePictures(groups) {
  const [pics, setPics] = useState([]);
  const sig = groups.map((g) => g.name + (g.cover ? g.cover.id : '')).join('|');
  useEffect(() => {
    let dead = false;
    Promise.all(groups.map((g) => (g.cover ? api.getCover(g.cover, 480) : null))).then((u) => { if (!dead) setPics(u); });
    return () => { dead = true; };
  }, [sig]);
  return groups.map((g, i) => pics[i] || stand(i));
}
function useWidth() {
  const ref = useRef(null);
  const [w, setW] = useState(600);
  useEffect(() => { const ro = new ResizeObserver(() => ref.current && setW(ref.current.clientWidth)); ro.observe(ref.current); return () => ro.disconnect(); }, []);
  return [ref, w];
}

const Empty = ({ text, children }) => <div className="empty"><div><p>{text}</p>{children}</div></div>;
const Round = ({ name, label, ...p }) => <button className="round" title={label} aria-label={label} {...p}><Icon name={name} size={17} /></button>;

const CHIPS = [['songs', 'All songs'], ['favorites', 'Liked songs'], ['albums', 'Albums'], ['artists', 'Artists'], ['playlists', 'Playlists']];
function LibraryHead({ ctx, count, page }) {
  return (
    <div className="lib-head">
      <h2>My <em>library</em> <small>{count.toLocaleString()}</small></h2>
      <div className="chips">
        {CHIPS.map(([k, label]) => <button key={k} className={'chip' + (page === k ? ' on' : '')} onClick={() => ctx.go(k)}>{label}</button>)}
      </div>
    </div>
  );
}

export function Tracks({ ctx, songs, empty, sortable = false, from, head }) {
  const list = useMemo(() => (sortable ? sortSongs(songs, ctx.sort) : songs), [songs, ctx.sort, sortable]);
  return (
    <>
      {head}
      {list.length > 0 && (
        <div className="toolbar">
          {sortable && <Segmented items={SORTS} value={ctx.sort} onChange={ctx.setSort} label="Sort by" />}
          <div className="toolbar-end">
            <button className="btn solid" onClick={() => ctx.playList(list, list[0].id, undefined, from)}><Icon name="play" size={14} active /> Play</button>
            <Round name="shuffle" label="Shuffle" onClick={() => ctx.playList(list, list[Math.floor(Math.random() * list.length)].id, true, from)} />
          </div>
        </div>
      )}
      {list.length ? <SongList songs={list} currentId={ctx.currentId} playing={ctx.playing && ctx.active} favs={ctx.favs} onPlay={(id) => ctx.playList(list, id, undefined, from)} onFav={ctx.toggleFav} onMore={ctx.openMenu} /> : <Empty text={empty} />}
    </>
  );
}

// header of an album / artist / playlist / folder, over its own blurred cover
function Detail({ ctx, songs }) {
  const { group } = ctx.view;
  const first = songs.find((s) => s.cover) || songs[0] || null;
  const pl = group.kind === 'playlist' ? ctx.playlists.find((p) => p.id === group.name) : null;
  const name = ctx.title;
  return (
    <>
      <div className="hero">
        <Backdrop song={first} />
        <Round name="arrow-left" label="Back" onClick={() => window.history.back()} />
        <div className="hero-row">
          <Cover song={first} size={480} className="hero-art" icon={36} />
          <div className="hero-text">
            <i>{group.kind}</i>
            <h2 title={name}>{name}</h2>
            <span>{songs.length} songs{group.kind === 'album' && first ? ` · ${first.artist}` : ''}</span>
            <div className="hero-btns">
              {songs.length > 0 && <button className="btn solid" onClick={() => ctx.playList(songs, songs[0].id, undefined, name)}><Icon name="play" size={14} active /> Play</button>}
              {pl && <button className="btn" onClick={() => ctx.addSongs(pl.id)}><Icon name="plus" size={15} /> Add songs</button>}
              {songs.length > 1 && <Round name="shuffle" label="Shuffle" onClick={() => ctx.playList(songs, songs[Math.floor(Math.random() * songs.length)].id, true, name)} />}
              {pl && <Round name="pencil" label="Rename playlist" onClick={() => ctx.renamePlaylist(pl)} />}
              {pl && <Round name="trash-2" label="Delete playlist" onClick={() => ctx.deletePlaylist(pl)} />}
            </div>
          </div>
        </div>
      </div>
      {songs.length ? (
        <SongList songs={songs} currentId={ctx.currentId} playing={ctx.playing && ctx.active} favs={ctx.favs} onPlay={(id) => ctx.playList(songs, id, undefined, name)} onFav={ctx.toggleFav} onMore={ctx.openMenu} />
      ) : (
        <Empty text="No songs here yet.">{pl && <button className="btn solid" onClick={() => ctx.addSongs(pl.id)}><Icon name="plus" size={15} /> Add songs</button>}</Empty>
      )}
    </>
  );
}

const hello = () => { const h = new Date().getHours(); return h < 5 ? 'Good night' : h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

function Home({ ctx }) {
  const [box, w] = useWidth();
  const albums = useMemo(() => groupBy(ctx.lib, 'album').sort((a, b) => b.added - a.added).slice(0, 10), [ctx.lib]);
  const artists = useMemo(() => groupBy(ctx.lib, 'artist').sort((a, b) => b.songs.length - a.songs.length).slice(0, 12), [ctx.lib]);
  const albumPics = usePictures(albums);
  const items = useMemo(() => albums.map((a, i) => ({ image: albumPics[i], alt: a.name, title: a.name })), [albums, albumPics.join('')]);
  const [front, setFront] = useState(0);
  const size = Math.round(Math.max(150, Math.min(240, w * 0.34)));
  const recent = ctx.recentSongs.slice(0, 5);
  return (
    <div className="scroll" ref={box}>
      <header className="headline">
        <i>{hello()}</i>
        <h2>Listen to what <em>moves</em> you</h2>
      </header>
      {!ctx.lib.length && <Empty text={ctx.scanning ? 'Looking for your music…' : 'Your library is empty.'}><button className="btn solid" onClick={() => ctx.go('folders')}>Add music</button></Empty>}
      {albums.length > 0 && (
        <section className="block">
          <div className="block-head"><h3>Recently <em>added</em></h3><button onClick={() => ctx.go('albums')}>See all</button></div>
          <div className="carousel" style={{ height: size + 60 }}>
            <DepthCarousel items={items} cardWidth={size} cardHeight={size} radius={18} tint="#17100a" depth={150} spread={Math.round(size * 0.42)} visibleCards={w < 520 ? 2 : 4} blur={0} showIndicators={false} showArrows={w > 520} onChange={(i) => setFront(i)} onSelect={(i) => ctx.openGroup('album', albums[i].name)} />
          </div>
          <button className="caption" onClick={() => albums[front] && ctx.openGroup('album', albums[front].name)}><b>{albums[front]?.name}</b><span>{albums[front]?.artist}</span></button>
        </section>
      )}
      {artists.length > 0 && (
        <section className="block">
          <div className="block-head"><h3>Your <em>artists</em></h3><button onClick={() => ctx.go('artists')}>See all</button></div>
          <div className="strip">
            {artists.map((a) => (
              <button key={a.name} className="artist-card" onClick={() => ctx.openGroup('artist', a.name)}>
                <Cover song={a.cover} size={200} />
                <span><b>{a.name}</b><i>{a.songs.length} songs</i></span>
              </button>
            ))}
          </div>
        </section>
      )}
      {recent.length > 0 && (
        <section className="block">
          <div className="block-head"><h3>Jump <em>back in</em></h3><button onClick={() => ctx.go('recent')}>See all</button></div>
          <div className="tiles">
            {recent.map((s) => (
              <button key={s.id} className="tile" onClick={() => ctx.playList(ctx.recentSongs, s.id, undefined, 'Recently played')}>
                <Cover song={s} size={96} icon={20} />
                <span><b>{s.title}</b><i>{s.artist}</i></span>
                <u><Icon name="play" size={14} active /></u>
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
  return (
    <div className="scroll">
      <LibraryHead ctx={ctx} count={groups.length} page={kind + 's'} />
      {!groups.length && <Empty text="Nothing here yet." />}
      <div className={'grid ' + kind}>
        {groups.map((g) => (
          <button key={g.name} className="card" onClick={() => ctx.openGroup(kind, g.name)}>
            <Cover song={g.cover} size={200} />
            <b>{g.name}</b>
            <i>{kind === 'album' ? g.artist : `${g.songs.length} songs`}</i>
          </button>
        ))}
      </div>
    </div>
  );
}

function PlaylistGallery({ ctx, lists, vertical }) {
  const groups = lists.map((p) => ({ name: p.id, cover: p.ids.map((id) => ctx.byId.get(id)).find((s) => s && s.cover) || null }));
  const pics = usePictures(groups);
  const items = lists.map((p, i) => ({ image: pics[i], label: p.name }));
  return (
    <AccordionGallery key={lists.map((p) => p.id + p.name).join() + vertical} items={items} defaultIndex={0} accentColor="#E9D1B9" overlayColor="#17100a" textColor="#F2E6D8" grayscale={false}
      height={vertical ? Math.max(200, lists.length * 92) : 280} orientation={vertical ? 'vertical' : 'horizontal'} radius={18} tilt={0} trigger={isAndroid ? 'click' : 'hover'} onSelect={(i) => ctx.openGroup('playlist', lists[i].id)} />
  );
}

function Playlists({ ctx }) {
  const [box, w] = useWidth();
  const vertical = w < 620;
  const rows = [];
  for (let i = 0; i < ctx.playlists.length; i += 5) rows.push(ctx.playlists.slice(i, i + 5));
  return (
    <div className="scroll" ref={box}>
      <LibraryHead ctx={ctx} count={ctx.playlists.length} page="playlists" />
      <div className="toolbar"><div className="toolbar-end"><button className="btn solid" onClick={() => ctx.newPlaylist()}><Icon name="plus" size={15} /> New playlist</button></div></div>
      {!ctx.playlists.length && <Empty text="Make your first playlist, then add songs to it." />}
      <div className="galleries">{rows.map((r) => <PlaylistGallery key={r[0].id} ctx={ctx} lists={r} vertical={vertical} />)}</div>
      {ctx.playlists.length > 0 && <p className="hint">{isAndroid ? 'Tap a cover to widen it, tap again to open.' : 'Point at a cover to widen it, click to open.'}</p>}
    </div>
  );
}

function Folders({ ctx }) {
  return (
    <div className="scroll">
      <header className="headline"><i>Where it lives</i><h2>Your <em>folders</em></h2></header>
      <div className="toolbar">
        {!isAndroid && <>
          <button className="btn solid" onClick={ctx.addFolder}><Icon name="folder-plus" size={15} /> Add folder</button>
          <button className="btn" onClick={ctx.useMusicFolder}>My Music folder</button>
          <button className="btn" onClick={ctx.scanAll}>Whole PC</button>
        </>}
        <button className="btn" onClick={ctx.rescan}><Icon name="refresh-cw" size={15} /> Rescan</button>
      </div>
      {!ctx.folders.length && <Empty text="No music folders yet. Add one to start." />}
      {ctx.folders.map((f) => (
        <div key={f} className="line">
          <Icon name="folder" />
          <button className="line-main" onClick={() => ctx.openGroup('folder', f)}>{f === '*' ? 'Whole PC' : f}</button>
          {!isAndroid && <Round name="x" label="Remove folder from Chroma (files are not deleted)" onClick={() => ctx.removeFolder(f)} />}
        </div>
      ))}
    </div>
  );
}

function Queue({ ctx }) {
  return (
    <div className="scroll">
      <header className="headline"><i>Coming next</i><h2>The <em>queue</em></h2></header>
      <QueueList ctx={ctx} />
    </div>
  );
}
export function QueueList({ ctx }) {
  const { queue, byId } = ctx;
  return (
    <>
      {queue.length > 0 && <div className="toolbar"><span className="count">{queue.length} up next</span><div className="toolbar-end"><button className="btn" onClick={() => ctx.setQueue([])}>Clear</button></div></div>}
      {!queue.length && <Empty text="Nothing queued. Use “Play next” or “Add to queue” on any song." />}
      {queue.map((id, i) => {
        const s = byId.get(id);
        if (!s) return null;
        return (
          <div key={id} className="line">
            <Cover song={s} size={96} icon={18} />
            <button className="line-main" onClick={() => ctx.playQueued(id)}>{s.title}<i>{s.artist}</i></button>
            <Round name="chevron-up" label="Move up" disabled={!i} onClick={() => ctx.moveQueue(i, -1)} />
            <Round name="chevron-down" label="Move down" disabled={i === queue.length - 1} onClick={() => ctx.moveQueue(i, 1)} />
            <Round name="x" label="Remove from queue" onClick={() => ctx.setQueue(queue.filter((x) => x !== id))} />
          </div>
        );
      })}
    </>
  );
}

const Row = ({ title, hint, children }) => (
  <div className="setting"><div><b>{title}</b>{hint && <i>{hint}</i>}</div><div className="setting-ctl">{children}</div></div>
);
const Group = ({ script, title, children }) => (
  <section className="set-group"><header><i>{script}</i><h3>{title}</h3></header><div className="set-card">{children}</div></section>
);
function Settings({ ctx }) {
  const s = ctx.settings;
  const set = (k, v) => ctx.setSettings({ ...s, [k]: v });
  const [hidden, setHidden] = useState(false);
  return (
    <div className="scroll settings">
      <header className="headline"><i>Make it yours</i><h2>Quietly <em>tailored</em> to you</h2></header>
      <Group script="how it looks" title="Appearance">
        <Row title="Theme"><Segmented items={[['dark', 'Noir'], ['light', 'Ivory']]} value={s.theme} onChange={(v) => set('theme', v)} /></Row>
        <Row title="Cover backdrop" hint="The album art, softly blurred behind the app"><Toggle on={s.backdrop} onChange={(v) => set('backdrop', v)} label="Cover backdrop" /></Row>
        <Row title="Opening animation"><Toggle on={s.intro} onChange={(v) => set('intro', v)} label="Opening animation" /></Row>
      </Group>
      <Group script="how it moves" title="Motion">
        <Row title="Character" hint="Calm never overshoots"><Segmented items={[['springy', 'Springy'], ['calm', 'Calm']]} value={s.character} onChange={(v) => set('character', v)} /></Row>
        <Row title="Speed"><Segmented items={[['relaxed', 'Relaxed'], ['normal', 'Normal'], ['snappy', 'Snappy']]} value={s.speed} onChange={(v) => set('speed', v)} /></Row>
      </Group>
      <Group script="how it plays" title="Playback">
        <Row title="Volume"><div className="eslider"><ElasticSlider value={Math.round(ctx.volume * 100)} onChange={(v) => ctx.setVolume(v / 100)} ariaLabel="Volume" /></div></Row>
        <Row title="Resume last song" hint="Opens where you stopped, paused"><Toggle on={s.resume} onChange={(v) => set('resume', v)} label="Resume last song" /></Row>
        <Row title="Sleep timer" hint="Pauses the music after a while"><button className="btn" onClick={ctx.cycleSleep}><Icon name="timer" size={15} /> {ctx.sleepLeft ? ctx.sleepLeft + ' min' : 'Off'}</button></Row>
      </Group>
      <Group script="how it sounds" title="Equalizer"><div className="set-eq"><Equalizer eq={ctx.eq} setEq={ctx.setEq} /></div></Group>
      <Group script="what it holds" title="Library">
        <Row title="Music folders" hint={`${ctx.folders.length} folders · ${ctx.lib.length} songs`}><button className="btn" onClick={() => ctx.go('folders')}>Manage</button></Row>
        <Row title="Missing files" hint="Moved or deleted on the device"><span className="num">{ctx.missing}</span></Row>
        <Row title="Hidden songs" hint="Hidden inside Chroma only. Files are untouched."><button className="btn" disabled={!ctx.hidden.length} onClick={() => setHidden(!hidden)}>{ctx.hidden.length} {hidden ? '· close' : '· show'}</button></Row>
        {hidden && ctx.hidden.map((h) => <div key={h.id} className="line"><span className="line-main">{h.title}<i>{h.artist}</i></span><button className="btn" onClick={() => ctx.setRemoved(h, false)}><Icon name="undo-2" size={15} /> Restore</button></div>)}
        <Row title="Listening history"><button className="btn" onClick={ctx.clearRecent}>Clear</button></Row>
        <Row title="Backup" hint="Favorites and playlists, as text"><button className="btn" onClick={ctx.exportData}>Copy</button></Row>
      </Group>
      {!isAndroid && (
        <Group script="quick keys" title="Shortcuts">
          {[['Space', 'Play or pause'], ['← →', 'Seek 5 seconds'], ['↑ ↓', 'Volume'], ['N  P', 'Next and previous'], ['F', 'Favorite'], ['L', 'Full-screen player'], ['Esc', 'Minimize player'], ['Ctrl F', 'Search'], ['Ctrl M', 'Mini player']].map(([k, v]) => <Row key={k} title={v}><kbd>{k}</kbd></Row>)}
        </Group>
      )}
      <footer className="about"><img src={icon} alt="" /><h3>Chroma</h3><p>an <em>offline</em> music player · version 2.1</p></footer>
    </div>
  );
}

export default function Page({ ctx }) {
  const { view } = ctx;
  if (view.query) return <Tracks ctx={ctx} songs={view.songs} sortable empty="No matches." from="Search" head={<div className="lib-head"><h2>Results for <em>{view.query}</em> <small>{view.songs.length}</small></h2></div>} />;
  if (view.group) return <Detail ctx={ctx} songs={view.songs} />;
  switch (view.page) {
    case 'songs': return <Tracks ctx={ctx} songs={view.songs} sortable from="All songs" head={<LibraryHead ctx={ctx} count={view.songs.length} page="songs" />} empty={ctx.scanning ? 'Looking for your music…' : 'No songs yet. Add a folder from the Folders page.'} />;
    case 'albums': return <Groups ctx={ctx} kind="album" />;
    case 'artists': return <Groups ctx={ctx} kind="artist" />;
    case 'folders': return <Folders ctx={ctx} />;
    case 'playlists': return <Playlists ctx={ctx} />;
    case 'favorites': return <Tracks ctx={ctx} songs={view.songs} sortable from="Liked songs" head={<LibraryHead ctx={ctx} count={view.songs.length} page="favorites" />} empty="No liked songs yet. Tap the heart on a song." />;
    case 'recent': return <Tracks ctx={ctx} songs={view.songs} from="Recently played" head={<div className="lib-head"><h2>Recently <em>played</em></h2></div>} empty="Songs you play show up here." />;
    case 'queue': return <Queue ctx={ctx} />;
    case 'settings': return <Settings ctx={ctx} />;
    default: return <Home ctx={ctx} />;
  }
}
