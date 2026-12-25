<p align="center">
  <a href="https://permuta.bedre.nu/"><img src="public/share.png" alt="Permuta: red lips holding a domino between the teeth. En La Habana no se compra casa. Se permuta, o se gana bailando." width="100%"></a>
</p>

<h3 align="center">You can’t buy a house in Havana.<br>Swap for one, or dance for it.</h3>

<p align="center">
  <a href="https://permuta.bedre.nu/"><b>Play it now at permuta.bedre.nu</b></a><br>
  2 to 4 players, or alone against the computer. In Spanish and English. No account, no download.
</p>

---

Permuta is an online board game played with dominoes. You start with one room in a crowded *solar* and trade your way up, home by home, towards the villa on Quinta. When you can’t pay the rent, you can always ask the owner to dance.

![The board in the middle of a game: a chain of dominoes on blue tiles, homes around the edge and Havana at night behind](docs/board.png)

## ¿Bailas?

Land in somebody else’s home and you owe half of what it’s worth. Pay up, or hold their gaze and dance for it.

First a look that hints at your step. It can be true, or it can be a lie. Then you both choose in secret. Move as one and the rent is forgotten. Step on a foot and you pay double.

<table>
  <tr>
    <td width="33%"><img src="docs/phone-board.png" alt="The game on a phone, asking for a tile that matches"></td>
    <td width="33%"><img src="docs/phone-dance.png" alt="An invitation to dance: a hand on a bare back, and three steps to choose from"></td>
    <td width="33%"><img src="docs/phone-match.png" alt="Both players chose the same step: You moved as one"></td>
  </tr>
  <tr>
    <td align="center">Play a tile</td>
    <td align="center">Give them a look</td>
    <td align="center">Move as one</td>
  </tr>
</table>

## How it plays

- **Dominoes, not dice.** One half of your tile has to match the table. The other half is how many doors you walk.
- **Swap, don’t buy.** One home for one, one for two, or two for one. At the end only your best home counts.
- **Calor.** Dancing well makes you hard to resist. With 3 calor, an owner can’t turn down a fair swap.
- **Caridad.** The neighbour already lives in some of the best places. She collects rent, and she dances.
- **Lights out.** The double blank cuts the power. No rent, everybody dances, and calor counts double until somebody plays a nine.

![The power is out: the board is dark except for the glow in the middle](docs/lights-out.png)

## Play with friends

1. Open [permuta.bedre.nu](https://permuta.bedre.nu/) and start an online game.
2. Send the invite link, or the code, such as `MANGO-472`.
3. Shuffle and start.

No need to finish in one sitting. Your seat is saved, and the game can notify you when it’s your turn. On iPhone, add it to the Home Screen first.

---

# For the technically curious

The server shuffles, checks every move and sends each player only their own tiles, so there is nothing to peek at in the browser. It’s plain Node.js with two dependencies and no build step. All the artwork is drawn in code.

## Run your own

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
| `AWAY_MINUTES` | 60 | How long the table waits for a move before the others can let the computer play. |
| `KEEP_DAYS` | 30 | Games nobody has touched for this long are deleted. Unstarted tables go after a day. |
| `MAX_GAMES` | 5000 | No new tables above this. |

## Good to know

- **Run one copy.** Tables live in one process's memory. Storage holds the moves, so a restart puts everyone back where they were.
- **Seats:** a player's seat is tied to a random key in their browser. Storage only holds a hash of it. A six-digit number, valid once for 15 minutes, moves a seat from Safari to the iPhone Home Screen app.
- **Somebody leaves:** after an hour without a move, the others can let the computer play for them. They get the seat back when they return.
- **Notifications:** sent by the browsers' own push services (Google, Apple, Mozilla, Microsoft), and only when a player doesn't have the table open. They need HTTPS. The signing key is made on the first start and saved as `push-key.json` next to the games. Keep it private and keep it: without it everyone has to open the game again before notifications work.
- **What is stored:** the names players type, the moves, the shuffle secret and, for players who turn on notifications, their browser's push address. No accounts, no cookies and no IP addresses in the database or the log.
- **Backup:** `docker compose exec permuta node -e "new (require('node:sqlite').DatabaseSync)('/data/permuta.db').exec(\"VACUUM INTO '/data/backup.db'\")"`, then copy the file out. Delete `backup.db` before the next run.
- **Health check:** `GET /healthz` answers `ok`.

## Code

- `server.js`: pages, WebSocket, limits
- `table.js`: seats, moves and what each player may see
- `store.js`: SQLite
- `files-store.js`: one file per game, used when `GAMES_DIR` is set
- `push.js`: notifications
- `public/bell.js`, `public/sw.js`: the page's side of notifications
- `public/engine.js`: the rules, also used by the page for games against the computer
- `public/net.js`: the page's side of the connection
- `npm test`: plays full games and tries to cheat

## License

Copyright © 2026 Espen Ottersen.

[Permuta](https://github.com/WZot/permuta-server) by Espen Ottersen is licensed under the [Creative Commons Attribution–NonCommercial–ShareAlike 4.0 International license](https://creativecommons.org/licenses/by-nc-sa/4.0/) (CC BY-NC-SA 4.0).

You may share and adapt it for **noncommercial use only**. You must:

- **Give credit:** name Espen Ottersen, link to the original work and to the license, and say if you made changes.
- **Share alike:** release any adaptation under the same license.

Suggested credit:

> [Permuta](https://github.com/WZot/permuta-server) by Espen Ottersen, licensed under [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/).

If you changed it, add "Changed from the original."

The full text is in [LICENSE](LICENSE). It does not cover the fonts Archivo and Oi, which are included under the SIL Open Font License (`public/fonts`), or the npm packages, which have their own licenses.
