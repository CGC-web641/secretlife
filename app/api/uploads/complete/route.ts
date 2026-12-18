import { uploadRoute } from "@/server/http/upload-routes";

// @guard: customer session or the signed cart cookie; UploadCompletionService checks ownership
// @schema: CompleteUploadInput
/** Storefront: verifies an uploaded photo or slip after the browser's PUT (prompt 06). */
export const POST = uploadRoute("store", "complete");
