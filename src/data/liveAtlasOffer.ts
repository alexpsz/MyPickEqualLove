import "server-only";
import projection from "../../apps/atlas/src/generated/public-atlas-projection.v1.json";
import links from "../../apps/atlas/src/generated/canonical-mypick-links.v1.json";
import type { PickExperience } from "../schema/pick-experience";
import type { LiveAtlasOffer } from "../schema/live-atlas";

/** Server-only reduction: no historical catalog is sent to the MyPick client. */
export function getLiveAtlasOffer(
  experience: PickExperience,
): LiveAtlasOffer | null {
  if (links.sourceRevision !== projection.sourceRevision) return null;
  const eventId = `${experience.projectId}:event:${experience.id}`;
  if (
    (links.events as Record<string, string>)[eventId] !==
    experience.canonicalPath
  )
    return null;
  const event = projection.groups
    .find((group) => group.siteId === experience.projectId)
    ?.events.find((event) => event.id === eventId);
  if (!event) return null;
  return {
    sourceRevision: projection.sourceRevision,
    groupId: experience.projectId,
    eventId,
    performances: event.performances.flatMap((performance) => {
      const localId = performance.id.split(":")[3];
      const source = experience.performances?.find(
        (item) => item.id === localId,
      );
      if (!source) return [];
      return [
        {
          id: performance.id,
          localId,
          label: source.label,
          songIds: [
            ...new Set(
              performance.setlist.map((song) => song.songRef.entityId),
            ),
          ],
        },
      ];
    }),
  };
}
