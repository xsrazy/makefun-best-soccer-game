// Fisika bola: gesekan, pantul dinding, tembakan melambung (sumbu z) dan deteksi gol.

export const BALL_RADIUS = 7;
export const BALL_FRICTION = 0.985; // pengali kecepatan tiap langkah 1/60 dtk
export const BALL_STOP = 4; // di bawah kecepatan ini bola dianggap berhenti
export const GRAVITY = 1500; // px/dtk^2 untuk bola yang melambung
export const GOAL_HALF_HEIGHT = 70; // setengah tinggi mulut gawang

/** Bola baru di tengah lapangan. */
export function createBall(x, y) {
  return { x, y, z: 0, vx: 0, vy: 0, vz: 0, spin: 0 };
}

/**
 * Tendang bola ke arah (dx, dy) yang sudah dinormalisasi.
 * power dalam px/dtk; lift memberi kecepatan vertikal agar bola melambung.
 */
export function kickBall(ball, dx, dy, power, lift = 0) {
  ball.vx = dx * power;
  ball.vy = dy * power;
  ball.vz = lift;
  ball.spin = (Math.random() - 0.5) * 6;
}

/** Perkiraan posisi bola beberapa langkah ke depan (untuk AI mengantisipasi). */
export function predictBall(ball, steps) {
  let x = ball.x;
  let y = ball.y;
  let vx = ball.vx;
  let vy = ball.vy;
  for (let i = 0; i < steps; i++) {
    x += vx / 60;
    y += vy / 60;
    vx *= BALL_FRICTION;
    vy *= BALL_FRICTION;
  }
  return { x, y };
}

/**
 * Majukan bola satu langkah (dt detik) di dalam lapangan pitch.
 * Mengembalikan 'home' bila Garuda Merah mencetak gol (bola masuk gawang kiri),
 * 'away' bila Komodo Biru mencetak gol (gawang kanan), atau null.
 */
export function stepBall(ball, dt, pitch) {
  ball.x += ball.vx * dt;
  ball.y += ball.vy * dt;
  ball.spin += (Math.abs(ball.vx) + Math.abs(ball.vy)) * dt * 0.02;

  // Bola yang melambung: naik lalu jatuh, memantul pelan di tanah.
  if (ball.z > 0 || ball.vz !== 0) {
    ball.z += ball.vz * dt;
    ball.vz -= GRAVITY * dt;
    if (ball.z <= 0) {
      ball.z = 0;
      ball.vz = Math.abs(ball.vz) > 120 ? -ball.vz * 0.32 : 0;
    }
  }

  ball.vx *= Math.pow(BALL_FRICTION, dt * 60);
  ball.vy *= Math.pow(BALL_FRICTION, dt * 60);
  if (Math.hypot(ball.vx, ball.vy) < BALL_STOP) {
    ball.vx = 0;
    ball.vy = 0;
  }

  const cy = pitch.cy;
  const inMouth = Math.abs(ball.y - cy) < GOAL_HALF_HEIGHT - BALL_RADIUS;

  // Gawang kiri (milik Garuda Merah): bola masuk = gol Komodo Biru.
  if (ball.x - BALL_RADIUS <= pitch.left) {
    if (inMouth && ball.z < 46) return 'away';
    ball.x = pitch.left + BALL_RADIUS;
    ball.vx = Math.abs(ball.vx) * 0.62;
  }
  // Gawang kanan (milik Komodo Biru): bola masuk = gol Garuda Merah.
  if (ball.x + BALL_RADIUS >= pitch.right) {
    if (inMouth && ball.z < 46) return 'home';
    ball.x = pitch.right - BALL_RADIUS;
    ball.vx = -Math.abs(ball.vx) * 0.62;
  }
  if (ball.y - BALL_RADIUS <= pitch.top) {
    ball.y = pitch.top + BALL_RADIUS;
    ball.vy = Math.abs(ball.vy) * 0.62;
  }
  if (ball.y + BALL_RADIUS >= pitch.bottom) {
    ball.y = pitch.bottom - BALL_RADIUS;
    ball.vy = -Math.abs(ball.vy) * 0.62;
  }
  return null;
}

/** Jarak dua titik, dipakai di banyak tempat. */
export function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/** Normalisasi vektor; bila nol, kembalikan arah cadangan. */
export function normalize(dx, dy, fallbackX = 1, fallbackY = 0) {
  const len = Math.hypot(dx, dy);
  if (len < 0.0001) return { x: fallbackX, y: fallbackY };
  return { x: dx / len, y: dy / len };
}
