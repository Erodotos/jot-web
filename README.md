# jot-web

Part of jot. Product description, specs, API contract and decisions live in
[jot-planning](https://github.com/Erodotos/jot-planning).

## Develop

Requires Node 22 or newer.

```bash
cp .env.example .env   # then fill in development values
make install           # npm ci
make run               # dev server on http://localhost:5173
make test              # vitest run
make lint              # prettier --check, eslint, tsc --noEmit
make build             # production build into dist/
```

### Running against the API

`make run` starts the Vite dev server on port 5173. It proxies every request under `/api` to
`http://localhost:8000`, where jot-api is expected to be running, so the browser only ever talks
to one origin, in development as in production (ADR 0005). The app always calls relative `/api/...`
URLs; never hard-code the API host. Start jot-api first (see its README), then open
http://localhost:5173. Without jot-api running, `/api` requests fail with a proxy error while the
rest of the app still loads. The proxy is configured in `vite.config.ts`.

## Docker

`docker build .` builds the SPA (Node 22) and serves `dist/` with nginx. `nginx.conf` falls
back to `index.html` for client routes and proxies `/api/` to `http://api:8000` on the same
origin (ADR 0005), so the container must run on a network where the API is reachable as `api`.
Cookie, Host and Origin reach the API unchanged; there is no CORS.

`nginx.conf` also sets a strict CSP, `X-Content-Type-Options`, `Referrer-Policy` and
`X-Frame-Options` at server level, as a second layer behind the Markdown sanitiser. Any
`location` that adds its own `add_header` must repeat them. `scripts/check-headers.sh` builds
the image and checks them over HTTP on `/`, a deep route and a static asset (CI runs it).

## API types

`src/api/schema.d.ts` is generated from the contract in jot-planning at the commit pinned in
`CONTRACT_REF`. Every API call goes through `src/api/client.ts`, which is typed from it. Do not
edit `schema.d.ts` by hand.

### Regenerate: `npm run gen:api`

```bash
# with jot-planning checked out at CONTRACT_REF beside this repo (../jot-planning)
npm run gen:api
# or point at another checkout
JOT_PLANNING_DIR=/path/to/jot-planning npm run gen:api
```

It reads `docs/openapi.yaml` from the planning checkout and rewrites `src/api/schema.d.ts`.

### Bump `CONTRACT_REF`

1. In your jot-planning checkout, check out the new contract commit (a commit on `main` that
   contains the `docs/openapi.yaml` you want).
2. Put that full commit SHA in `CONTRACT_REF` (one line, nothing else).
3. Run `npm run gen:api`, fix any type errors the new contract causes (`make lint`), and run
   `make test`.
4. Commit `CONTRACT_REF` and `src/api/schema.d.ts` together.

CI checks out jot-planning at `CONTRACT_REF`, regenerates the file, and fails if the committed
copy differs. A mismatch means the ref and the generated file were not updated together.

## Contributing

Work happens through issues labeled `ready-for-agent`. See `CLAUDE.md` for the rules agents and
people follow, and the planning repo's `ONBOARDING.md` for the whole flow.
