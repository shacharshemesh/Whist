# Whist

Online whist for 3 or 4 players, in English and Hebrew. A React client and a NestJS game server. The rules are in [rules.md](rules.md).

## Run

Needs Node 24 or newer and PostgreSQL, with an empty database for the game (`whist` by default).

```
npm install
cp .env.example .env   # then fill in DB_PASSWORD and anything else that differs
npm run dev
```

The server creates its tables when it starts, by running the database migrations.

This starts the client and the server together. Open http://localhost:3000, create a room and share its link. Empty seats are played by bots, so one person is enough to try it.

## Play with people on other devices

`npm run dev` only accepts connections from this computer. For others on the same network:

```
npm run build
npm start
```

The server then also serves the built client, so there is one address to share.

Open the game through this computer's network address (for example `http://192.168.1.20:3000`), not `localhost`, so the invite link works for them. Playing over the internet needs a host that runs a long-lived Node process; serverless hosting won't work.

## Commands

| Command | Purpose |
|---|---|
| `npm run dev:client` | Only the client, in development |
| `npm run dev:server` | Only the game server, in development |
| `npm test` | Rules, 2,000 simulated bot games, and server tests |
| `npm run typecheck` | Type check |
| `npm run lint` | Lint |
| `npm run db:show` | List the database migrations and which are applied |
| `npm run db:migrate` / `npm run db:revert` | Apply pending migrations / undo the last one |
| `npm run db:generate -- --name=AddSomething` | Write a migration for a change to the tables |

The server tests need PostgreSQL too. They create and use a separate database, `whist_test` (`DB_TEST_NAME`), so the database user needs permission to create databases.

The workspace uses [Nx](https://nx.dev): each command runs a target in every project (`client`, `server`, `shared`), and results are cached, so unchanged projects are skipped. Run one project with `npx nx <target> <project>`, for example `npx nx test server`.

## Settings

| Variable | Default |
|---|---|
| `PORT` | `3000`. In development the game server also uses the next port, `3001` |
| `HOST` | `0.0.0.0`. Production only; development always uses `localhost` |
| `DB_HOST`, `DB_PORT` | `localhost`, `5432` |
| `DB_USER`, `DB_PASSWORD` | `postgres`, none |
| `DB_NAME` | `whist` |
| `DB_TEST_NAME` | `whist_test`, used only by the tests |
| `GOOGLE_CLIENT_ID` | None, which hides Google sign-in |

They can be set in the environment or in `.env` in the project root.

## How it works

- `client`: the interface, built with Vite and React.
- `server`: rooms and sockets, built with NestJS. The server checks every move and sends each player only their own cards. Rooms are saved to PostgreSQL with TypeORM.
- `shared`: the rules as pure functions, the bots, and the messages the client and server exchange.

Players can create an account with an email and password or with Google, or play as a guest with a nickname, which the browser remembers. Signed in, a player keeps their seat from any tab or device, and has a points total over all their games: every finished game adds the player's final score, and leaving a game before it ends costs 10 points.

## Google sign-in

Optional. In [Google Cloud Console](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of type "Web application", add the game's address under "Authorized JavaScript origins" (for example `http://localhost:3000`), and put the client ID in `GOOGLE_CLIENT_ID` in `.env`. Restart the server; the sign-in page then shows a Google button.

Google accepts plain `http` only for `localhost`. Players who open the game by this computer's network address (`http://192.168.…`) don't get the Google button working and sign in with email instead, unless the game is served over `https` under a name added to the origins. Every room and game is saved to the database, so restarting the server doesn't end running games: players return to their seats when their pages reconnect.
