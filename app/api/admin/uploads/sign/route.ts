import { uploadRoute } from "@/server/http/upload-routes";

// @guard: staff session (staff cookie only); UploadRequestService authorizes by purpose
// @schema: RequestUploadInput
/** Admin: a signed PUT URL for a proof or a catalogue image (prompt 06). */
export const POST = uploadRoute("staff", "sign");
