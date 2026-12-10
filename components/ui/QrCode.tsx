/**
 * Renders a QR matrix (true = dark module) as an SVG path. Server-renderable, no external
 * service and no raw HTML. `label` is the accessible name.
 */
export function QrCode({ modules, label, size = 224 }: { modules: readonly (readonly boolean[])[]; label: string; size?: number }) {
  const quiet = 4;
  const dimension = modules.length + quiet * 2;
  let path = "";
  modules.forEach((row, y) => row.forEach((dark, x) => { if (dark) path += `M${x + quiet} ${y + quiet}h1v1h-1z`; }));
  return (
    <svg role="img" aria-label={label} width={size} height={size} viewBox={`0 0 ${dimension} ${dimension}`} shapeRendering="crispEdges" className="bg-white">
      <rect width={dimension} height={dimension} fill="#fff" />
      <path d={path} fill="#111" />
    </svg>
  );
}
