"use client";

import { useSyncExternalStore } from "react";
import { PROJECT_ID, STORAGE_KEYS } from "../config/project";
import { MEMBERS } from "../data/songs";
import { useLocale } from "../i18n/LocaleProvider";
import type { Member, Song } from "../schema/music";
import { parseOshimenPreference } from "../utils/oshimenPreference";
import { oshimenRelations } from "../utils/oshimenLens";
import AnchoredOptionMenu from "./AnchoredOptionMenu";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}
function snapshot() {
  try {
    return (
      parseOshimenPreference(
        localStorage.getItem(STORAGE_KEYS.oshimen),
        PROJECT_ID,
        MEMBERS,
      ).memberId ?? ""
    );
  } catch {
    return "";
  }
}
export function useLocalOshimen() {
  return useSyncExternalStore(subscribe, snapshot, () => "");
}
export function OshimenLensControl({
  members,
  memberId,
  mode,
  onChange,
}: {
  members: readonly Member[];
  memberId: string;
  mode: string;
  onChange: (memberId: string, mode: string, explicitMember: boolean) => void;
}) {
  const { t } = useLocale();
  return (
    <fieldset className="min-w-0 space-y-2 rounded-xl border border-[var(--line)] bg-[var(--paper)] p-3">
      <legend className="px-1 text-sm font-medium">{t("lens.title")}</legend>
      <AnchoredOptionMenu
        label={t("lens.member")}
        value={memberId}
        disabled={false}
        selectionRole="listbox"
        fullWidth
        options={[
          { value: "", label: t("oshimen.none") },
          ...members
            .slice()
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((member) => ({
              value: member.id,
              label: member.name.ja,
              lang: "ja",
            })),
        ]}
        onValueChange={(value) => onChange(value, mode, true)}
      />
      <div className="flex flex-wrap gap-2">
        {(["off", "highlight", "only"] as const).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={mode === value}
            disabled={!memberId && value !== "off"}
            className={`official-button min-h-11 whitespace-normal ${mode === value ? "official-button-primary" : "official-button-quiet"}`}
            onClick={() => onChange(memberId, value, false)}
          >
            {t(`lens.${value}`)}
          </button>
        ))}
      </div>
      <p className="text-xs leading-relaxed text-[var(--muted)]">
        {t(memberId ? "lens.hint" : "lens.noMember")}
      </p>
    </fieldset>
  );
}
export function OshimenLensBadge({
  song,
  memberId,
}: {
  song: Song;
  memberId: string;
}) {
  const { t } = useLocale();
  const relations = oshimenRelations(song, memberId);
  return relations.length ? (
    <p
      data-oshimen-match={song.id}
      className="mt-2 whitespace-normal text-xs font-medium text-[var(--foreground)] [overflow-wrap:anywhere]"
    >
      {relations.map((relation) => t(`lens.${relation}`)).join(" · ")}
    </p>
  ) : null;
}
