/** Lower case without accents, so "cafe" finds "Café". */
const normalise = (text: string): string => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();

/** The products whose name contains every word typed, in any order. No words: all of them. */
export function searchByName<T extends { readonly name: string }>(products: readonly T[], query: string): T[] {
  const words = normalise(query).split(/\s+/).filter(Boolean);
  return products.filter((p) => {
    const name = normalise(p.name);
    return words.every((word) => name.includes(word));
  });
}
