# ⚡ HACKER BOL — Cyber Quiz Arena

A real-time multiplayer educational game built with Node.js, Socket.io, and a full cyberpunk frontend.

---

## 🚀 Quick Start

### Prerequisites
- Node.js v18+ installed

### Install & Run
```bash
npm install
npm start
```
Server runs at **http://localhost:3000**

For development with auto-reload:
```bash
npm run dev   # requires nodemon (included in devDependencies)
```

---

## 🎮 How to Play

### Teacher (Admin Console)
1. Open **http://localhost:3000** on the projector/teacher machine
2. Click **Teacher / Admin**
3. Click **INITIALIZE ROOM** — a 5-digit PIN is generated with a slot-machine animation
4. Share the PIN with students
5. Once students join, click **LAUNCH GAME**
6. Use **REVEAL ANSWERS** to show correct answer early, or wait for the timer
7. Use **NEXT QUESTION** to advance

### Students
1. Open **http://localhost:3000** on any device (phone, tablet, laptop)
2. Click **Student / Hacker**
3. Enter the 5-digit Game PIN + a unique Hacker Alias
4. A secret **4-digit Hacker Password** is assigned — memorize it!
5. Answer questions as fast as possible

---

## ⚡ Game Mechanics

### Scoring
| Event | Points |
|---|---|
| Correct Answer | +15 |
| Chest: Bonus | +20 |
| Chest: Penalty | −20 |
| Hack Success | +30% of target's score |
| Hack Fail | −10 |
| Wrong Answer | 0 |

### The 3-Chest System
Every correct answer unlocks 3 shuffled chests:
- **💎 Bonus** — +20 points
- **💀 Data Leak** — −20 points  
- **⚡ Hack Protocol** — triggers targeted hacking mini-game

Chests are shuffled server-side so the frontend cannot be inspected to find the reward.

### Hack Attack Protocol
1. Server scans the leaderboard and targets the **#1 or #2 ranked player** (not the attacker themselves)
2. Attacker sees the target's nickname and **4 possible passwords** (1 real, 3 fake)
3. **Correct guess** → drain 30% of target's score
4. **Wrong guess** → Firewall! Attacker loses 10 points

---

## 📁 File Structure

```
hackerbol/
├── server.js          # Node.js + Express + Socket.io backend
├── package.json
└── public/
    ├── index.html     # SPA markup (all views)
    ├── app.js         # Frontend state machine + socket logic
    └── styles.css     # Cyberpunk design system + animations
```

---

## 🎨 Design System

| Token | Value |
|---|---|
| Background | `#0a0b10` |
| Neon Green | `#00ff66` |
| Neon Cyan | `#00e5ff` |
| Neon Purple | `#b44dff` |
| Neon Red | `#ff3333` |
| Font Display | Share Tech Mono |
| Font Body | Exo 2 |

---

## 🌐 Deployment

Set `PORT` environment variable for production:
```bash
PORT=8080 node server.js
```

For classroom use on a local network, find the teacher machine's local IP and share it:
```
http://192.168.x.x:3000
```
Students on the same Wi-Fi network can connect from any device.
