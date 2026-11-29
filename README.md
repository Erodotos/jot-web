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
