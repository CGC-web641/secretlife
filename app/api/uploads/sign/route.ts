import { uploadRoute } from "@/server/http/upload-routes";

/** Storefront: a signed PUT URL for a customer photo or bank slip (prompt 06). */
export const POST = uploadRoute("store", "sign");
