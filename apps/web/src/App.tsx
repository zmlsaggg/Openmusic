import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  AudioLines,
  ChevronDown,
  Clock3,
  Disc3,
  Heart,
  Home,
  Library,
  ListMusic,
  Plus,
  Search,
  Trash2,
  X,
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

type Playlist = {
  id: string;
  name: string;
  trackIds: string[];
};

type QueueItem = {
  trackId: string;
  variantId: string;
};

type Page =
  | "discover"
  | "search"
  | "library"
  | "liked"
  | "history"
  | "playlists"
  | "playlist";

type Route = {
  page: Page;
  playlistId?: string;
};

const tracks: Track[] = [
  {
    id: "teardrop",
    title: "Teardrop",
    artist: "Massive Attack",
    album: "Mezzanine",
    year: 1998,
    cover: "violet",
    variants: [
      { id: "t1", name: "Album version", provider: "OpenMusic demo", format: "Lossless · 16-bit", duration: "5:30", access: "Demo" },
      { id: "t2", name: "Live at the Royal Albert Hall", provider: "OpenMusic demo", format: "High quality", duration: "6:14", access: "Demo" },
      { id: "t3", name: "Instrumental", provider: "OpenMusic demo", format: "Preview only", duration: "5:30", access: "Preview" },
    ],
  },
  {
    id: "after-dark",
    title: "After Dark",
    artist: "Mr.Kitty",
    album: "Time",
    year: 2014,
    cover: "amber",
    variants: [
      { id: "a1", name: "Album version", provider: "OpenMusic demo", format: "High quality", duration: "4:17", access: "Demo" },
      { id: "a2", name: "Slowed + reverb", provider: "OpenMusic demo", format: "Preview only", duration: "5:02", access: "Preview" },
    ],
  },
  {
    id: "not-in-love",
    title: "Not in Love",
    artist: "Crystal Castles, Robert Smith",
    album: "(III) · Single",
    year: 2010,
    cover: "blue",
    variants: [
      { id: "n1", name: "Single version", provider: "OpenMusic demo", format: "High quality", duration: "3:42", access: "Demo" },
      { id: "n2", name: "Live recording", provider: "OpenMusic demo", format: "Preview only", duration: "4:08", access: "Preview" },
    ],
  },
  {
    id: "enjoy",
    title: "Enjoy the Silence",
    artist: "Depeche Mode",
    album: "Violator",
    year: 1990,
    cover: "red",
    variants: [
      { id: "e1", name: "Album version", provider: "OpenMusic demo", format: "Lossless · 16-bit", duration: "6:12", access: "Demo" },
      { id: "e2", name: "Single edit", provider: "OpenMusic demo", format: "High quality", duration: "4:15", access: "Demo" },
      { id: "e3", name: "Live · Devotional Tour", provider: "OpenMusic demo", format: "Preview only", duration: "7:20", access: "Preview" },
    ],
  },
];

const primaryLinks = [
  { label: "Discover", page: "discover" as Page, href: "#/discover", icon: Home },
  { label: "Search", page: "search" as Page, href: "#/search", icon: Search },
  { label: "Your library", page: "library" as Page, href: "#/library", icon: Library },
];

const collectionLinks = [
  { label: "Liked tracks", page: "liked" as Page, href: "#/liked", icon: Heart },
  { label: "Recently played", page: "history" as Page, href: "#/history", icon: Clock3 },
  { label: "Playlists", page: "playlists" as Page, href: "#/playlists", icon: ListMusic },
];

function readRoute(): Route {
  const parts = window.location.hash.replace(/^#\/?/, "").split("/");
  const page = parts[0] as Page;

  if (page === "playlist" && parts[1]) {
    return { page: "playlist", playlistId: decodeURIComponent(parts[1]) };
  }

  if (
    page === "search" ||
    page === "library" ||
    page === "liked" ||
    page === "history" ||
    page === "playlists"
  ) {
    return { page };
  }

  return { page: "discover" };
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const value = window.localStorage.getItem(key);
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: unknown) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be unavailable in private or restricted WebView sessions.
  }
}

type NavigationItemProps = {
  href: string;
  label: string;
  icon: typeof Home;
  active: boolean;
};

function NavigationItem({ href, label, icon: Icon, active }: NavigationItemProps) {
  return (
    <a className={"nav-item" + (active ? " active" : "")} href={href} aria-label={label} aria-current={active ? "page" : undefined}>
      <Icon size={17} />
      <span>{label}</span>
    </a>
  );
}

type TrackCardProps = {
  track: Track;
  expanded: boolean;
  selectedVariantId: string;
  liked: boolean;
  onSelect: (track: Track, variant: Variant) => void;
  onToggleExpanded: (trackId: string) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track, variant: Variant) => void;
  onRemove?: (trackId: string) => void;
};

function TrackCard({
  track,
  expanded,
  selectedVariantId,
  liked,
  onSelect,
  onToggleExpanded,
  onToggleLike,
  onAddToQueue,
  onRemove,
}: TrackCardProps) {
  return (
    <article className={"track-card" + (expanded ? " expanded" : "")}>
      <div className="track-main">
        <button
          className={"cover cover-" + track.cover}
          onClick={() => onSelect(track, track.variants[0])}
          aria-label={"Select " + track.title}
        >
          <Disc3 size={25} />
        </button>

        <div className="track-copy">
          <div className="track-heading">
            <button className="track-title" onClick={() => onToggleExpanded(track.id)} aria-expanded={expanded}>
              {track.title}
            </button>
          </div>
          <p>
            <span>{track.artist}</span>
            <i />
            <span>{track.album}</span>
            <i />
            <span>{track.year}</span>
          </p>
        </div>

        <span className="version-total">{track.variants.length} versions</span>

        <button
          className={"track-action" + (liked ? " liked" : "")}
          onClick={() => onToggleLike(track.id)}
          aria-label={liked ? "Remove from liked tracks" : "Add to liked tracks"}
          title={liked ? "Remove from liked tracks" : "Add to liked tracks"}
        >
          <Heart size={17} fill={liked ? "currentColor" : "none"} />
        </button>

        {onRemove && (
          <button className="track-action remove-track" onClick={() => onRemove(track.id)} aria-label="Remove from playlist" title="Remove from playlist">
            <Trash2 size={16} />
          </button>
        )}

        <button
          className="expand-trigger"
          onClick={() => onToggleExpanded(track.id)}
          aria-label={expanded ? "Hide versions" : "Show versions"}
          aria-expanded={expanded}
        >
          <ChevronDown size={18} />
        </button>
      </div>

      {expanded && (
        <div className="variants">
          {track.variants.map((variant) => {
            const selected = selectedVariantId === variant.id;
            return (
              <div className={"variant-row" + (selected ? " selected" : "")} key={variant.id}>
                <button
                  className="variant-choice"
                  onClick={() => onSelect(track, variant)}
                  aria-pressed={selected}
                >
                  <span className="variant-name">
                    <strong>{variant.name}</strong>
                    <small>{variant.provider}</small>
                  </span>
                  <span className="variant-meta">
                    <span>{variant.format}</span>
                    <span className={"access-pill access-" + variant.access.toLowerCase()}>{variant.access}</span>
                    <span className="duration">{variant.duration}</span>
                  </span>
                </button>
                <button
                  className="queue-add"
                  onClick={() => onAddToQueue(track, variant)}
                  aria-label={"Add " + variant.name + " to queue"}
                  title="Add to queue"
                >
                  <Plus size={15} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </article>
  );
}

type TrackListProps = {
  items: Track[];
  selectedVariantId: string;
  likedIds: string[];
  expandedTrackId: string;
  onSelect: (track: Track, variant: Variant) => void;
  onToggleExpanded: (trackId: string) => void;
  onToggleLike: (trackId: string) => void;
  onAddToQueue: (track: Track, variant: Variant) => void;
  onRemove?: (trackId: string) => void;
  emptyTitle: string;
  emptyText: string;
};

function TrackList({
  items,
  selectedVariantId,
  likedIds,
  expandedTrackId,
  onSelect,
  onToggleExpanded,
  onToggleLike,
  onAddToQueue,
  onRemove,
  emptyTitle,
  emptyText,
}: TrackListProps) {
  if (items.length === 0) {
    return (
      <div className="empty-state">
        <Disc3 size={24} />
        <strong>{emptyTitle}</strong>
        <span>{emptyText}</span>
      </div>
    );
  }

  return (
    <div className="results-list">
      {items.map((track) => (
        <TrackCard
          key={track.id}
          track={track}
          expanded={expandedTrackId === track.id}
          selectedVariantId={selectedVariantId}
          liked={likedIds.includes(track.id)}
          onSelect={onSelect}
          onToggleExpanded={onToggleExpanded}
          onToggleLike={onToggleLike}
          onAddToQueue={onAddToQueue}
          onRemove={onRemove}
        />
      ))}
    </div>
  );
}


export default function App() {
  const [route, setRoute] = useState<Route>(() => readRoute());
  const [query, setQuery] = useState("");
  const [expandedTrackId, setExpandedTrackId] = useState("teardrop");
  const [selectedTrack, setSelectedTrack] = useState<Track>(tracks[0]);
  const [selectedVariant, setSelectedVariant] = useState<Variant>(tracks[0].variants[0]);
  const [likedIds, setLikedIds] = useState<string[]>(() => readStorage("openmusic:liked", []));
  const [recentIds, setRecentIds] = useState<string[]>(() => readStorage("openmusic:recent", []));
  const [playlists, setPlaylists] = useState<Playlist[]>(() => readStorage("openmusic:playlists", []));
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [playlistName, setPlaylistName] = useState("");

  useEffect(() => {
    const syncRoute = () => setRoute(readRoute());
    window.addEventListener("hashchange", syncRoute);

    if (!window.location.hash) {
      window.location.hash = "#/discover";
    } else {
      syncRoute();
    }

    return () => window.removeEventListener("hashchange", syncRoute);
  }, []);

  useEffect(() => writeStorage("openmusic:liked", likedIds), [likedIds]);
  useEffect(() => writeStorage("openmusic:recent", recentIds), [recentIds]);
  useEffect(() => writeStorage("openmusic:playlists", playlists), [playlists]);

  const currentPlaylist = playlists.find((playlist) => playlist.id === route.playlistId);
  const page: Page = route.page === "playlist" && !currentPlaylist ? "playlists" : route.page;
  const activeCollection = page === "playlist" ? "playlists" : page;
  const pageTitle = currentPlaylist?.name ?? ({
    discover: "Discover",
    search: "Search",
    library: "Your library",
    liked: "Liked tracks",
    history: "Recently played",
    playlists: "Playlists",
    playlist: "Playlist",
  }[page]);

  const filteredTracks = useMemo(() => {
    const term = query.trim().toLocaleLowerCase();
    if (!term) return tracks;

    return tracks.filter((track) =>
      [track.title, track.artist, track.album, ...track.variants.map((variant) => variant.name)]
        .join(" ")
        .toLocaleLowerCase()
        .includes(term),
    );
  }, [query]);

  const likedTracks = tracks.filter((track) => likedIds.includes(track.id));
  const recentTracks = recentIds
    .map((id) => tracks.find((track) => track.id === id))
    .filter((track): track is Track => Boolean(track));
  const playlistTracks = (currentPlaylist?.trackIds ?? [])
    .map((id) => tracks.find((track) => track.id === id))
    .filter((track): track is Track => Boolean(track));
  const selectedTrackIsLiked = likedIds.includes(selectedTrack.id);

  function selectVariant(track: Track, variant: Variant) {
    setSelectedTrack(track);
    setSelectedVariant(variant);
    setRecentIds((items) => [track.id, ...items.filter((id) => id !== track.id)].slice(0, 30));
    setExpandedTrackId(track.id);
  }

  function toggleLike(trackId: string) {
    setLikedIds((items) =>
      items.includes(trackId) ? items.filter((id) => id !== trackId) : [trackId, ...items],
    );
  }

  function addToQueue(track: Track, variant: Variant) {
    setQueue((items) => [...items, { trackId: track.id, variantId: variant.id }]);
  }

  function createPlaylist(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = playlistName.trim();
    if (!name) return;

    const id = "playlist-" + Date.now();
    setPlaylists((items) => [...items, { id, name, trackIds: [] }]);
    setPlaylistName("");
    setCreatingPlaylist(false);
    window.location.hash = "#/playlist/" + encodeURIComponent(id);
  }

  function updatePlaylist(playlistId: string, update: (playlist: Playlist) => Playlist) {
    setPlaylists((items) => items.map((playlist) => playlist.id === playlistId ? update(playlist) : playlist));
  }

  function addTrackToPlaylist(trackId: string) {
    if (!currentPlaylist) return;
    updatePlaylist(currentPlaylist.id, (playlist) => ({
      ...playlist,
      trackIds: playlist.trackIds.includes(trackId) ? playlist.trackIds : [...playlist.trackIds, trackId],
    }));
  }

  function removeTrackFromPlaylist(trackId: string) {
    if (!currentPlaylist) return;
    updatePlaylist(currentPlaylist.id, (playlist) => ({
      ...playlist,
      trackIds: playlist.trackIds.filter((id) => id !== trackId),
    }));
  }

  function deletePlaylist() {
    if (!currentPlaylist) return;
    setPlaylists((items) => items.filter((playlist) => playlist.id !== currentPlaylist.id));
    window.location.hash = "#/playlists";
  }

  function renderTrackList(items: Track[], emptyTitle: string, emptyText: string, onRemove?: (trackId: string) => void) {
    return (
      <TrackList
        items={items}
        selectedVariantId={selectedVariant.id}
        likedIds={likedIds}
        expandedTrackId={expandedTrackId}
        onSelect={selectVariant}
        onToggleExpanded={(id) => setExpandedTrackId((current) => current === id ? "" : id)}
        onToggleLike={toggleLike}
        onAddToQueue={addToQueue}
        onRemove={onRemove}
        emptyTitle={emptyTitle}
        emptyText={emptyText}
      />
    );
  }

  function renderPlaylists() {
    return (
      <>
        <div className="playlist-toolbar">
          <span>{playlists.length} {playlists.length === 1 ? "playlist" : "playlists"}</span>
          <button className="primary-button" onClick={() => setCreatingPlaylist((value) => !value)}>
            <Plus size={16} /> New playlist
          </button>
        </div>

        {creatingPlaylist && (
          <form className="playlist-create" onSubmit={createPlaylist}>
            <input
              autoFocus
              value={playlistName}
              onChange={(event) => setPlaylistName(event.target.value)}
              placeholder="Playlist name"
              aria-label="Playlist name"
              maxLength={60}
            />
            <button className="primary-button" type="submit" disabled={!playlistName.trim()}>Create</button>
            <button className="track-action" type="button" onClick={() => setCreatingPlaylist(false)} aria-label="Cancel">
              <X size={17} />
            </button>
          </form>
        )}

        {playlists.length === 0 ? (
          <div className="empty-state">
            <ListMusic size={24} />
            <strong>No playlists yet</strong>
            <span>Create one to keep tracks together.</span>
          </div>
        ) : (
          <div className="playlist-grid">
            {playlists.map((playlist) => (
              <a className="playlist-card" href={"#/playlist/" + encodeURIComponent(playlist.id)} key={playlist.id}>
                <div className="playlist-art"><ListMusic size={25} /></div>
                <div>
                  <strong>{playlist.name}</strong>
                  <span>{playlist.trackIds.length} {playlist.trackIds.length === 1 ? "track" : "tracks"}</span>
                </div>
              </a>
            ))}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#/discover" aria-label="OpenMusic home">
          <span className="brand-mark"><AudioLines size={21} /></span>
          <span>open<span className="brand-light">music</span></span>
        </a>

        <nav className="nav-list" aria-label="Main navigation">
          {primaryLinks.map((item) => (
            <NavigationItem
              key={item.page}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={activeCollection === item.page}
            />
          ))}
        </nav>

        <div className="divider" />

        <nav className="nav-list collection-list" aria-label="Your collection">
          {collectionLinks.map((item) => (
            <NavigationItem
              key={item.page}
              href={item.href}
              label={item.label}
              icon={item.icon}
              active={activeCollection === item.page}
            />
          ))}
        </nav>

        <div className="sidebar-bottom">
          <div className="profile">
            <div className="profile-avatar">O</div>
            <div><strong>Guest</strong><span>Local profile</span></div>
          </div>
        </div>
      </aside>

      <main className="main">
        <div className="content">
          <div className="page-heading">
            <h1>{pageTitle}</h1>
            {page === "playlist" && currentPlaylist && (
              <button className="text-button delete-playlist" onClick={deletePlaylist}>
                <Trash2 size={15} /> Delete playlist
              </button>
            )}
          </div>

          {page === "discover" && renderTrackList(tracks, "Nothing to show", "The catalogue is empty.")}
          
          {page === "search" && (
            <>
              <label className="search-box">
                <Search size={19} />
                <input
                  autoFocus
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Track, artist, album or version"
                  aria-label="Search music"
                />
                {query && (
                  <button className="clear-search" onClick={() => setQuery("")} aria-label="Clear search">
                    <X size={17} />
                  </button>
                )}
              </label>
              <div className="search-count">{filteredTracks.length} {filteredTracks.length === 1 ? "result" : "results"}</div>
              {renderTrackList(filteredTracks, "No matches", "Try another title, artist or version.")}
            </>
          )}

          {page === "library" && (
            <div className="library-grid">
              <a href="#/liked" className="library-card">
                <div className="library-icon liked-icon"><Heart size={21} /></div>
                <div><strong>Liked tracks</strong><span>{likedTracks.length} tracks</span></div>
                <ChevronDown size={17} />
              </a>
              <a href="#/history" className="library-card">
                <div className="library-icon history-icon"><Clock3 size={21} /></div>
                <div><strong>Recently played</strong><span>{recentTracks.length} tracks</span></div>
                <ChevronDown size={17} />
              </a>
              <a href="#/playlists" className="library-card">
                <div className="library-icon playlist-icon"><ListMusic size={21} /></div>
                <div><strong>Playlists</strong><span>{playlists.length} playlists</span></div>
                <ChevronDown size={17} />
              </a>
            </div>
          )}

          {page === "liked" && renderTrackList(
            likedTracks,
            "No liked tracks",
            "Use the heart button beside a track to save it here.",
          )}

          {page === "history" && renderTrackList(
            recentTracks,
            "Nothing played yet",
            "Choose a track or a version and it will appear here.",
          )}

          {page === "playlists" && renderPlaylists()}

          {page === "playlist" && currentPlaylist && (
            <>
              <div className="playlist-detail-head">
                <a href="#/playlists" className="text-button">All playlists</a>
                <span>{playlistTracks.length} {playlistTracks.length === 1 ? "track" : "tracks"}</span>
              </div>
              {renderTrackList(
                playlistTracks,
                "This playlist is empty",
                "Add tracks from the catalogue below.",
                removeTrackFromPlaylist,
              )}
              <section className="add-tracks">
                <h2>Add tracks</h2>
                {tracks.filter((track) => !currentPlaylist.trackIds.includes(track.id)).map((track) => (
                  <div className="add-track-row" key={track.id}>
                    <div className={"mini-cover cover-" + track.cover}><Disc3 size={17} /></div>
                    <div><strong>{track.title}</strong><span>{track.artist}</span></div>
                    <button className="track-action" onClick={() => addTrackToPlaylist(track.id)} aria-label={"Add " + track.title}>
                      <Plus size={17} />
                    </button>
                  </div>
                ))}
              </section>
            </>
          )}
        </div>
      </main>

      <aside className="player-panel">
        <div className="panel-heading"><span>SELECTED</span><span className="demo-label">DEMO</span></div>
        <div className="now-art">
          <div className={"record record-" + selectedTrack.cover}>
            <div className="record-label"><AudioLines size={22} /></div>
          </div>
          <div className="art-halo" />
        </div>

        <div className="now-track">
          <div>
            <strong>{selectedTrack.title}</strong>
            <span>{selectedTrack.artist}</span>
          </div>
          <button
            className={selectedTrackIsLiked ? "liked" : ""}
            aria-label={selectedTrackIsLiked ? "Remove from liked tracks" : "Add to liked tracks"}
            onClick={() => toggleLike(selectedTrack.id)}
          >
            <Heart size={18} fill={selectedTrackIsLiked ? "currentColor" : "none"} />
          </button>
        </div>

        <div className="now-version">
          <span>VERSION</span>
          <strong>{selectedVariant.name}</strong>
          <small>{selectedVariant.provider} · {selectedVariant.access}</small>
        </div>

        <button className="queue-current" onClick={() => addToQueue(selectedTrack, selectedVariant)}>
          <Plus size={16} /> Add to queue
        </button>

        <div className="queue-panel">
          <div className="queue-title">
            <strong>Queue</strong>
            <span>{queue.length}</span>
          </div>
          {queue.length === 0 ? (
            <div className="queue-empty">Queue is empty</div>
          ) : (
            <div className="queue-list">
              {queue.map((item, index) => {
                const track = tracks.find((entry) => entry.id === item.trackId);
                const variant = track?.variants.find((entry) => entry.id === item.variantId);
                if (!track || !variant) return null;
                return (
                  <div className="queue-item" key={item.trackId + "-" + item.variantId + "-" + index}>
                    <button onClick={() => selectVariant(track, variant)}>
                      <strong>{track.title}</strong>
                      <span>{variant.name}</span>
                    </button>
                    <button className="queue-remove" onClick={() => setQueue((items) => items.filter((_, itemIndex) => itemIndex !== index))} aria-label="Remove from queue">
                      <X size={14} />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      <nav className="mobile-nav" aria-label="Main navigation">
        {[...primaryLinks, ...collectionLinks].map((item) => (
          <NavigationItem
            key={item.page}
            href={item.href}
            label={item.page === "library" ? "Library" : item.page === "liked" ? "Liked" : item.page === "history" ? "History" : item.label}
            icon={item.icon}
            active={activeCollection === item.page}
          />
        ))}
      </nav>
    </div>
  );
}
