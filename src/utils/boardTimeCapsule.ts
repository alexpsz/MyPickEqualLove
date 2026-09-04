import {
  compareBoardPicks,
  type BoardComparisonSlot,
  type AvailableBoardComparison,
} from "./boardComparison";
import type { BoardSnapshot } from "./boardStorage";

export type BoardChangeKind = "entered" | "left" | "up" | "down" | "unchanged";
export interface BoardChange {
  songId: string;
  kind: BoardChangeKind;
  before: number | null;
  after: number | null;
}

export function deriveBoardChanges(
  comparison: AvailableBoardComparison,
): BoardChange[] {
  return [
    ...comparison.shared.map(
      (song): BoardChange => ({
        songId: song.songId,
        before: song.sharedRank,
        after: song.currentRank,
        kind:
          song.currentRank < song.sharedRank
            ? "up"
            : song.currentRank > song.sharedRank
              ? "down"
              : "unchanged",
      }),
    ),
    ...comparison.onlyCurrent.map(
      (song): BoardChange => ({
        songId: song.songId,
        before: null,
        after: song.rank,
        kind: "entered",
      }),
    ),
    ...comparison.onlyShared.map(
      (song): BoardChange => ({
        songId: song.songId,
        before: song.rank,
        after: null,
        kind: "left",
      }),
    ),
  ].sort(
    (a, b) =>
      (a.after ?? Infinity) - (b.after ?? Infinity) ||
      (a.before ?? 0) - (b.before ?? 0),
  );
}

export function compareBoardSnapshots(
  before: BoardSnapshot,
  after: BoardSnapshot,
  slots: readonly BoardComparisonSlot[],
  songIds: ReadonlySet<string>,
) {
  if (slots.length !== 10) return null;
  const slotIds = new Set(slots.map((slot) => slot.id));
  if (
    [before, after].some((board) =>
      Object.entries(board.picks).some(
        ([id, song]) => !slotIds.has(id) || !songIds.has(song),
      ),
    )
  )
    return null;
  const result = compareBoardPicks({
    slots,
    current: { scope: after, picks: after.picks },
    shared: { scope: before, picks: before.picks },
  });
  return result.availability === "available" ? result : null;
}
