import { cartPhotosRoute } from "@/server/http/upload-routes";

// @guard: the signed cart cookie; CartPhotoService only changes that cart's own photos
// @schema: CartPhotosInput
/** Storefront: which photos are still in the visitor's cart, so removed ones get deleted (ADR 0027). */
export const POST = cartPhotosRoute();
