// The part of jsdom's API the tests use (jsdom ships no types; @types/jsdom isn't installed).
// Used by feed.int.test.ts to parse the product feed as real XML in the Node test environment.
declare module "jsdom" {
  export class JSDOM {
    constructor(html?: string);
    readonly window: { readonly DOMParser: typeof DOMParser };
  }
}
