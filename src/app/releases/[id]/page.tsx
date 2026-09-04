import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SongCatalogIndex } from "../../../components/SongCatalogPages";
import { SONGS, MEMBERS_BY_ID } from "../../../data/songs";
import { discoveryEntries } from "../../../utils/songDiscovery";
import { getReleasePagePath } from "../../../utils/songRoutes";
export const dynamic = "force-static";
export const dynamicParams = false;
const entries = discoveryEntries(SONGS).releases;
export function generateStaticParams() {
  return entries.map(({ id }) => ({ id }));
}
type Props = { params: Promise<{ id: string }> };
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const entry = entries.find((item) => item.id === id);
  if (!entry) notFound();
  return {
    title: entry.title,
    alternates: { canonical: getReleasePagePath(id) },
  };
}
export default async function Page({ params }: Props) {
  const { id } = await params;
  const entry = entries.find((item) => item.id === id);
  if (!entry) notFound();
  return (
    <SongCatalogIndex
      songs={SONGS}
      members={MEMBERS_BY_ID}
      initialState={{ release: id }}
      heading={entry.title}
    />
  );
}
