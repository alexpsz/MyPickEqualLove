import type { Metadata } from "next";
import { GENERATED_PUBLIC_ATLAS_PROJECTION } from "@/adapters/generated-public-projection-reader";
import { StageArchiveClient } from "@/components/stage-archive/StageArchiveClient";
import { eventPresentationOptions } from "@/config/canonical-mypick-links";
import { deriveStageArchive } from "@/features/stage-archive/archive";

export const metadata: Metadata = {
  title: "Stage archive | Atlas",
  description:
    "Compare documented appearances of three songs in their real setlist positions.",
};

export default function StageArchivePage() {
  const projection = GENERATED_PUBLIC_ATLAS_PROJECTION;
  const archive = deriveStageArchive(
    projection,
    eventPresentationOptions(projection),
  );
  return <StageArchiveClient archive={archive} />;
}
