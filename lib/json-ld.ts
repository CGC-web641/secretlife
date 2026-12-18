// Safe JSON-LD serialisation for <script type="application/ld+json">. Client-safe, no server imports.

const UNSAFE = /[<>&\u2028\u2029]/g;

function toUnicodeEscape(char: string): string {
  return `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`;
}

/**
 * JSON.stringify, with every character that could end the script element or open an HTML
 * comment (`<`, `>`, `&`) and the JavaScript line separators (U+2028, U+2029) written as
 * \uXXXX escapes. The result parses back to the same data. Render it only through the
 * `JsonLd` component (components/ui/JsonLd.tsx).
 */
export function serializeJsonLd(data: unknown): string {
  const json: string | undefined = JSON.stringify(data);
  if (json === undefined) throw new TypeError("JSON-LD data must be serialisable to JSON");
  return json.replace(UNSAFE, toUnicodeEscape);
}
