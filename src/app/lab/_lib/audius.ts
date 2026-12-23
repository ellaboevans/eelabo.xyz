/**
 * Stations from Audius (audius.co), where independent artists upload their own
 * music. Its public API is free and needs no key or sign-in; Audius asks that
 * apps always credit the artist, so every track carries its artist and a link
 * back to it on Audius, and the player shows both.
 *
 * Audio streams straight from Audius into an <audio> element: nothing passes
 * through this site.
 */

export const AUDIUS_APP = "LanguageResearchLab";
const API = "https://api.audius.co/v1";

export interface RadioTrack {
  id: string;
  title: string;
  artist: string;
  /** The track's page on Audius, for the credit. */
  url: string;
  /** The artist's page on Audius. */
  artistUrl: string;
  /** Seconds. */
  duration: number;
  art: { small?: string; large?: string };
  stream: string;
}

export interface Station {
  id: string;
  name: string;
  /** One line, for the station's tooltip and the player's intro. */
  blurb: string;
  group: GroupId;
  /** Other words people search for it with (lowercase): "dnb", "study", "naija". */
  aliases?: string[];
  /** Where its tracks come from: an Audius chart by genre, or searches merged together. */
  source:
    | { kind: "trending"; genre?: string; time?: "week" | "month" }
    | { kind: "search"; queries: string[] }
    | { kind: "loops" };
}

export type GroupId = "picks" | "chill" | "hiphop" | "electronic" | "rock" | "world";

export const groups: { id: GroupId; name: string }[] = [
  { id: "picks", name: "Picks" },
  { id: "chill", name: "Chill" },
  { id: "hiphop", name: "Hip-hop & R&B" },
  { id: "electronic", name: "Electronic & dance" },
  { id: "rock", name: "Rock & alternative" },
  { id: "world", name: "World, roots & jazz" },
];

/** An Audius genre chart, this month's. */
const chart = (id: string, name: string, group: GroupId, genre: string, aliases?: string[]): Station => ({
  id,
  name,
  blurb: `This month’s ${name} chart on Audius`,
  group,
  aliases,
  source: { kind: "trending", genre },
});

export const stations: Station[] = [
  { id: "lofi", name: "Lo-Fi", blurb: "Soft beats for reading", group: "picks", aliases: ["lofi", "lo fi", "study", "focus", "read", "chillhop"], source: { kind: "trending", genre: "Lo-Fi" } },
  { id: "afro", name: "Afro", blurb: "Highlife, amapiano and Afro house", group: "picks", aliases: ["afrobeats", "afrobeat", "highlife", "amapiano", "afro house", "naija", "ghana", "hiplife", "african"], source: { kind: "search", queries: ["highlife", "amapiano", "afro house"] } },
  { id: "top", name: "Top on Audius", blurb: "The most played songs on Audius this week, every genre", group: "picks", aliases: ["top", "trending", "popular", "hits", "chart"], source: { kind: "trending", time: "week" } },
  { id: "loops", name: "Lab Loops", blurb: "Three loops made in code for the lab. Works offline", group: "picks", aliases: ["loops", "beats", "offline", "boom bap", "90s"], source: { kind: "loops" } },

  chart("ambient", "Ambient", "chill", "Ambient", ["calm", "sleep", "relax", "meditation"]),
  chart("downtempo", "Downtempo", "chill", "Downtempo", ["chill", "trip hop", "chillout"]),
  chart("acoustic", "Acoustic", "chill", "Acoustic", ["guitar", "unplugged"]),
  chart("classical", "Classical", "chill", "Classical", ["piano", "orchestra", "orchestral"]),
  chart("soundtrack", "Soundtrack", "chill", "Soundtrack", ["film", "score", "cinematic", "game"]),
  chart("vaporwave", "Vaporwave", "chill", "Vaporwave", ["retro", "synthwave"]),

  chart("hiphop", "Hip-Hop", "hiphop", "Hip-Hop/Rap", ["rap", "hip hop", "boom bap"]),
  chart("trap", "Trap", "hiphop", "Trap", ["drill"]),
  chart("rnb", "R&B & Soul", "hiphop", "R&B/Soul", ["rnb", "r&b", "soul", "love", "romantic"]),
  chart("funk", "Funk", "hiphop", "Funk", ["groove"]),

  chart("electronic", "Electronic", "electronic", "Electronic", ["edm", "electronica"]),
  chart("house", "House", "electronic", "House", ["party", "dance", "club"]),
  chart("deephouse", "Deep House", "electronic", "Deep House"),
  chart("techhouse", "Tech House", "electronic", "Tech House"),
  chart("prohouse", "Progressive House", "electronic", "Progressive House"),
  chart("futurehouse", "Future House", "electronic", "Future House"),
  chart("tropical", "Tropical House", "electronic", "Tropical House", ["summer", "beach"]),
  chart("techno", "Techno", "electronic", "Techno", ["rave"]),
  chart("trance", "Trance", "electronic", "Trance"),
  chart("dnb", "Drum & Bass", "electronic", "Drum & Bass", ["dnb", "d&b", "drum and bass", "liquid"]),
  chart("dubstep", "Dubstep", "electronic", "Dubstep", ["bass", "riddim"]),
  chart("jungle", "Jungle", "electronic", "Jungle"),
  chart("futurebass", "Future Bass", "electronic", "Future Bass"),
  chart("disco", "Disco", "electronic", "Disco", ["nu disco", "70s"]),
  chart("electro", "Electro", "electronic", "Electro"),
  chart("glitchhop", "Glitch Hop", "electronic", "Glitch Hop"),
  chart("moombahton", "Moombahton", "electronic", "Moombahton"),
  chart("jerseyclub", "Jersey Club", "electronic", "Jersey Club"),
  chart("hardstyle", "Hardstyle", "electronic", "Hardstyle", ["gym", "workout", "hard"]),
  chart("hyperpop", "Hyperpop", "electronic", "Hyperpop"),

  chart("pop", "Pop", "rock", "Pop"),
  chart("rock", "Rock", "rock", "Rock"),
  chart("alternative", "Alternative", "rock", "Alternative", ["indie", "alt"]),
  chart("punk", "Punk", "rock", "Punk"),
  chart("metal", "Metal", "rock", "Metal", ["heavy"]),
  chart("experimental", "Experimental", "rock", "Experimental"),

  chart("world", "World", "world", "World", ["global", "african"]),
  chart("reggae", "Reggae", "world", "Reggae", ["dub", "roots"]),
  chart("dancehall", "Dancehall", "world", "Dancehall", ["bashment"]),
  chart("latin", "Latin", "world", "Latin", ["reggaeton", "salsa", "bachata", "spanish"]),
  chart("jazz", "Jazz", "world", "Jazz", ["swing", "bebop"]),
  chart("blues", "Blues", "world", "Blues"),
  chart("folk", "Folk", "world", "Folk"),
  chart("country", "Country", "world", "Country"),
  chart("devotional", "Devotional", "world", "Devotional", ["gospel", "worship", "christian", "praise"]),
];

/** The few the VR wrist menu cycles through: a headset menu can't hold 48. */
export const vrStations = ["lofi", "afro", "top", "hiphop", "rnb", "house", "jazz", "loops"].map((id) => stations.find((s) => s.id === id)!);

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9&]+/g, " ")
    .trim();

/**
 * Stations that fit what's typed, found here without asking Audius: by name,
 * genre or a word people use for it ("dnb", "study", "gym", "naija").
 */
export function matchStations(query: string, limit = 6): Station[] {
  const q = norm(query);
  if (q.length < 2) return [];
  const scored = stations
    .map((s) => {
      const names = [s.name, s.source.kind === "trending" ? (s.source.genre ?? "") : "", ...(s.aliases ?? [])].map(norm).filter(Boolean);
      let score = 0;
      for (const n of names) {
        if (n === q) score = Math.max(score, 3);
        else if (n.startsWith(q)) score = Math.max(score, 2);
        else if (q.length >= 3 && (n.includes(q) || q.split(" ").some((w) => w.length >= 3 && n === w))) score = Math.max(score, 1);
      }
      return { s, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.s);
}

/* ------------------------------------------------------------------------ */

interface ApiTrack {
  id: string;
  title: string;
  duration: number;
  permalink?: string;
  play_count?: number;
  tags?: string | null;
  is_streamable?: boolean;
  is_stream_gated?: boolean;
  is_delete?: boolean;
  access?: { stream?: boolean };
  artwork?: Record<string, string> | null;
  user: { name: string; handle: string; is_deactivated?: boolean };
}

/**
 * Audius doesn't mark explicit tracks (its warning field is empty), so skip any
 * whose title or tags carry the obvious words. Not perfect, but this is a lab.
 */
const EXPLICIT = /\b(fuck\w*|shit\w*|bitch\w*|nigg\w*|pussy|dick|cock|cum|sex\w*|porn\w*|hoe?s?|thot)\b/i;

const playable = (t: ApiTrack, minPlays: number) =>
  t.is_streamable !== false &&
  !t.is_stream_gated &&
  !t.is_delete &&
  t.access?.stream !== false &&
  !t.user?.is_deactivated &&
  // Songs, not hour-long DJ mixes or 20-second sketches.
  t.duration >= 90 &&
  t.duration <= 600 &&
  (t.play_count ?? 0) >= minPlays &&
  !EXPLICIT.test(`${t.title} ${t.tags ?? ""}`);

const toTrack = (t: ApiTrack): RadioTrack => ({
  id: t.id,
  title: t.title.trim(),
  artist: t.user.name.trim(),
  url: `https://audius.co${t.permalink ?? `/${t.user.handle}`}`,
  artistUrl: `https://audius.co/${t.user.handle}`,
  duration: t.duration,
  art: { small: t.artwork?.["150x150"], large: t.artwork?.["480x480"] },
  stream: `${API}/tracks/${encodeURIComponent(t.id)}/stream?app_name=${AUDIUS_APP}`,
});

async function get<T = ApiTrack>(path: string, signal?: AbortSignal): Promise<T[]> {
  const url = `${API}${path}${path.includes("?") ? "&" : "?"}app_name=${AUDIUS_APP}`;
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { signal });
      if (!res.ok) throw new Error(`Audius answered ${res.status}`);
      const body = (await res.json()) as { data?: T[] };
      return body.data ?? [];
    } catch (error) {
      if (signal?.aborted || attempt >= 1) throw error;
      await new Promise((r) => setTimeout(r, 600));
    }
  }
}

/** A fair shuffle, so each visit hears the station in a different order. */
function shuffle<T>(items: T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Charts can be one artist deep (a label uploading a whole album): keep at most
 * three songs per artist, and never the same artist twice in a row if it can
 * be helped.
 */
function spread(tracks: ApiTrack[]): ApiTrack[] {
  const perArtist = new Map<string, number>();
  const kept = tracks.filter((t) => {
    const n = (perArtist.get(t.user.handle) ?? 0) + 1;
    perArtist.set(t.user.handle, n);
    return n <= 3;
  });
  const out: ApiTrack[] = [];
  const rest = kept.slice();
  while (rest.length) {
    const last = out[out.length - 1]?.user.handle;
    const i = rest.findIndex((t) => t.user.handle !== last);
    out.push(rest.splice(i === -1 ? 0 : i, 1)[0]);
  }
  return out;
}

const cache = new Map<string, { at: number; tracks: RadioTrack[] }>();
const FRESH_MS = 15 * 60 * 1000;

/** A station's tracks, shuffled. Kept for 15 minutes, so switching back is instant. */
export async function loadStation(station: Station, signal?: AbortSignal): Promise<RadioTrack[]> {
  const hit = cache.get(station.id);
  if (hit && Date.now() - hit.at < FRESH_MS) return hit.tracks;
  let raw: ApiTrack[] = [];
  let minPlays = 0;
  if (station.source.kind === "trending") {
    const { genre, time = "month" } = station.source;
    raw = await get(`/tracks/trending?${genre ? `genre=${encodeURIComponent(genre)}&` : ""}time=${time}&limit=50`, signal);
  } else if (station.source.kind === "search") {
    const lists = await Promise.all(
      station.source.queries.map((q) => get(`/tracks/search?query=${encodeURIComponent(q)}&limit=50`, signal).catch(() => [])),
    );
    raw = lists.flat();
    // Search finds everything that mentions the word; keep what people actually play.
    minPlays = 300;
  }
  const seen = new Set<string>();
  const tracks = spread(
    shuffle(
      raw.filter((t) => {
        if (seen.has(t.id) || !playable(t, minPlays)) return false;
        seen.add(t.id);
        return true;
      }),
    ),
  ).map(toTrack);
  if (tracks.length === 0) throw new Error("No playable tracks");
  cache.set(station.id, { at: Date.now(), tracks });
  return tracks;
}

/* ------------------------------------------------------------------------ */
/* Search: songs, artists and playlists                                      */
/* ------------------------------------------------------------------------ */

export interface Artist {
  id: string;
  name: string;
  handle: string;
  url: string;
  picture?: string;
  followers: number;
  tracks: number;
  verified: boolean;
}

export interface Playlist {
  id: string;
  name: string;
  owner: string;
  url: string;
  art?: string;
  trackCount: number;
}

export interface SearchResults {
  query: string;
  tracks: RadioTrack[];
  artists: Artist[];
  playlists: Playlist[];
}

interface ApiUser {
  id: string;
  name: string;
  handle: string;
  follower_count?: number;
  track_count?: number;
  is_verified?: boolean;
  is_deactivated?: boolean;
  profile_picture?: Record<string, string> | null;
}

interface ApiPlaylist {
  id: string;
  playlist_name: string;
  permalink?: string;
  track_count?: number;
  total_play_count?: number;
  is_private?: boolean;
  is_delete?: boolean;
  is_stream_gated?: boolean;
  artwork?: Record<string, string> | null;
  user: { name: string; handle: string };
}

const searchCache = new Map<string, { at: number; results: SearchResults }>();
const SEARCH_FRESH_MS = 5 * 60 * 1000;

/**
 * Songs, artists and playlists for what's typed, asked of Audius at once.
 *
 * Audius ranks by text match alone, so a song nobody plays can top a famous
 * one: re-rank songs by match and plays together, put verified and followed
 * artists first, and drop accounts with no songs, private or tiny playlists,
 * and anything that can't be streamed.
 */
export async function search(query: string, signal?: AbortSignal): Promise<SearchResults> {
  const q = norm(query);
  const hit = searchCache.get(q);
  if (hit && Date.now() - hit.at < SEARCH_FRESH_MS) return hit.results;
  const enc = encodeURIComponent(query.trim());
  const [rawTracks, rawUsers, rawLists] = await Promise.all([
    get(`/tracks/search?query=${enc}&limit=40`, signal),
    get<ApiUser>(`/users/search?query=${enc}&limit=12`, signal).catch(() => []),
    get<ApiPlaylist>(`/playlists/search?query=${enc}&limit=12`, signal).catch(() => []),
  ]);

  // Compare without spaces too, so "highlife" finds "High Life Cavaliers".
  const words = q.split(" ").filter(Boolean);
  const squash = (s: string) => s.replace(/ /g, "");
  const matches = (text: string) => {
    const n = norm(text);
    if (n === q || squash(n) === squash(q)) return 2;
    return words.every((w) => n.includes(w)) || squash(n).includes(squash(q)) ? 1 : 0;
  };

  const seen = new Set<string>();
  const tracks = rawTracks
    .filter((t) => !seen.has(t.id) && seen.add(t.id) && playable(t, 0))
    .map((t, rank) => ({
      t,
      score: Math.log10((t.play_count ?? 0) + 1) * 1.4 - rank * 0.12 + matches(t.title) * 1.5 + matches(t.user.name) * 2,
    }))
    .sort((a, b) => b.score - a.score)
    .map((x) => toTrack(x.t));

  const artists = rawUsers
    // Only accounts whose name fits what's typed: Audius also returns near-misses ("high-line" for "highlife").
    .filter((u) => !u.is_deactivated && (u.track_count ?? 0) > 0 && matches(u.name) > 0)
    .map((u) => ({
      u,
      score: (u.is_verified ? 3 : 0) + Math.log10((u.follower_count ?? 0) + 1) + matches(u.name) * 1.5,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map(
      ({ u }): Artist => ({
        id: u.id,
        name: u.name.trim(),
        handle: u.handle,
        url: `https://audius.co/${u.handle}`,
        picture: u.profile_picture?.["150x150"],
        followers: u.follower_count ?? 0,
        tracks: u.track_count ?? 0,
        verified: !!u.is_verified,
      }),
    );

  const playlists = rawLists
    .filter((p) => !p.is_private && !p.is_delete && !p.is_stream_gated && (p.track_count ?? 0) >= 4)
    .sort((a, b) => (b.total_play_count ?? 0) - (a.total_play_count ?? 0))
    .slice(0, 4)
    .map(
      (p): Playlist => ({
        id: p.id,
        name: p.playlist_name.trim(),
        owner: p.user.name.trim(),
        url: `https://audius.co${p.permalink ?? `/${p.user.handle}`}`,
        art: p.artwork?.["150x150"],
        trackCount: p.track_count ?? 0,
      }),
    );

  const results = { query, tracks, artists, playlists };
  searchCache.set(q, { at: Date.now(), results });
  return results;
}

/** An artist's songs, most played first. */
export async function loadArtist(id: string, signal?: AbortSignal): Promise<RadioTrack[]> {
  const raw = await get(`/users/${encodeURIComponent(id)}/tracks?sort=plays&limit=50`, signal);
  const tracks = raw.filter((t) => playable(t, 0)).map(toTrack);
  if (tracks.length === 0) throw new Error("No playable tracks");
  return tracks;
}

/** A playlist's songs, in its own order. */
export async function loadPlaylist(id: string, signal?: AbortSignal): Promise<RadioTrack[]> {
  const raw = await get(`/playlists/${encodeURIComponent(id)}/tracks`, signal);
  const tracks = raw.filter((t) => playable(t, 0)).map(toTrack);
  if (tracks.length === 0) throw new Error("No playable tracks");
  return tracks;
}
