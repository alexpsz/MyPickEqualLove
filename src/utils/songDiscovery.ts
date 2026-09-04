import type { Member, Song } from "../schema/music";
import { getConfirmedSongCreditCreators } from "./songCredits";
import { rankSongsByQuery } from "./songSearch";
import { SONG_CATALOG_PATH } from "./songRoutes";
import { oshimenRelations } from "./oshimenLens";

export const DISCOVERY_KEYS = [
  "q",
  "year",
  "release",
  "creator",
  "type",
  "sort",
  "view",
  "member",
  "lens",
] as const;
export type DiscoveryState = Record<(typeof DISCOVERY_KEYS)[number], string>;
export const DEFAULT_DISCOVERY: DiscoveryState = {
  q: "",
  year: "",
  release: "",
  creator: "",
  type: "",
  sort: "relevance",
  view: "songs",
  member: "",
  lens: "highlight",
};
export function readDiscovery(search: string): DiscoveryState {
  const params = new URLSearchParams(search);
  const state = { ...DEFAULT_DISCOVERY };
  for (const key of DISCOVERY_KEYS) state[key] = params.get(key) ?? state[key];
  if (!["relevance", "newest", "oldest", "title"].includes(state.sort))
    state.sort = "relevance";
  if (!["songs", "releases", "creators"].includes(state.view))
    state.view = "songs";
  if (!["off", "highlight", "only"].includes(state.lens))
    state.lens = "highlight";
  if (
    !["", "single", "album", "digital", "dvd_bd", "other"].includes(state.type)
  )
    state.type = "";
  return state;
}
export function discoveryHref(state: Partial<DiscoveryState>): string {
  const params = new URLSearchParams();
  for (const key of DISCOVERY_KEYS)
    if (state[key] && state[key] !== DEFAULT_DISCOVERY[key])
      params.set(key, state[key]);
  return SONG_CATALOG_PATH + (params.size ? `?${params}` : "");
}
export function songCreators(song: Song) {
  return Array.from(
    new Map(
      (["lyricist", "composer", "arranger"] as const)
        .flatMap((role) => getConfirmedSongCreditCreators(song, role) ?? [])
        .map((creator) => [creator.id, creator]),
    ).values(),
  );
}
export function discoveryEntries(songs: readonly Song[]) {
  return {
    releases: Array.from(
      new Map(
        songs.flatMap((song) =>
          song.releaseId && song.releaseTitle
            ? [
                [
                  song.releaseId,
                  { id: song.releaseId, title: song.releaseTitle.ja },
                ] as const,
              ]
            : [],
        ),
      ).values(),
    ),
    creators: Array.from(
      new Map(
        songs.flatMap((song) =>
          songCreators(song).map(
            (creator) =>
              [creator.id, { id: creator.id, title: creator.ja }] as const,
          ),
        ),
      ).values(),
    ),
  };
}
export function discoverSongs(
  songs: readonly Song[],
  members: Record<string, Member>,
  state: DiscoveryState,
): Song[] {
  const filtered = songs.filter(
    (song) =>
      (state.lens !== "only" ||
        !state.member ||
        (Boolean(members[state.member]) &&
          oshimenRelations(song, state.member).length > 0)) &&
      (!state.year || song.releaseDate?.startsWith(state.year)) &&
      (!state.release || song.releaseId === state.release) &&
      (!state.type || song.releaseType === state.type) &&
      (!state.creator ||
        songCreators(song).some((creator) => creator.id === state.creator)),
  );
  const result = rankSongsByQuery(filtered, state.q, members).map(
    (item) => item.song,
  );
  if (state.sort !== "relevance")
    result.sort((a, b) => {
      const order =
        state.sort === "title"
          ? a.title.romaji.localeCompare(b.title.romaji)
          : (a.releaseDate ?? "").localeCompare(b.releaseDate ?? "") *
            (state.sort === "newest" ? -1 : 1);
      return order || a.id.localeCompare(b.id);
    });
  return result;
}
