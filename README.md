# jot-web

Part of jot. Product description, specs, API contract and decisions live in
[jot-planning](https://github.com/Erodotos/jot-planning).

## Develop

```bash
cp .env.example .env   # then fill in development values
make install
make run
make test
```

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
`CONTRACT_REF`. Every API call goes through `src/api/client.ts`, which is typed from it.

```bash
# with jot-planning checked out at CONTRACT_REF beside this repo
npm run gen:api
# or point at another checkout
JOT_PLANNING_DIR=/path/to/jot-planning npm run gen:api
```

CI regenerates the file against `CONTRACT_REF` and fails if the committed copy is stale. To
move to a new contract version, update `CONTRACT_REF`, regenerate, and commit both.

## Contributing

Work happens through issues labeled `ready-for-agent`. See `CLAUDE.md` for the rules agents and
people follow, and the planning repo's `ONBOARDING.md` for the whole flow.
