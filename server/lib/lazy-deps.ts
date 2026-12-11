import "server-only";

/**
 * `base` plus `extra` without reading `base`'s getters. The container's ports are lazy (the
 * database pool and the keys are only touched when used); an object spread would build them all.
 * Module factories use this to hand each service its dependencies.
 */
export function extendDeps<B extends object, E extends object>(base: B, extra: E): B & E {
  return Object.defineProperties({}, { ...Object.getOwnPropertyDescriptors(base), ...Object.getOwnPropertyDescriptors(extra) }) as B & E;
}
