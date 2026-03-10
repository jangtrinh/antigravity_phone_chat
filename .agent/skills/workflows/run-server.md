---
description: Launch Antigravity Phone Connect server for development — start Antigravity in debug mode, run the server, and connect your phone
---

# Run Server Workflow

## Prerequisites
- Node.js 16+ installed
- Antigravity (the AI IDE) installed
- `npm install` completed in project root

---

## Step 1: Start Antigravity in Debug Mode

Open a project folder with remote debugging enabled:

```bash
antigravity . --remote-debugging-port=9000
```

Or use the right-click context menu if installed (see README).

> ⚠️ You MUST open or start a chat in Antigravity before the server can capture snapshots.

---

## Step 2: Run the Server

**Option A: Direct Node.js**
// turbo
```bash
node server.js
```

**Option B: Using launcher scripts**
```bash
# LAN only (same Wi-Fi)
./start_ag_phone_connect.sh

# Web mode (global access via ngrok)
./start_ag_phone_connect_web.sh
```

The server will:
- Auto-kill any existing process on port 3000
- Discover CDP endpoint on ports 9000-9003
- Detect SSL certs and enable HTTPS if found
- Display QR code and connection URL

---

## Step 3: Connect

- **LAN:** Open the URL shown in terminal (e.g., `https://192.168.1.5:3000`)
- **Web:** Scan the Magic QR Code or open the ngrok URL + enter passcode

---

## Step 4: Verify

// turbo
```bash
curl -s http://localhost:3000/health | python3 -m json.tool
```

Expected: `"status": "ok"` with CDP connection info.

---

## Troubleshooting

| Issue | Fix |
|-------|-----|
| `EADDRINUSE` | Server auto-kills port 3000, but check manually: `lsof -i :3000` |
| `CDP not found` | Ensure Antigravity is running with `--remote-debugging-port=9000` |
| `Chat container not found` | Open/start a chat in Antigravity first |
| Certificate warning | Normal for self-signed certs — tap "Advanced" → "Proceed" |
| HTTPS not working | Run `node generate_ssl.js` to generate certs |
