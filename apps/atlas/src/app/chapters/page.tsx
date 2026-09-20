import { ChaptersPage } from "../../components/setlist-chapters/ChaptersPage";
import { CANONICAL_GROUP_NAMES } from "../../config/canonical-mypick-links";
export default function Page() {
  return <ChaptersPage groupNames={CANONICAL_GROUP_NAMES} />;
}
