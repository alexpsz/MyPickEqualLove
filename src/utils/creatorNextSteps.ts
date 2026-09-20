import type { Song } from "../schema/music";
import {
  getConfirmedSongCreditCreators,
  type SongCreditRole,
} from "./songCredits";

export interface CreatorNextStep {
  song: Song;
  creatorId: string;
  creatorName: string;
  role: SongCreditRole;
  frequency: number;
}
export function creatorNextSteps(
  song: Song,
  songs: readonly Song[],
): CreatorNextStep[] {
  const candidates: CreatorNextStep[] = [];
  for (const role of ["arranger", "composer", "lyricist"] as const) {
    for (const creator of getConfirmedSongCreditCreators(song, role) ?? []) {
      const related = songs.filter((candidate) =>
        getConfirmedSongCreditCreators(candidate, role)?.some(
          (person) => person.id === creator.id,
        ),
      );
      // A near-universal role is a weak discovery reason. Absence is honest.
      if (related.length < 2 || related.length > songs.length * 0.4) continue;
      for (const candidate of related) {
        if (candidate.id !== song.id)
          candidates.push({
            song: candidate,
            creatorId: creator.id,
            creatorName: creator.ja,
            role,
            frequency: related.length,
          });
      }
    }
  }
  candidates.sort(
    (a, b) => a.frequency - b.frequency || a.song.id.localeCompare(b.song.id),
  );
  const seen = new Set<string>();
  return candidates
    .filter((candidate) => {
      if (seen.has(candidate.song.id)) return false;
      seen.add(candidate.song.id);
      return true;
    })
    .slice(0, 3);
}

export function creatorGuideExamples(songs: readonly Song[]) {
  const groups = new Map<
    string,
    { title: string; role: "composer" | "arranger"; songs: string[] }
  >();
  for (const song of [...songs].sort(
    (a, b) =>
      (a.releaseDate ?? "").localeCompare(b.releaseDate ?? "") ||
      a.id.localeCompare(b.id),
  )) {
    for (const role of ["arranger", "composer"] as const)
      for (const creator of getConfirmedSongCreditCreators(song, role) ?? []) {
        const key = `${role}:${creator.id}`;
        const group = groups.get(key) ?? {
          title: creator.ja,
          role,
          songs: [],
        };
        group.songs.push(song.id);
        groups.set(key, group);
      }
  }
  const selected: {
    title: string;
    role: "composer" | "arranger";
    songs: string[];
  }[] = [];
  for (const group of groups.values()) {
    if (
      group.songs.length >= 3 &&
      group.songs.length < songs.length * 0.4 &&
      !selected.some(
        (item) =>
          item.songs.slice(0, 5).join() === group.songs.slice(0, 5).join(),
      )
    )
      selected.push(group);
    if (selected.length === 3) break;
  }
  return selected;
}
