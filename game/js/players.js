// Pemain dan AI: formasi 5v5, pergerakan rekan + lawan, pressing, stamina dan kiper.

import { distance, normalize, predictBall } from './physics.js';

export const PLAYER_RADIUS = 13;
export const BASE_SPEED = 165; // px/dtk saat jalan biasa
export const SPRINT_MULTIPLIER = 1.55;
export const STAMINA_DRAIN = 26; // per detik saat sprint
export const STAMINA_REGEN = 11; // per detik saat tidak sprint
export const CONTROL_SWITCH_RANGE = 26; // jarak bola ke pemain agar bisa dikontrol

const NAMES_HOME = ['Bima', 'Raka', 'Dimas', 'Fajar', 'Arka'];
const NAMES_AWAY = ['Kala', 'Bara', 'Nusa', 'Tara', 'Sena'];

/**
 * Satu pemain: peran menentukan posisi dasar (home) di formasi.
 * side: 'home' (Garuda Merah, menyerang ke kanan) atau 'away' (Komodo Biru).
 */
function makePlayer(side, role, hx, hy, number, name) {
  return {
    side,
    role,
    number,
    name,
    x: hx,
    y: hy,
    homeX: hx,
    homeY: hy,
    vx: 0,
    vy: 0,
    faceX: side === 'home' ? 1 : -1,
    faceY: 0,
    stamina: 100,
    sprinting: false,
    hasBall: false,
    kickCooldown: 0,
    pressTarget: null,
  };
}

/** Dua tim lengkap 5v5 di dalam lapangan pitch. */
export function createTeams(pitch) {
  const cx = pitch.cx;
  const cy = pitch.cy;
  const left = pitch.left;
  const right = pitch.right;
  const span = pitch.height * 0.32;

  const home = [
    makePlayer('home', 'GK', left + 34, cy, 1, NAMES_HOME[0]),
    makePlayer('home', 'DF', left + 200, cy - span, 2, NAMES_HOME[1]),
    makePlayer('home', 'DF', left + 200, cy + span, 3, NAMES_HOME[2]),
    makePlayer('home', 'FW', cx - 130, cy - span * 0.7, 9, NAMES_HOME[3]),
    makePlayer('home', 'FW', cx - 130, cy + span * 0.7, 10, NAMES_HOME[4]),
  ];
  const away = [
    makePlayer('away', 'GK', right - 34, cy, 1, NAMES_AWAY[0]),
    makePlayer('away', 'DF', right - 200, cy - span, 2, NAMES_AWAY[1]),
    makePlayer('away', 'DF', right - 200, cy + span, 3, NAMES_AWAY[2]),
    makePlayer('away', 'FW', cx + 130, cy - span * 0.7, 9, NAMES_AWAY[3]),
    makePlayer('away', 'FW', cx + 130, cy + span * 0.7, 10, NAMES_AWAY[4]),
  ];
  return { home, away };
}

/** Kembalikan semua pemain ke posisi kickoff (dipakai sesudah gol). */
export function resetPositions(teams) {
  for (const team of [teams.home, teams.away]) {
    for (const p of team) {
      p.x = p.homeX;
      p.y = p.homeY;
      p.vx = 0;
      p.vy = 0;
      p.hasBall = false;
      p.kickCooldown = 0;
    }
  }
}

/** Pemain terdekat dari sebuah tim ke titik (x, y); dipakai untuk ganti kontrol. */
export function nearestPlayer(team, x, y, onlyOutfield = false) {
  let best = null;
  let bestD = Infinity;
  for (const p of team) {
    if (onlyOutfield && p.role === 'GK') continue;
    const d = distance(p.x, p.y, x, y);
    if (d < bestD) {
      bestD = d;
      best = p;
    }
  }
  return best;
}

/** Kecepatan pemain saat ini: stamina rendah = lebih lambat, sprint = lebih cepat. */
export function playerSpeed(p) {
  const staminaFactor = 0.68 + 0.32 * (p.stamina / 100);
  return BASE_SPEED * staminaFactor * (p.sprinting ? SPRINT_MULTIPLIER : 1);
}

/** Gerakkan pemain menuju (tx, ty) dengan kecepatan penuh, perbarui arah hadap. */
function moveToward(p, tx, ty, dt, speedScale = 1) {
  const dir = normalize(tx - p.x, ty - p.y, p.faceX, p.faceY);
  const speed = playerSpeed(p) * speedScale;
  p.vx = dir.x * speed;
  p.vy = dir.y * speed;
  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (Math.hypot(dir.x, dir.y) > 0.01) {
    p.faceX = dir.x;
    p.faceY = dir.y;
  }
}

/** Jaga pemain tetap di dalam lapangan (kiper boleh sedikit keluar dari garis). */
function clampToPitch(p, pitch) {
  const margin = p.role === 'GK' ? 6 : 0;
  p.x = Math.max(pitch.left - margin, Math.min(pitch.right + margin, p.x));
  p.y = Math.max(pitch.top, Math.min(pitch.bottom, p.y));
}

/**
 * AI satu pemain non-kontrol.
 * ownGoalX: x gawang sendiri; attackX: x gawang lawan; ballCarrier: pemain yang sedang
 * menguasai bola (atau null bila bola lepas).
 */
function stepAiPlayer(p, ball, ballCarrier, teams, pitch, dt) {
  const ownGoalX = p.side === 'home' ? pitch.left : pitch.right;
  const attackX = p.side === 'home' ? pitch.right : pitch.left;
  const ballMoving = Math.hypot(ball.vx, ball.vy) > 60;
  const target = ballMoving ? predictBall(ball, 18) : { x: ball.x, y: ball.y };
  const myTeamHasBall = ballCarrier !== null && ballCarrier.side === p.side;
  const iHaveBall = ballCarrier === p;

  if (iHaveBall) {
    // Pembawa bola AI: giring pelan ke arah gawang lawan, cari celah.
    const ahead = { x: attackX, y: pitch.cy + (p.y - pitch.cy) * 0.4 };
    moveToward(p, ahead.x, ahead.y, dt, 0.62);
    return;
  }

  if (p.role === 'GK') {
    // Kiper: jaga garis gawang, ikuti posisi bola secara vertikal.
    const guardX = ownGoalX + (p.side === 'home' ? 26 : -26);
    const guardY = pitch.cy + (target.y - pitch.cy) * 0.42;
    const ballNear = distance(ball.x, ball.y, ownGoalX, pitch.cy) < 190;
    if (ballNear && ball.z < 30) moveToward(p, target.x, target.y, dt, 1.15);
    else moveToward(p, guardX, guardY, dt, 0.9);
    return;
  }

  if (myTeamHasBall) {
    // Rekan tanpa bola: buka ruang — geser ke depan, jaga jarak dari pembawa bola.
    const push = p.side === 'home' ? 90 : -90;
    const supportX = p.homeX + push * 0.6 + (ball.x - pitch.cx) * 0.25;
    const supportY = p.homeY + (ball.y - pitch.cy) * 0.3;
    moveToward(p, supportX, supportY, dt, 0.85);
    return;
  }

  // Lawan menguasai bola atau bola lepas: pressing.
  const isClosest = nearestPlayer(
    p.side === 'home' ? teams.home : teams.away,
    target.x,
    target.y,
    true,
  ) === p;
  if (isClosest) {
    // Pressing: kejar bola, tapi jangan sprint terus (hemat stamina).
    p.sprinting = p.stamina > 30 && distance(p.x, p.y, target.x, target.y) > 120;
    moveToward(p, target.x, target.y, dt, 1.08);
  } else {
    // Sisanya menutup ruang: kembali ke posisi antara bola dan gawang sendiri.
    const midX = p.homeX * 0.6 + target.x * 0.4;
    const midY = p.homeY * 0.6 + target.y * 0.4;
    moveToward(p, midX, midY, dt, 0.8);
  }
}

/**
 * Majukan semua pemain satu langkah.
 * controlled: pemain Garuda Merah yang sedang dikontrol input.
 * move: vektor gerak dari input (sudah dinormalisasi) + apakah sprint.
 */
export function stepPlayers(teams, ball, ballCarrier, controlled, move, pitch, dt) {
  for (const team of [teams.home, teams.away]) {
    for (const p of team) {
      p.kickCooldown = Math.max(0, p.kickCooldown - dt);
      if (p === controlled) {
        p.sprinting = move.sprint && p.stamina > 1 && (move.x !== 0 || move.y !== 0);
        if (move.x !== 0 || move.y !== 0) {
          const dir = normalize(move.x, move.y);
          const speed = playerSpeed(p);
          p.vx = dir.x * speed;
          p.vy = dir.y * speed;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          p.faceX = dir.x;
          p.faceY = dir.y;
        } else {
          p.vx = 0;
          p.vy = 0;
        }
      } else {
        p.sprinting = false;
        stepAiPlayer(p, ball, ballCarrier, teams, pitch, dt);
        // AI yang sedang mengejar juga menguras stamina.
        if (p.sprinting) p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN * dt);
      }
      // Stamina: sprint menguras, selain itu pulih pelan.
      if (p.sprinting) p.stamina = Math.max(0, p.stamina - STAMINA_DRAIN * dt);
      else p.stamina = Math.min(100, p.stamina + STAMINA_REGEN * dt);
      clampToPitch(p, pitch);
    }
  }
}

/** Pisahkan pemain yang bertabrakan agar tidak menumpuk. */
export function separatePlayers(teams) {
  const all = [...teams.home, ...teams.away];
  for (let i = 0; i < all.length; i++) {
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i];
      const b = all[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      const min = PLAYER_RADIUS * 2 - 2;
      if (d > 0.001 && d < min) {
        const push = (min - d) / 2;
        const nx = dx / d;
        const ny = dy / d;
        a.x -= nx * push;
        a.y -= ny * push;
        b.x += nx * push;
        b.y += ny * push;
      }
    }
  }
}
