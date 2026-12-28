import "server-only";

// One file per area. drizzle-kit and the Drizzle client read every table from here.
export * from "./system";
export * from "./auth";
export * from "./customers";
export * from "./media";
export * from "./catalog";
export * from "./orders";
export * from "./fulfilment";
export * from "./payments";
export * from "./proofs";
export * from "./consents";
export * from "./marketing";
export * from "./reviews";
