import { GENERATED_PUBLIC_ATLAS_PROJECTION } from "@/adapters/generated-public-projection-reader";
import { EventsIndexRoute } from "@/components/events/EventsRouteClient";
import { eventPresentationOptions } from "@/config/canonical-mypick-links";
import { mapEventList } from "@/features/events/event-presentation";

export default function EventsPage() {
  const projection = GENERATED_PUBLIC_ATLAS_PROJECTION;
  return (
    <EventsIndexRoute
      coverage={projection.catalogCoverage}
      events={mapEventList(projection, eventPresentationOptions(projection))}
    />
  );
}
