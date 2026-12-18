import { uploadRoute } from "@/server/http/upload-routes";

// @guard: customer session or the signed cart cookie; UploadRequestService checks ownership
// @schema: RequestUploadInput
/** Storefront: a signed PUT URL for a customer photo or bank slip (prompt 06). */
export const POST = uploadRoute("store", "sign");
