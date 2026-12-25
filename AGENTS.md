# AGENTS.md

This file is a quick guide for coding agents working in this repository.

## Client-Server Contract

In case of changes that require server side refactor use contracts.json to find the other side that require to be updated.
- if contracts.json dont exists request to be created before doing any work that require server side refactor.
- validate contracts.json to have the following format example:

```
{
    "backend_location": "<file/system/path>"
}
```

## Project Summary

- React 18 + TypeScript client for a multiplayer browser game
- Built with Create React App
- Uses `socket.io-client` for real-time gameplay updates
- Uses Chakra UI, Framer Motion, and React Router
- Runtime backend URL is loaded from `public/config.json`

## Setup

1. Install dependencies:

```bash
npm install
```

2. Create local runtime config:

```bash
cp public/config.example.json public/config.json
```

3. Start the app:

```bash
npm start
```

## Common Commands

```bash
npm start
npm run build
npm test
```

## Key Files

- `src/App.tsx`: Loads `/config.json`, builds the router, and mounts `AuthProvider`
- `src/endpoint.ts`: Central route definition via `createHashRouter`
- `src/context/authContext.tsx`: Authentication/session state
- `src/context/appContext.tsx`: Shared gameplay state
- `src/components/game/`: Live gameplay components, networking, movement, map, objects, and projectiles
- `src/components/ux/auth/`: Auth-related UI
- `src/components/designer/`: Designer/editor views
- `public/`: Static assets and runtime config template

## Repo-Specific Notes

- Treat `public/config.json` as local-only. It is intentionally gitignored.
- If runtime config shape changes, update `public/config.example.json` instead of committing `public/config.json`.
- Do not hand-edit `build/`. It is generated output.
- Keep new route wiring in `src/endpoint.ts` unless the routing structure is being intentionally redesigned.
- The app currently uses hash-based routing. Do not switch routing strategy casually.
- TypeScript path aliases are available:
  - `@components/*` -> `src/components/*`
  - `@context/*` -> `src/context/*`
- The codebase mixes newer typed code with some older patterns and inconsistent style. Match the surrounding file when making localized edits.

## Testing And Verification

- Run `npm run build` after meaningful code changes when possible.
- Run `npm test` for relevant UI logic changes, but note that the current suite is minimal and includes placeholder CRA-era coverage.
- Manual testing usually requires a working Socket.IO backend and a valid local `public/config.json`.

## Server messages and language

The server sends plain sentences; `src/i18n/serverMessages.ts` shows them in the
player's language using `src/i18n/serverMessageCatalog.ts`. After adding or
rewording a player-facing message in server-poke.io, add it to the catalog and
run `npm run check:server-messages`, which lists the ones that are missing.

## Agent Guidelines

- Prefer editing source files under `src/` and static assets/templates under `public/`.
- Avoid broad refactors unless the task calls for them. Several areas appear mid-transition.
- When a change depends on backend behavior, document the assumption clearly in the final handoff.

## Browser storage

- localStorage is hard-capped (~5-10MB/origin) and holds only small things
  (auth token, settings). Large caches — the playable-maps payload,
  designer sections — live in memory first and persist to IndexedDB via
  `src/storage/clientStorage.ts`; localStorage copies are best-effort and
  routinely fail under quota, so never make a reader localStorage-only.
- `bootstrapClientStorage()` (awaited in `App.tsx` before the first render)
  restores those caches from IndexedDB and requests persistent storage
  (`navigator.storage.persist()`); heavy designer sections hydrate lazily in
  `ensureDesignerSectionOverHttp`. Settings → Display shows the storage status
  and a re-request button; `StoragePersistencePrompt` asks once in-game.
