// Types for `#open-next-worker` (package.json "imports"): the handler `opennextjs-cloudflare build`
// writes to .open-next/worker.js. It doesn't exist before a build, so type-checking uses this file.
declare const handler: {
  fetch(request: Request, env: Readonly<Record<string, unknown>>, ctx: unknown): Promise<Response>;
};
export default handler;
