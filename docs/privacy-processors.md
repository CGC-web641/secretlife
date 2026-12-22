# Personal data processors

Required by the compliance rules (PDPA No. 9 of 2022, cross-border transfer). Keep this list current whenever a vendor is added; the privacy policy is written from it.

| Vendor | Role | Data | Region | Status |
|---|---|---|---|---|
| Cloudflare (Workers, R2, Images) | Processor | All request data; customer photos, slips and proofs (R2; resized in memory by Cloudflare Images, ADR 0025) | Global edge; R2 location TBC | Planned: `TODO(client)` confirm R2 bucket location hint |
| Neon | Processor | Orders, customer contact and delivery details | Singapore (`aws-ap-southeast-1`) | Planned |
| Resend | Processor | Customer and newsletter subscriber email addresses; order and marketing emails | United States | Planned |
| PayHere | Independent controller (payments) | Name, email, phone, amount; card data entered only on PayHere's page | Sri Lanka | Planned |
| Sentry | Processor | Error reports with personal data scrubbed | TBC | Optional, not yet configured |
