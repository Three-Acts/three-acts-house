# Dedicated Supabase project

Use a new project for Three Acts House. Do not reuse another customer's database, Auth users, or Storage buckets.

1. Apply the SQL in `migrations/` to the dedicated House project as its database administrator. The `house` schema is private and must not be added to Data API exposed schemas. The migration creates a passwordless, non-login `house_app` role until an administrator provisions its password.
2. Set a strong random password for the `house_app` role with PostgreSQL's secure password prompt, then enable login for exactly that role. Use its restricted connection string rather than the project's admin/database-owner connection string. A serverless deployment can use the shared transaction pooler on port 6543 with the username `house_app.<project-ref>`; copy the correct pooler host from the project's Connect panel. TLS certificate verification is mandatory. If the connection requires a Supabase CA, download it from the project dashboard and configure `DESK_DATABASE_CA_PEM`; do not turn verification off.
3. Create a **private** bucket named `house-media` through the Supabase Storage dashboard/API. Set a 50 MiB maximum or the plan's lower limit and allow only JPEG, PNG, WEBP, and MP4. Do not add browser read/write policies. The backend performs media operations through the server-only key after authorising the caller. Upload proxy requests are capped at 4 MiB on Vercel (including video); direct-to-storage uploads for larger files are not wired. Other Node deployments allow up to 50 MiB subject to the bucket's limit.
4. In Supabase Auth, enable email/password authentication and turn off public signups and anonymous users. Create or invite only the approved owner in the dashboard, and verify the account's email before a password sign-in. Copy that user's UUID into `DESK_OWNER_USER_ID`. No email-domain-based authorisation is granted. Restrict the Site URL and redirect allowlist to the House application origin and the specific local preview URL needed for testing. Do not use a wildcard.
5. Set the following variables in the **House** deployment's secret configuration; never paste passwords or server keys into Git or chat.

| Variable | Purpose |
| --- | --- |
| `HOUSE_DATABASE_URL` | TLS URL for the restricted database login. |
| `SUPABASE_URL` | HTTPS origin of the dedicated House project. |
| `SUPABASE_PUBLISHABLE_KEY` | New `sb_publishable_…` key; this and the project URL can appear in browser configuration. |
| `SUPABASE_SECRET_KEY` | New `sb_secret_…` server-only project key, used for Storage. |
| `DESK_OWNER_USER_ID` | Exact Supabase Auth user UUID authorised for reviewer/owner operations. |
| `DESK_AGENT_KEY` | Distinct high-entropy server-side bearer credential, minimum 32 characters; never put it in the UI environment. |
| `DESK_DATABASE_CA_PEM` | Optional PEM bundle for the database TLS certificate, when not covered by the runtime trust store. |

Hosted mode fails closed when Supabase settings are missing; it does not quietly create a local database. `DESK_OWNER_KEY` only applies to local development. Browser publishing is manual, and House records a receipt after the operator actually verifies the post is live; the backend validates only the shape of the link.
