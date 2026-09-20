import { ExpectationsPage } from "../../components/expectations/ExpectationsPage";
import { CANONICAL_GROUP_NAMES } from "../../config/canonical-mypick-links";
export default function Page() {
  return <ExpectationsPage groupNames={CANONICAL_GROUP_NAMES} />;
}
