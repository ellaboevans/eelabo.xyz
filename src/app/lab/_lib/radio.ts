import { create } from "zustand";
import { loadArtist, loadPlaylist, loadStation, stations, type Artist, type Playlist, type RadioTrack, type Station } from "./audius";
import { tracks as loops, useBeats, type TrackId } from "./beats";

/**
 * The lab's radio: one player for the Audius stations and the lab's own loops.
 *
 * Audius tracks play in a single <audio> element, made on the first play and
 * reused, so nothing is fetched until a visitor presses play. The OS sees it as
 * media (Media Session): the keyboard's media keys, the lock screen and
 * headphones' buttons all work, with the cover art and the artist's name.
 *
 * The playhead lives in its own small store (useRadioTime), updated about four
 * times a second, so only the progress bar re-renders while a song plays.
 */

export type RadioStatus = "idle" | "loading" | "playing" | "paused" | "error";

export interface QueueItem extends Partial<RadioTrack> {
  id: string;
  title: string;
  artist: string;
  /** One of the lab's loops, played by the synth rather than streamed. */
  loop?: TrackId;
}

interface RadioState {
  /** The last station chosen (remembered between visits). */
  station: string;
  /** Where the songs playing now came from: a station, a search, an artist or a playlist. */
  from: { kind: "station" | "search" | "artist" | "playlist"; label: string; url?: string } | null;
  status: RadioStatus;
  /** Waiting for audio to arrive, while playing. */
  buffering: boolean;
  queue: QueueItem[];
  index: number;
  volume: number;
  muted: boolean;
  /** Something the visitor should know: a station that couldn't load, a song that was skipped. */
  message: string | null;
  playStation: (id: string) => Promise<void>;
  /** Play songs already in hand (search results), starting at one of them. */
  playTracks: (tracks: RadioTrack[], start: number, from: NonNullable<RadioState["from"]>) => void;
  playArtist: (artist: Artist) => Promise<void>;
  playPlaylist: (playlist: Playlist) => Promise<void>;
  toggle: () => void;
  play: () => void;
  pause: () => void;
  next: () => void;
  previous: () => void;
  jump: (index: number) => void;
  seek: (seconds: number) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  /** Stop and let go of the stream: the 3D view closing. */
  stop: () => void;
}

export const useRadioTime = create<{ position: number; duration: number }>()(() => ({ position: 0, duration: 0 }));

const VOLUME_KEY = "lab:radio-volume";
const STATION_KEY = "lab:radio-station";
const read = (key: string) => {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
};
const write = (key: string, value: string) => {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* private mode */
  }
};

const loopQueue: QueueItem[] = loops.map((l) => ({ id: `loop:${l.id}`, title: l.name, artist: l.style, loop: l.id }));

let audio: HTMLAudioElement | null = null;
let duck = 1;
let duckTimer = 0;
let failures = 0;
let loadToken = 0;
let loadAbort: AbortController | null = null;

export const current = (s: Pick<RadioState, "queue" | "index">): QueueItem | null => s.queue[s.index] ?? null;
export const stationOf = (id: string): Station => stations.find((s) => s.id === id) ?? stations[0];

export const useRadio = create<RadioState>()((set, get) => {
  const level = () => {
    const { volume, muted } = get();
    return muted ? 0 : volume * duck;
  };
  const applyLevel = () => {
    if (audio) audio.volume = level();
    useBeats.getState().setVolume(Math.max(0.0001, level()));
  };

  const element = () => {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "none";
    audio.addEventListener("playing", () => {
      failures = 0;
      set({ status: "playing", buffering: false, message: null });
    });
    audio.addEventListener("waiting", () => set({ buffering: true }));
    audio.addEventListener("pause", () => {
      // Only a pause of the song itself: not the stream being let go when a loop starts.
      if (get().status === "playing" && !audio?.ended && !current(get())?.loop) set({ status: "paused" });
    });
    audio.addEventListener("ended", () => get().next());
    audio.addEventListener("timeupdate", () => {
      if (audio) useRadioTime.setState({ position: audio.currentTime });
    });
    audio.addEventListener("durationchange", () => {
      if (audio && Number.isFinite(audio.duration)) useRadioTime.setState({ duration: audio.duration });
    });
    audio.addEventListener("error", () => {
      if (!audio?.src) return;
      // A song Audius can't serve right now: skip it, but give up after a few in a row.
      failures++;
      if (failures >= 3) {
        set({ status: "error", buffering: false, message: "Audius isn’t sending audio right now. Try again soon, or play Lab Loops." });
        return;
      }
      set({ message: "Couldn’t play that song, so it was skipped." });
      get().next();
    });
    return audio;
  };

  /** Start whatever is at `index` in the queue. */
  const start = (index: number) => {
    const { queue } = get();
    const item = queue[index];
    if (!item) return;
    set({ index, status: "loading", buffering: true });
    useRadioTime.setState({ position: 0, duration: item.duration ?? 0 });
    if (item.loop) {
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
      }
      useBeats.getState().play(item.loop);
      applyLevel();
      set({ status: "playing", buffering: false, message: null });
    } else {
      useBeats.getState().stop();
      const el = element();
      el.src = item.stream!;
      applyLevel();
      el.play().catch((error: unknown) => {
        // The browser wants a fresh click before sound (the station took a while to load).
        if (error instanceof DOMException && error.name === "NotAllowedError") set({ status: "paused", buffering: false, message: "Press play to start." });
      });
    }
    updateMediaSession(get());
  };

  /** Fetch a list of songs (an artist's, a playlist's), keeping what plays until it's ready. */
  const load = async (from: NonNullable<RadioState["from"]>, fetcher: (signal: AbortSignal) => Promise<RadioTrack[]>) => {
    loadAbort?.abort();
    const token = ++loadToken;
    const { status } = get();
    set({ status: status === "idle" || status === "error" ? "loading" : status, message: null });
    loadAbort = new AbortController();
    try {
      const tracks = await fetcher(loadAbort.signal);
      if (token !== loadToken) return;
      failures = 0;
      set({ queue: tracks, from });
      start(0);
    } catch {
      if (token !== loadToken) return;
      set({ status: "error", buffering: false, message: `Couldn’t load ${from.label} from Audius. Check your connection, or try another.` });
    }
  };

  return {
    station: (() => {
      const saved = read(STATION_KEY);
      return saved && stations.some((s) => s.id === saved) ? saved : "lofi";
    })(),
    from: null,
    status: "idle",
    buffering: false,
    queue: [],
    index: 0,
    volume: (() => {
      const v = Number(read(VOLUME_KEY));
      return v > 0 && v <= 1 ? v : 0.7;
    })(),
    muted: false,
    message: null,

    playStation: async (id) => {
      const station = stationOf(id);
      write(STATION_KEY, station.id);
      loadAbort?.abort();
      const token = ++loadToken;
      const from = { kind: "station" as const, label: station.name };
      if (station.source.kind === "loops") {
        set({ station: station.id, queue: loopQueue, from, message: null });
        start(0);
        return;
      }
      // Keep what's playing until the new station is ready.
      set({ station: station.id, status: get().status === "idle" || get().status === "error" ? "loading" : get().status, message: null });
      loadAbort = new AbortController();
      try {
        const tracks = await loadStation(station, loadAbort.signal);
        if (token !== loadToken) return;
        failures = 0;
        set({ queue: tracks, from });
        start(0);
      } catch {
        if (token !== loadToken) return;
        set({ status: "error", buffering: false, message: `Couldn’t load ${station.name} from Audius. Check your connection, or play Lab Loops.` });
      }
    },

    playTracks: (tracks, index, from) => {
      loadAbort?.abort();
      loadToken++;
      failures = 0;
      set({ queue: tracks, from, message: null });
      start(index);
    },

    playArtist: (artist) => load({ kind: "artist", label: artist.name, url: artist.url }, (signal) => loadArtist(artist.id, signal)),

    playPlaylist: (playlist) => load({ kind: "playlist", label: playlist.name, url: playlist.url }, (signal) => loadPlaylist(playlist.id, signal)),

    toggle: () => {
      const { status } = get();
      if (status === "playing" || status === "loading") get().pause();
      else get().play();
    },

    play: () => {
      const { status, queue, index, station } = get();
      const item = queue[index];
      if (status === "idle" || status === "error" || !item) {
        void get().playStation(station);
        return;
      }
      if (item.loop) start(index);
      else {
        set({ status: "loading", buffering: true });
        element()
          .play()
          .catch(() => set({ status: "paused", buffering: false }));
      }
      updateMediaSession(get());
    },

    pause: () => {
      const item = current(get());
      if (item?.loop) useBeats.getState().stop();
      audio?.pause();
      set({ status: "paused", buffering: false });
      if ("mediaSession" in navigator) navigator.mediaSession.playbackState = "paused";
    },

    next: () => {
      const { queue, index } = get();
      if (queue.length === 0) return;
      start((index + 1) % queue.length);
    },

    previous: () => {
      const { queue, index } = get();
      if (queue.length === 0) return;
      // Like any player: back to the start of the song first, then the song before.
      if (audio && !current(get())?.loop && audio.currentTime > 3) {
        audio.currentTime = 0;
        return;
      }
      start((index - 1 + queue.length) % queue.length);
    },

    jump: (index) => start(index),

    seek: (seconds) => {
      if (!audio || current(get())?.loop) return;
      audio.currentTime = Math.max(0, Math.min(seconds, audio.duration || seconds));
      useRadioTime.setState({ position: audio.currentTime });
    },

    setVolume: (volume) => {
      set({ volume, muted: false });
      write(VOLUME_KEY, String(volume));
      applyLevel();
    },

    toggleMute: () => {
      set({ muted: !get().muted });
      applyLevel();
    },

    stop: () => {
      loadAbort?.abort();
      loadToken++;
      useBeats.getState().stop();
      if (audio) {
        audio.pause();
        audio.removeAttribute("src");
        audio.load();
      }
      set({ status: "idle", buffering: false, message: null });
      useRadioTime.setState({ position: 0 });
      if ("mediaSession" in navigator) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = "none";
      }
    },
  };
});

/** Lower the music for a moment while the Continuum plays a tone (tone-synth.ts sends "lab:duck"). */
if (typeof window !== "undefined") {
  window.addEventListener("lab:duck", (e) => {
    const seconds = (e as CustomEvent<number>).detail ?? 1;
    const { muted, volume } = useRadio.getState();
    if (muted) return;
    duck = 0.25;
    if (audio) audio.volume = volume * duck;
    window.clearTimeout(duckTimer);
    duckTimer = window.setTimeout(() => {
      duck = 1;
      if (audio && !useRadio.getState().muted) audio.volume = useRadio.getState().volume;
    }, seconds * 1000 + 250);
  });
}

/* ------------------------------------------------------------------------ */
/* Media Session: media keys, lock screen, headphones                        */
/* ------------------------------------------------------------------------ */

let handlersSet = false;

function updateMediaSession(state: RadioState) {
  if (typeof navigator === "undefined" || !("mediaSession" in navigator)) return;
  const item = current(state);
  const session = navigator.mediaSession;
  if (item) {
    session.metadata = new MediaMetadata({
      title: item.title,
      artist: item.loop ? "Language Research Lab" : item.artist,
      album: `${state.from?.label ?? stationOf(state.station).name}${item.loop ? "" : " · on Audius"}`,
      artwork: item.art?.large
        ? [
            { src: item.art.small ?? item.art.large, sizes: "150x150", type: "image/jpeg" },
            { src: item.art.large, sizes: "480x480", type: "image/jpeg" },
          ]
        : [],
    });
  }
  session.playbackState = state.status === "paused" ? "paused" : "playing";
  if (handlersSet) return;
  handlersSet = true;
  const radio = () => useRadio.getState();
  const safe = (action: MediaSessionAction, handler: MediaSessionActionHandler) => {
    try {
      session.setActionHandler(action, handler);
    } catch {
      /* not supported here */
    }
  };
  safe("play", () => radio().play());
  safe("pause", () => radio().pause());
  safe("nexttrack", () => radio().next());
  safe("previoustrack", () => radio().previous());
  safe("seekto", (d) => d.seekTime !== undefined && radio().seek(d.seekTime));
  safe("stop", () => radio().stop());
}

/**
 * Fetch a station's list ahead of time (the panel opening, a pointer over a
 * station), so pressing play only waits for the audio itself.
 */
export function warmStation(id: string) {
  const station = stationOf(id);
  if (station.source.kind !== "loops") void loadStation(station).catch(() => {});
}

/** What's typed in the player's search, kept while the panel closes and opens. */
export const useRadioSearch = create<{ query: string; recent: string[]; setQuery: (q: string) => void; remember: (q: string) => void; forget: () => void }>()((set, get) => ({
  query: "",
  recent: (() => {
    try {
      const saved = JSON.parse(read("lab:radio-recent") ?? "[]");
      return Array.isArray(saved) ? saved.filter((x) => typeof x === "string").slice(0, 5) : [];
    } catch {
      return [];
    }
  })(),
  setQuery: (query) => set({ query }),
  remember: (q) => {
    const clean = q.trim();
    if (clean.length < 2) return;
    const recent = [clean, ...get().recent.filter((r) => r.toLowerCase() !== clean.toLowerCase())].slice(0, 5);
    set({ recent });
    write("lab:radio-recent", JSON.stringify(recent));
  },
  forget: () => {
    set({ recent: [] });
    write("lab:radio-recent", "[]");
  },
}));

export const formatTime = (seconds: number) => {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
