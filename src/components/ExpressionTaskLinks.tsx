"use client";
import Link from "next/link";
import { ATLAS_SITE_URL } from "../projects/product-family-sites";
import { useLocale } from "../i18n/LocaleProvider";
import { expressionText } from "../i18n/expression";
import { GUIDE_PATH } from "../utils/guideDocument";

export default function ExpressionTaskLinks() {
  const { locale } = useLocale();
  return (
    <nav
      className="flex flex-wrap gap-2"
      aria-label={expressionText(locale, "discover")}
    >
      <Link className="official-button min-h-11" href="/">
        {expressionText(locale, "select")}
      </Link>
      <Link className="official-button min-h-11" href="/songs/">
        {expressionText(locale, "discover")}
      </Link>
      <Link className="official-button min-h-11" href={GUIDE_PATH}>
        {expressionText(locale, "guides")}
      </Link>
      <a
        className="official-button min-h-11"
        href={`${ATLAS_SITE_URL}/events/`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {expressionText(locale, "record")}
      </a>
      <a
        className="official-button min-h-11"
        href={`${ATLAS_SITE_URL}/journey/`}
        target="_blank"
        rel="noopener noreferrer"
      >
        {expressionText(locale, "revisit")}
      </a>
    </nav>
  );
}
