"use client";
import { createContext, useContext, type ReactNode } from "react";
import { createHttpUploader, STORE_UPLOADS } from "../http-uploader";
import type { Uploader } from "../types";

const storeUploader = createHttpUploader(STORE_UPLOADS);
const UploaderContext = createContext<Uploader>(storeUploader);

/** Chooses how files are sent (storefront by default; the admin panel, local-only or a test fake). */
export function UploaderProvider({ uploader, children }: { uploader: Uploader; children: ReactNode }) {
  return <UploaderContext.Provider value={uploader}>{children}</UploaderContext.Provider>;
}

export const useUploader = (): Uploader => useContext(UploaderContext);
