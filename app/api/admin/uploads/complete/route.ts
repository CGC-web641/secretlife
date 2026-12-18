import { uploadRoute } from "@/server/http/upload-routes";

// @guard: staff session (staff cookie only); UploadCompletionService authorizes by purpose
// @schema: CompleteUploadInput
/** Admin: verifies an uploaded proof or catalogue image after the browser's PUT (prompt 06). */
export const POST = uploadRoute("staff", "complete");
