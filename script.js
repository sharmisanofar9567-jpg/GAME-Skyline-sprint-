/* ==========================================
   SKYLINE SPRINT - ROOFTOP RUNNER
   Vanilla JavaScript / HTML5 Canvas
========================================== */

(() => {
"use strict";

// DOM
const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const canvas = $("#game");
const ctx = canvas.getContext("2d", { alpha: false });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const SAVE_KEY = "skyline-sprint-save-v2";

// CHARACTERS
const RUNNERS = [
  { name: "Classic Runner", price: 0, color: "#58d8f4", trim: "#fff2a0", icon: "⚡", speed: 250, jump: 535, accel: 950, ability: "Balanced runner" },
  { name: "Speed Runner", price: 200, color: "#ffb64c", trim: "#ffe3be", icon: "➤", speed: 292, jump: 520, accel: 1075, ability: "Extra speed" },
  { name: "Super Runner", price: 400, color: "#b87bff", trim: "#ffdcf7", icon: "★", speed: 270, jump: 610, accel: 960, ability: "Super jump" },
  { name: "Ninja Runner", price: 600, color: "#222e55", trim: "#e982e8", icon: "✦", speed: 280, jump: 590, accel: 1100, ability: "Air control" },
  { name: "Fire Runner", price: 800, color: "#ff644e", trim: "#ffc562", icon: "◆", speed: 305, jump: 550, accel: 1150, ability: "Fire dash" },
  { name: "Shadow Runner", price: 1000, color: "#685b9c", trim: "#d3c2ff", icon: "☾", speed: 290, jump: 600, accel: 1100, ability: "Smaller hitbox" },
  { name: "Cyber Runner", price: 1500, color: "#1cd9b1", trim: "#e8fcff", icon: "◈", speed: 315, jump: 585, accel: 1300, ability: "Coin magnet" },
  { name: "Legend Runner", price: 2000, color: "#ffd25f", trim: "#fff5d5", icon: "♛", speed: 330, jump: 635, accel: 1400, ability: "Legend boost" }
];

const UPGRADE_NAMES = [
  "Speed",
  "Jump",
  "Acceleration",
  "Special"
];

// SAVE SYSTEM
function defaultSave() {
  return {
    version: 2,
    coins: 0,
    highest: 1,
    completed: [],
    rewards: [],
    owned: [0],
    selected: 0,
    upgrades: {},
    scores: {},
    sound: true,
    music: true
  };
}

function normalizeSave(data) {
  const d = defaultSave();
  if (!data || typeof data !== "object") return d;

  d.coins = Number.isSafeInteger(data.coins)
    ? clamp(data.coins, 0, 1000000000) : 0;

  d.completed = Array.isArray(data.completed)
    ? [...new Set(data.completed.filter(x => Number.isInteger(x) && x >= 1 && x <= 9999))]
    : [];

  d.rewards = Array.isArray(data.rewards)
    ? [...new Set(data.rewards.filter(x => Number.isInteger(x) && x >= 1 && x <= 9999))]
    : [];

  d.highest = Number.isInteger(data.highest)
    ? clamp(data.highest, 1, 10000) : 1;

  d.highest = Math.max(
    d.highest,
    ...d.completed.map(x => Math.min(10000, x + 1))
  );

  d.owned = Array.isArray(data.owned)
    ? [...new Set([0, ...data.owned.filter(x =>
        Number.isInteger(x) && x >= 0 && x < RUNNERS.length
      )])]
    : [0];

  d.selected = d.owned.includes(data.selected)
    ? data.selected : 0;

  if (data.upgrades && typeof data.upgrades === "object") {
    for (const [key, arr] of Object.entries(data.upgrades)) {
      const id = Number(key);
      if (id >= 0 && id < RUNNERS.length && Array.isArray(arr)) {
        d.upgrades[id] = Array.from(
          { length: 4 },
          (_, i) => clamp(Number.isInteger(arr[i]) ? arr[i] : 0, 0, 5)
        );
      }
    }
  }

  if (data.scores && typeof data.scores === "object") {
    for (const [key, value] of Object.entries(data.scores)) {
      if (/^\d+$/.test(key) && Number.isFinite(value) && value >= 0) {
        d.scores[key] = Math.floor(value);
      }
    }
  }

  d.sound = typeof data.sound === "boolean" ? data.sound : true;
  d.music = typeof data.music === "boolean" ? data.music : true;
  return d;
}

function loadSave() {
  try {
    return normalizeSave(JSON.parse(localStorage.getItem(SAVE_KEY)));
  } catch (error) {
    console.warn("Save data could not be loaded:", error);
    return defaultSave();
  }
}

let save = loadSave();
let state = "home";
let currentLevel = 1;
let game = null;

let W = 960, H = 540, DPR = 1, scale = 1;
let now = 0, last = 0;
let keys = {};
let jumpQueued = false;
let toastTimer = null;

const joy = {
  id: null,
  x: 0,
  y: 0,
  upLatched: false
};

function persist() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(save));
  } catch (error) {
    console.error("LocalStorage save failed:", error);
  }
}

function updateWallet() {
  $("#wallet-value").textContent = save.coins.toLocaleString();
}

function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 1650);
}

// SCREEN MANAGEMENT
function show(name) {
  state = name;

  $$(".screen").forEach(el => {
    el.classList.toggle("active", el.id === name);
  });

  const gameplay = name === "playing" || name === "pause";

  $("#hud").classList.toggle("hidden", !gameplay);
  $("#controls").classList.toggle("hidden", name !== "playing");
  $("#wallet").classList.toggle("hidden", gameplay);

  updateWallet();

  if (name === "levels") renderLevels();
  if (name === "shop" || name === "characters") renderRunners(name);
  if (name === "upgrades") renderUpgrades();
  if (name === "settings") renderSettings();

  musicClock = 0;
}

// LEVEL SELECTION
function renderLevels() {
  const count = Math.max(5, save.highest + 2);

  $("#level-summary").textContent =
    `Highest unlocked: Level ${save.highest} • Courses cleared: ${save.completed.length}`;

  $("#level-grid").innerHTML = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    const done = save.completed.includes(n);
    const locked = n > save.highest;

    return `
      <button class="level-card ${done ? "done" : locked ? "locked" : ""}"
              data-level="${n}" ${locked ? "disabled" : ""}>
        <b>${locked ? "🔒" : n}</b>
        <small>${done ? "★ COMPLETED" : locked ? "LOCKED" : "▶ PLAY"}</small>
      </button>
    `;
  }).join("");
}

// CHARACTER STATISTICS
function getUpgrades(id = save.selected) {
  return save.upgrades[id] || [0, 0, 0, 0];
}

function getStats(id = save.selected) {
  const c = RUNNERS[id];
  const u = getUpgrades(id);

  return {
    speed: c.speed * (1 + 0.045 * u[0]) *
      (id === 1 ? 1.10 : id === 7 ? 1.07 : 1),

    jump: c.jump * (1 + 0.048 * u[1]) *
      (id === 2 ? 1.09 : id === 7 ? 1.04 : 1),

    accel: c.accel * (1 + 0.065 * u[2]),
    special: u[3]
  };
}

// CHARACTER SHOP
function renderRunners(mode) {
  const target = mode === "shop" ? "#shop-grid" : "#character-grid";

  $(target).innerHTML = RUNNERS.map((c, id) => {
    const owned = save.owned.includes(id);
    const selected = save.selected === id;
    const s = getStats(id);

    return `
      <div class="character-card ${selected ? "selected" : ""}">
        <div class="portrait" style="color:${c.color}">${c.icon}</div>
        <h3>${c.name}</h3>
        <p class="ability">${c.ability}</p>

        <div class="stats">
          <span>⚡ Speed ${Math.round(s.speed)}</span>
          <span>↑ Jump ${Math.round(s.jump)}</span>
          <span>➜ Accel ${Math.round(s.accel)}</span>
          <span>✶ Special Lv.${s.special}</span>
        </div>

        <button class="btn ${selected ? "subtle" : owned ? "primary" : "secondary"}"
                data-runner="${id}">
          ${selected ? "✓ SELECTED" : owned ? "SELECT" : `◉ ${c.price} · BUY`}
        </button>
      </div>
    `;
  }).join("");
}

function buyOrSelect(id) {
  if (!Number.isInteger(id) || !RUNNERS[id]) return;

  if (!save.owned.includes(id)) {
    const cost = RUNNERS[id].price;

    if (save.coins < cost) {
      toast(`Need ${cost - save.coins} more coins`);
      sfx("deny");
      return;
    }

    save.coins -= cost;
    save.owned.push(id);
    persist();
    toast(`${RUNNERS[id].name} unlocked!`);
    sfx("buy");
  }

  save.selected = id;
  persist();
  renderRunners(state);
  updateWallet();
  sfx("tap");
}

// UPGRADES
function upgradeCost(id, index) {
  return Math.round(
    (60 + id * 35 + index * 30) *
    Math.pow(1.8, getUpgrades(id)[index])
  );
}

function renderUpgrades() {
  const id = save.selected;
  const u = getUpgrades(id);
  const s = getStats(id);

  $("#upgrade-caption").textContent =
    `${RUNNERS[id].name} • Balance: ◉ ${save.coins.toLocaleString()}`;

  $("#upgrade-list").innerHTML = UPGRADE_NAMES.map((name, i) => {
    const level = u[i];
    const cost = upgradeCost(id, i);
    const value = [
      Math.round(s.speed),
      Math.round(s.jump),
      Math.round(s.accel),
      s.special
    ][i];

    const next = i === 3
      ? level + 1
      : Math.round(value * [1.045, 1.048, 1.065][i]);

    return `
      <div class="upgrade-row">
        <div>
          <h3>${name} Lv.${level}/5</h3>
          <p>${level === 5 ? `Current: ${value} · MAX` :
            `Current: ${value} → Next: ${next}`}</p>
        </div>
        <button class="btn primary" data-upgrade="${i}"
                ${level === 5 ? "disabled" : ""}>
          ${level === 5 ? "MAX" : `◉ ${cost}`}
        </button>
      </div>
    `;
  }).join("");
}

function purchaseUpgrade(index) {
  if (!Number.isInteger(index) || index < 0 || index > 3) return;

  const id = save.selected;
  const u = getUpgrades(id).slice();

  if (u[index] >= 5) return;

  const cost = upgradeCost(id, index);

  if (save.coins < cost) {
    toast(`Need ${cost - save.coins} more coins`);
    sfx("deny");
    return;
  }

  save.coins -= cost;
  u[index]++;
  save.upgrades[id] = u;

  persist();
  renderUpgrades();
  updateWallet();
  sfx("buy");
  toast(`${UPGRADE_NAMES[index]} upgraded!`);
}

function renderSettings() {
  $("#sound-toggle").textContent = save.sound ? "ON ✓" : "OFF";
  $("#music-toggle").textContent = save.music ? "ON ✓" : "OFF";
}

// AUDIO
let audio = null;
let musicClock = 0;
let musicNote = 0;
let stepClock = 0;

function ensureAudio() {
  try {
    if (!audio) {
      const AudioClass = window.AudioContext || window.webkitAudioContext;
      if (!AudioClass) return;
      audio = new AudioClass();
    }

    if (audio.state === "suspended") audio.resume();
  } catch (error) {
    audio = null;
  }
}

function tone(frequency, duration = 0.12, type = "sine", volume = 0.04, delay = 0) {
  if (!audio) return;

  const t = audio.currentTime + delay;
  const osc = audio.createOscillator();
  const gain = audio.createGain();

  osc.type = type;
  osc.frequency.setValueAtTime(frequency, t);

  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, volume), t + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);

  osc.connect(gain);
  gain.connect(audio.destination);

  osc.start(t);
  osc.stop(t + duration + 0.025);
}

function sfx(name) {
  if (!save.sound) return;

  ensureAudio();

  const notes = {
    tap: [500],
    coin: [880, 1320],
    jump: [350, 550],
    land: [160],
    fail: [250, 185, 130],
    win: [523, 659, 784, 1047],
    deny: [140],
    buy: [460, 700, 940],
    step: [95]
  };

  (notes[name] || []).forEach((f, i) => {
    tone(
      f,
      name === "win" ? 0.2 : 0.10,
      name === "step" ? "triangle" : "sine",
      name === "step" ? 0.012 : 0.045,
      i * 0.07
    );
  });
}

function tickMusic(dt) {
  if (!save.music || !audio || audio.state !== "running" ||
      state === "pause" || document.hidden) return;

  musicClock -= dt;

  if (musicClock <= 0) {
    const notes = [261.63, 329.63, 392, 493.88, 440, 392, 329.63, 293.66];
    tone(notes[musicNote++ % notes.length], 0.17, "triangle", 0.018);
    musicClock = 0.31;
  }
}

// JOYSTICK
const joystick = $("#joystick");

function resetJoy() {
  joy.id = null;
  joy.x = 0;
  joy.y = 0;
  joy.upLatched = false;
  $("#stick").style.transform = "translate(0px,0px)";
}

function moveJoy(e) {
  const r = joystick.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const limit = r.width * 0.32;

  const dx = e.clientX - cx;
  const dy = e.clientY - cy;
  const len = Math.hypot(dx, dy);
  const amount = Math.min(1, len / limit);

  joy.x = len ? dx / len * amount : 0;
  joy.y = len ? dy / len * amount : 0;

  $("#stick").style.transform =
    `translate(${joy.x * limit}px,${joy.y * limit}px)`;

  if (joy.y < -0.48 && !joy.upLatched) {
    jumpQueued = true;
    joy.upLatched = true;
  }

  if (joy.y > -0.18) joy.upLatched = false;
}

joystick.addEventListener("pointerdown", e => {
  if (state !== "playing" || joy.id !== null) return;

  e.preventDefault();
  ensureAudio();

  joy.id = e.pointerId;
  joystick.setPointerCapture(e.pointerId);
  moveJoy(e);
});

joystick.addEventListener("pointermove", e => {
  if (e.pointerId === joy.id) moveJoy(e);
});

["pointerup", "pointercancel", "lostpointercapture"].forEach(type => {
  joystick.addEventListener(type, e => {
    if (e.pointerId === joy.id) resetJoy();
  });
});

$("#jump").addEventListener("pointerdown", e => {
  e.preventDefault();
  ensureAudio();
  if (state === "playing") jumpQueued = true;
});

// KEYBOARD
window.addEventListener("keydown", e => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
    e.preventDefault();
  }

  if (!keys[e.code] && ["Space", "ArrowUp", "KeyW"].includes(e.code)) {
    jumpQueued = true;
  }

  keys[e.code] = true;

  if (e.code === "Escape") {
    if (state === "playing") pause();
    else if (state === "pause") resume();
  }
});

window.addEventListener("keyup", e => {
  keys[e.code] = false;
});

window.addEventListener("blur", () => {
  keys = {};
  resetJoy();
  if (state === "playing") pause();
});

// SEEDED RANDOM NUMBER GENERATOR
function rng(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
}

// LEVEL GENERATION
function createLevel(n) {
  const random = rng(n * 7193 + 3951);
  const platforms = [];
  const obstacles = [];
  const coins = [];

  const count = 9 + Math.min(n, 20) * 2;
  let x = -240;
  let y = H * 0.70;

  for (let i = 0; i < count; i++) {
    const width = i === 0 ? 760 : 300 + Math.floor(random() * 130);
    const mat = Math.floor(random() * 5);

    platforms.push({ x, y, w: width, mat });

    if (i > 0) {
      const chance = 0.31 + Math.min(n, 12) * 0.025;

      if (random() < chance) {
        const ox = x + 125 + random() * Math.max(35, width - 255);
        const choice = random();
        const type = choice < 0.36 ? "tank" :
                     choice < 0.66 ? "wall" : "antenna";

        const h = type === "tank" ? 49 : type === "wall" ? 36 : 55;
        const w = type === "tank" ? 54 : type === "wall" ? 32 : 24;

        obstacles.push({ x: ox, y: y - h, w, h, type });
      }
    }

    for (let k = 0; k < 4; k++) {
      const px = x + 70 + k * (width - 120) / 3;
      if (px > x + width - 25) continue;

      coins.push({
        x: px,
        y: y - 38 - (i % 3 === 1 && k === 2 ? 48 : 0),
        taken: false,
        phase: random() * Math.PI * 2
      });
    }

    const gap = 65 + Math.min(n, 12) * 3 + random() * 25;
    const delta = (random() - 0.48) * Math.min(72, 22 + n * 5);

    x += width + gap;
    y = clamp(y + delta, H * 0.48, H * 0.79);
  }

  const lastPlatform = platforms[platforms.length - 1];

  return {
    platforms,
    obstacles,
    coins,
    finish: lastPlatform.x + lastPlatform.w - 90,
    length: lastPlatform.x + lastPlatform.w
  };
}

// START LEVEL
function startLevel(n) {
  if (!Number.isInteger(n) || n < 1 || n > save.highest) return;

  currentLevel = n;
  resetJoy();
  keys = {};
  jumpQueued = false;

  const level = createLevel(n);
  const first = level.platforms[0];

  game = {
    ...level,
    player: {
      x: 60,
      y: first.y - 39,
      prevY: first.y - 39,
      vx: 0,
      vy: 0,
      w: 30,
      h: 39,
      grounded: true,
      anim: "run",
      land: 0,
      drop: 0
    },
    camera: 0,
    coinsRun: 0,
    score: 0,
    elapsed: 0,
    particles: [],
    popups: []
  };

  $("#hud-level").textContent = `LEVEL ${n}`;
  $("#hud-coins").textContent = "0";
  $("#hud-score").textContent = "0 PTS";
  $("#progress-fill").style.width = "0%";

  show("playing");
  ensureAudio();
  sfx("tap");
}

function pause() {
  if (state !== "playing") return;
  resetJoy();
  show("pause");
}

function resume() {
  if (state !== "pause") return;
  show("playing");
  last = performance.now();
}

// PARTICLES
function spawn(x, y, color, count = 10, power = 100) {
  if (!game) return;

  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = Math.random() * power;

    game.particles.push({
      x, y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - 30,
      life: 0.3 + Math.random() * 0.45,
      max: 0.75,
      color,
      r: 2 + Math.random() * 4
    });
  }

  if (game.particles.length > 150) {
    game.particles.splice(0, game.particles.length - 150);
  }
}

// COLLISIONS
function rectOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

// COIN COLLECTION
function earnCoin(coin) {
  coin.taken = true;
  game.coinsRun += 10;
  game.score += 50;
  save.coins += 10;

  persist();
  updateWallet();

  $("#hud-coins").textContent = game.coinsRun;

  spawn(coin.x, coin.y, "#ffdf72", 9, 110);

  game.popups.push({
    x: coin.x,
    y: coin.y,
    t: 0,
    text: "+10"
  });

  sfx("coin");
}

// LEVEL RESULTS
function finish(win) {
  if (state !== "playing") return;

  const g = game;
  const p = g.player;
  let reward = 0;

  if (win) {
    if (!save.rewards.includes(currentLevel)) {
      reward = 50 + currentLevel * 50;
      save.coins += reward;
      save.rewards.push(currentLevel);
    }

    if (!save.completed.includes(currentLevel)) {
      save.completed.push(currentLevel);
    }

    save.highest = Math.max(save.highest, currentLevel + 1);
    g.score += 1000 + currentLevel * 200;

    sfx("win");
    spawn(p.x, p.y, "#ffdd66", 40, 200);
  } else {
    sfx("fail");
    spawn(p.x, p.y, "#ff6b89", 25, 150);
  }

  save.scores[currentLevel] = Math.max(
    save.scores[currentLevel] || 0,
    g.score
  );

  persist();
  updateWallet();

  $("#result-title").textContent = win ? "LEVEL COMPLETED!" : "GAME OVER";
  $("#result-kicker").textContent =
    win ? "MISSION ACCOMPLISHED" : "THE SKYLINE BITES BACK";
  $("#result-mark").textContent = win ? "★" : "✕";
  $("#next-btn").classList.toggle("hidden", !win);

  const details = [
    ["TOTAL SCORE", g.score.toLocaleString()],
    ["COINS COLLECTED", `◉ ${g.coinsRun}`]
  ];

  if (win) {
    details.push(
      ["FIRST CLEAR REWARD", `◉ ${reward}`],
      ["TOTAL BALANCE", `◉ ${save.coins.toLocaleString()}`]
    );
  } else {
    details.push(
      ["BEST SCORE", (save.scores[currentLevel] || 0).toLocaleString()],
      ["TOTAL BALANCE", `◉ ${save.coins.toLocaleString()}`]
    );
  }

  $("#result-details").innerHTML = details.map(
    ([a, b]) => `<span>${a}</span><b>${b}</b>`
  ).join("");

  show("result");
}

// GAME PHYSICS
function update(dt) {
  if (!game) return;

  const g = game;
  const p = g.player;
  const s = getStats();

  g.elapsed += dt;

  const inputX = clamp(
    joy.x +
    (keys.ArrowRight || keys.KeyD ? 1 : 0) -
    (keys.ArrowLeft || keys.KeyA ? 1 : 0),
    -1, 1
  );

  const fastFall = joy.y > 0.5 || keys.ArrowDown || keys.KeyS;

  const targetSpeed = s.speed * (
    inputX < -0.2 ? 0.30 :
    inputX > 0.2
      ? 1 + inputX * (
          0.28 + 0.06 * s.special +
          (save.selected === 4 ? 0.14 : 0)
        )
      : 1
  );

  p.vx += (targetSpeed - p.vx) * Math.min(
    1,
    dt * s.accel / Math.max(180, Math.abs(targetSpeed - p.vx))
  );

  p.vx = Math.max(55, p.vx);

  if (jumpQueued) {
    if (p.grounded || p.land > 0) {
      p.vy = -s.jump;
      p.grounded = false;
      p.land = 0;

      spawn(p.x + 12, p.y + 39, "#dbf3f9", 11, 65);
      sfx("jump");
    }

    jumpQueued = false;
  }

  if (fastFall && !p.grounded) {
    p.vy += dt * (save.selected === 3 ? 1450 : 920);
  }

  p.drop = fastFall ? 0.16 : Math.max(0, p.drop - dt);

  p.prevY = p.y;
  p.x += p.vx * dt;
  p.vy += 1050 * dt;
  p.y += p.vy * dt;
  p.grounded = false;

  // PLATFORM LANDING
  if (p.vy >= 0) {
    for (const roof of g.platforms) {
      if (
        p.x + p.w > roof.x + 6 &&
        p.x < roof.x + roof.w - 6 &&
        p.prevY + p.h <= roof.y + 9 &&
        p.y + p.h >= roof.y &&
        p.drop <= 0
      ) {
        p.y = roof.y - p.h;

        if (p.vy > 170) {
          spawn(p.x + 15, roof.y - 3, "#c2edf3", 8, 60);
          sfx("land");
          p.land = 0.11;
        }

        p.vy = 0;
        p.grounded = true;
        break;
      }
    }
  }

  p.land = Math.max(0, p.land - dt);

  // OBSTACLES
  for (const obstacle of g.obstacles) {
    if (
      obstacle.x > p.x + 85 ||
      obstacle.x + obstacle.w < p.x - 85
    ) continue;

    const pad = save.selected === 5
      ? 9 + 3 * s.special : 5;

    const hitbox = {
      x: p.x + pad,
      y: p.y + 5,
      w: Math.max(0, p.w - pad * 2),
      h: p.h - 8
    };

    if (rectOverlap(hitbox, obstacle)) {
      finish(false);
      return;
    }
  }

  // COINS
  const magnet = (save.selected === 6 ? 75 : 0) + s.special * 9;

  for (const coin of g.coins) {
    if (
      coin.taken ||
      Math.abs(coin.x - p.x) > 95 + magnet
    ) continue;

    const cx = p.x + 15;
    const cy = p.y + 18;

    if (Math.hypot(coin.x - cx, coin.y - cy) < 32 + magnet) {
      earnCoin(coin);
    }
  }

  g.score += Math.round(p.vx * dt * 0.25);

  g.camera += (
    Math.max(0, p.x - W * 0.30) - g.camera
  ) * Math.min(1, dt * 5);

  // PARTICLES
  for (const fx of g.particles) {
    fx.x += fx.vx * dt;
    fx.y += fx.vy * dt;
    fx.vy += 220 * dt;
    fx.life -= dt;
  }

  g.particles = g.particles.filter(fx => fx.life > 0);

  for (const pop of g.popups) {
    pop.t += dt;
    pop.y -= 35 * dt;
  }

  g.popups = g.popups.filter(pop => pop.t < 0.8);

  stepClock -= dt;

  if (p.grounded && stepClock <= 0) {
    sfx("step");
    stepClock = 0.23;
  }

  if (p.x >= g.finish) {
    finish(true);
    return;
  }

  if (p.y > H + 170) {
    finish(false);
    return;
  }

  p.anim = p.grounded
    ? (p.land > 0 ? "land" : "run")
    : (p.vy < 0 ? "jump" : "fall");

  $("#hud-score").textContent = `${g.score.toLocaleString()} PTS`;
  $("#progress-fill").style.width =
    `${Math.round(clamp(p.x / g.finish, 0, 1) * 100)}%`;
}

// RESPONSIVE CANVAS
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);

  const width = window.innerWidth;
  const height = window.innerHeight;

  scale = width >= height
    ? Math.min(width / 960, height / 540)
    : width / 700;

  W = width / scale;
  H = height / scale;

  canvas.width = Math.round(width * DPR);
  canvas.height = Math.round(height * DPR);

  canvas.style.width = `${width}px`;
  canvas.style.height = `${height}px`;

  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
}

window.addEventListener("resize", () => {
  resize();
  if (state === "playing") pause();
});

resize();

// CANVAS UTILITIES
function rr(x, y, w, h, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fill();
}

function cloud(x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);

  rr(-50, -4, 115, 24, 13, "#ffffffa8");

  ctx.fillStyle = "#ffffffc0";

  for (const [cx, cy, r] of [
    [-10, -9, 23],
    [18, -18, 29],
    [45, -8, 21]
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

// SKY
function sky(t) {
  const gradient = ctx.createLinearGradient(0, 0, 0, H);
  gradient.addColorStop(0, "#60bffa");
  gradient.addColorStop(0.65, "#91e4f5");
  gradient.addColorStop(1, "#ffe3b5");

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = "#fff7b7";
  ctx.beginPath();
  ctx.arc(W * 0.78, H * 0.23, Math.max(34, H * 0.09), 0, Math.PI * 2);
  ctx.fill();

  for (let i = 0; i < 10; i++) {
    const x = (
      (i * 239 + t * (i % 2 + 1) * 7) % (W + 330)
    ) - 160;

    const y = H * (0.08 + (i * 73 % 36) / 100);
    cloud(x, y, 0.6 + (i % 3) * 0.35);
  }
}

// PARALLAX CITY
function background(t, camera) {
  for (let layer = 0; layer < 3; layer++) {
    const parallax = [0.08, 0.19, 0.33][layer];
    const step = [135, 110, 92][layer];
    const base = H * [0.57, 0.69, 0.79][layer];

    const offset = ((camera * parallax) % step + step) % step;

    for (let i = -1; i < Math.ceil(W / step) + 2; i++) {
      const seed =
        (i + Math.floor(camera * parallax / step)) * 13 +
        layer * 78;

      const height = (
        30 + ((seed * 41 % 83) + 83) % 83
      ) * [1.3, 1.3, 1.1][layer];

      const x = i * step - offset;

      ctx.fillStyle = ["#a6d7e5", "#70acc9", "#4b83aa"][layer];
      ctx.fillRect(x, base - height, step - 9, H - base + height);

      ctx.fillStyle = ["#d2f3f0", "#9ccedb", "#72b4ce"][layer];

      for (let a = 13; a < step - 20; a += 23) {
        for (let b = 0; b < height - 22; b += 25) {
          if ((a + b + seed) % 4 !== 0) {
            ctx.fillRect(x + a, base - height + 15 + b, 8, 13);
          }
        }
      }
    }
  }
}

// ROOFTOP
function drawRoof(roof, camera) {
  const x = roof.x - camera;
  const y = roof.y;

  if (x > W + 50 || x + roof.w < -50) return;

  const colors = [
    "#455b79", "#425d88", "#637692", "#5b648d", "#5b7897"
  ];

  const sides = [
    "#324e70", "#344d74", "#485a79", "#424d78", "#496485"
  ];

  ctx.fillStyle = colors[roof.mat];
  ctx.fillRect(x, y, roof.w, H - y + 200);

  ctx.fillStyle = sides[roof.mat];
  ctx.fillRect(x + 9, y + 20, roof.w - 19, H - y + 200);

  rr(x - 3, y - 10, roof.w + 6, 13, 3, "#223e60");
  rr(x - 3, y - 12, roof.w + 6, 6, 3, "#97bac5");

  for (let a = 24; a < roof.w - 14; a += 45) {
    for (let b = y + 33; b < H + 30; b += 45) {
      rr(x + a, b, 17, 25, 3, "#203b63");
      rr(
        x + a + 2,
        b + 2,
        9,
        13,
        2,
        (a + b) % 3 > 1 ? "#f1d998" : "#79b8db"
      );
    }
  }
}

// OBSTACLES
function drawObstacle(o, camera) {
  const x = o.x - camera;
  const y = o.y;

  if (x < -100 || x > W + 70) return;

  ctx.strokeStyle = "#2f496c";
  ctx.lineWidth = 4;

  if (o.type === "tank") {
    rr(x - 6, y + 14, o.w + 12, o.h - 15, 5, "#38597b");
    rr(x, y, o.w, 34, 10, "#b4d7da");
    rr(x, y + 8, o.w, 20, 5, "#68adbd");
    rr(x + 7, y + 31, 8, 17, 2, "#ddedf2");
    rr(x + o.w - 14, y + 31, 8, 17, 2, "#ddedf2");
  } else if (o.type === "wall") {
    rr(x, y, o.w, o.h, 3, "#c08185");
    rr(x, y, o.w, 9, 2, "#e9a2a4");
  } else {
    ctx.beginPath();
    ctx.moveTo(x + 10, y + o.h);
    ctx.lineTo(x + 10, y);
    ctx.moveTo(x, y + 15);
    ctx.lineTo(x + 21, y + 15);
    ctx.moveTo(x + 2, y + 28);
    ctx.lineTo(x + 18, y + 28);
    ctx.stroke();

    ctx.fillStyle = "#f76b79";
    ctx.beginPath();
    ctx.arc(x + 10, y, 5, 0, Math.PI * 2);
    ctx.fill();
  }
}

// COIN GRAPHICS
function drawCoin(coin, camera, t) {
  if (coin.taken) return;

  const x = coin.x - camera;
  const y = coin.y + Math.sin(t * 4 + coin.phase) * 5;

  if (x < -30 || x > W + 30) return;

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(0.85 + Math.cos(t * 6 + coin.phase) * 0.15, 1);

  ctx.shadowColor = "#ffde6b";
  ctx.shadowBlur = 15;

  ctx.fillStyle = "#ffc63f";
  ctx.beginPath();
  ctx.arc(0, 0, 12, 0, Math.PI * 2);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#fff5b0";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 8, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = "#fff5ab";
  ctx.font = "bold 13px Arial";
  ctx.textAlign = "center";
  ctx.fillText("✦", 0, 5);

  ctx.restore();
}

// ANIMATED CHARACTER
function drawRunner(x, y, t, anim, id = save.selected, size = 1) {
  const c = RUNNERS[id];

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size, size);

  const airborne = anim === "jump" || anim === "fall";
  const running = anim === "run";
  const phase = t * 14;

  const leg = running ? Math.sin(phase) * 11 : airborne ? 8 : 2;
  const arm = running ? Math.sin(phase + Math.PI) * 9 : airborne ? -7 : 2;
  const bob = running
    ? Math.abs(Math.sin(phase)) * 2
    : anim === "idle" ? Math.sin(t * 2) * 2 : 0;

  ctx.translate(0, bob);

  // Legs
  ctx.strokeStyle = "#1d315e";
  ctx.lineCap = "round";
  ctx.lineWidth = 7;
  ctx.beginPath();
  ctx.moveTo(0, -10);
  ctx.lineTo(-7 + leg, 0);
  ctx.moveTo(0, -10);
  ctx.lineTo(7 - leg, 0);
  ctx.stroke();

  // Body
  rr(-12, -34, 25, 25, 8, c.color);
  rr(-9, -32, 17, 9, 4, c.trim);

  // Arms
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.moveTo(-9, -27);
  ctx.lineTo(-16 - arm, -13);
  ctx.moveTo(10, -27);
  ctx.lineTo(17 + arm, -15);
  ctx.stroke();

  // Head
  ctx.fillStyle = c.color;
  ctx.beginPath();
  ctx.arc(0, -43, 13, 0, Math.PI * 2);
  ctx.fill();

  rr(-9, -49, 19, 8, 4, c.trim);
  rr(3, -44, 12, 6, 2, "#1a2e52");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(10, -43, 3, 2);

  // Ninja and Shadow scarf
  if (id === 3 || id === 5) {
    ctx.fillStyle = c.trim;
    ctx.beginPath();
    ctx.moveTo(-12, -41);
    ctx.lineTo(-25, -35 + Math.sin(t * 11) * 4);
    ctx.lineTo(-12, -34);
    ctx.fill();
  }

  // Fire and Legend decoration
  if (id === 4 || id === 7) {
    ctx.fillStyle = c.trim;
    ctx.beginPath();
    ctx.moveTo(-4, -58);
    ctx.lineTo(0, -68);
    ctx.lineTo(4, -57);
    ctx.fill();
  }

  // Cyber armor
  if (id === 6) {
    ctx.strokeStyle = "#9ffff9";
    ctx.lineWidth = 2;
    ctx.strokeRect(-15, -37, 30, 26);
  }

  ctx.restore();
}

// MAIN GAME RENDER
function drawGame(t) {
  if (!game) return;

  const g = game;
  const camera = g.camera;

  sky(t);
  background(t, camera);

  ctx.save();

  for (const roof of g.platforms) drawRoof(roof, camera);
  for (const o of g.obstacles) drawObstacle(o, camera);
  for (const coin of g.coins) drawCoin(coin, camera, t);

  // Finish flag
  const finishX = g.finish - camera;

  if (finishX > -30 && finishX < W + 40) {
    const roof = g.platforms[g.platforms.length - 1];

    ctx.fillStyle = "#fcda64";
    ctx.fillRect(finishX, roof.y - 130, 6, 130);

    ctx.fillStyle = "#fc627b";
    ctx.beginPath();
    ctx.moveTo(finishX + 6, roof.y - 129);
    ctx.lineTo(finishX + 77, roof.y - 108);
    ctx.lineTo(finishX + 6, roof.y - 86);
    ctx.fill();
  }

  const p = g.player;
  const px = p.x - camera;

  // Shadow
  const roofBelow = g.platforms.find(r =>
    p.x + 15 > r.x &&
    p.x + 15 < r.x + r.w &&
    r.y >= p.y + p.h - 2
  );

  if (roofBelow) {
    ctx.fillStyle = "#17294a55";
    ctx.beginPath();
    ctx.ellipse(px + 15, roofBelow.y + 5, 17, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  drawRunner(px + 15, p.y + p.h, t, p.anim);

  // Particles
  for (const fx of g.particles) {
    ctx.globalAlpha = Math.max(0, fx.life / fx.max);
    ctx.fillStyle = fx.color;
    ctx.beginPath();
    ctx.arc(fx.x - camera, fx.y, fx.r, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.globalAlpha = 1;
  ctx.font = "900 17px Nunito,Arial";
  ctx.textAlign = "center";

  for (const pop of g.popups) {
    ctx.globalAlpha = 1 - pop.t / 0.8;
    ctx.fillStyle = "#fff0a1";
    ctx.fillText(pop.text, pop.x - camera, pop.y);
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

// HOME BACKGROUND
function drawMenu(t) {
  sky(t);
  background(t, t * 60);

  const base = H * 0.87;

  ctx.fillStyle = "#294976";
  ctx.fillRect(0, base, W, H - base);

  for (let i = 0; i < 7; i++) {
    const x = (
      (i * 240 - t * 35) % (W + 320) + W + 320
    ) % (W + 320) - 130;

    rr(
      x,
      base - 75 - (i % 3) * 22,
      190,
      90 + (i % 3) * 22,
      3,
      ["#405c83", "#526e92", "#354d76"][i % 3]
    );
  }

  drawRunner(W * 0.17, base - 3, t, "run", save.selected, 1.7);
}

// MAIN LOOP
function frame(timestamp) {
  const dt = Math.min(
    0.033,
    Math.max(0, (timestamp - last) / 1000 || 0)
  );

  last = timestamp;
  now += dt;

  tickMusic(dt);

  if (state === "playing") update(dt);

  ctx.setTransform(DPR * scale, 0, 0, DPR * scale, 0, 0);

  if (
    (state === "playing" || state === "pause" || state === "result") &&
    game
  ) {
    drawGame(now);
  } else {
    drawMenu(now);
  }

  requestAnimationFrame(frame);
}

// BUTTON EVENTS
document.addEventListener("click", e => {
  const button = e.target.closest(
    "[data-action],[data-level],[data-runner],[data-upgrade]"
  );

  if (!button) return;

  ensureAudio();

  if (button.dataset.level) {
    startLevel(Number(button.dataset.level));
    return;
  }

  if (button.dataset.runner) {
    buyOrSelect(Number(button.dataset.runner));
    return;
  }

  if (button.dataset.upgrade) {
    purchaseUpgrade(Number(button.dataset.upgrade));
    return;
  }

  const action = button.dataset.action;

  if (action !== "resume") sfx("tap");

  switch (action) {
    case "home":
      resetJoy();
      game = null;
      show("home");
      break;

    case "levels":
    case "shop":
    case "characters":
    case "upgrades":
    case "settings":
      show(action);
      break;

    case "sound":
      save.sound = !save.sound;
      persist();
      renderSettings();
      break;

    case "music":
      save.music = !save.music;
      persist();
      renderSettings();
      break;

    case "pause":
      pause();
      break;

    case "resume":
      resume();
      break;

    case "restart":
    case "retry":
      startLevel(currentLevel);
      break;

    case "next":
      startLevel(currentLevel + 1);
      break;

    case "reset":
      $("#confirm").classList.remove("hidden");
      break;

    case "cancel-reset":
      $("#confirm").classList.add("hidden");
      break;

    case "confirm-reset":
      save = defaultSave();
      persist();
      $("#confirm").classList.add("hidden");
      show("home");
      toast("Progress reset");
      break;
  }
});

// AUTO PAUSE
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "playing") pause();
});

// MOBILE TOUCH SAFETY
document.addEventListener("contextmenu", e => e.preventDefault());

// START GAME ENGINE
updateWallet();
requestAnimationFrame(frame);

})();