// Open Graph cards (prompt 14), rendered by next/og (Satori): inline styles and flexbox only.
// Catalogue data only (names, prices, product photos): never customer data.

export const OG_SIZE = { width: 1200, height: 630 } as const;
export const OG_CONTENT_TYPE = "image/png";

const INK = "#1E1B19";
const IVORY = "#F6F1EA";
const BURGUNDY = "#7A2B36";
const BRASS = "#C9AC82"; // lighter than the site's brass, for small text on ink

function Wordmark({ size, colour }: { size: number; colour: string }) {
  return (
    <div style={{ display: "flex", fontSize: size, color: colour, letterSpacing: size * 0.3 }}>
      <span style={{ fontWeight: 400 }}>SECRET</span>
      <span style={{ fontWeight: 700, marginLeft: size * 0.3 }}>LIFE</span>
    </div>
  );
}

/** The site-wide card: the wordmark and what the shop does. */
export function BrandOgCard() {
  return (
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: INK, fontFamily: "Montserrat" }}>
      <Wordmark size={84} colour="#FFFFFF" />
      <div style={{ display: "flex", marginTop: 28, fontSize: 34, color: "rgba(255,255,255,0.85)" }}>Personalised photo frames &amp; wall art</div>
      <div style={{ display: "flex", marginTop: 14, fontSize: 24, letterSpacing: 6, color: BRASS }}>ISLAND-WIDE DELIVERY · SRI LANKA</div>
    </div>
  );
}

/** A product: its photo (when available), name and "From" price. */
export function ProductOgCard({ name, fromPrice, photo }: { name: string; fromPrice: string | null; photo: string | null }) {
  return (
    <div style={{ ...OG_SIZE, display: "flex", background: IVORY, fontFamily: "Montserrat" }}>
      {photo && <div style={{ display: "flex", width: 630, height: 630, backgroundImage: `url(${photo})`, backgroundSize: "cover", backgroundPosition: "center" }} />}
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", flex: 1, padding: 64 }}>
        <Wordmark size={32} colour={INK} />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontSize: name.length > 40 ? 48 : 60, fontWeight: 700, color: INK, lineHeight: 1.1 }}>{name}</div>
          {fromPrice && <div style={{ display: "flex", marginTop: 24, fontSize: 40, color: BURGUNDY }}>From {fromPrice}</div>}
        </div>
        <div style={{ display: "flex", fontSize: 24, color: "#57534E" }}>Printed, framed &amp; delivered in Sri Lanka</div>
      </div>
    </div>
  );
}

/** A collection: its name, a line of description and how many pieces it has. */
export function CollectionOgCard({ name, description, count }: { name: string; description: string; count: number }) {
  return (
    <div style={{ ...OG_SIZE, display: "flex", flexDirection: "column", justifyContent: "space-between", padding: 72, background: INK, color: "#FFFFFF", fontFamily: "Montserrat" }}>
      <Wordmark size={32} colour="#FFFFFF" />
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div style={{ display: "flex", fontSize: 72, fontWeight: 700, lineHeight: 1.1 }}>{name}</div>
        <div style={{ display: "flex", marginTop: 24, fontSize: 32, color: "rgba(255,255,255,0.8)", maxWidth: 1000 }}>{description}</div>
      </div>
      <div style={{ display: "flex", fontSize: 26, letterSpacing: 4, color: BRASS }}>{`${count} ${count === 1 ? "PIECE" : "PIECES"}`}</div>
    </div>
  );
}
