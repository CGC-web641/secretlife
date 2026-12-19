# R2 CORS for direct uploads

Browsers upload files **straight to R2** with the signed PUT URL from `POST /api/uploads/sign` (or `/api/admin/uploads/sign`). The file bytes never pass through the Worker. Because the PUT goes to another origin (`<account>.r2.cloudflarestorage.com`), the **private** bucket needs a CORS rule, or the browser blocks the request after its preflight.

Downloads need no CORS rule. Staff open the 10-minute signed download links as normal navigations, and catalogue images load as `<img>` from the public bucket.

## Private bucket (`R2_PRIVATE_BUCKET`)

The production bucket is `secret-life-private`. In the Cloudflare dashboard, go to R2 → the bucket → **Settings → CORS policy** and paste:

```json
[
  {
    "AllowedOrigins": ["https://secretlife.lk", "https://www.secretlife.lk"],
    "AllowedMethods": ["PUT"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["etag"],
    "MaxAgeSeconds": 3600
  }
]
```

`wrangler r2 bucket cors set` rejects this format: it expects Cloudflare's API format (a `rules` array). Use the dashboard.

- **Origins:** list only the sites that upload. Add the preview and staging origins (`https://<branch>.<project>.workers.dev`) only on the buckets those environments use. Never use `*`.
- **Methods:** `PUT` only. The browser never reads, lists or deletes objects.
- **Headers:** the signed URL covers `content-type`, so the browser must send exactly the type it declared to `/sign`. The uploader sends the headers from the sign response unchanged.
- **Local development:** add `http://localhost:3000` only on the **development** bucket.

## Public bucket (`R2_PUBLIC_BUCKET`)

No browser writes to it. Only the Worker copies verified catalogue images there (ADR 0012). It's served from the custom domain in `PUBLIC_ASSETS_URL`, so it needs no CORS rule for `<img>` tags.

## Checking it

1. Upload a photo on the product page with the browser dev tools open.
2. The `OPTIONS` preflight to the bucket returns 204 with `Access-Control-Allow-Origin: <your origin>`.
3. The `PUT` returns 200.
4. `POST /api/uploads/complete` returns `{ data: { uploadId, … } }`.

A CORS error in the console ("No 'Access-Control-Allow-Origin' header") means the bucket has no CORS rule, the origin or header list doesn't match, or the bucket name is wrong. The page itself only says "The upload didn't work. Please check your connection and try again." A 403 from R2 on the PUT means the signature doesn't match: the URL expired (5 minutes) or the `Content-Type` differs from the declared one.

The UI test `tests/ui/photo-dropzone.ui.test.tsx` mocks this same rule (preflight, then PUT) with MSW.
