/** A photo the customer picked. `url` is a local preview URL until uploads go to R2 (signed PUT). */
export type UploadedPhoto = { name: string; url: string; size?: number };
