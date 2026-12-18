import type { HeaderRule } from "./private-headers.mjs";

export const GLOBAL_SECURITY_HEADERS: readonly { readonly key: string; readonly value: string }[];
export const ADMIN_HEADERS: readonly { readonly key: string; readonly value: string }[];
export function securityHeaders(): HeaderRule[];
