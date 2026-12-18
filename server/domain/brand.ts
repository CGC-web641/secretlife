import "server-only";
/** Nominal type: a `string` that is known to be an OrderId can't be mixed up with other strings. */
export type Brand<T, B extends string> = T & { readonly __brand: B };
