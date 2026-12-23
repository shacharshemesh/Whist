# Whist

Online multiplayer whist for 3 or 4 players, in English and Hebrew. Bots fill empty seats. Node 24+, TypeScript, PostgreSQL, an Nx monorepo on npm workspaces:

- `client` (`@whist/client`): browser app. Vite, React 19, React Router, Tailwind 4, socket.io-client
- `server` (`@whist/server`): game server. NestJS 12 with a Socket.IO gateway, Zod, TypeORM on PostgreSQL, run with tsx (no build step)
- `shared` (`@whist/shared`): game rules and the client/server protocol

`client` and `server` both import `shared`, and never each other. `rules.md` is the source of truth for game rules.

## Commands

Run from the root:

- `npm run dev`: client and server together, http://localhost:3000, this computer only. `dev:client` and `dev:server` run one of them
- `npm run build && npm start`: production, open to the local network (`PORT`, `HOST` to override)
- `npm test`, `npm run typecheck`, `npm run lint`: run all three after a change
- One test file: `npm run test:file -- shared/tests/engine.test.ts`
- One project: `npx nx test server` (or `typecheck`, `lint`; projects are `client`, `server`, `shared`)
- Add a dependency: `npm install <package> -w client` (or `server`, `shared`)
- Database: `npm run db:show`, `db:migrate`, `db:revert`, `db:generate -- --name=AddSomething`. Settings come from `.env` (copy `.env.example`)

The root scripts call Nx. Each project's targets are in its `project.json` (`dev`, `build`, `start`, `test`, `typecheck`, `lint`), and `nx.json` sets which are cached. Nx caches `build`, `test`, `typecheck` and `lint`, so an unchanged project is skipped; add `--skip-nx-cache` to force a run. `start` builds the client first. The targets start their tools through `scripts/run.mjs`, which fixes a Windows drive-letter problem that breaks Vitest. Don't call Vitest directly.

## Architecture

- Development runs two processes: Vite on `PORT` (3000) serves the client and proxies `/socket.io` to the game server on `PORT + 1` (3001).
- Production runs one: the server serves `client/dist` and Socket.IO on the same port, so there is no CORS setup.
- The client reloads by itself, but the server doesn't: restart `npm run dev` after changing `server` or `shared`. Don't add `--watch`; OneDrive touches files while syncing, which restarts the server and wipes every room.
- There is no HTTP API. Every room is saved to PostgreSQL (one `rooms` row: settings, host, seats, and the whole `GameState` as JSON), and the server loads them all when it starts, so games survive a restart. While running, rooms are also held in memory with what can't be saved: socket connections and timers. Writes happen in the background after each change, so moves never wait for the database.
- Only one server process may use a database: rooms aren't shared between processes.
- The schema changes only through migrations; `synchronize` stays off. The server runs pending migrations when it starts. After changing `room.entity.ts`, run `npm run db:generate -- --name=...` (needs the database up to date), check the file, and add its class to the `migrations` list in `server/src/database/options.ts`.
- Accounts: players can create an account with email and password, or play as a guest with a nickname. Signing in goes over the socket (`auth:*` events); the reply carries a session token that the browser keeps in localStorage and sends when connecting (`socket.handshake.auth.session`). The handshake middleware in `rooms.gateway.ts` turns it into `client.data.user`.
- Google sign-in: the client shows Google's button (`GoogleButton.tsx`, Google Identity Services) when `auth:session` returns a `googleClientId` (from `GOOGLE_CLIENT_ID`), and sends the credential with `auth:google`. The server checks it with `google-auth-library` (`users/google.ts`, replaced by a fake in tests). It signs in the account linked to that Google id, else links the account with the same email if Google verified it, else creates one. Google allows plain http only on `localhost`.
- A seat taken while signed in belongs to the account (`Human.userId`), so any tab or device signed in to it plays that seat, and a signed-out tab can't. A guest's seat belongs to its tab's token. A signed-in player always plays under the account's name.
- Points: each signed-in player has a total over all their games, shown in the header. When a game ends (`Room.settle`), everyone who saw it through adds their final score. Leaving mid-game costs 10 at once (`room:leave`); so does still being bot-played at the end, or the room closing unfinished. Each costs 10 once per game, and a quitter gets no score for that game. Guests have no total. Points are rows in `points`, keyed by game, player and reason, so a game never counts twice; the total is their sum. `RoomRecord.gameId` names the game.
- The server tests use a real database, `DB_TEST_NAME` (`whist_test`). They create it if missing and empty it before each test.

Where things are:

- `shared/src/game`: pure rules, no network or UI. `engine.ts` (state machine), `cards.ts`, `scoring.ts`, `bot.ts`, `view.ts`, `types.ts`
- `shared/src/protocol.ts`: Zod schemas, event types and error codes
- `server/src/common`: `client-error.ts` (`ClientError`, a refusal sent to the client as an `ErrorCode`), `ack.interceptor.ts` (turns return values and `ClientError`s into the `Result` the client gets), `zod.pipe.ts` (validates payloads), `socket.ts` (socket types, `On`, the options every gateway must share)
- `server/src/database`: `database.module.ts` (the one connection, global; closed last at shutdown), `options.ts` (connection settings, migration list), `data-source.ts` (for the TypeORM command line), `migrations/`
- `server/src/main.ts`: entry, static files in production. `app.module.ts` imports `rooms/rooms.module.ts`
- `server/src/rooms`: `rooms.gateway.ts` (socket events), `rooms.service.ts` (all open rooms; loads them at start, writes the last changes at shutdown), `room.ts` (one room: seats, host, timers, bot turns, reconnects, `toRecord`/`restore`; plain class, no Nest), `room.store.ts` (database writes, merged per room), `room.entity.ts` (the `rooms` table)
- `server/src/users`: `auth.gateway.ts` (`auth:*` events, attempt limits), `users.service.ts` (accounts, sessions), `user.entity.ts` (`users`, `sessions`), `password.ts` (scrypt hashing), `google.ts` (checks Google credentials), `points.service.ts` and `points.entity.ts` (the `points` table, totals)
- `client/src`: `main.tsx` (entry, routes), `pages`, `components`, `lib/client.ts` (socket, `request`, `watchRoom`, the session), `lib/auth.ts` (who is signed in, `signIn`, `signOut`), `lib/stored.ts` (storage hook), `i18n/messages.ts` (all UI text)

Move flow: component `send()` → `request()` → `RoomsGateway` (payload checked by `ZodPipe`) → `Room.act()` → `applyAction()` → `Room.changed()` → each player receives `room:state` with their own full `RoomView`. The client renders the latest view and doesn't decide what is legal.

Phases: `trumpBidding` → `contractBidding` → `trickPlay` → `handOver` (next hand) or `gameOver`.

## Rules to keep

- Never send `GameState` to a client; it contains every hand. Always go through `viewFor()`. Player tokens, session tokens and email addresses are secret too: a `RoomView` never carries them.
- `legalActions()` is the only definition of what is legal. The engine, UI and bots all use it, so don't repeat rule checks elsewhere.
- Engine functions never mutate their input, and take randomness as an `rng` argument.
- Every change to a `Room` must end in `changed()`, which picks the host, resets timers, saves and broadcasts. A new field that must survive a restart goes in `RoomRecord`, `toRecord()` and `restore()`.
- The `rooms` table holds every hand and every player token. Never return it to a client.
- In Nest constructors always write `@Inject(Token)`, even for classes. tsx doesn't emit decorator type metadata, so injection by type alone gives `undefined`.
- Gateway handlers return plain data or throw `ClientError`; they never call the acknowledgement themselves.
- Every `@WebSocketGateway` takes `GATEWAY_OPTIONS`: they share one Socket.IO server, and which gateway's options win isn't defined.
- Passwords are stored only as scrypt hashes, and sessions only as SHA-256 hashes of their tokens. A wrong email and a wrong password get the same `badCredentials`, in about the same time.
- Bots choose from a `GameView`, never from the full state.
- `createStored` uses sessionStorage, so each browser tab is a separate player. Two guest tabs are enough to test multiplayer; two tabs signed in to one account are one player. `shared` (only the session) uses localStorage for every tab and tells the other tabs, which reconnect. With `remember` (only the nickname) it also writes localStorage, so a new tab starts with the last nickname; never use it for the token.

## Conventions

- New UI text goes in both `en` and `he` in `messages.ts` (the types enforce it). Each `ErrorCode` needs a message as well.
- Support RTL: use logical classes (`ms-`, `text-start`), and `dir="ltr"` for cards, the table, room codes and scores.
- The app must work over plain HTTP on a local network, where `crypto.randomUUID` and `navigator.clipboard` are missing.
- Cards are strings: suit letter plus rank 2-14, so `S14` is the ace of spades. Seats are 0-based and clockwise.
- Import shared code as `@whist/shared/game/engine` or `@whist/shared/protocol`. In the client, `@/` means `client/src`.
- The client should import only types from `protocol.ts`, so Zod stays out of the browser bundle.

## Adding a socket event

Add it to `Requests` (plus a schema if it has a payload) in `protocol.ts`, an `@On(...)` handler in `rooms.gateway.ts` (or `auth.gateway.ts` for accounts), a method on `Room` for room events, and a case in `server/tests/socket.test.ts`.
