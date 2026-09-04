import type { Metadata } from "next";
import { GENERATED_PUBLIC_ATLAS_PROJECTION as projection } from "@/adapters/generated-public-projection-reader";
import {
  canonicalEventLinks,
  eventPresentationOptions,
} from "@/config/canonical-mypick-links";
import { mapPerformanceDetail } from "@/features/events/event-presentation";
import { LiveImportPage } from "@/components/live-import/LiveImportPage";
export const metadata: Metadata = {
  title: "Live picks | Atlas",
  robots: { index: false, follow: false, nocache: true },
  other: { "atlas-live-source-revision": projection.sourceRevision },
};
export default function ImportLiveRoute() {
  const mapped = new Set(
    canonicalEventLinks(projection).map((link) => link.entityId),
  );
  const options = eventPresentationOptions(projection);
  const performances = projection.groups.flatMap((group) =>
    group.events
      .filter((event) => mapped.has(event.id))
      .flatMap((event) =>
        event.performances.flatMap((performance) => {
          const detail = mapPerformanceDetail(
            projection,
            performance.id,
            options,
          );
          return detail ? [detail] : [];
        }),
      ),
  );
  return (
    <LiveImportPage
      source={{
        sourceRevision: projection.sourceRevision,
        performances,
      }}
    />
  );
}
