// wrangler.jsonc `alias` target for "server-only". Next.js resolves that package with the
// react-server condition (an empty module); wrangler's bundler doesn't, and the default entry
// throws on import. Everything the Worker bundles here runs on the server.
export {};
