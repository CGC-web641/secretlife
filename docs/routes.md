# API routes and server actions

Every endpoint follows the API contract in `APP_SECURITY_GUIDELINES.md` (API-1…API-12). Add a row whenever you add a route or server action.

| Method | Path / action | Auth | Same-origin | Rate limit | Body limit | Cache | Notes |
|---|---|---|---|---|---|---|---|
| GET | `/api/health` | public | n/a (read) | 60/min per IP | none | `private, no-store` | `{ status, checks: { database }, time }`; 200 ok, 503 degraded. Built with `handleRoute`. |
