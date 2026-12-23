# Whist

Online whist for 3 or 4 players, in English and Hebrew. A React client and a NestJS game server. The rules are in [rules.md](rules.md).

## Run

Needs Node 24 or newer.

```
npm install
npm run dev
```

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

The workspace uses [Nx](https://nx.dev): each command runs a target in every project (`client`, `server`, `shared`), and results are cached, so unchanged projects are skipped. Run one project with `npx nx <target> <project>`, for example `npx nx test server`.

## Settings

| Variable | Default |
|---|---|
| `PORT` | `3000`. In development the game server also uses the next port, `3001` |
| `HOST` | `0.0.0.0`. Production only; development always uses `localhost` |

## How it works

- `client`: the interface, built with Vite and React.
- `server`: rooms and sockets, built with NestJS. The server checks every move and sends each player only their own cards.
- `shared`: the rules as pure functions, the bots, and the messages the client and server exchange.

There are no accounts and no database. A nickname lasts until its browser tab closes, scores belong to one game in one room, and everything is kept in memory, so restarting the server ends running games.
