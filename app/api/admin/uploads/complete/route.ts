import { uploadRoute } from "@/server/http/upload-routes";

/** Admin: verifies an uploaded proof or catalogue image after the browser's PUT (prompt 06). */
export const POST = uploadRoute("staff", "complete");
