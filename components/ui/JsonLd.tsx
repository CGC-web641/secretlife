import { serializeJsonLd } from "@/lib/json-ld";

/** Any JSON-LD object or graph (the seo module returns schema-dts types). */
type Props = { data: object };

/**
 * Structured data for search engines. The only component allowed to use
 * dangerouslySetInnerHTML (eslint `react/no-danger` is off for this file alone): the content
 * always goes through serializeJsonLd, so data cannot close the script element.
 */
export function JsonLd({ data }: Props) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />;
}
