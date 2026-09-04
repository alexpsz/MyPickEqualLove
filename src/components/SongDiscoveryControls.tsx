"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { OshimenLensControl, useLocalOshimen } from "./OshimenLens";
import AppleMotion from "./AppleMotion";
import { useLocale } from "../i18n/LocaleProvider";
import type { Member, Song } from "../schema/music";
import {
  DEFAULT_DISCOVERY,
  discoverSongs,
  discoveryHref,
  readDiscovery,
  songCreators,
  type DiscoveryState,
} from "../utils/songDiscovery";
import { RELEASE_TYPE_MESSAGE_KEYS } from "../utils/songMetadata";
import type { MessageKey } from "../i18n/messages";
import {
  SONG_CATALOG_PATH,
  RELEASE_CATALOG_PATH,
  CREATOR_CATALOG_PATH,
  getReleasePagePath,
  getCreatorPagePath,
} from "../utils/songRoutes";

function subscribe(callback: () => void) {
  window.addEventListener("popstate", callback);
  return () => window.removeEventListener("popstate", callback);
}
const getSnapshot = () => {
  const params = new URLSearchParams(window.location.search);
  for (const [prefix, key, view] of [
    [RELEASE_CATALOG_PATH, "release", "releases"],
    [CREATOR_CATALOG_PATH, "creator", "creators"],
  ]) {
    if (window.location.pathname.startsWith(prefix)) {
      const id = decodeURIComponent(
        window.location.pathname.slice(prefix.length).replace(/\/$/, ""),
      );
      if (id) params.set(key, id);
      else if (!params.has("view")) params.set("view", view);
    }
  }
  return params.toString();
};

export default function SongDiscoveryControls({
  songs,
  members,
  children,
  initialState = {},
}: {
  songs: readonly Song[];
  members: Record<string, Member>;
  children: (songs: Song[], memberId: string) => ReactNode;
  initialState?: Partial<DiscoveryState>;
}) {
  const { t } = useLocale();
  const search = useSyncExternalStore(
    subscribe,
    getSnapshot,
    () => discoveryHref(initialState).split("?")[1] ?? "",
  );
  const state = readDiscovery(search);
  const localMember = useLocalOshimen();
  const memberId = state.member === "none" ? "" : state.member || localMember;
  const results = discoverSongs(songs, members, { ...state, member: memberId });
  const update = (patch: Partial<DiscoveryState>) => {
    const href = discoveryHref({ ...state, ...patch });
    if (window.location.pathname !== SONG_CATALOG_PATH) {
      window.location.assign(href);
      return;
    }
    if (href !== window.location.pathname + window.location.search) {
      window.history.pushState(null, "", href);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  };
  const years = Array.from(
    new Set(
      songs.flatMap((song) =>
        song.releaseDate ? [song.releaseDate.slice(0, 4)] : [],
      ),
    ),
  )
    .sort()
    .reverse();
  const types = Array.from(
    new Set(
      songs.flatMap((song) => (song.releaseType ? [song.releaseType] : [])),
    ),
  );
  const releases = Array.from(
    new Map(
      songs.flatMap((song) =>
        song.releaseId && song.releaseTitle
          ? [[song.releaseId, song] as const]
          : [],
      ),
    ).values(),
  ).sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""));
  const creators = Array.from(
    new Map(
      songs.flatMap((song) =>
        songCreators(song).map((creator) => [creator.id, creator] as const),
      ),
    ).values(),
  ).sort((a, b) => a.romaji.localeCompare(b.romaji));
  const chip = (label: string, active: boolean, action: () => void) => (
    <button
      type="button"
      aria-pressed={active}
      onClick={action}
      className={`official-button min-h-11 max-w-full whitespace-normal [overflow-wrap:anywhere] ${active ? "official-button-primary" : "official-button-quiet"}`}
    >
      {label}
    </button>
  );
  const sortKeys: Record<string, MessageKey> = {
    relevance: "discovery.relevance",
    newest: "discovery.newest",
    oldest: "discovery.oldest",
    title: "discovery.title",
  };
  return (
    <AppleMotion>
      <section
        className="official-panel mt-6 min-w-0 space-y-4 p-4"
        aria-label={t("discovery.filters")}
      >
        <OshimenLensControl
          members={Object.values(members)}
          memberId={memberId}
          mode={state.lens}
          onChange={(member, lens, explicitMember) =>
            update({
              member: explicitMember ? member || "none" : state.member,
              lens,
            })
          }
        />
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const data = new FormData(event.currentTarget);
            update({ q: String(data.get("q") ?? "").trim() });
          }}
        >
          <label className="min-w-0 flex-1">
            <span className="sr-only">{t("search.placeholder")}</span>
            <input
              key={state.q}
              name="q"
              defaultValue={state.q}
              placeholder={t("search.placeholder")}
              className="min-h-11 w-full rounded-xl border border-[var(--line)] bg-[var(--paper)] px-3"
            />
          </label>
          <button
            className="official-button official-button-primary"
            type="submit"
          >
            {t("discovery.search")}
          </button>
        </form>
        <div className="flex flex-wrap gap-2">
          {(["songs", "releases", "creators"] as const).map((view) => (
            <span key={view}>
              {chip(t(`discovery.${view}`), state.view === view, () =>
                update({ view }),
              )}
            </span>
          ))}
        </div>
        <details>
          <summary className="min-h-11 cursor-pointer py-3 font-medium">
            {t("discovery.filters")}
          </summary>
          <fieldset className="mt-2 flex flex-wrap gap-2">
            <legend className="mb-2 text-sm">{t("discovery.year")}</legend>
            {chip(t("discovery.all"), !state.year, () => update({ year: "" }))}
            {years.map((year) => (
              <span key={year}>
                {chip(year, state.year === year, () => update({ year }))}
              </span>
            ))}
          </fieldset>
          <fieldset className="mt-4 flex flex-wrap gap-2">
            <legend className="mb-2 text-sm">
              {t("songDetail.releaseType")}
            </legend>
            {chip(t("discovery.all"), !state.type, () => update({ type: "" }))}
            {types.map((type) => (
              <span key={type}>
                {chip(
                  t(RELEASE_TYPE_MESSAGE_KEYS[type]),
                  state.type === type,
                  () => update({ type }),
                )}
              </span>
            ))}
          </fieldset>
        </details>
        {state.view === "songs" && (
          <fieldset className="flex flex-wrap gap-2">
            <legend className="mb-2 text-sm">{t("discovery.sort")}</legend>
            {Object.entries(sortKeys).map(([sort, key]) => (
              <span key={sort}>
                {chip(t(key), state.sort === sort, () => update({ sort }))}
              </span>
            ))}
          </fieldset>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <p role="status" className="text-sm text-[var(--muted)]">
            {t("discovery.results", { count: results.length })}
          </p>
          <button
            type="button"
            className="official-button official-button-quiet"
            onClick={() => update(DEFAULT_DISCOVERY)}
          >
            {t("discovery.reset")}
          </button>
          <a
            className="official-button official-button-quiet"
            href={discoveryHref(state)}
          >
            {t("discovery.permalink")}
          </a>
        </div>
        {(state.year ||
          state.type ||
          state.release ||
          state.creator ||
          state.q) && (
          <p className="text-sm [overflow-wrap:anywhere]">
            {[
              state.q,
              state.year,
              state.type
                ? t(
                    RELEASE_TYPE_MESSAGE_KEYS[
                      state.type as keyof typeof RELEASE_TYPE_MESSAGE_KEYS
                    ] ?? "discovery.filters",
                  )
                : "",
              state.release
                ? (releases.find((song) => song.releaseId === state.release)
                    ?.releaseTitle?.ja ?? state.release)
                : "",
              state.creator
                ? (creators.find((creator) => creator.id === state.creator)
                    ?.ja ?? state.creator)
                : "",
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        )}
      </section>
      {state.view === "releases" && (
        <section
          className="mt-6 grid gap-3 sm:grid-cols-2"
          aria-label={t("discovery.releases")}
        >
          {releases
            .filter((release) =>
              results.some((song) => song.releaseId === release.releaseId),
            )
            .map((release) => (
              <a
                key={release.releaseId}
                href={getReleasePagePath(release.releaseId!)}
                className="official-panel block min-w-0 p-4 [overflow-wrap:anywhere]"
              >
                <time className="text-sm text-[var(--muted)]">
                  {release.releaseDate}
                </time>
                <h2 lang="ja" className="mt-1 font-semibold">
                  {release.releaseTitle?.ja}
                </h2>
                <p className="text-sm">
                  {t("discovery.results", {
                    count: results.filter(
                      (song) => song.releaseId === release.releaseId,
                    ).length,
                  })}
                </p>
              </a>
            ))}
        </section>
      )}
      {state.view === "creators" && (
        <section
          className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3"
          aria-label={t("discovery.creators")}
        >
          {creators
            .filter((creator) =>
              results.some((song) =>
                songCreators(song).some((item) => item.id === creator.id),
              ),
            )
            .map((creator) => (
              <a
                key={creator.id}
                href={getCreatorPagePath(creator.id)}
                className="official-panel block min-w-0 p-4 [overflow-wrap:anywhere]"
              >
                <h2 lang="ja" className="font-semibold">
                  {creator.ja}
                </h2>
                <p className="text-sm text-[var(--muted)]">{creator.romaji}</p>
                <p className="text-sm">
                  {t("discovery.results", {
                    count: results.filter((song) =>
                      songCreators(song).some((item) => item.id === creator.id),
                    ).length,
                  })}
                </p>
              </a>
            ))}
        </section>
      )}
      {results.length === 0 && (
        <p className="py-8 text-center">{t("discovery.empty")}</p>
      )}
      {state.view === "songs" &&
        children(results, state.lens === "off" ? "" : memberId)}
    </AppleMotion>
  );
}
