// Garuda Kickoff — bootstrap, game loop dan state machine pertandingan.
//
// State: menu -> playing <-> paused, playing -> goal (selebrasi) -> playing,
// playing -> fulltime -> playing (main lagi).
// ?scene=kickoff|play|goal|fulltime (+ &seed=N) memotret state asli game untuk screenshot.

import { BALL_RADIUS, createBall, kickBall, normalize, stepBall } from './physics.js';
import {
  CONTROL_SWITCH_RANGE,
  createTeams,
  nearestPlayer,
  resetPositions,
  stepPlayers,
  separatePlayers,
} from './players.js';
import { createCrowd, drawGame } from './render.js';
import { createAudio } from './audio.js';
import { ACTION_CONFIRM, ACTION_KICK, ACTION_PAUSE, createInput } from './input.js';

const STEP = 1 / 60;
const MAX_FRAME = 0.25;
const MATCH_SECONDS = 120; // durasi nyata; jam tampil sebagai 90:00 terkompresi
const GOAL_CELEBRATION = 2.8; // detik banner GOAL + sorakan
const GOAL_HALF = 70;

const PITCH = { left: 60, top: 70, right: 900, bottom: 530, width: 840, height: 460, cx: 480, cy: 300 };

const params = new URLSearchParams(window.location.search);
const sceneParam = params.get('scene');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : (Date.now() % 4294967296);

/** PRNG kecil agar penonton (crowd) stabil antar pemotretan dengan seed yang sama. */
function mulberry32(a) {
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
const scoreHomeEl = document.getElementById('score-home');
const scoreAwayEl = document.getElementById('score-away');
const clockEl = document.getElementById('clock');
const halfEl = document.getElementById('half');
const bannerEl = document.getElementById('banner');
const bannerTextEl = document.getElementById('banner-text');
const menuEl = document.getElementById('menu');
const fulltimeEl = document.getElementById('fulltime');
const resultLineEl = document.getElementById('result-line');
const verdictEl = document.getElementById('verdict');
const statsEl = document.getElementById('stats');
const staminaFillEl = document.getElementById('stamina-fill');

const audio = createAudio();
const crowd = createCrowd(PITCH, mulberry32(seed));
const teams = createTeams(PITCH);

const game = {
  state: 'menu', // menu | playing | goal | paused | fulltime
  ball: createBall(480, 300),
  carrier: null,
  controlled: teams.home[3],
  scoreHome: 0,
  scoreAway: 0,
  elapsed: 0,
  goalTimer: 0,
  excitement: 0,
  time: 0,
  shotsHome: 0,
  shotsAway: 0,
  passes: 0,
  lastGoalScorer: null,
  aiDecisionTimer: 0,
  kickoffTeam: 'home',
};

// Pegangan debug untuk playtest otomatis (tidak memengaruhi permainan).
window.__garuda = game;

function announce(message) {
  statusEl.textContent = message;
}

/** Jam tampil: 120 detik nyata dipetakan ke 90:00. */
function formatClock(elapsed) {
  const total = Math.min(5400, Math.floor((elapsed / MATCH_SECONDS) * 5400));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

/** Perbarui scoreboard DOM + bar stamina pemain yang dikontrol. */
function syncHud() {
  scoreHomeEl.textContent = String(game.scoreHome);
  scoreAwayEl.textContent = String(game.scoreAway);
  clockEl.textContent = formatClock(game.elapsed);
  halfEl.textContent = game.elapsed < MATCH_SECONDS / 2 ? 'BABAK 1' : 'BABAK 2';
  if (game.controlled) {
    staminaFillEl.style.width = `${Math.round(game.controlled.stamina)}%`;
  }
}

function showBanner(text) {
  bannerTextEl.textContent = text;
  bannerEl.classList.remove('hidden');
}
function hideBanner() {
  bannerEl.classList.add('hidden');
}

/** Mulai (atau ulangi) pertandingan dari kickoff. */
function startMatch() {
  resetPositions(teams);
  game.ball = createBall(480, 300);
  game.carrier = null;
  game.scoreHome = 0;
  game.scoreAway = 0;
  game.elapsed = 0;
  game.goalTimer = 0;
  game.excitement = 0;
  game.shotsHome = 0;
  game.shotsAway = 0;
  game.passes = 0;
  game.kickoffTeam = 'home';
  game.controlled = teams.home[3];
  game.state = 'playing';
  menuEl.classList.add('hidden');
  fulltimeEl.classList.add('hidden');
  hideBanner();
  audio.unlock();
  audio.whistle(true);
  announce('Pertandingan dimulai. Garuda Merah melawan Komodo Biru.');
  syncHud();
}

/** Kickoff ulang sesudah gol: tim yang kebobolan memegang bola. */
function resetKickoff(concededSide) {
  resetPositions(teams);
  game.ball = createBall(480, 300);
  const team = concededSide === 'home' ? teams.home : teams.away;
  const striker = team[3];
  game.carrier = striker;
  striker.hasBall = true;
  game.controlled = concededSide === 'home' ? striker : teams.home[3];
  game.kickoffTeam = concededSide;
  game.state = 'playing';
  hideBanner();
  syncHud();
}

/** Pilih rekan terbaik untuk diumpan: maju ke depan, searah gerak, dan terbuka. */
function choosePassTarget(from, team, preferDir) {
  const attackX = from.side === 'home' ? PITCH.right : PITCH.left;
  let best = null;
  let bestScore = -Infinity;
  for (const mate of team) {
    if (mate === from || mate.role === 'GK') continue;
    const dx = mate.x - from.x;
    const dy = mate.y - from.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 30) continue;
    const forward = ((mate.x - from.x) * (attackX - from.x)) / Math.max(1, Math.abs(attackX - from.x));
    const dir = normalize(dx, dy);
    const align = preferDir ? dir.x * preferDir.x + dir.y * preferDir.y : 0.5;
    // Lawan terdekat ke rekan itu: makin jauh makin terbuka.
    let nearestOpp = Infinity;
    const foes = from.side === 'home' ? teams.away : teams.home;
    for (const foe of foes) nearestOpp = Math.min(nearestOpp, Math.hypot(foe.x - mate.x, foe.y - mate.y));
    const score = forward * 0.9 + align * 0.7 + Math.min(nearestOpp, 160) / 160 - dist / 900;
    if (score > bestScore) {
      bestScore = score;
      best = mate;
    }
  }
  return best;
}

/** Umpan dari pemain ke rekan (atau tendangan jauh bila tidak ada rekan bagus). */
function doPass(from) {
  const team = from.side === 'home' ? teams.home : teams.away;
  const target = choosePassTarget(from, team, { x: from.faceX, y: from.faceY });
  from.hasBall = false;
  game.carrier = null;
  game.passes += 1;
  if (!target) {
    kickBall(game.ball, from.faceX, from.faceY, 420, 40);
    audio.kick(0.8);
    return;
  }
  const dx = target.x - game.ball.x;
  const dy = target.y - game.ball.y;
  const dist = Math.hypot(dx, dy);
  const dir = normalize(dx, dy, from.faceX, from.faceY);
  kickBall(game.ball, dir.x, dir.y, Math.min(560, Math.max(300, dist * 1.9)), 50);
  from.kickCooldown = 0.45;
  audio.pass();
}

/** Tembakan ke gawang lawan: arahkan ke tiang jauh, bola melambung. */
function doShoot(from) {
  const goalX = from.side === 'home' ? PITCH.right : PITCH.left;
  const cy = 300;
  const farPost = from.y < cy ? cy + GOAL_HALF - 18 : cy - GOAL_HALF + 18;
  const dir = normalize(goalX - game.ball.x, farPost - game.ball.y, from.faceX, from.faceY);
  from.hasBall = false;
  game.carrier = null;
  kickBall(game.ball, dir.x, dir.y, 640, 300);
  from.kickCooldown = 0.5;
  if (from.side === 'home') game.shotsHome += 1;
  else game.shotsAway += 1;
  audio.kick(1);
}

/** Spasi: tembak bila dekat gawang lawan, kalau tidak umpan. */
function handleKick(from) {
  if (!from || from.kickCooldown > 0) return;
  if (game.carrier !== from) {
    // Tidak menguasai bola tapi dekat: tendang bola lepas ke arah hadap.
    const d = Math.hypot(game.ball.x - from.x, game.ball.y - from.y);
    if (d < 44 && game.ball.z < 30) {
      kickBall(game.ball, from.faceX, from.faceY, 380, 60);
      audio.kick(0.7);
    }
    return;
  }
  const goalX = from.side === 'home' ? PITCH.right : PITCH.left;
  const distGoal = Math.hypot(goalX - game.ball.x, 300 - game.ball.y);
  if (distGoal < 270) doShoot(from);
  else doPass(from);
}

/** Klik mouse: umpan/tembak ke arah titik klik (tembakan bila titik dekat gawang lawan). */
function handleWorldClick(point) {
  const from = game.controlled;
  if (!from || game.carrier !== from || from.kickCooldown > 0) return;
  const goalX = from.side === 'home' ? PITCH.right : PITCH.left;
  const nearGoal = Math.hypot(goalX - point.x, 300 - point.y) < 120;
  const dir = normalize(point.x - game.ball.x, point.y - game.ball.y, from.faceX, from.faceY);
  const dist = Math.hypot(point.x - game.ball.x, point.y - game.ball.y);
  from.hasBall = false;
  game.carrier = null;
  if (nearGoal) {
    kickBall(game.ball, dir.x, dir.y, 640, 300);
    game.shotsHome += 1;
    audio.kick(1);
  } else {
    kickBall(game.ball, dir.x, dir.y, Math.min(560, Math.max(300, dist * 1.9)), 50);
    game.passes += 1;
    audio.pass();
  }
  from.kickCooldown = 0.45;
}

/** Cek apakah ada pemain yang merebut bola lepas, dan tekel pada pembawa bola. */
function handlePossession() {
  const ball = game.ball;
  if (game.carrier) {
    const carrier = game.carrier;
    // Bola menempel di kaki pembawa.
    ball.x = carrier.x + carrier.faceX * 17;
    ball.y = carrier.y + carrier.faceY * 17;
    ball.z = 0;
    ball.vx = 0;
    ball.vy = 0;
    ball.vz = 0;
    // Tekel: lawan yang menempel pembawa membuat bola lepas.
    const foes = carrier.side === 'home' ? teams.away : teams.home;
    for (const foe of foes) {
      if (foe.kickCooldown > 0) continue;
      if (Math.hypot(foe.x - carrier.x, foe.y - carrier.y) < 17) {
        carrier.hasBall = false;
        game.carrier = null;
        const dir = normalize(ball.x - foe.x, ball.y - foe.y, carrier.faceX, carrier.faceY);
        kickBall(ball, dir.x, dir.y, 170, 30);
        foe.kickCooldown = 0.5;
        carrier.kickCooldown = 0.4;
        audio.kick(0.5);
        return;
      }
    }
    return;
  }
  // Bola lepas: pemain terdekat yang menyentuhnya menguasai bola.
  if (ball.z > 26) return;
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 520) return; // terlalu keras untuk dikontrol langsung
  for (const team of [teams.home, teams.away]) {
    for (const p of team) {
      if (p.kickCooldown > 0) continue;
      if (Math.hypot(p.x - ball.x, p.y - ball.y) < CONTROL_SWITCH_RANGE) {
        p.hasBall = true;
        game.carrier = p;
        ball.vx = 0;
        ball.vy = 0;
        ball.vz = 0;
        return;
      }
    }
  }
}

/** Keputusan AI untuk pembawa bola lawan (dan kiper yang memegang bola). */
function stepAiCarrier(dt) {
  const carrier = game.carrier;
  if (!carrier || carrier.side === 'home') return;
  game.aiDecisionTimer -= dt;
  const goalX = PITCH.left;
  const distGoal = Math.hypot(goalX - game.ball.x, 300 - game.ball.y);
  const pressed = nearestPlayer(teams.home, game.ball.x, game.ball.y, true);
  const pressDist = pressed ? Math.hypot(pressed.x - game.ball.x, pressed.y - game.ball.y) : Infinity;

  if (carrier.role === 'GK') {
    // Kiper langsung menendang jauh ke depan.
    if (game.aiDecisionTimer <= 0) {
      carrier.hasBall = false;
      game.carrier = null;
      kickBall(game.ball, 1, (Math.random() - 0.5) * 0.8, 520, 180);
      carrier.kickCooldown = 0.5;
      audio.kick(0.9);
      game.aiDecisionTimer = 1;
    }
    return;
  }
  if (game.aiDecisionTimer > 0) return;
  if (distGoal < 300 && Math.random() < 0.75) {
    doShoot(carrier);
  } else if (pressDist < 46 && Math.random() < 0.8) {
    doPass(carrier);
  } else if (distGoal < 200) {
    doShoot(carrier);
  }
  game.aiDecisionTimer = 0.55;
}

/** Ganti kontrol otomatis ke pemain Garuda terdekat dengan bola saat bertahan. */
function autoSwitchControl() {
  if (game.carrier && game.carrier.side === 'home') {
    game.controlled = game.carrier;
    return;
  }
  const closest = nearestPlayer(teams.home, game.ball.x, game.ball.y, true);
  if (closest && (!game.controlled || game.controlled.role === 'GK')) {
    game.controlled = closest;
  } else if (closest && game.controlled !== closest) {
    // Pindah kontrol bila pemain lain jauh lebih dekat ke bola.
    const dControlled = Math.hypot(game.controlled.x - game.ball.x, game.controlled.y - game.ball.y);
    const dClosest = Math.hypot(closest.x - game.ball.x, closest.y - game.ball.y);
    if (dClosest + 60 < dControlled) game.controlled = closest;
  }
}

function onGoal(scorerSide) {
  if (scorerSide === 'home') game.scoreHome += 1;
  else game.scoreAway += 1;
  game.lastGoalScorer = scorerSide;
  game.state = 'goal';
  game.goalTimer = GOAL_CELEBRATION;
  game.excitement = 1;
  const text = scorerSide === 'home' ? 'GOOOL! GARUDA!' : 'GOL KOMODO...';
  showBanner(text);
  audio.cheer();
  audio.whistle(false);
  announce(
    scorerSide === 'home'
      ? `Gol! Garuda Merah mencetak gol. Skor ${game.scoreHome} - ${game.scoreAway}.`
      : `Gol Komodo Biru. Skor ${game.scoreHome} - ${game.scoreAway}.`,
  );
  syncHud();
}

function onFullTime() {
  game.state = 'fulltime';
  game.excitement = 0.25;
  audio.whistle(true);
  const home = game.scoreHome;
  const away = game.scoreAway;
  resultLineEl.textContent = `Garuda Merah ${home} - ${away} Komodo Biru`;
  verdictEl.textContent =
    home > away
      ? 'GARUDA MENANG! Merah membanggakan!'
      : home < away
        ? 'Komodo Biru menang. Ayo balas di laga berikut!'
        : 'IMBANG! Laga sengit sampai akhir.';
  statsEl.innerHTML =
    `<span>Tembakan Garuda<b>${game.shotsHome}</b></span>` +
    `<span>Tembakan Komodo<b>${game.shotsAway}</b></span>` +
    `<span>Umpan berhasil<b>${game.passes}</b></span>`;
  fulltimeEl.classList.remove('hidden');
  announce(`Full-time. Skor akhir Garuda Merah ${home}, Komodo Biru ${away}.`);
  syncHud();
}

/** Satu langkah simulasi 1/60 detik. */
function step(dt) {
  game.time += dt;
  game.excitement = Math.max(0, game.excitement - dt * 0.25);

  if (game.state === 'goal') {
    game.goalTimer -= dt;
    // Bola tetap bergulir pelan di dalam gawang selama selebrasi — tanpa deteksi gol
    // lagi, supaya satu gol tidak terhitung dua kali; tahan di dalam jaring.
    game.ball.x += game.ball.vx * dt;
    game.ball.y += game.ball.vy * dt;
    game.ball.vx *= Math.pow(0.985, dt * 60);
    game.ball.vy *= Math.pow(0.985, dt * 60);
    if (game.ball.x > PITCH.right + 16) {
      game.ball.x = PITCH.right + 16;
      game.ball.vx = -Math.abs(game.ball.vx) * 0.4;
    }
    if (game.ball.x < PITCH.left - 16) {
      game.ball.x = PITCH.left - 16;
      game.ball.vx = Math.abs(game.ball.vx) * 0.4;
    }
    if (game.goalTimer <= 0) resetKickoff(game.lastGoalScorer === 'home' ? 'away' : 'home');
    return;
  }
  if (game.state !== 'playing') return;

  game.elapsed += dt;
  const move = input.moveVector();
  stepPlayers(teams, game.ball, game.carrier, game.controlled, move, PITCH, dt);
  separatePlayers(teams);
  handlePossession();
  stepAiCarrier(dt);
  autoSwitchControl();

  if (!game.carrier) {
    const scorer = stepBall(game.ball, dt, PITCH);
    if (scorer) {
      onGoal(scorer);
      return;
    }
  }
  if (game.elapsed >= MATCH_SECONDS) onFullTime();
}

/** Gambar frame + sinkronkan HUD. */
function draw() {
  drawGame(ctx, {
    pitch: PITCH,
    teams,
    ball: game.ball,
    crowd,
    controlled: game.controlled,
    excitement: game.excitement,
    time: game.time,
    paused: game.state === 'paused',
  });
  syncHud();
}

const input = createInput(canvas, (point) => {
  if (game.state === 'playing') handleWorldClick(point);
});

document.getElementById('start-btn').addEventListener('click', () => startMatch());
document.getElementById('again-btn').addEventListener('click', () => startMatch());

function handleActions() {
  const actions = input.takeActions();
  if (actions & ACTION_KICK) {
    audio.unlock();
    if (game.state === 'menu' || game.state === 'fulltime') startMatch();
    else if (game.state === 'playing') handleKick(game.controlled);
  }
  if (actions & ACTION_CONFIRM) {
    if (game.state === 'menu' || game.state === 'fulltime') startMatch();
    else if (game.state === 'paused') game.state = 'playing';
  }
  if (actions & ACTION_PAUSE) {
    if (game.state === 'playing') {
      game.state = 'paused';
      announce('Jeda.');
    } else if (game.state === 'paused') {
      game.state = 'playing';
      announce('Lanjut.');
    }
  }
  const click = input.takeClick();
  if (click && (game.state === 'menu' || game.state === 'fulltime')) {
    // Klik di luar tombol pada overlay tidak memulai; tombol yang memulai.
    void click;
  }
}

function runGame() {
  let accumulator = 0;
  let last = performance.now();
  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    while (accumulator >= STEP) {
      step(STEP);
      accumulator -= STEP;
    }
    draw();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && game.state === 'playing') game.state = 'paused';
  });
  announce('Garuda Kickoff. Tekan Spasi atau klik Mulai Pertandingan.');
  requestAnimationFrame(frame);
}

// ---- Staging scene untuk screenshot: state asli game, di-seed lewat ?scene= ----

function placeMidfieldBattle() {
  // Aksi tengah lapangan: bola melambung pelan, pemain kedua tim di sekitarnya.
  game.ball = createBall(520, 290);
  kickBall(game.ball, -0.6, 0.35, 300, 120);
  teams.home[3].x = 470; teams.home[3].y = 305;
  teams.home[4].x = 620; teams.home[4].y = 210;
  teams.home[1].x = 300; teams.home[1].y = 190;
  teams.home[2].x = 310; teams.home[2].y = 420;
  teams.home[0].x = 94; teams.home[0].y = 300;
  teams.away[3].x = 560; teams.away[3].y = 265;
  teams.away[4].x = 660; teams.away[4].y = 380;
  teams.away[1].x = 700; teams.away[1].y = 200;
  teams.away[2].x = 690; teams.away[2].y = 430;
  teams.away[0].x = 866; teams.away[0].y = 300;
  game.controlled = teams.home[3];
  game.excitement = 0.2;
}

function stageShot(name) {
  if (name === 'kickoff') {
    resetPositions(teams);
    game.ball = createBall(480, 300);
    game.scoreHome = 0;
    game.scoreAway = 0;
    game.elapsed = 0;
    game.state = 'menu';
    menuEl.classList.remove('hidden');
  } else if (name === 'play') {
    menuEl.classList.add('hidden');
    fulltimeEl.classList.add('hidden');
    game.scoreHome = 1;
    game.scoreAway = 0;
    game.elapsed = 41; // ~31 menit di jam terkompresi
    game.state = 'playing';
    placeMidfieldBattle();
  } else if (name === 'goal') {
    menuEl.classList.add('hidden');
    fulltimeEl.classList.add('hidden');
    game.scoreHome = 2;
    game.scoreAway = 0;
    game.elapsed = 78; // ~58 menit
    game.state = 'goal';
    game.goalTimer = GOAL_CELEBRATION;
    game.excitement = 1;
    // Bola di dalam gawang kanan, penyerang merayakan di dekatnya.
    game.ball = createBall(884, 296);
    game.ball.vx = 60;
    game.ball.z = 0;
    teams.home[3].x = 800; teams.home[3].y = 260;
    teams.home[4].x = 760; teams.home[4].y = 350;
    teams.home[1].x = 560; teams.home[1].y = 200;
    teams.home[2].x = 540; teams.home[2].y = 420;
    teams.home[0].x = 94; teams.home[0].y = 300;
    teams.away[3].x = 700; teams.away[3].y = 300;
    teams.away[4].x = 640; teams.away[4].y = 400;
    teams.away[1].x = 720; teams.away[1].y = 180;
    teams.away[2].x = 700; teams.away[2].y = 450;
    teams.away[0].x = 880; teams.away[0].y = 330;
    game.controlled = teams.home[3];
    showBanner('GOOOL! GARUDA!');
  } else if (name === 'fulltime') {
    menuEl.classList.add('hidden');
    game.scoreHome = 2;
    game.scoreAway = 1;
    game.shotsHome = 9;
    game.shotsAway = 6;
    game.passes = 23;
    game.elapsed = MATCH_SECONDS;
    game.state = 'fulltime';
    placeMidfieldBattle();
    resultLineEl.textContent = 'Garuda Merah 2 - 1 Komodo Biru';
    verdictEl.textContent = 'GARUDA MENANG! Merah membanggakan!';
    statsEl.innerHTML =
      '<span>Tembakan Garuda<b>9</b></span>' +
      '<span>Tembakan Komodo<b>6</b></span>' +
      '<span>Umpan berhasil<b>23</b></span>';
    fulltimeEl.classList.remove('hidden');
  } else {
    return false;
  }
  syncHud();
  let painted = 0;
  function paint() {
    draw();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
  return true;
}

if (sceneParam) {
  if (!stageShot(sceneParam)) runGame();
} else {
  runGame();
}
