import { uploadRoute } from "@/server/http/upload-routes";

/** Admin: a signed PUT URL for a proof or a catalogue image (prompt 06). */
export const POST = uploadRoute("staff", "sign");
