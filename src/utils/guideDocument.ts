import { isProjectId, type ProjectId } from "../schema/project";

export const GUIDE_PATH = "/guides/";
export const GUIDE_READ_PATH = "/guides/read/";
export const GUIDE_FRAGMENT_LIMIT = 8000;
export const GUIDE_TITLE_LIMIT = 80;
export const GUIDE_NOTE_LIMIT = 160;
export const BOOKMARK_NOTE_LIMIT = 240;
export const MAX_VIDEO_SECONDS = 86400;
export const EXPRESSION_LIMIT = 100;

export interface VideoCue {
  videoId: string;
  seconds: number;
}
export interface GuideSong {
  songId: string;
  note?: string;
  videoCue?: VideoCue;
}
export interface GuidePublic {
  version: 1;
  projectId: ProjectId;
  title: string;
  songs: GuideSong[];
  featuredSongId: string;
}
export interface GuideDocument extends GuidePublic {
  id: string;
  createdAt: string;
  updatedAt: string;
}
export interface SongBookmark {
  id: string;
  projectId: ProjectId;
  songId: string;
  videoId: string;
  seconds: number;
  privateNote: string;
  createdAt: string;
  updatedAt: string;
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
function keys(
  value: Record<string, unknown>,
  allowed: string[],
  required = allowed,
) {
  return (
    Object.keys(value).every((key) => allowed.includes(key)) &&
    required.every((key) => Object.hasOwn(value, key))
  );
}
function short(value: unknown, max: number, empty = false): value is string {
  return (
    typeof value === "string" &&
    (empty || value.trim().length > 0) &&
    value.length <= max &&
    !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(value)
  );
}
function date(value: unknown): value is string {
  return (
    typeof value === "string" &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value
  );
}
export function parseVideoCue(value: unknown): VideoCue | null {
  if (
    !record(value) ||
    !keys(value, ["videoId", "seconds"]) ||
    typeof value.videoId !== "string" ||
    !/^[\w-]{11}$/.test(value.videoId) ||
    !Number.isSafeInteger(value.seconds) ||
    (value.seconds as number) < 0 ||
    (value.seconds as number) > MAX_VIDEO_SECONDS
  )
    return null;
  return { videoId: value.videoId, seconds: value.seconds as number };
}
export function parseGuidePublic(
  value: unknown,
  expectedProjectId?: string,
): GuidePublic | null {
  if (
    !record(value) ||
    !keys(value, [
      "version",
      "projectId",
      "title",
      "songs",
      "featuredSongId",
    ]) ||
    value.version !== 1 ||
    typeof value.projectId !== "string" ||
    !isProjectId(value.projectId) ||
    (expectedProjectId && value.projectId !== expectedProjectId) ||
    !short(value.title, GUIDE_TITLE_LIMIT) ||
    !Array.isArray(value.songs) ||
    value.songs.length < 3 ||
    value.songs.length > 5 ||
    !short(value.featuredSongId, 160)
  )
    return null;
  const songs: GuideSong[] = [];
  for (const entry of value.songs) {
    if (
      !record(entry) ||
      !keys(entry, ["songId", "note", "videoCue"], ["songId"]) ||
      !short(entry.songId, 160) ||
      (entry.note !== undefined && !short(entry.note, GUIDE_NOTE_LIMIT))
    )
      return null;
    const cue =
      entry.videoCue === undefined ? undefined : parseVideoCue(entry.videoCue);
    if (cue === null) return null;
    songs.push({
      songId: entry.songId,
      ...(entry.note !== undefined ? { note: entry.note as string } : {}),
      ...(cue ? { videoCue: cue } : {}),
    });
  }
  if (
    new Set(songs.map((song) => song.songId)).size !== songs.length ||
    songs.filter((song) => song.note).length > 3 ||
    !songs.some((song) => song.songId === value.featuredSongId)
  )
    return null;
  return {
    version: 1,
    projectId: value.projectId,
    title: value.title,
    songs,
    featuredSongId: value.featuredSongId,
  };
}
export function publicGuide(value: GuidePublic): GuidePublic {
  return {
    version: 1,
    projectId: value.projectId,
    title: value.title,
    songs: value.songs.map((song) => ({
      songId: song.songId,
      ...(song.note ? { note: song.note } : {}),
      ...(song.videoCue
        ? {
            videoCue: {
              videoId: song.videoCue.videoId,
              seconds: song.videoCue.seconds,
            },
          }
        : {}),
    })),
    featuredSongId: value.featuredSongId,
  };
}
export function parseGuideDocument(
  value: unknown,
  expectedProjectId?: string,
): GuideDocument | null {
  if (
    !record(value) ||
    !keys(value, [
      "version",
      "projectId",
      "title",
      "songs",
      "featuredSongId",
      "id",
      "createdAt",
      "updatedAt",
    ]) ||
    !short(value.id, 160) ||
    !date(value.createdAt) ||
    !date(value.updatedAt) ||
    value.updatedAt < value.createdAt
  )
    return null;
  const guide = parseGuidePublic(
    {
      version: value.version,
      projectId: value.projectId,
      title: value.title,
      songs: value.songs,
      featuredSongId: value.featuredSongId,
    },
    expectedProjectId,
  );
  return guide
    ? {
        ...guide,
        id: value.id,
        createdAt: value.createdAt,
        updatedAt: value.updatedAt,
      }
    : null;
}
export function parseSongBookmark(
  value: unknown,
  expectedProjectId?: string,
): SongBookmark | null {
  if (
    !record(value) ||
    !keys(value, [
      "id",
      "projectId",
      "songId",
      "videoId",
      "seconds",
      "privateNote",
      "createdAt",
      "updatedAt",
    ]) ||
    !short(value.id, 160) ||
    typeof value.projectId !== "string" ||
    !isProjectId(value.projectId) ||
    (expectedProjectId && value.projectId !== expectedProjectId) ||
    !short(value.songId, 160) ||
    !short(value.privateNote, BOOKMARK_NOTE_LIMIT, true) ||
    !date(value.createdAt) ||
    !date(value.updatedAt) ||
    value.updatedAt < value.createdAt
  )
    return null;
  const cue = parseVideoCue({ videoId: value.videoId, seconds: value.seconds });
  return cue
    ? {
        id: value.id,
        projectId: value.projectId,
        songId: value.songId,
        ...cue,
        privateNote: value.privateNote,
        createdAt: value.createdAt,
        updatedAt: value.updatedAt,
      }
    : null;
}
export function encodeGuideFragment(guide: GuidePublic): string | null {
  const candidate = parseGuidePublic(publicGuide(guide));
  if (!candidate) return null;
  try {
    const fragment = `#guide=${encodeURIComponent(JSON.stringify(candidate))}`;
    return fragment.length <= GUIDE_FRAGMENT_LIMIT ? fragment : null;
  } catch {
    return null;
  }
}
export function decodeGuideFragment(
  fragment: string,
  projectId: string,
): GuidePublic | null {
  if (
    !fragment.startsWith("#guide=") ||
    fragment.length > GUIDE_FRAGMENT_LIMIT ||
    new TextEncoder().encode(fragment).length > GUIDE_FRAGMENT_LIMIT
  )
    return null;
  try {
    return parseGuidePublic(
      JSON.parse(decodeURIComponent(fragment.slice(7))),
      projectId,
    );
  } catch {
    return null;
  }
}
export function currentVideoCueUrl(
  songId: string,
  cue: VideoCue,
  sourceUrl: string | undefined,
): string | null {
  if (
    !songId ||
    !parseVideoCue({ videoId: cue.videoId, seconds: cue.seconds }) ||
    sourceUrl !== `https://www.youtube.com/watch?v=${cue.videoId}`
  )
    return null;
  return `${sourceUrl}&t=${cue.seconds}s`;
}
