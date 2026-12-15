# Sky Blades — multiplayer sword fighting on floating islands

## Install & run
Requires Node.js 18+.
    npm install
    npm start
Open http://localhost:3000 in two or more browser tabs/computers. The game client needs internet access once to load three.js from a CDN (cdnjs).

## Controls
WASD move · Shift sprint · Space jump · Left click swing · Q ability · 1/2/3 switch sword · T/Enter chat · Esc pause · Tab-less leaderboard is always visible.
Swords: Classic (balanced, Lunge dash) · Heavy (slow, big knockback, Quake shockwave) · Dagger (fast, Haste).

## Invite friends
- Same Wi-Fi: find your LAN IP (e.g. 192.168.1.20) and have friends open http://192.168.1.20:3000
- Create room (private) or Multiplayer > New room, then in-game Esc > "Invite friends" copies `http://HOST/?room=CODE`. Friends can also press Join room and type the 5-letter code.
- Over the internet from your PC: `npx cloudflared tunnel --url http://localhost:3000` (or ngrok http 3000) and share the https URL.

## Host online
Any Node host with WebSocket support works (Render, Railway, Fly.io, a VPS). Build command `npm install`, start command `npm start`; the server reads the PORT env var. Serve via HTTPS and the client automatically uses wss://. One server instance holds all rooms in memory.

## Architecture / security notes
- server.js: rooms, room codes, 8-player cap, public lobby, chat + profanity filter, 20s reconnect window (token in sessionStorage).
- Server decides ALL damage, knockback, health, kills, deaths, falls, respawns and ability cooldowns. Clients only send position/facing and "swing"/"ability" requests.
- Hit detection uses the server's last known positions with range, cone, and cooldown checks.
- Movement is client-driven but speed-validated (rubber-band snapping). It is not fully cheat-proof against teleport-within-limits or flying; a full fix needs server-side physics.
- Not implemented: accounts/friend lists (friends join via link/code), lag compensation, bundled audio files (sounds are synthesized in-browser).
