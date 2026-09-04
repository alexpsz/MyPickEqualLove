import type { JourneyDocumentReadResult } from "../../contracts/journey-document.js";
import type { MemorySourceCandidate } from "../../share/memory-selection.js";

/** UI-only addresses; never passed into MemorySnapshot or its draw plan. */
export interface MemoryLibraryEntry {
  readonly candidateIndex: number;
  readonly journeyId: string;
  readonly entryId: string;
  readonly occurredAt: string;
  readonly year: string;
  readonly candidate: MemorySourceCandidate;
}

export function createMemoryLibraryEntries(
  read: JourneyDocumentReadResult,
  candidates: readonly MemorySourceCandidate[],
): readonly MemoryLibraryEntry[] {
  if (read.status !== "valid") return [];
  let candidateIndex = 0;
  return read.value.journeys
    .flatMap((journey) =>
      journey.experienceEntries.flatMap((entry) => {
        const index = candidateIndex++;
        const candidate = candidates[index];
        return candidate
          ? [
              {
                candidateIndex: index,
                journeyId: journey.id,
                entryId: entry.id,
                occurredAt: entry.occurredAt,
                year: String(new Date(entry.occurredAt).getUTCFullYear()),
                candidate,
              },
            ]
          : [];
      }),
    )
    .sort(
      (a, b) =>
        b.occurredAt.localeCompare(a.occurredAt) ||
        a.candidateIndex - b.candidateIndex,
    );
}

export function filterMemoryLibrary(
  entries: readonly MemoryLibraryEntry[],
  year: string,
  group: string,
  query: string,
) {
  const search = query.trim().toLocaleLowerCase();
  return entries.filter(
    ({ year: entryYear, candidate }) =>
      (year === "" || year === entryYear) &&
      (group === "" || group === (candidate.event.groupName ?? "local")) &&
      `${candidate.event.eventName} ${candidate.event.performanceName ?? ""}`
        .toLocaleLowerCase()
        .includes(search),
  );
}
