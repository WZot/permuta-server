# Permuta server

Serves the game and runs it. The server shuffles, checks every move and sends each player only their own tiles.

## Run it

```sh
cp .env.example .env      # set PUBLIC_ORIGIN to your address
docker compose up -d --build
```

It listens on 127.0.0.1:8080. Put your reverse proxy in front for HTTPS. With Caddy:

```
permuta.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

With nginx, pass WebSockets through as well:

```
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $remote_addr;
    proxy_read_timeout 90s;
}
```

Without Docker (Node 22.13 or newer): `npm ci && npm start`, then open http://localhost:8080.

## Azure Container Apps

1. Push this folder to a GitHub repository. The workflow tests it and builds `ghcr.io/<you>/<repo>:latest`. Make that package public.
2. In Azure Cloud Shell (Bash), clone the repository and run `./azure/deploy.sh ghcr.io/<you>/<repo>:latest`.

Run the same command again to update. For your own domain, add the DNS records the script prints and run it with `DOMAIN=permuta.example.com` in front. Delete everything with `az group delete -n permuta`.

It runs at most one copy and stops when nobody is connected. Games are saved as files on an Azure Files share.

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PUBLIC_ORIGIN` | none | The address players open. Other sites can't connect. Also fills in the link preview. |
| `TRUST_PROXY` | off | Set to `1` only behind a proxy that sets `X-Forwarded-For`. Limits are counted per address. |
| `PORT`, `HOST` | 8080, 0.0.0.0 | Where it listens. |
| `GAMES_DIR` | none | Set it to save one file per game in this folder instead of using SQLite. For network shares such as Azure Files. |
| `DB_FILE` | `data/permuta.db` | The SQLite file. |
| `KEEP_DAYS` | 30 | Games nobody has touched for this long are deleted. Unstarted tables go after a day. |
| `MAX_GAMES` | 5000 | No new tables above this. |

## Good to know

- **Run one copy.** Tables live in one process's memory. Storage holds the moves, so a restart puts everyone back where they were.
- **Seats:** a player's seat is tied to a random key in their browser. Storage only holds a hash of it. On another device they can watch, not play.
- **Somebody leaves:** after 45 seconds of waiting, the others can let the computer play for them. They get the seat back when they return.
- **What is stored:** the names players type, the moves and the shuffle secret. No accounts, no cookies and no IP addresses in the database or the log.
- **Backup:** `docker compose exec permuta node -e "new (require('node:sqlite').DatabaseSync)('/data/permuta.db').exec(\"VACUUM INTO '/data/backup.db'\")"`, then copy the file out. Delete `backup.db` before the next run.
- **Health check:** `GET /healthz` answers `ok`.

## Code

- `server.js`: pages, WebSocket, limits
- `table.js`: seats, moves and what each player may see
- `store.js`: SQLite
- `files-store.js`: one file per game, used when `GAMES_DIR` is set
- `public/engine.js`: the rules, also used by the page for games against the computer
- `public/net.js`: the page's side of the connection
- `npm test`: plays full games and tries to cheat

The fonts Archivo and Oi are included under the SIL Open Font License (`public/fonts`).
