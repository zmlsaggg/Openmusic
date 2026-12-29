import { useMemo, useState } from "react";
import {
  AudioLines, Search, Home, Library, Heart, Clock3, Plus, ChevronDown,
  Play, Pause, SkipBack, SkipForward, Volume2, ListMusic, SlidersHorizontal,
  ExternalLink, Disc3, Radio, Sparkles, MoreHorizontal, Shuffle, Repeat2,
} from "lucide-react";

type Variant = {
  id: string;
  name: string;
  provider: string;
  format: string;
  duration: string;
  access: "Demo" | "Preview" | "External";
};
type Track = {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: number;
  cover: string;
  variants: Variant[];
};

const tracks: Track[] = [
  {
    id: "teardrop", title: "Teardrop", artist: "Massive Attack", album: "Mezzanine", year: 1998, cover: "violet",
    variants: [
      { id: "t1", name: "Album version", provider: "OpenMusic demo", format: "Lossless · 16-bit", duration: "5:30", access: "Demo" },
      { id: "t2", name: "Live at the Royal Albert Hall", provider: "OpenMusic demo", format: "High quality", duration: "6:14", access: "Demo" },
      { id: "t3", name: "Instrumental", provider: "OpenMusic demo", format: "Preview only", duration: "5:30", access: "Preview" },
    ],
  },
  {
    id: "after-dark", title: "After Dark", artist: "Mr.Kitty", album: "Time", year: 2014, cover: "amber",
    variants: [
      { id: "a1", name: "Album version", provider: "OpenMusic demo", format: "High quality", duration: "4:17", access: "Demo" },
      { id: "a2", name: "Slowed + reverb", provider: "OpenMusic demo", format: "Preview only", duration: "5:02", access: "Preview" },
    ],
  },
  {
    id: "not-in-love", title: "Not in Love", artist: "Crystal Castles, Robert Smith", album: "(III) · Single", year: 2010, cover: "blue",
    variants: [
      { id: "n1", name: "Single version", provider: "OpenMusic demo", format: "High quality", duration: "3:42", access: "Demo" },
      { id: "n2", name: "Live recording", provider: "OpenMusic demo", format: "Preview only", duration: "4:08", access: "Preview" },
    ],
  },
  {
    id: "enjoy", title: "Enjoy the Silence", artist: "Depeche Mode", album: "Violator", year: 1990, cover: "red",
    variants: [
      { id: "e1", name: "Album version", provider: "OpenMusic demo", format: "Lossless · 16-bit", duration: "6:12", access: "Demo" },
      { id: "e2", name: "Single edit", provider: "OpenMusic demo", format: "High quality", duration: "4:15", access: "Demo" },
      { id: "e3", name: "Live · Devotional Tour", provider: "OpenMusic demo", format: "Preview only", duration: "7:20", access: "Preview" },
    ],
  },
];

const nav = [
  { label: "Discover", icon: Home },
  { label: "Search", icon: Search },
  { label: "Your library", icon: Library },
];
const collections = [
  { label: "Liked tracks", icon: Heart },
  { label: "Recently played", icon: Clock3 },
  { label: "Playlists", icon: ListMusic },
];

export default function App() {
  const [query, setQuery] = useState("teardrop");
  const [activeNav, setActiveNav] = useState("Search");
  const [expanded, setExpanded] = useState("teardrop");
  const [currentTrack, setCurrentTrack] = useState<Track>(tracks[0]);
  const [currentVariant, setCurrentVariant] = useState<Variant>(tracks[0].variants[0]);
  const [playing, setPlaying] = useState(false);
  const [liked, setLiked] = useState<string[]>([]);
  const [queueCount, setQueueCount] = useState(0);

  const results = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return tracks;
    return tracks.filter((track) =>
      [track.title, track.artist, track.album, ...track.variants.map((variant) => variant.name)]
        .join(" ").toLocaleLowerCase().includes(term),
    );
  }, [query]);

  const versionCount = results.reduce((sum, track) => sum + track.variants.length, 0);

  function play(track: Track, variant: Variant) {
    setCurrentTrack(track);
    setCurrentVariant(variant);
    setPlaying(true);
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#" aria-label="OpenMusic home">
          <span className="brand-mark"><AudioLines size={21} /></span>
          <span>open<span className="brand-light">music</span></span>
        </a>
        <div className="nav-label">MENU</div>
        <nav className="nav-list">
          {nav.map(({ label, icon: Icon }) => (
            <button key={label} className={`nav-item ${activeNav === label ? "active" : ""}`} onClick={() => setActiveNav(label)}>
              <Icon size={17} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="divider" />
        <div className="collection-title"><span>YOUR COLLECTION</span><button className="icon-button" aria-label="Add playlist"><Plus size={15} /></button></div>
        <nav className="nav-list collection-list">
          {collections.map(({ label, icon: Icon }) => (
            <button key={label} className="nav-item" onClick={() => setActiveNav(label)}>
              <Icon size={16} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="source-card">
            <div className="source-card-title"><span className="pulse-dot" /> SOURCE NETWORK</div>
            <strong>Demo mode</strong>
            <p>Provider connections will show up here when they are added.</p>
          </div>
          <div className="profile">
            <div className="profile-avatar">O</div>
            <div><strong>Guest listener</strong><span>Local profile</span></div>
            <MoreHorizontal size={18} />
          </div>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div className="breadcrumbs"><span>OPENMUSIC</span><span className="crumb-slash">/</span><b>{activeNav.toUpperCase()}</b></div>
          <div className="top-actions"><span className="network-status"><i /> All sources in one place</span><button className="beta-pill"><Sparkles size={14} /> BETA PREVIEW</button></div>
        </header>

        <div className="content">
          <section className="hero">
            <div className="eyebrow"><span /> MULTI-SOURCE MUSIC DISCOVERY</div>
            <div className="hero-layout">
              <div>
                <h1>Find every<br /><em>version.</em></h1>
                <p>One track. Many versions. Discover the recording, remix or live set you didn't know you were looking for.</p>
              </div>
              <div className="hero-visual" aria-hidden="true">
                <div className="orbit orbit-a" /><div className="orbit orbit-b" /><div className="orbit orbit-c" />
                <div className="visual-disc"><AudioLines size={35} /></div>
                <span className="spark spark-a" /><span className="spark spark-b" /><span className="spark spark-c" />
              </div>
            </div>
          </section>

          <section className="search-area">
            <label className="search-box">
              <Search size={20} />
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Track, artist, album or version..." aria-label="Search music" />
              {query && <button className="clear-search" onClick={() => setQuery("")} aria-label="Clear search">×</button>}
              <kbd>ENTER</kbd>
            </label>
            <div className="search-suggestions"><span>Try</span><button onClick={() => setQuery("after dark")}>After Dark</button><button onClick={() => setQuery("depeche mode")}>Depeche Mode</button><button onClick={() => setQuery("live")}>Live versions</button></div>
          </section>

          <section className="results-section">
            <div className="section-head">
              <div><div className="section-kicker">YOUR SEARCH</div><h2>{query.trim() ? <>Results for <span>“{query}”</span></> : "Explore the catalogue"}</h2></div>
              <div className="results-meta">{results.length} tracks <i /> {versionCount} versions <button><SlidersHorizontal size={14} /> Relevance <ChevronDown size={13} /></button></div>
            </div>

            <div className="results-list">
              {results.length === 0 ? (
                <div className="empty-state"><Search size={25} /><strong>No matches in the demo catalogue</strong><span>Try another title or artist. Real providers are not connected yet.</span></div>
              ) : results.map((track, index) => (
                <article className={`track-card ${expanded === track.id ? "expanded" : ""}`} key={track.id}>
                  <div className="track-main" onClick={() => setExpanded(expanded === track.id ? "" : track.id)} role="button" tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") setExpanded(expanded === track.id ? "" : track.id); }}>
                    <div className={`cover cover-${track.cover}`}><Disc3 size={25} /><span /></div>
                    <div className="track-copy">
                      <div className="track-heading"><h3>{track.title}</h3>{index === 0 && <span className="best-match">TOP MATCH</span>}</div>
                      <p>{track.artist}<i />{track.album}<i />{track.year}</p>
                    </div>
                    <div className="version-total"><strong>{track.variants.length}</strong><span>versions</span></div>
                    <button className="track-play" aria-label={`Play ${track.title}`} onClick={(event) => { event.stopPropagation(); play(track, track.variants[0]); }}><Play size={15} fill="currentColor" /></button>
                    <button className="expand-trigger" aria-label="Toggle versions"><ChevronDown size={18} /></button>
                  </div>
                  {expanded === track.id && (
                    <div className="variants">
                      <div className="variants-label"><span>AVAILABLE VERSIONS</span><span>SOURCE / FORMAT</span></div>
                      {track.variants.map((variant, variantIndex) => (
                        <div className={`variant-row ${currentVariant.id === variant.id ? "playing-row" : ""}`} key={variant.id}>
                          <button className="variant-play" aria-label={`Play ${variant.name}`} onClick={() => play(track, variant)}>{currentVariant.id === variant.id && playing ? <Pause size={13} /> : <Play size={13} fill="currentColor" />}</button>
                          <span className="variant-index">{String(variantIndex + 1).padStart(2, "0")}</span>
                          <div className="variant-name"><strong>{variant.name}</strong><span>{variant.provider}</span></div>
                          <span className="format-pill">{variant.format}</span>
                          <span className={`access-pill access-${variant.access.toLowerCase()}`}>{variant.access}</span>
                          <span className="duration">{variant.duration}</span>
                          <button className="variant-more" aria-label="Add to queue" onClick={() => setQueueCount((count) => count + 1)}><Plus size={15} /></button>
                        </div>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
            <div className="prototype-note"><span className="pulse-dot" /> <span>Catalogue preview uses sample metadata. No audio is streamed in this prototype.</span><button onClick={() => setQuery("")}>Browse all tracks <ExternalLink size={12} /></button></div>
          </section>
        </div>
        <footer className="footer"><span>OPENMUSIC <b>0.1.0</b></span><span>ONE SEARCH · MANY VERSIONS · OPEN SOURCES</span></footer>
      </main>

      <aside className="player-panel">
        <div className="panel-heading"><span>NOW PLAYING</span><MoreHorizontal size={18} /></div>
        <div className="now-art">
          <div className={`record record-${currentTrack.cover}`}><div className="record-label"><AudioLines size={22} /></div></div>
          <div className="art-halo" />
        </div>
        <div className="now-track">
          <div><strong>{currentTrack.title}</strong><span>{currentTrack.artist}</span></div>
          <button className={liked.includes(currentTrack.id) ? "liked" : ""} aria-label="Like track" onClick={() => setLiked((items) => items.includes(currentTrack.id) ? items.filter((id) => id !== currentTrack.id) : [...items, currentTrack.id])}><Heart size={18} fill={liked.includes(currentTrack.id) ? "currentColor" : "none"} /></button>
        </div>
        <div className="now-version"><span>SELECTED VERSION</span><strong>{currentVariant.name}</strong><small>{currentVariant.provider} · {currentVariant.access}</small></div>
        <div className="timeline"><div className="timeline-track"><span /></div><div><span>0:00</span><span>{currentVariant.duration}</span></div></div>
        <div className="playback-controls">
          <button aria-label="Shuffle"><Shuffle size={17} /></button><button aria-label="Previous track"><SkipBack size={19} fill="currentColor" /></button>
          <button className="big-play" aria-label={playing ? "Pause demo player" : "Start demo player"} onClick={() => setPlaying((value) => !value)}>{playing ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}</button>
          <button aria-label="Next track"><SkipForward size={19} fill="currentColor" /></button><button aria-label="Repeat"><Repeat2 size={17} /></button>
        </div>
        <div className="volume-row"><Volume2 size={16} /><div className="volume-track"><span /></div><span>70%</span></div>
        <div className="queue-panel">
          <div className="queue-title"><div><span>UP NEXT</span><strong>Queue</strong></div><button><ListMusic size={15} /> {queueCount} added</button></div>
          <div className="queue-empty"><div><Radio size={17} /></div><span><strong>Your queue is clear</strong><small>Add versions with the + button.</small></span></div>
        </div>
        <div className="panel-bottom"><span><span className="pulse-dot" /> DEMO PLAYER</span><span>NO STREAM CONNECTED</span></div>
      </aside>
    </div>
  );
}
