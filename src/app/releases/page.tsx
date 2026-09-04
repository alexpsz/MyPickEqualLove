import type { Metadata } from "next";
import { SongCatalogIndex } from "../../components/SongCatalogPages";
import { SONGS, MEMBERS_BY_ID } from "../../data/songs";
import { RELEASE_CATALOG_PATH } from "../../utils/songRoutes";
export const dynamic = "force-static";
export const metadata: Metadata = {
  title: "releases",
  alternates: { canonical: RELEASE_CATALOG_PATH },
};
export default function Page() {
  return (
    <SongCatalogIndex
      songs={SONGS}
      members={MEMBERS_BY_ID}
      initialState={{ view: "releases" }}
    />
  );
}
