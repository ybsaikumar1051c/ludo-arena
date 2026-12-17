# Ludo Arena

Online multiplayer Ludo with a **Python (FastAPI + WebSockets)** backend and a **React + Framer Motion** frontend.

## Features

- **Modes:** Quick online match, private rooms (share a code or link), vs Computer, and Pass & Play on one device.
- **2, 3 or 4 players.** There is also **Teams (2 vs 2)**: Red + Yellow play against Green + Blue. Teammates can't capture each other. A player whose tokens are all home rolls for their partner. The first team with all 8 tokens home wins.
- **Full rules:** a 6 is needed to leave base, a 6 gives another roll, and a token needs the exact roll to finish. Captures send tokens back to base. Safe squares are the four start squares and four stars. Tokens enter a private home column, and the game ranks 1st to 4th.
- **House rules,** set per room: three 6s in a row cancel the turn, extra roll for a capture, extra roll for reaching home, safe squares, blocks, and the turn timer.
- **Online play:** the server decides every roll and move, so clients can't cheat. Turn timers auto-play when time runs out, and after 3 timeouts in a row the player is marked "auto". A player who reloads or loses connection rejoins their own seat; bots play their turns until they return. Players can send quick chat and emoji. The host can add or remove bots and start a rematch.
- **Animations:** built for smoothness, so movement runs on the GPU and effects never re-render the board. The dice tumble is integrated backwards from the server's number (`lib/dicePhysics.js`), tokens hop on ballistic arcs and captured tokens race back along their route (`lib/motion.js`), and landings, captures and fireworks come from one recycled particle pool (`lib/fx.js`). There is an intro on first open, and everything respects the device's "reduce motion" setting.
- **Server starting screen:** if the game server is asleep or restarting, players see what is happening and the game opens by itself when it is ready.
- The board turns so **your colour is always bottom-left**. The layout works on phones and desktops, and Space rolls the dice.
- **Accounts (PostgreSQL):** players sign up and log in with a username and password. Passwords are stored as salted scrypt hashes, and login tokens are stored hashed and expire after 30 days.
- **Friends:** add someone by username (with search suggestions), then accept or decline incoming requests. You can see whether each friend is online, in a lobby or playing, and join a friend's open lobby with one click.
- **Private games with friends:** create a private room and invite online friends from the lobby. The friend gets a popup and joins with one tap. Sharing the room code or link still works too.
- **Stored results:** every finished game (except Pass & Play) is saved with each player's rank, team, win or loss, tokens home and captures. Players can see their stats, recent games and a leaderboard.
- **Live voice chat** in online rooms, both in the lobby and during the game. It connects players directly to each other over WebRTC, with the game server passing on the connection setup. There are controls to mute the mic and to mute everyone else, a speaking glow on the talking player's avatar, and mic badges.

## The three games

Pick a game with the icons on the home screen. Accounts, friends, rooms, chat, voice and reactions are shared.

**Carrom** (`backend/app/carrom.py`): free for all (2, 3 or 4 players, any coin), official singles and doubles (black against white),
custom colour ownership, and practice with preset or self-made layouts. Settings: boards, target points, time limit, queen rule,
fouls, coin points, tie-break, computer level, and whether the next board starts full or only with the coins that are left.
The official settings follow the Laws of Carrom adopted by the ICF in 1993. The server runs the physics and decides the result;
browsers replay the same shot with `frontend/src/lib/carromPhysics.js`, which a test keeps identical to the Python version.

**Snakes & Ladders** (`backend/app/snakes.py`): the classic board or your own. The board creator makes boards from 5x5 to 15x15 by
tapping or dragging, or generates random ones (level, lengths, locked pieces, repeatable seed). Boards can be saved, shared with
a link, published, rated, exported and imported. Every board is checked, so a match can always be finished.

WebSocket messages added for them: `create` / `quick` take `kind` (`ludo`, `carrom`, `snakes`), `config` and `board`;
`shoot {pos, dx, dy, power}`, `arrange` (practice), `seat {color}`, `ready {on}`. REST: `/api/boards...`, and `?kind=` on
`/api/history` and `/api/leaderboard`. Tables are created and updated when the backend starts.

## Run it

Requires Python 3.10+, Node 18+ and PostgreSQL. Each half has its own folder:

```
ludo/
├── backend/                Python: FastAPI + WebSockets + PostgreSQL
│   ├── app/                the server package  →  uvicorn app.main:app
│   │   ├── main.py         FastAPI app: /ws socket, /api/*, serves ../frontend/dist
│   │   ├── api.py          REST: register, login, logout, me, friends, history, leaderboard
│   │   ├── rooms.py        rooms, seats, presence, invites, voice signalling, timers, bots
│   │   ├── game.py         rules engine (pure Python, no I/O)
│   │   ├── bot.py          computer player / auto-play on timeout
│   │   ├── db.py           PostgreSQL schema and queries
│   │   ├── ice.py          voice STUN/TURN servers (Cloudflare / Metered / coturn)
│   │   └── config.py       reads backend/.env
│   ├── tests/              pytest suite
│   ├── requirements.txt
│   ├── pytest.ini
│   ├── run.py              optional launcher (port, HTTPS and reload settings from .env)
│   ├── check_turn.py       checks the voice relay (TURN) setup
│   ├── deploy/             turnserver.conf for self-hosted coturn
│   ├── .env                your settings (not committed)
│   └── .env.example
└── frontend/               React + Vite + Framer Motion
    ├── src/
    │   ├── components/     Board (SVG + animated tokens), Dice (3D), panels, screens, voice bar
    │   └── lib/            board geometry, socket client, animation queue, dice physics, particles, voice (WebRTC), sounds
    ├── index.html
    ├── vite.config.js
    └── package.json
```

### 1. Backend

```bash
cd backend
pip install -r requirements-dev.txt   # runtime + pytest
cp .env.example .env              # then put your Postgres login in .env
uvicorn app.main:app --reload --port 8765
```

The server creates the `ludo` database and its tables on first start. Port 8765 is used because 8000 is often already taken. Any port works if you also tell the frontend (see below).

`python run.py` from `backend/` does the same, and also reads `PORT`, `HOST`, `RELOAD=1` and `SSL_CERTFILE`/`SSL_KEYFILE` from `.env`.

### 2. Frontend

```bash
cd frontend
npm install
npm run build        # builds frontend/dist, which the backend serves at http://localhost:8765
```

Open **http://localhost:8765**.

For frontend work with instant reload, keep the backend running and use `npm run dev` instead. It opens http://localhost:5173 and forwards `/api` and `/ws` to the backend. If the backend uses another port, start Vite with `LUDO_PORT=<port>`.

Friends on the same network can open `http://<your-ip>:8765` (start uvicorn with `--host 0.0.0.0`). To play over the internet, deploy the server (see below) or use a tunnel such as ngrok or Cloudflare Tunnel.

**Voice on other devices:** browsers only allow the microphone on `https://` pages or on `localhost`. For voice from other devices, serve over HTTPS: `uvicorn app.main:app --host 0.0.0.0 --port 8765 --ssl-certfile cert.pem --ssl-keyfile key.pem` (a tool such as `mkcert` can make a certificate for your LAN IP), or use an https tunnel.

### Voice relay (TURN)

Voice normally connects players directly. Many mobile, office and school networks block direct connections, and a **TURN relay** carries the audio when that happens. Without one, voice fails for some players over the internet. The game server fetches short-lived relay logins and gives them only to logged-in players, so no relay secret is ever built into the frontend.

Set up one option in `backend/.env`, restart the server, then run `python check_turn.py` from `backend/`:

| Option | Cost | Settings |
|---|---|---|
| **Cloudflare Realtime TURN** | Free tier | `CF_TURN_KEY_ID`, `CF_TURN_API_TOKEN` (Cloudflare dashboard → Realtime → TURN Server → create a key) |
| **Metered** (metered.ca) | Free tier | `METERED_DOMAIN` (e.g. `yourapp.metered.live`), `METERED_API_KEY` (dashboard → TURN Server) |
| **Your own coturn** | Your server | `TURN_URLS`, `TURN_SECRET`. A ready config is in `backend/deploy/turnserver.conf` |

Voice audio is small (roughly 50 kbps per person), so free tiers go a long way for casual games. Check each provider's pricing page for current limits.

### Tests

```bash
cd backend
pytest
```

The tests use a separate `ludo_test` database on the same server, which they create and empty on their own. They cover signup and login, friends, invites, voice signalling and saved results. They also cover the rules engine (moves, captures, safe squares, blocks, three sixes, teams, ranking, and 30 full bot games) and the WebSocket server (rooms, joining, host permissions, turn enforcement, chat, rejoin, and a bot game played to the end).

**How it works:** clients send intents such as `roll` and `move {token}`. The server checks them against `Game`, then sends each client its own view of the state. Each state includes a `last` event (the roll or move with its path and any captures), and the client animates that event before applying the state. The server adds a delay before bot actions and auto-moves, so they don't run ahead of the animations on screen.

## Deploy: Vercel (frontend) + Render (backend) + Neon (database)

1. **Neon**: create a project and copy its connection string (`postgresql://...?sslmode=require`).
   The pooled (`-pooler`) or direct string both work. Tables are created on first start.
2. **Render**: New → Web Service → this repo.
   - Root directory `backend`, runtime Python
   - Build command `pip install -r requirements.txt`
   - Start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
   - Health check path `/api/health`
   - Environment: `DATABASE_URL` (Neon string), `CORS_ORIGINS` (your Vercel address, no trailing slash),
     `STUN_URLS=stun:stun.l.google.com:19302`, `PYTHON_VERSION=3.11.9`, and optionally the TURN keys.
3. **Vercel**: New Project → this repo, root directory `frontend`, framework Vite.
   Environment: `VITE_BACKEND_URL=https://<your-service>.onrender.com`. Then redeploy if you change it
   (it is baked in at build time).
4. Put the final Vercel address into `CORS_ORIGINS` on Render.

Free-tier limits: Render sleeps after 15 minutes without traffic (the first visit then waits up to a minute;
the app shows "Waking up the game server"), and a restart or redeploy ends any games in progress.
Accounts, friends and results are safe in Neon.

## Production notes

- Accounts, friends and results are stored in PostgreSQL. Live rooms and voice sessions are not.
- Rooms live **in memory in one process**. Run a single worker (`uvicorn app.main:app --workers 1`, without `--reload`). To run more than one server, move room state to Redis and route each room to one node.
- Put it behind HTTPS (nginx or Caddy) and make sure the proxy passes WebSocket upgrades. The client uses `wss://` automatically on https.
- Rooms with nobody connected are removed after 10 minutes.
