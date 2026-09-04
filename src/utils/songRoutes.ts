export const SONG_CATALOG_PATH = "/songs/";
export const RELEASE_CATALOG_PATH = "/releases/";
export const CREATOR_CATALOG_PATH = "/creators/";
export const getReleasePagePath = (id: string) =>
  `${RELEASE_CATALOG_PATH}${encodeURIComponent(id)}/`;
export const getCreatorPagePath = (id: string) =>
  `${CREATOR_CATALOG_PATH}${encodeURIComponent(id)}/`;

export function getSongPagePath(songId: string) {
  return `${SONG_CATALOG_PATH}${encodeURIComponent(songId)}/`;
}
