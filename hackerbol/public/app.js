/* ═══════════════════════════════════════════════════════════════════
   HACKER BOL — Frontend SPA
   ═══════════════════════════════════════════════════════════════════ */

'use strict';

const socket = io();

// ── State ────────────────────────────────────────────────────────────
const state = {
  role: null,           // 'teacher' | 'student'
  pin: null,
  nickname: null,
  hackerPassword: null,
  score: 0,
  currentView: 'home',
  timerInterval: null,
  timerSecs: 20,
  pendingChests: [],
  hackTarget: null,
  hackOptions: [],
  hackCorrectPassword: null,
  chestInteractionEnabled: false,
};

// ── View Router ──────────────────────────────────────────────────────
const App = {
  goto(viewName) {
    document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
    const el = document.getElementById(viewName + 'View');
    if (el) {
      el.classList.add('active');
      state.currentView = viewName;
    }
  },

  showStatus(elId, msg, type = 'info') {
    const el = document.getElementById(elId);
    if (!el) return;
    el.innerHTML = `<div class="status-msg status-${type}">${msg}</div>`;
  },

  showToast(msg, type = 'good') {
    const t = document.createElement('div');
    t.className = `toast toast-${type}`;
    t.textContent = msg;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 4000);
  },

  closePasswordOverlay() {
    document.getElementById('passwordOverlay').classList.add('hidden');
  },

  setScore(pts) {
    state.score = pts;
    document.querySelectorAll('.score-val, #studentScore, #resultScore').forEach(el => {
      el.textContent = pts;
    });
  },
};

// ── Matrix Rain Canvas ────────────────────────────────────────────────
const Matrix = (() => {
  const canvas = document.getElementById('matrixCanvas');
  const ctx = canvas.getContext('2d');
  let cols, drops, raf;
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZアイウエオカキクケコ0123456789@#$%&';

  function resize() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
    cols  = Math.floor(canvas.width / 16);
    drops = Array(cols).fill(1);
  }

  function draw() {
    ctx.fillStyle = 'rgba(10,11,16,0.05)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#00ff66';
    ctx.font = '13px Share Tech Mono, monospace';
    drops.forEach((y, i) => {
      const c = chars[Math.floor(Math.random() * chars.length)];
      ctx.fillText(c, i * 16, y * 16);
      if (y * 16 > canvas.height && Math.random() > 0.975) drops[i] = 0;
      drops[i]++;
    });
    raf = requestAnimationFrame(draw);
  }

  return {
    start() {
      resize();
      window.addEventListener('resize', resize);
      canvas.classList.add('active');
      raf = requestAnimationFrame(draw);
    },
    stop() {
      canvas.classList.remove('active');
      cancelAnimationFrame(raf);
    },
  };
})();

// ── PIN Slot-Machine Animation ────────────────────────────────────────
function animatePIN(pin, containerId) {
  const container = document.getElementById(containerId);
  container.innerHTML = '';
  const digits = pin.split('');
  digits.forEach((digit, i) => {
    const el = document.createElement('div');
    el.className = 'pin-digit';
    el.textContent = '?';
    container.appendChild(el);

    // Rapid roll then lock
    let rolls = 0;
    const maxRolls = 12 + i * 4;
    const interval = setInterval(() => {
      el.textContent = Math.floor(Math.random() * 10);
      rolls++;
      if (rolls >= maxRolls) {
        clearInterval(interval);
        el.textContent = digit;
        el.classList.add('rolling');
        el.style.color = 'var(--neon-green)';
      }
    }, 60);
  });
}

// ── Leaderboard Renderer ─────────────────────────────────────────────
function renderLeaderboard(containerId, lb) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const medals = ['🥇', '🥈', '🥉'];
  el.innerHTML = lb.slice(0, 10).map((p, i) => `
    <div class="lb-row" style="animation-delay:${i * 60}ms">
      <span class="lb-rank">${medals[i] || '#' + p.rank}</span>
      <span class="lb-name">${p.nickname}</span>
      <span class="lb-score">${p.score} PTS</span>
    </div>
  `).join('');
}

// ── Podium Renderer ───────────────────────────────────────────────────
function renderPodium(containerId, lb) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const top3   = lb.slice(0, 3);
  const order  = [top3[1], top3[0], top3[2]].filter(Boolean); // 2nd, 1st, 3rd
  const crowns = ['🥈', '🥇', '🥉'];

  el.innerHTML = order.map((p, i) => `
    <div class="podium-slot">
      <div class="podium-crown">${crowns[i]}</div>
      <div class="podium-name">${p.nickname}</div>
      <div class="podium-block">${['2', '1', '3'][i]}</div>
      <div class="podium-score">${p.score} PTS</div>
    </div>
  `).join('');
}

// ── Timer Utility ─────────────────────────────────────────────────────
function startTimer(secs, barId, numId, onEnd) {
  clearInterval(state.timerInterval);
  state.timerSecs = secs;
  const barEl  = document.getElementById(barId);
  const numEl  = document.getElementById(numId);
  const start  = Date.now();
  const total  = secs * 1000;

  function tick() {
    const elapsed = Date.now() - start;
    const rem     = Math.max(0, total - elapsed);
    const pct     = (rem / total) * 100;

    if (barEl) {
      barEl.style.width = pct + '%';
      barEl.classList.toggle('danger', pct < 30);
    }
    if (numEl) {
      const s = Math.ceil(rem / 1000);
      numEl.textContent = s;
      numEl.classList.toggle('danger', s <= 5);
    }

    if (rem <= 0) {
      clearInterval(state.timerInterval);
      if (onEnd) onEnd();
    }
  }
  tick();
  state.timerInterval = setInterval(tick, 200);
}

function stopTimer() { clearInterval(state.timerInterval); }

// ══════════════════════════════════════════════════════════════════════
//  TEACHER MODULE
// ══════════════════════════════════════════════════════════════════════
const Teacher = {
  createRoom() {
    const btn = document.getElementById('createRoomBtn');
    btn.textContent = 'INITIALIZING...';
    btn.disabled = true;
    socket.emit('teacher:create_room');
  },

  startGame() {
    socket.emit('teacher:start_game');
  },

  revealAnswers() {
    socket.emit('teacher:reveal_answers');
  },

  nextQuestion() {
    socket.emit('teacher:next_question');
    document.getElementById('nextQBtn').disabled = true;
    App.goto('teacherQuestion');
  },

  renderQuestion(data) {
    document.getElementById('teacherQCounter').textContent = `Q ${data.questionNumber} / ${data.totalQuestions}`;
    document.getElementById('teacherQuestionText').textContent = data.question;
    const qp = (data.questionNumber / data.totalQuestions) * 100;
    document.getElementById('teacherQProgress').style.width = qp + '%';

    const letters = ['A', 'B', 'C', 'D'];
    document.getElementById('teacherOptionsGrid').innerHTML = data.options.map((opt, i) => `
      <div class="option-btn" style="pointer-events:none">
        <span class="option-letter">${letters[i]}</span>${opt}
      </div>
    `).join('');

    document.getElementById('nextQBtn').disabled = true;
    document.getElementById('teacherAnswerProgress').textContent = `Awaiting responses... (0 / ?)`;

    startTimer(data.duration, 'teacherTimerBar', 'teacherTimerNum', () => {
      Teacher.revealAnswers();
    });
  },
};

// ══════════════════════════════════════════════════════════════════════
//  STUDENT MODULE
// ══════════════════════════════════════════════════════════════════════
const Student = {
  join() {
    const pin = document.getElementById('pinInput').value.trim();
    const nn  = document.getElementById('nicknameInput').value.trim();
    if (pin.length !== 5) return App.showStatus('joinStatus', 'PIN must be 5 digits.', 'error');
    if (!nn) return App.showStatus('joinStatus', 'Enter a hacker alias.', 'error');

    state.pin      = pin;
    state.nickname = nn;
    socket.emit('student:join', { pin, nickname: nn });
    App.showStatus('joinStatus', 'CONNECTING...', 'info');
  },

  answer(index, btns) {
    if (!state.questionActive) return;
    state.questionActive = false;
    btns.forEach(b => { b.style.pointerEvents = 'none'; });
    btns[index].classList.add('selected');
    socket.emit('student:answer', { answerIndex: index });
  },

  openChest(index) {
    if (!state.chestInteractionEnabled) return;
    state.chestInteractionEnabled = false;

    const arena  = document.getElementById('chestArena');
    const cards  = arena.querySelectorAll('.chest-card');

    // Fade out unchosen chests
    cards.forEach((c, i) => {
      if (i !== index) {
        c.style.opacity    = '0';
        c.style.filter     = 'blur(5px)';
        c.style.transition = 'opacity 0.5s, filter 0.5s';
      }
    });

    // Tell server which chest we picked
    socket.emit('student:open_chest', { chestIndex: index });
  },

  renderQuestion(data) {
    state.questionActive = true;
    stopTimer();

    document.getElementById('studentQCounter').textContent = `Q ${data.questionNumber} / ${data.totalQuestions}`;
    document.getElementById('studentQuestionText').textContent = data.question;

    const letters = ['A', 'B', 'C', 'D'];
    const grid    = document.getElementById('studentOptionsGrid');
    grid.innerHTML = data.options.map((opt, i) => `
      <button class="option-btn" data-idx="${i}">
        <span class="option-letter">${letters[i]}</span>${opt}
      </button>
    `).join('');

    const btns = [...grid.querySelectorAll('.option-btn')];
    btns.forEach(b => b.addEventListener('click', () => Student.answer(+b.dataset.idx, btns)));

    startTimer(data.duration, 'studentTimerBar', 'studentTimerNum', () => {
      if (state.questionActive) {
        state.questionActive = false;
        btns.forEach(b => { b.style.pointerEvents = 'none'; });
        document.getElementById('waitingTitle').textContent   = 'TIME\'S UP';
        document.getElementById('waitingSubtext').textContent = 'Awaiting reveal...';
        App.goto('studentWaiting');
      }
    });

    App.goto('studentQuestion');
  },

  renderChests(chests) {
    state.pendingChests = chests;
    const arena = document.getElementById('chestArena');
    arena.innerHTML = chests.map((c, i) => `
      <div class="chest-card" data-idx="${i}">
        <div class="chest-inner">
          <div class="chest-icon">📦</div>
          <div class="chest-label">CHEST ${i + 1}</div>
        </div>
      </div>
    `).join('');

    // Enable interaction after shuffle animation (1.5s)
    state.chestInteractionEnabled = false;
    setTimeout(() => {
      state.chestInteractionEnabled = true;
      arena.querySelectorAll('.chest-card').forEach((c, i) => {
        c.addEventListener('click', () => Student.openChest(i));
      });
    }, 1500);

    App.goto('chest');
  },

  showCinematic(rewardType, rewardLabel, rewardIcon, onDone) {
    const cinematic = document.getElementById('chestCinematic');
    const chestEl   = document.getElementById('cinematicChestEl');
    const lid       = document.getElementById('chestLid');
    const glow      = document.getElementById('chestGlow');
    const floatEl   = document.getElementById('chestRewardFloat');
    const iconEl    = document.getElementById('rewardIcon');
    const textEl    = document.getElementById('rewardText');

    // Reset
    lid.classList.remove('open');
    glow.classList.remove('burst');
    floatEl.classList.remove('reveal');
    chestEl.classList.remove('shaking');
    cinematic.classList.remove('hidden');

    iconEl.textContent = rewardIcon;
    textEl.textContent = rewardLabel;
    textEl.className   = 'reward-text ' + ({'bonus':'green','penalty':'red','hack':'purple'}[rewardType]||'green');

    // Step 2: Shake
    void chestEl.offsetWidth;
    chestEl.classList.add('shaking');

    // Step 3: Open lid
    setTimeout(() => {
      lid.classList.add('open');
      setTimeout(() => {
        glow.classList.add('burst');
      }, 300);
    }, 900);

    // Step 4: Float reward
    setTimeout(() => {
      floatEl.classList.add('reveal');
    }, 1350);

    // Done → call back
    setTimeout(() => {
      cinematic.classList.add('hidden');
      if (onDone) onDone();
    }, 3000);
  },
};

// ══════════════════════════════════════════════════════════════════════
//  SOCKET EVENTS — Teacher
// ══════════════════════════════════════════════════════════════════════

socket.on('teacher:room_created', ({ pin }) => {
  state.pin  = pin;
  state.role = 'teacher';
  document.getElementById('lobbyPinDisplay').textContent = pin;
  animatePIN(pin, 'teacherPinDigits');
  App.goto('teacherLobby');
});

socket.on('teacher:player_joined', ({ playerCount, players }) => {
  document.getElementById('lobbyPlayerCount').textContent = playerCount;
  const chips = document.getElementById('lobbyPlayerChips');
  chips.innerHTML = players.map(p => `<span class="player-chip">👾 ${p.nickname}</span>`).join('');
  const startBtn = document.getElementById('startGameBtn');
  startBtn.disabled = playerCount === 0;
  startBtn.textContent = playerCount > 0 ? `▶ LAUNCH GAME (${playerCount} agents)` : '▶ LAUNCH GAME';
});

socket.on('teacher:player_left', ({ playerCount }) => {
  document.getElementById('lobbyPlayerCount').textContent = playerCount;
});

socket.on('teacher:answer_progress', ({ answered, total }) => {
  document.getElementById('teacherAnswerProgress').textContent =
    `📡 Responses: ${answered} / ${total}`;
});

// (Teacher game:question / reveal / podium registered below in combined handlers)

// ══════════════════════════════════════════════════════════════════════
//  SOCKET EVENTS — Student
// ══════════════════════════════════════════════════════════════════════

socket.on('student:joined', ({ nickname, hackerPassword }) => {
  state.nickname       = nickname;
  state.hackerPassword = hackerPassword;
  state.role           = 'student';

  document.getElementById('studentNickDisplay').textContent = nickname;
  document.getElementById('passwordDisplay').textContent    = hackerPassword;
  document.getElementById('studentScore').textContent       = '0';

  App.goto('studentLobby');

  // Show password overlay
  setTimeout(() => {
    document.getElementById('passwordOverlay').classList.remove('hidden');
  }, 400);
});

socket.on('student:correct_answer', ({ chests }) => {
  stopTimer();
  state.questionActive = false;
  Student.renderChests(chests);
});

socket.on('student:wrong_answer', () => {
  stopTimer();
  state.questionActive = false;
  document.getElementById('waitingTitle').textContent   = 'WRONG';
  document.getElementById('waitingSubtext').textContent = '0 points earned. Better luck next round!';
  App.goto('studentWaiting');
});

socket.on('student:chest_result', ({ type, label, icon, delta, newScore }) => {
  Student.showCinematic(type, label, icon, () => {
    state.score = newScore;
    document.getElementById('resultIcon').textContent    = icon;
    document.getElementById('resultTitle').textContent   = label;
    document.getElementById('resultSubtext').textContent =
      delta > 0 ? `+${delta} points earned!` : `${delta} points lost!`;
    document.getElementById('resultScore').textContent   = newScore;
    App.goto('studentResult');
  });
});

socket.on('student:hack_initiated', ({ targetNickname, hackOptions, correctPassword }) => {
  state.hackTarget          = targetNickname;
  state.hackOptions         = hackOptions;
  state.hackCorrectPassword = correctPassword;

  // Show cinematic first, then hack view
  Student.showCinematic('hack', 'HACK PROTOCOL', '⚡', () => {
    document.getElementById('hackTargetName').textContent = `🎯 ${targetNickname}`;
    const optContainer = document.getElementById('hackOptions');
    optContainer.innerHTML = hackOptions.map(opt => `
      <button class="hack-btn" onclick="submitHack('${opt}')">${opt}</button>
    `).join('');
    Matrix.start();
    App.goto('hack');
  });
});

socket.on('student:hack_result', ({ success, stolen, penalty, newScore, targetNickname }) => {
  Matrix.stop();
  state.score = newScore;
  if (success) {
    App.showToast(`💀 BREACH SUCCESS! Drained ${stolen} pts from ${targetNickname}`, 'good');
    document.getElementById('resultIcon').textContent    = '💀';
    document.getElementById('resultTitle').textContent   = 'BREACH SUCCESSFUL';
    document.getElementById('resultSubtext').textContent = `Drained ${stolen} points from ${targetNickname}!`;
  } else {
    App.showToast('🔥 FIREWALL! Hack failed. -10 pts', 'hack');
    document.getElementById('resultIcon').textContent    = '🔥';
    document.getElementById('resultTitle').textContent   = 'FIREWALL ALERT';
    document.getElementById('resultSubtext').textContent = `Hack failed! Lost ${penalty} points.`;
  }
  document.getElementById('resultScore').textContent = newScore;
  App.goto('studentResult');
});

socket.on('student:hacked_notification', ({ attackerNickname, stolen }) => {
  App.showToast(`⚠ BREACHED by ${attackerNickname}! Lost ${stolen} pts`, 'hack');
});

// ══════════════════════════════════════════════════════════════════════
//  UNIFIED GAME EVENT HANDLERS (role-aware)
// ══════════════════════════════════════════════════════════════════════

socket.on('game:question', (data) => {
  stopTimer();
  Matrix.stop();
  if (state.role === 'teacher') {
    App.goto('teacherQuestion');
    Teacher.renderQuestion(data);
  } else if (state.role === 'student') {
    Student.renderQuestion(data);
  }
});

socket.on('game:reveal', ({ correctIndex, leaderboard }) => {
  stopTimer();
  if (state.role === 'teacher') {
    // Highlight correct answer on teacher board
    const options = document.querySelectorAll('#teacherOptionsGrid .option-btn');
    options.forEach((btn, i) => {
      btn.classList.toggle('correct', i === correctIndex);
    });
    document.getElementById('nextQBtn').disabled = false;
    setTimeout(() => {
      renderLeaderboard('teacherLeaderboard', leaderboard);
      App.goto('teacherLeaderboard');
    }, 2000);
  } else if (state.role === 'student') {
    renderLeaderboard('studentLeaderboard', leaderboard);
    App.goto('studentLeaderboard');
  }
});

socket.on('game:podium', ({ leaderboard }) => {
  Matrix.stop();
  if (state.role === 'teacher') {
    renderPodium('teacherPodium', leaderboard);
    renderLeaderboard('teacherFinalLb', leaderboard);
    App.goto('teacherPodium');
  } else if (state.role === 'student') {
    renderPodium('studentPodium', leaderboard);
    renderLeaderboard('studentFinalLb', leaderboard);
    App.goto('studentPodium');
  }
});

// ── Hack Submission (global for inline handler) ────────────────────
function submitHack(password) {
  document.querySelectorAll('.hack-btn').forEach(b => b.disabled = true);
  socket.emit('student:hack_attempt', { guessedPassword: password });
}

// ── Error Handling ────────────────────────────────────────────────────
socket.on('error', ({ message }) => {
  if (state.role === 'teacher') App.showStatus('teacherSetupStatus', message, 'error');
  else App.showStatus('joinStatus', message, 'error');
  App.showToast('⚠ ' + message, 'hack');
});

socket.on('room:closed', () => {
  App.showToast('⚠ Game room was closed by the teacher.', 'hack');
  setTimeout(() => location.reload(), 2500);
});

socket.on('disconnect', () => {
  App.showToast('⚠ Connection lost. Reconnecting...', 'hack');
});

// ── Connection lifecycle ──────────────────────────────────────────────
socket.on('connect', () => {
  console.log('[WS] Connected:', socket.id);
});
