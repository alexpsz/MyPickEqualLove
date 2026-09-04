import type { Metadata } from "next";
import { SongCatalogIndex } from "../../components/SongCatalogPages";
import { SONGS, MEMBERS_BY_ID } from "../../data/songs";
import { CREATOR_CATALOG_PATH } from "../../utils/songRoutes";
export const dynamic = "force-static";
export const metadata: Metadata = {
  title: "creators",
  alternates: { canonical: CREATOR_CATALOG_PATH },
};
export default function Page() {
  return (
    <SongCatalogIndex
      songs={SONGS}
      members={MEMBERS_BY_ID}
      initialState={{ view: "creators" }}
    />
  );
}
