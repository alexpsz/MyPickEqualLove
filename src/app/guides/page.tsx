import type { Metadata } from "next";
import { GuideEditorPage } from "../../components/GuidePages";
export const dynamic = "force-static";
export const metadata: Metadata = {
  title: "Listening letters",
  alternates: { canonical: "/guides/" },
};
export default function GuidesPage() {
  return <GuideEditorPage />;
}
