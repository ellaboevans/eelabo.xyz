"use client";

import { memo, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { groups, matchStations, search, stations, type RadioTrack, type SearchResults, type Station } from "../../_lib/audius";
import { current, formatTime, stationOf, useRadio, useRadioSearch, useRadioTime, warmStation, type QueueItem } from "../../_lib/radio";

/**
 * "Music" in the 3D view's top bar, and the player it opens: stations, the song
 * playing with its cover and its artist (credited and linked, as Audius asks),
 * a seek bar, play, previous and next, volume, and what's up next.
 *
 * A disclosure, not a dialog: it doesn't trap focus; Esc or a click elsewhere
 * closes it, and focus goes back to the button. The music keeps playing.
 * The panel renders into the 3D view's dialog with a fixed position under the
 * button, so the top bar's own overflow can't clip it.
 */
export function MusicControl({ compact = false }: { compact?: boolean }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const status = useRadio((s) => s.status);
  const title = useRadio((s) => current(s)?.title ?? null);
  const playing = status === "playing";

  useLayoutEffect(() => {
    if (!open) return;
    const measure = () => {
      const r = button.current?.getBoundingClientRect();
      if (r) setPlace({ top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) });
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Don't let Esc also close the 3D view.
      e.preventDefault();
      e.stopPropagation();
      // In the search box with something typed, Esc clears it first.
      const active = document.activeElement;
      if (active instanceof HTMLInputElement && active.type === "search" && active.value) {
        useRadioSearch.getState().setQuery("");
        return;
      }
      setOpen(false);
      button.current?.focus();
    };
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!panel.current?.contains(t) && !button.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("pointerdown", onDown, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      document.removeEventListener("pointerdown", onDown, true);
    };
  }, [open]);

  const host = typeof document !== "undefined" ? (document.querySelector("dialog.lab-3d") ?? document.body) : null;

  return (
    <>
      <button
        ref={button}
        type="button"
        className="u hit text-[13px] inline-flex items-center gap-1.5"
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        title={playing && title ? `Playing ${title}` : undefined}
        onClick={() => setOpen((o) => !o)}
      >
        Music
        {playing && (
          <>
            <span className="lab-eq" aria-hidden="true">
              <i />
              <i />
              <i />
            </span>
            {!compact && title && <span className="sr-only">, playing {title}</span>}
          </>
        )}
      </button>
      {open &&
        place &&
        host &&
        createPortal(
          <div
            ref={panel}
            id={`${id}-panel`}
            role="group"
            aria-labelledby={`${id}-title`}
            className="lab-radio"
            style={{ top: place.top, right: place.right }}
          >
            <Player titleId={`${id}-title`} />
          </div>,
          host,
        )}
    </>
  );
}

/* ------------------------------------------------------------------------ */

type Tab = "playing" | "browse";
/** The tab last open, so reopening the player goes back to it. */
let lastTab: Tab | null = null;

function Player({ titleId }: { titleId: string }) {
  const id = useId();
  const status = useRadio((s) => s.status);
  const message = useRadio((s) => s.message);
  const [tab, setTabState] = useState<Tab>(() => (lastTab ??= useRadio.getState().status === "idle" ? "browse" : "playing"));
  const setTab = (t: Tab) => {
    lastTab = t;
    setTabState(t);
  };
  const tabs = useRef<Record<Tab, HTMLButtonElement | null>>({ playing: null, browse: null });
  // Opening the player is the hint: get the last station's songs ready before play is pressed.
  useEffect(() => warmStation(useRadio.getState().station), []);

  const onTabKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next: Tab = tab === "playing" ? "browse" : "playing";
    setTab(next);
    tabs.current[next]?.focus();
  };

  return (
    <>
      <div className="flex items-center justify-between gap-3">
        <p id={titleId} className="m-0 text-[14px] font-medium">
          Music
        </p>
        <div role="tablist" aria-label="Music" className="lab-radio-tabs" onKeyDown={onTabKey}>
          {(["playing", "browse"] as const).map((t) => (
            <button
              key={t}
              ref={(el) => {
                tabs.current[t] = el;
              }}
              type="button"
              role="tab"
              id={`${id}-tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`${id}-panel-${t}`}
              tabIndex={tab === t ? 0 : -1}
              onClick={() => setTab(t)}
            >
              {t === "playing" ? "Playing" : "Browse"}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id={`${id}-panel-${tab}`} aria-labelledby={`${id}-tab-${tab}`} className="lab-radio-body">
        {tab === "playing" ? <PlayingView onBrowse={() => setTab("browse")} /> : <BrowseView />}
        {message && (
          <p className="lab-radio-message" role={status === "error" ? "alert" : undefined}>
            {message}
          </p>
        )}
        <Credit />
      </div>
      {tab === "browse" && status !== "idle" && <MiniPlayer onOpen={() => setTab("playing")} />}
      <Announcer />
    </>
  );
}

function Credit() {
  const loops = useRadio((s) => !!current(s)?.loop);
  return (
    <p className="m-0 text-[11.5px] leading-normal text-(--muted)">
      {loops ? (
        "Original loops for the lab, played by a small synth in your browser."
      ) : (
        <>
          Music from{" "}
          <a className="u" href="https://audius.co" target="_blank" rel="noreferrer">
            Audius
          </a>
          , where independent artists upload their own songs. Rights stay with the artists.
        </>
      )}
    </p>
  );
}

function PlayingView({ onBrowse }: { onBrowse: () => void }) {
  const status = useRadio((s) => s.status);
  const from = useRadio((s) => s.from);
  const item = useRadio((s) => current(s));
  return (
    <>
      {status !== "idle" && from && (
        <p className="m-0 text-[12px] text-(--muted) truncate">
          {from.kind === "search" ? "Search results for " : from.kind === "artist" ? "Songs by " : from.kind === "playlist" ? "Playlist: " : "Station: "}
          <span className="text-(--foreground)">{from.label}</span>
        </p>
      )}
      {status === "idle" ? (
        <Intro onBrowse={onBrowse} />
      ) : status === "loading" && !item ? (
        <NowPlayingSkeleton />
      ) : item ? (
        <NowPlaying item={item} />
      ) : null}
      {status !== "idle" && item && !item.loop && <Progress />}
      <Controls />
      <UpNext />
    </>
  );
}

/* ------------------------------------------------------------------------ */
/* Browse: search, then every station by group                              */
/* ------------------------------------------------------------------------ */

function BrowseView() {
  const query = useRadioSearch((s) => s.query);
  const input = useRef<HTMLInputElement>(null);
  const results = useSearch(query);
  const typed = query.trim().length >= 2;

  const playTop = () => {
    const q = query.trim();
    if (results.data?.tracks.length) {
      useRadioSearch.getState().remember(q);
      useRadio.getState().playTracks(results.data.tracks, 0, { kind: "search", label: `“${q}”` });
      return;
    }
    const station = matchStations(q, 1)[0];
    if (station) void useRadio.getState().playStation(station.id);
  };

  return (
    <>
      <div className="lab-radio-search" role="search">
        <Icon name="search" />
        <input
          ref={input}
          type="search"
          value={query}
          onChange={(e) => useRadioSearch.getState().setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              playTop();
            }
          }}
          placeholder="Search songs, artists, playlists"
          aria-label="Search music on Audius"
          aria-describedby="lab-radio-search-hint"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="search"
        />
        {query && (
          <button
            type="button"
            className="lab-radio-btn lab-radio-clear"
            aria-label="Clear search"
            onClick={() => {
              useRadioSearch.getState().setQuery("");
              input.current?.focus();
            }}
          >
            <Icon name="close" />
          </button>
        )}
      </div>
      <p id="lab-radio-search-hint" className="sr-only">
        Results appear as you type. Press Enter to play the top song.
      </p>
      {typed ? <SearchResultsView query={query.trim()} results={results} /> : <BrowseHome />}
    </>
  );
}

function BrowseHome() {
  const recent = useRadioSearch((s) => s.recent);
  return (
    <div className="flex flex-col gap-3.5">
      {recent.length > 0 && (
        <section aria-labelledby="lab-radio-recent" className="flex flex-col gap-1.5">
          <div className="flex items-baseline justify-between">
            <h3 id="lab-radio-recent" className="lab-radio-h">
              Recent searches
            </h3>
            <button type="button" className="u hit text-[11.5px] text-(--muted)" onClick={() => useRadioSearch.getState().forget()}>
              Clear
            </button>
          </div>
          <div className="lab-radio-stations">
            {recent.map((r) => (
              <button key={r} type="button" onClick={() => useRadioSearch.getState().setQuery(r)}>
                {r}
              </button>
            ))}
          </div>
        </section>
      )}
      {groups.map((g) => (
        <section key={g.id} aria-labelledby={`lab-radio-g-${g.id}`} className="flex flex-col gap-1.5">
          <h3 id={`lab-radio-g-${g.id}`} className="lab-radio-h">
            {g.name}
          </h3>
          <StationChips list={stations.filter((s) => s.group === g.id)} />
        </section>
      ))}
    </div>
  );
}

function StationChips({ list }: { list: Station[] }) {
  const playingStation = useRadio((s) => (s.status !== "idle" && s.from?.kind === "station" ? s.station : null));
  return (
    <div className="lab-radio-stations">
      {list.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={s.id === playingStation}
          title={s.blurb}
          onPointerEnter={() => warmStation(s.id)}
          onFocus={() => warmStation(s.id)}
          onClick={() => void useRadio.getState().playStation(s.id)}
        >
          {s.name}
        </button>
      ))}
    </div>
  );
}

type SearchState = { loading: boolean; error: boolean; data: SearchResults | null };

/** Search as you type: waits for a pause in typing, and drops answers to older queries. */
function useSearch(query: string): SearchState {
  const [state, setState] = useState<SearchState>({ loading: false, error: false, data: null });
  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setState({ loading: false, error: false, data: null });
      return;
    }
    const abort = new AbortController();
    setState((s) => ({ ...s, loading: true, error: false }));
    const timer = window.setTimeout(() => {
      search(q, abort.signal)
        .then((data) => setState({ loading: false, error: false, data }))
        .catch(() => {
          if (!abort.signal.aborted) setState({ loading: false, error: true, data: null });
        });
    }, 280);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [query]);
  return state;
}

function SearchResultsView({ query, results }: { query: string; results: SearchState }) {
  const [allSongs, setAllSongs] = useState(false);
  useEffect(() => setAllSongs(false), [query]);
  const matched = matchStations(query);
  const data = results.data;
  const songs = data?.tracks ?? [];
  const shown = allSongs ? songs : songs.slice(0, 6);
  const nothing = data && !results.loading && songs.length === 0 && data.artists.length === 0 && data.playlists.length === 0;
  const remember = () => useRadioSearch.getState().remember(query);
  const summary = results.loading
    ? ""
    : results.error
      ? "Search didn’t work."
      : nothing
        ? `Nothing on Audius for ${query}.`
        : data
          ? `${songs.length} songs, ${data.artists.length} artists and ${data.playlists.length} playlists for ${query}.`
          : "";

  return (
    <div className="flex flex-col gap-3.5">
      <p className="sr-only" aria-live="polite">
        {summary}
      </p>

      {matched.length > 0 && (
        <section aria-labelledby="lab-radio-r-stations" className="flex flex-col gap-1.5">
          <h3 id="lab-radio-r-stations" className="lab-radio-h">
            Stations
          </h3>
          <StationChips list={matched} />
        </section>
      )}

      {results.loading && !data && <ResultSkeleton />}

      {results.error && (
        <p className="lab-radio-message" role="alert">
          Couldn’t reach Audius. Check your connection, then try again.
        </p>
      )}

      {nothing && (
        <p className="m-0 text-[12.5px] text-(--body)">
          Nothing on Audius matches “{query}”. Try another spelling{matched.length ? " or a station above" : ", or a genre like “house” or “jazz”"}.
        </p>
      )}

      {songs.length > 0 && (
        <section aria-labelledby="lab-radio-r-songs" className={`flex flex-col gap-1 ${results.loading ? "opacity-60" : ""}`}>
          <h3 id="lab-radio-r-songs" className="lab-radio-h">
            Songs
          </h3>
          <ul className="m-0 p-0 list-none flex flex-col">
            {shown.map((t, i) => (
              <li key={t.id}>
                <SongRow
                  track={t}
                  onPlay={() => {
                    remember();
                    useRadio.getState().playTracks(songs, i, { kind: "search", label: `“${query}”` });
                  }}
                />
              </li>
            ))}
          </ul>
          {songs.length > 6 && (
            <button type="button" className="u hit self-start text-[12px] text-(--body)" aria-expanded={allSongs} onClick={() => setAllSongs((v) => !v)}>
              {allSongs ? "Show fewer songs" : `Show all ${songs.length} songs`}
            </button>
          )}
        </section>
      )}

      {data && data.artists.length > 0 && (
        <section aria-labelledby="lab-radio-r-artists" className="flex flex-col gap-1">
          <h3 id="lab-radio-r-artists" className="lab-radio-h">
            Artists
          </h3>
          <ul className="m-0 p-0 list-none flex flex-col">
            {data.artists.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  className="lab-radio-row"
                  onClick={() => {
                    remember();
                    void useRadio.getState().playArtist(a);
                  }}
                >
                  <Art src={a.picture} size={36} round />
                  <span className="min-w-0 flex-1 flex flex-col">
                    <span className="truncate text-[13px] inline-flex items-center gap-1">
                      <span className="truncate">{a.name}</span>
                      {a.verified && (
                        <span className="lab-radio-verified" title="Verified on Audius">
                          <Icon name="check" />
                          <span className="sr-only">, verified</span>
                        </span>
                      )}
                    </span>
                    <span className="truncate text-[11.5px] text-(--body)">
                      {compact(a.followers)} followers · {a.tracks} {a.tracks === 1 ? "song" : "songs"}
                    </span>
                  </span>
                  <span className="sr-only">, play their songs</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && data.playlists.length > 0 && (
        <section aria-labelledby="lab-radio-r-lists" className="flex flex-col gap-1">
          <h3 id="lab-radio-r-lists" className="lab-radio-h">
            Playlists
          </h3>
          <ul className="m-0 p-0 list-none flex flex-col">
            {data.playlists.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="lab-radio-row"
                  onClick={() => {
                    remember();
                    void useRadio.getState().playPlaylist(p);
                  }}
                >
                  <Art src={p.art} size={36} />
                  <span className="min-w-0 flex-1 flex flex-col">
                    <span className="truncate text-[13px]">{p.name}</span>
                    <span className="truncate text-[11.5px] text-(--body)">
                      by {p.owner} · {p.trackCount} songs
                    </span>
                  </span>
                  <span className="sr-only">, play this playlist</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {data && !nothing && (
        <p className="m-0 text-[11.5px] leading-normal text-(--muted)">
          Audius is for independent artists, so most chart stars aren’t on it, and a familiar name may be someone else.
        </p>
      )}
    </div>
  );
}

function SongRow({ track, onPlay }: { track: RadioTrack; onPlay: () => void }) {
  const isCurrent = useRadio((s) => s.status !== "idle" && current(s)?.id === track.id);
  const playing = useRadio((s) => s.status === "playing");
  return (
    <button type="button" className="lab-radio-row" aria-current={isCurrent ? "true" : undefined} onClick={onPlay}>
      <span className="relative shrink-0">
        <Art src={track.art.small} size={36} />
        {isCurrent && playing && (
          <span className="lab-radio-row-eq" aria-hidden="true">
            <span className="lab-eq">
              <i />
              <i />
              <i />
            </span>
          </span>
        )}
      </span>
      <span className="min-w-0 flex-1 flex flex-col">
        <span className={`truncate text-[13px] ${isCurrent ? "font-medium" : ""}`}>{track.title}</span>
        <span className="truncate text-[11.5px] text-(--body)">{track.artist}</span>
      </span>
      <span className="font-mono text-[11px] text-(--muted) tabular-nums">{formatTime(track.duration)}</span>
      <span className="sr-only">{isCurrent ? ", playing now" : ", play"}</span>
    </button>
  );
}

function ResultSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-center gap-2.5 px-1.5">
          <span className="lab-radio-shimmer w-9 h-9 rounded" />
          <span className="flex-1 flex flex-col gap-1.5">
            <span className="lab-radio-shimmer h-3 w-2/3 rounded" />
            <span className="lab-radio-shimmer h-2.5 w-1/3 rounded" />
          </span>
        </div>
      ))}
    </div>
  );
}

/** What's playing, kept in reach while browsing. */
function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  const item = useRadio((s) => current(s));
  const status = useRadio((s) => s.status);
  const hasQueue = useRadio((s) => s.queue.length > 1);
  const playing = status === "playing" || status === "loading";
  return (
    <div className="lab-radio-mini">
      <button type="button" className="lab-radio-mini-now" onClick={onOpen}>
        <Art src={item?.loop ? undefined : item?.art?.small} size={36} />
        <span className="min-w-0 flex-1 flex flex-col text-left">
          <span className="truncate text-[13px]">{item?.title ?? "Tuning in…"}</span>
          <span className="truncate text-[11.5px] text-(--body)">{item?.artist ?? ""}</span>
        </span>
        <span className="sr-only">, show what’s playing</span>
      </button>
      <button type="button" className="lab-radio-btn" onClick={() => useRadio.getState().toggle()} aria-label={playing ? "Pause" : "Play"}>
        <Icon name={playing ? "pause" : "play"} />
      </button>
      <button type="button" className="lab-radio-btn" onClick={() => useRadio.getState().next()} disabled={!hasQueue} aria-label="Next song">
        <Icon name="next" />
      </button>
    </div>
  );
}

const compact = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}k` : String(n));

function Intro({ onBrowse }: { onBrowse: () => void }) {
  const station = useRadio((s) => s.station);
  const s = stationOf(station);
  return (
    <div className="lab-radio-now">
      <div className="lab-radio-art lab-radio-art-empty" aria-hidden="true">
        <Icon name="note" />
      </div>
      <div className="min-w-0">
        <p className="m-0 text-[14px] font-medium">Music while you explore</p>
        <p className="m-0 text-[12.5px] text-(--body)">
          Press play for {s.name}, or{" "}
          <button type="button" className="u hit" onClick={onBrowse}>
            search and browse {stations.length} stations
          </button>
          .
        </p>
      </div>
    </div>
  );
}

function NowPlayingSkeleton() {
  return (
    <div className="lab-radio-now" aria-busy="true">
      <div className="lab-radio-art lab-radio-shimmer" />
      <div className="flex-1 flex flex-col gap-2">
        <span className="lab-radio-shimmer h-3.5 w-3/4 rounded" />
        <span className="lab-radio-shimmer h-3 w-1/2 rounded" />
      </div>
      <span className="sr-only">Tuning in…</span>
    </div>
  );
}

function Art({ src, size, className = "", round = false }: { src?: string; size: number; className?: string; round?: boolean }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  if (round) className += " lab-radio-art-round";
  if (!src || failed)
    return (
      <div className={`lab-radio-art lab-radio-art-empty ${className}`} style={{ width: size, height: size }} aria-hidden="true">
        <Icon name="note" />
      </div>
    );
  return (
    // Plain <img>: Audius serves sized covers already, from many hosts.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className={`lab-radio-art ${className}`}
      style={{ width: size, height: size }}
      onError={() => setFailed(true)}
    />
  );
}

function NowPlaying({ item }: { item: QueueItem }) {
  const buffering = useRadio((s) => s.buffering && s.status !== "paused");
  return (
    <div className="lab-radio-now">
      <div className="relative shrink-0">
        <Art src={item.art?.large ?? item.art?.small} size={64} />
        {buffering && <span className="lab-radio-spinner" aria-hidden="true" />}
      </div>
      <div className="min-w-0 flex flex-col">
        <p className="m-0 text-[14px] font-medium leading-snug lab-radio-clamp" title={item.title}>
          {item.title}
        </p>
        <p className="m-0 text-[12.5px] text-(--body) truncate">
          {item.artistUrl ? (
            <a href={item.artistUrl} target="_blank" rel="noreferrer" className="lab-radio-link">
              {item.artist}
            </a>
          ) : (
            item.artist
          )}
        </p>
        {item.url && (
          <a href={item.url} target="_blank" rel="noreferrer" className="lab-radio-source">
            on Audius
            <Icon name="out" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
        )}
      </div>
    </div>
  );
}

/** The seek bar: follows the playhead, but not while it's being dragged. */
function Progress() {
  const position = useRadioTime((s) => s.position);
  const duration = useRadioTime((s) => s.duration);
  const [drag, setDrag] = useState<number | null>(null);
  const value = drag ?? position;
  const max = Math.max(1, Math.floor(duration));
  const fill = `${Math.min(100, (value / max) * 100)}%`;
  return (
    <div className="flex flex-col gap-1">
      <input
        type="range"
        className="lab-radio-seek"
        min={0}
        max={max}
        step={1}
        value={Math.min(value, max)}
        style={{ "--fill": fill } as React.CSSProperties}
        aria-label="Seek"
        aria-valuetext={`${formatTime(value)} of ${formatTime(duration)}`}
        onChange={(e) => setDrag(Number(e.target.value))}
        onPointerUp={(e) => {
          useRadio.getState().seek(Number((e.target as HTMLInputElement).value));
          setDrag(null);
        }}
        onKeyUp={(e) => {
          if (drag === null) return;
          useRadio.getState().seek(drag);
          setDrag(null);
        }}
      />
      <div className="flex justify-between font-mono text-[11px] text-(--muted) tabular-nums">
        <span>{formatTime(value)}</span>
        <span>-{formatTime(Math.max(0, duration - value))}</span>
      </div>
    </div>
  );
}

function Controls() {
  const status = useRadio((s) => s.status);
  const hasQueue = useRadio((s) => s.queue.length > 1 && s.status !== "idle");
  const volume = useRadio((s) => s.volume);
  const muted = useRadio((s) => s.muted);
  const { toggle, next, previous, setVolume, toggleMute } = useRadio.getState();
  const playing = status === "playing" || status === "loading";
  const shown = muted ? 0 : volume;
  return (
    <div className="flex items-center gap-2">
      <div className="flex items-center gap-1">
        <button type="button" className="lab-radio-btn" onClick={previous} disabled={!hasQueue} aria-label="Previous song">
          <Icon name="prev" />
        </button>
        <button type="button" className="lab-radio-btn lab-radio-play" onClick={toggle} aria-label={playing ? "Pause" : "Play"}>
          <Icon name={playing ? "pause" : "play"} />
        </button>
        <button type="button" className="lab-radio-btn" onClick={next} disabled={!hasQueue} aria-label="Next song">
          <Icon name="next" />
        </button>
      </div>
      <div className="flex items-center gap-1.5 flex-1 min-w-0 justify-end">
        <button type="button" className="lab-radio-btn" onClick={toggleMute} aria-label={muted ? "Unmute" : "Mute"} aria-pressed={muted}>
          <Icon name={shown === 0 ? "mute" : shown < 0.5 ? "low" : "high"} />
        </button>
        <input
          type="range"
          className="lab-radio-seek lab-radio-volume"
          min={0}
          max={1}
          step={0.05}
          value={shown}
          style={{ "--fill": `${shown * 100}%` } as React.CSSProperties}
          aria-label="Volume"
          aria-valuetext={`${Math.round(shown * 100)}%`}
          onChange={(e) => setVolume(Math.max(0.0001, Number(e.target.value)))}
        />
      </div>
    </div>
  );
}

const UpNext = memo(function UpNext() {
  const queue = useRadio((s) => s.queue);
  const index = useRadio((s) => s.index);
  const status = useRadio((s) => s.status);
  if (status === "idle" || queue.length < 2) return null;
  const upcoming = Array.from({ length: Math.min(4, queue.length - 1) }, (_, k) => (index + 1 + k) % queue.length);
  return (
    <div className="flex flex-col gap-1.5">
      <p className="m-0 text-[12px] text-(--muted)">Up next</p>
      <ol className="m-0 p-0 list-none flex flex-col">
        {upcoming.map((i) => {
          const t = queue[i];
          return (
            <li key={t.id}>
              <button type="button" className="lab-radio-row" onClick={() => useRadio.getState().jump(i)}>
                {!t.loop && <Art src={t.art?.small} size={32} />}
                <span className="min-w-0 flex-1 flex flex-col">
                  <span className="truncate text-[13px]">{t.title}</span>
                  <span className="truncate text-[11.5px] text-(--body)">{t.artist}</span>
                </span>
                {t.duration ? <span className="font-mono text-[11px] text-(--muted) tabular-nums">{formatTime(t.duration)}</span> : null}
                <span className="sr-only">, play now</span>
              </button>
            </li>
          );
        })}
      </ol>
    </div>
  );
});

/** Tells screen readers when the song changes (the panel may be open while it does). */
function Announcer() {
  const item = useRadio((s) => (s.status === "playing" ? current(s) : null));
  const [text, setText] = useState("");
  useEffect(() => {
    if (item) setText(item.loop ? `Now playing ${item.title}` : `Now playing ${item.title} by ${item.artist}`);
  }, [item]);
  return (
    <p className="sr-only" aria-live="polite">
      {text}
    </p>
  );
}

/* ------------------------------------------------------------------------ */

const paths: Record<string, string> = {
  play: "M8 5.5v13a1 1 0 0 0 1.5.86l10.4-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5Z",
  pause: "M7 5h3.2v14H7zM13.8 5H17v14h-3.2z",
  next: "M5 6.2v11.6a.8.8 0 0 0 1.2.7l8.6-5.8a.8.8 0 0 0 0-1.4L6.2 5.5a.8.8 0 0 0-1.2.7ZM17 5h2v14h-2z",
  prev: "M19 6.2v11.6a.8.8 0 0 1-1.2.7l-8.6-5.8a.8.8 0 0 1 0-1.4l8.6-5.8a.8.8 0 0 1 1.2.7ZM5 5h2v14H5z",
  high: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Zm11.5-2.3a6.5 6.5 0 0 1 0 9.6M14 9.7a3 3 0 0 1 0 4.6",
  low: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Zm10 .2a3 3 0 0 1 0 4.6",
  mute: "M4 9.5v5h3.5L12 18.5v-13L7.5 9.5H4Zm11 .5 5 5m0-5-5 5",
  note: "M9 17.5a2.5 2.5 0 1 1-2.5-2.5H9V6l10-2v11.5a2.5 2.5 0 1 1-2.5-2.5H19",
  out: "M9 6H6v12h12v-3M13 5h6v6M19 5l-8 8",
  search: "M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13Zm4.6-1.9L20 20",
  close: "M6 6l12 12M18 6 6 18",
  check: "M5 12.5l4.2 4.2L19 7",
};
const filled = new Set(["play", "pause", "next", "prev"]);

function Icon({ name }: { name: string }) {
  const fill = filled.has(name);
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false" className="lab-radio-icon">
      <path
        d={paths[name]}
        fill={fill ? "currentColor" : "none"}
        stroke={fill ? "none" : "currentColor"}
        strokeWidth={fill ? 0 : 1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
