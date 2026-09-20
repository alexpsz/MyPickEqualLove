import type { Metadata } from "next";
import { GuideReaderPage } from "../../../components/GuidePages";
export const dynamic = "force-static";
export const metadata: Metadata = {
  title: "Read a listening letter",
  alternates: { canonical: "/guides/read/" },
  robots: { index: false, follow: false },
};
export default function ReadGuidePage() {
  return <GuideReaderPage />;
}
