import type { Metadata } from "next";
import { RecapPage } from "@/components/recap/RecapPage";
import { CANONICAL_GROUP_NAMES } from "@/config/canonical-mypick-links";

export const metadata: Metadata = {
  title: "Annual Recap | Atlas",
  description: "An annual recap of locally recorded Atlas experiences.",
  robots: { index: false, follow: false, nocache: true },
};
export default function RecapRoute() {
  return <RecapPage groupNames={CANONICAL_GROUP_NAMES} />;
}
