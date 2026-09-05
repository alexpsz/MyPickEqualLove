import type {
  AtlasLifecycle,
  ProjectionPerformance,
} from "../../contracts/public-atlas-projection.js";

export interface EventStatusSummary {
  readonly overall: AtlasLifecycle;
  readonly total: number;
  readonly kind: "no-performances" | "uniform" | "mixed";
  readonly counts: readonly {
    readonly status: AtlasLifecycle;
    readonly count: number;
  }[];
}

// A presentation overview, never a replacement for source lifecycle evidence.
export function summarizeEventStatus(
  overall: AtlasLifecycle,
  performances: readonly Pick<ProjectionPerformance, "lifecycle">[],
): EventStatusSummary {
  const states: readonly AtlasLifecycle[] = [
    "cancelled",
    "postponed",
    "scheduled",
    "completed",
    "unknown",
  ];
  const counts = states
    .map((status) => ({
      status,
      count: performances.filter((p) => p.lifecycle === status).length,
    }))
    .filter((item) => item.count > 0);
  return {
    overall,
    total: performances.length,
    kind:
      counts.length === 0
        ? "no-performances"
        : counts.length === 1
          ? "uniform"
          : "mixed",
    counts,
  };
}

export function sortEventPerformances<
  T extends Pick<ProjectionPerformance, "date" | "startAt">,
>(performances: readonly T[]): T[] {
  return [...performances].sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.startAt && b.startAt
        ? a.startAt.localeCompare(b.startAt)
        : a.startAt
          ? -1
          : b.startAt
            ? 1
            : 0),
  );
}
