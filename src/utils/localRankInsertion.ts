import type { StoredPicks } from "../schema/music";

export type LocalInsertionDecision = "candidate" | "existing" | "tie";
export function deriveLocalInsertion(
  orderedIds: readonly string[],
  candidateId: string,
  decisions: readonly LocalInsertionDecision[],
) {
  if (
    orderedIds.length !== 10 ||
    new Set(orderedIds).size !== 10 ||
    !candidateId ||
    orderedIds.includes(candidateId) ||
    decisions.length > 10
  )
    return null;
  let comparisonIndex = 9;
  let position: number | null = null;
  for (const decision of decisions) {
    if (
      position !== null ||
      !["candidate", "existing", "tie"].includes(decision)
    )
      return null;
    if (decision === "candidate") {
      if (comparisonIndex === 0) position = 0;
      else comparisonIndex--;
    } else position = comparisonIndex + 1;
  }
  const next =
    position === null
      ? null
      : [
          ...orderedIds.slice(0, position),
          candidateId,
          ...orderedIds.slice(position),
        ].slice(0, 10);
  return {
    comparisonIndex,
    position,
    next,
    changed: position !== null && position < 10,
  };
}
export function insertionPicks(
  slotIds: readonly string[],
  orderedIds: readonly string[],
): StoredPicks {
  if (
    slotIds.length !== 10 ||
    orderedIds.length !== 10 ||
    new Set(slotIds).size !== 10 ||
    new Set(orderedIds).size !== 10
  )
    throw new Error("Invalid Top 10 insertion");
  return Object.fromEntries(
    slotIds.map((slot, index) => [slot, orderedIds[index]]),
  );
}
