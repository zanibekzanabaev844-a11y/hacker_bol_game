const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// ─── In-Memory Game State ───────────────────────────────────────────────────
const rooms = {}; // { [pin]: RoomState }

function generatePIN() {
  let pin;
  do { pin = Math.floor(10000 + Math.random() * 90000).toString(); }
  while (rooms[pin]);
  return pin;
}

function generatePassword() {
  return Math.floor(1000 + Math.random() * 9000).toString();
}

function shuffleArray(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function createRoom(teacherSocketId) {
  const pin = generatePIN();
  rooms[pin] = {
    pin,
    teacherSocketId,
    phase: 'lobby',         // lobby | question | chests | reveal | leaderboard | podium
    players: {},            // { socketId: PlayerObj }
    currentQuestion: 0,
    questions: [],
    questionTimer: null,
    questionStartTime: null,
    questionDuration: 20,   // seconds
  };
  return pin;
}

function getLeaderboard(room) {
  return Object.values(room.players)
    .sort((a, b) => b.score - a.score)
    .map((p, i) => ({ rank: i + 1, nickname: p.nickname, score: p.score, socketId: p.socketId }));
}

function buildChestPayload() {
  const chests = [
    { type: 'bonus',   label: '+20 POINTS',    value: 20,  icon: '💎' },
    { type: 'penalty', label: '-20 DATA LEAK',  value: -20, icon: '💀' },
    { type: 'hack',    label: 'HACK PROTOCOL',  value: 0,   icon: '⚡' },
  ];
  return shuffleArray(chests).map((c, i) => ({ ...c, position: i }));
}

function getHackTarget(room, attackerSocketId) {
  const lb = getLeaderboard(room);
  // Exclude the attacker from targets
  const candidates = lb.filter(p => p.socketId !== attackerSocketId);
  if (candidates.length === 0) return null;
  // Prioritize 1st or 2nd place
  return candidates[0];
}

function buildHackOptions(targetPassword) {
  const options = new Set([targetPassword]);
  while (options.size < 4) {
    options.add(Math.floor(1000 + Math.random() * 9000).toString());
  }
  return shuffleArray([...options]);
}

// ─── Sample Questions ────────────────────────────────────────────────────────
const SAMPLE_QUESTIONS = [
  {
    question: "What does HTML stand for?",
    options: ["Hyper Text Markup Language", "High Transfer Markup Logic", "Hyper Transfer Mode Language", "Home Tool Markup Language"],
    correct: 0
  },
  {
    question: "Which protocol secures data in transit over the web?",
    options: ["FTP", "HTTP", "HTTPS", "SMTP"],
    correct: 2
  },
  {
    question: "What is a firewall in cybersecurity?",
    options: ["A physical wall in data centers", "Network security system that monitors traffic", "A type of virus", "An encryption algorithm"],
    correct: 1
  },
  {
    question: "What does 'phishing' refer to?",
    options: ["A type of fishing game", "Fraudulent attempt to steal credentials", "Network packet analysis", "A programming language"],
    correct: 1
  },
  {
    question: "What is two-factor authentication?",
    options: ["Using two passwords", "Logging in from two devices", "Security using two verification methods", "Double encryption"],
    correct: 2
  },
  {
    question: "Which of these is the strongest password?",
    options: ["password123", "P@ssw0rd", "7#mK!9qR$Lx2", "iloveschool"],
    correct: 2
  },
  {
    question: "What does VPN stand for?",
    options: ["Virtual Private Network", "Visual Processing Node", "Verified Protocol Name", "Virtual Packet Network"],
    correct: 0
  },
  {
    question: "What is malware?",
    options: ["Hardware that malfunctions", "Malicious software designed to harm", "A network scanner", "An outdated browser"],
    correct: 1
  },
];

// ─── Socket.io Logic ─────────────────────────────────────────────────────────
io.on('connection', (socket) => {
  console.log('[+] Connected:', socket.id);

  // ── Teacher: Create Room ──────────────────────────────────────────────────
  socket.on('teacher:create_room', () => {
    const pin = createRoom(socket.id);
    socket.join(pin);
    rooms[pin].questions = shuffleArray([...SAMPLE_QUESTIONS]).slice(0, 6);
    socket.emit('teacher:room_created', { pin });
    console.log(`[ROOM] Created: ${pin}`);
  });

  // ── Student: Join Room ────────────────────────────────────────────────────
  socket.on('student:join', ({ pin, nickname }) => {
    const room = rooms[pin];
    if (!room) return socket.emit('error', { message: 'Invalid PIN. Room not found.' });
    if (room.phase !== 'lobby') return socket.emit('error', { message: 'Game already started.' });

    const nicknameClean = nickname.trim().slice(0, 16);
    const taken = Object.values(room.players).some(p => p.nickname.toLowerCase() === nicknameClean.toLowerCase());
    if (taken) return socket.emit('error', { message: 'Nickname already taken in this room.' });

    const hackerPassword = generatePassword();
    room.players[socket.id] = {
      socketId: socket.id,
      nickname: nicknameClean,
      score: 0,
      hackerPassword,
      answeredThisRound: false,
      hackLocked: false,
    };

    socket.join(pin);
    socket.data.pin = pin;

    socket.emit('student:joined', { nickname: nicknameClean, hackerPassword });
    io.to(room.teacherSocketId).emit('teacher:player_joined', {
      playerCount: Object.keys(room.players).length,
      players: Object.values(room.players).map(p => ({ nickname: p.nickname, score: p.score }))
    });

    console.log(`[JOIN] ${nicknameClean} (${hackerPassword}) -> Room ${pin}`);
  });

  // ── Teacher: Start Game ───────────────────────────────────────────────────
  socket.on('teacher:start_game', () => {
    const pin = findPinByTeacher(socket.id);
    if (!pin) return;
    const room = rooms[pin];
    if (Object.keys(room.players).length === 0) return socket.emit('error', { message: 'No players in room.' });
    room.currentQuestion = 0;
    sendQuestion(pin);
  });

  // ── Student: Answer Question ──────────────────────────────────────────────
  socket.on('student:answer', ({ answerIndex }) => {
    const pin = socket.data.pin;
    if (!pin || !rooms[pin]) return;
    const room = rooms[pin];
    const player = room.players[socket.id];
    if (!player || player.answeredThisRound) return;
    if (room.phase !== 'question') return;

    player.answeredThisRound = true;
    const q = room.questions[room.currentQuestion];
    const correct = answerIndex === q.correct;

    if (correct) {
      player.score += 15;
      const chests = buildChestPayload();
      // Store chests server-side per player so client can't inspect reward
      player.pendingChests = chests;
      socket.emit('student:correct_answer', { chests });
    } else {
      socket.emit('student:wrong_answer', {});
    }

    // Notify teacher of progress
    const answered = Object.values(room.players).filter(p => p.answeredThisRound).length;
    io.to(room.teacherSocketId).emit('teacher:answer_progress', {
      answered,
      total: Object.keys(room.players).length
    });
  });

  // ── Student: Open Chest ───────────────────────────────────────────────────
  socket.on('student:open_chest', ({ chestIndex }) => {
    const pin = socket.data.pin;
    if (!pin || !rooms[pin]) return;
    const room = rooms[pin];
    const player = room.players[socket.id];
    if (!player || !player.pendingChests) return;

    const chest = player.pendingChests[chestIndex];
    if (!chest) return;
    delete player.pendingChests;

    if (chest.type === 'bonus') {
      player.score += 20;
      socket.emit('student:chest_result', { type: 'bonus', label: '+20 POINTS', icon: '💎', delta: 20, newScore: player.score });
    } else if (chest.type === 'penalty') {
      player.score = Math.max(0, player.score - 20);
      socket.emit('student:chest_result', { type: 'penalty', label: '-20 DATA LEAK', icon: '💀', delta: -20, newScore: player.score });
    } else if (chest.type === 'hack') {
      // Hack Attack Protocol
      const target = getHackTarget(room, socket.id);
      if (!target) {
        // No valid target — award bonus instead
        player.score += 10;
        socket.emit('student:chest_result', { type: 'bonus', label: '+10 POINTS (No Target)', icon: '💎', delta: 10, newScore: player.score });
        return;
      }
      const hackOptions = buildHackOptions(target.hackerPassword || rooms[pin].players[target.socketId]?.hackerPassword);
      socket.emit('student:hack_initiated', {
        targetNickname: target.nickname,
        hackOptions,
        correctPassword: target.hackerPassword || rooms[pin].players[target.socketId]?.hackerPassword
      });
    }
  });

  // ── Student: Hack Attempt ─────────────────────────────────────────────────
  socket.on('student:hack_attempt', ({ guessedPassword, targetSocketId }) => {
    const pin = socket.data.pin;
    if (!pin || !rooms[pin]) return;
    const room = rooms[pin];
    const attacker = room.players[socket.id];

    // Find target by nickname or socketId via leaderboard scan
    const lb = getLeaderboard(room);
    const targetEntry = lb.find(p => rooms[pin].players[p.socketId]?.hackerPassword === guessedPassword || p.socketId === targetSocketId);

    // Validate the guess against the actual target's password
    const target = getHackTarget(room, socket.id);
    if (!target) return;
    const targetPlayer = room.players[target.socketId];
    if (!targetPlayer) return;

    const success = guessedPassword === targetPlayer.hackerPassword;
    if (success) {
      const stolen = Math.max(10, Math.floor(targetPlayer.score * 0.30));
      targetPlayer.score = Math.max(0, targetPlayer.score - stolen);
      attacker.score += stolen;
      socket.emit('student:hack_result', { success: true, stolen, newScore: attacker.score, targetNickname: targetPlayer.nickname });
      io.to(target.socketId).emit('student:hacked_notification', { attackerNickname: attacker.nickname, stolen });
    } else {
      attacker.score = Math.max(0, attacker.score - 10);
      socket.emit('student:hack_result', { success: false, penalty: 10, newScore: attacker.score });
    }
  });

  // ── Teacher: Next Question / End ─────────────────────────────────────────
  socket.on('teacher:next_question', () => {
    const pin = findPinByTeacher(socket.id);
    if (!pin) return;
    const room = rooms[pin];
    room.currentQuestion++;
    if (room.currentQuestion >= room.questions.length) {
      endGame(pin);
    } else {
      sendQuestion(pin);
    }
  });

  socket.on('teacher:reveal_answers', () => {
    const pin = findPinByTeacher(socket.id);
    if (!pin) return;
    revealAnswers(pin);
  });

  // ── Disconnect ────────────────────────────────────────────────────────────
  socket.on('disconnect', () => {
    const pin = socket.data.pin;
    if (pin && rooms[pin]) {
      delete rooms[pin].players[socket.id];
      io.to(rooms[pin].teacherSocketId).emit('teacher:player_left', {
        playerCount: Object.keys(rooms[pin].players).length
      });
    }
    // Cleanup empty rooms
    Object.keys(rooms).forEach(p => {
      const r = rooms[p];
      if (r.teacherSocketId === socket.id) {
        io.to(p).emit('room:closed', {});
        delete rooms[p];
        console.log(`[ROOM] Closed: ${p}`);
      }
    });
    console.log('[-] Disconnected:', socket.id);
  });
});

// ─── Game Flow Helpers ────────────────────────────────────────────────────────
function findPinByTeacher(socketId) {
  return Object.keys(rooms).find(pin => rooms[pin].teacherSocketId === socketId);
}

function sendQuestion(pin) {
  const room = rooms[pin];
  room.phase = 'question';
  const q = room.questions[room.currentQuestion];

  // Reset per-round state
  Object.values(room.players).forEach(p => {
    p.answeredThisRound = false;
    p.pendingChests = null;
  });

  const payload = {
    questionNumber: room.currentQuestion + 1,
    totalQuestions: room.questions.length,
    question: q.question,
    options: q.options,
    duration: room.questionDuration,
  };

  io.to(pin).emit('game:question', payload);
  room.questionStartTime = Date.now();

  // Auto-reveal after timer
  if (room.questionTimer) clearTimeout(room.questionTimer);
  room.questionTimer = setTimeout(() => revealAnswers(pin), room.questionDuration * 1000);
}

function revealAnswers(pin) {
  const room = rooms[pin];
  if (room.phase !== 'question') return;
  room.phase = 'reveal';
  if (room.questionTimer) { clearTimeout(room.questionTimer); room.questionTimer = null; }

  const q = room.questions[room.currentQuestion];
  const lb = getLeaderboard(room);

  io.to(pin).emit('game:reveal', {
    correctIndex: q.correct,
    leaderboard: lb.slice(0, 10),
  });
}

function endGame(pin) {
  const room = rooms[pin];
  room.phase = 'podium';
  const lb = getLeaderboard(room);
  io.to(pin).emit('game:podium', { leaderboard: lb });
  console.log(`[GAME] Ended: ${pin}`);
}

// ─── Start Server ─────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`\n🚀 Hacker Bol running on http://localhost:${PORT}\n`));
