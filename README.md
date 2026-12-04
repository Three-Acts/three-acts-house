# Three Acts House

Private studio marketing workspace. Browser publishing only: this server does not call LinkedIn, Instagram or X or post automatically.

## Local
Requires Node 24+. Install with `npm ci`. Build the shared React UI with `npm run build`. Set distinct long random values for `DESK_OWNER_KEY` and `DESK_AGENT_KEY` via your secret manager or local environment file, then run `npm start` and open http://127.0.0.1:3000. The owner key can approve; the agent key cannot. No real keys or data belong in Git.

Launch workflows: Campaign → draft with account, caption, media and SAST time → review → owner approval → claim when due → browser publishing → verify permalink → record it. If publication is uncertain, record a blocker and check the platform before retrying. Editing an approved draft clears approval. Browser sessions, media handoffs and live-platform confirmation remain operator work.

The authenticated Streamable HTTP MCP endpoint is `/mcp`. Local testing uses the agent bearer key with a compatible MCP client. It can manage drafts, read the queue and log outcomes but cannot grant approval. Remote OAuth and client registration are not wired, so Dot connection is not claimed. There is no recurring process publishing posts.

## Deployment
The local development mode uses SQLite and private disk files. Hosted mode requires Supabase Postgres, Auth and private Storage; it cannot silently fall back to ephemeral disk. Add remote MCP OAuth and configure HTTPS, backups, throttling and credential rotation before production use. No campaign data was imported from Notion. Kickoff is seeded with its approved principle only.

## Monorepo
- `apps/web`: Vite entry point for the React workspace.
- `apps/desktop`: thin Electron shell loading the same built web renderer; no platform credentials or publishing logic in the shell. With the local API running, launch with `npm run start -w @three-acts/desktop`. Set `DESK_URL` to an approved HTTPS deployment later. Native packaging and desktop smoke tests are still pending.
- `packages/workspace`: shared React interface with Tailwind and Base UI (queue, calendar, review, campaigns, media and history).
- `packages/core`: shared platform labels and SAST date helpers.
- `apps/api`: Express, local persistent storage, and authenticated MCP actions.

The layout takes inspiration from Yoji’s compact navigation and split-view workspace. No Yoji code, screenshots, name, or design assets are bundled. Reference: https://github.com/firecrawl/yoji.

## Dedicated Supabase project
Do not point House at a client project. Follow the migration and bootstrap instructions in `apps/api/supabase/` for an isolated project. Disable self-registration in Supabase Auth, create one verified owner account and supply its user UUID. The UI signs in with owner email and password; the app independently checks the UUID. It does not include an account registration flow. Use a separate long MCP agent key and never export it through client config.

On Vercel, use a commercial-eligible plan, keep preview data isolated, and set project secrets in the environment manager (not Git, and never with a `VITE_` prefix). `app.mjs` deliberately refuses to use local persistence on a hosted run. Vercel setup, deployment, and project-specific Auth/Storage checks are pending. Keep real assets and operating data out of this public source repository.

UI composition follows Fernando Rojo's [Composition Is All You Need](https://www.youtube.com/watch?v=4KvbVq3Eg5w) and [Vercel's composable interface guidance](https://github.com/vercel/components.build/blob/main/skills/building-components/references/composition.mdx): reusable headless primitives and small composed page components instead of a single configuration-heavy widget.
