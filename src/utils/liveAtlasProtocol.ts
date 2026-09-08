import { ATLAS_SITE_URL } from "../projects/product-family-sites";

export const LIVE_ATLAS_FRAGMENT_PREFIX = "#live-atlas=";
export const LIVE_ATLAS_IMPORT_PATH = "/import-live/";
export const LIVE_ATLAS_MAX_FRAGMENT_LENGTH = 4096;

export interface LiveAtlasPayload {
  readonly version: 1;
  readonly groupId: string;
  readonly eventId: string;
  readonly performanceId: string;
  readonly songIds: readonly string[];
  readonly sourceRevision: string;
}

export function parseLiveAtlasFragment(
  fragment: string,
): LiveAtlasPayload | null {
  if (
    fragment.length > LIVE_ATLAS_MAX_FRAGMENT_LENGTH ||
    !fragment.startsWith(LIVE_ATLAS_FRAGMENT_PREFIX)
  )
    return null;
  try {
    const value = JSON.parse(
      decodeURIComponent(fragment.slice(LIVE_ATLAS_FRAGMENT_PREFIX.length)),
    );
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value) ||
      Object.keys(value).sort().join() !==
        "eventId,groupId,performanceId,songIds,sourceRevision,version"
    )
      return null;
    if (
      value.version !== 1 ||
      !["equal-love", "nearly-equal-joy", "not-equal-me"].includes(
        value.groupId,
      ) ||
      typeof value.sourceRevision !== "string" ||
      !/^sha256:[a-f0-9]{64}$/.test(value.sourceRevision)
    )
      return null;
    const local = "[a-z0-9]+(?:[-_][a-z0-9]+)*";
    if (
      typeof value.eventId !== "string" ||
      !new RegExp(`^${value.groupId}:event:${local}$`).test(value.eventId)
    )
      return null;
    const eventLocal = value.eventId.split(":")[2];
    if (
      typeof value.performanceId !== "string" ||
      !new RegExp(`^${value.groupId}:performance:${eventLocal}:${local}$`).test(
        value.performanceId,
      )
    )
      return null;
    if (
      !Array.isArray(value.songIds) ||
      value.songIds.length < 1 ||
      value.songIds.length > 6 ||
      new Set(value.songIds).size !== value.songIds.length ||
      !value.songIds.every(
        (id: unknown) =>
          typeof id === "string" &&
          new RegExp(`^${value.groupId}:song:${local}$`).test(id),
      )
    )
      return null;
    return value as LiveAtlasPayload;
  } catch {
    return null;
  }
}

export function encodeLiveAtlasFragment(
  payload: LiveAtlasPayload,
): string | null {
  // Construct an allowlisted object; extra caller properties cannot cross origins.
  const fragment =
    LIVE_ATLAS_FRAGMENT_PREFIX +
    encodeURIComponent(
      JSON.stringify({
        version: payload.version,
        groupId: payload.groupId,
        eventId: payload.eventId,
        performanceId: payload.performanceId,
        songIds: payload.songIds,
        sourceRevision: payload.sourceRevision,
      }),
    );
  return parseLiveAtlasFragment(fragment) ? fragment : null;
}

export function liveAtlasTargetOrigin(
  configured: string | undefined,
): string | null {
  if (configured === undefined) return ATLAS_SITE_URL;
  try {
    const url = new URL(configured);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.pathname !== "/"
    )
      return null;
    if (
      url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1"].includes(url.hostname)
      )
    )
      return null;
    return url.origin;
  } catch {
    return null;
  }
}
