// Renderer: menggambar lapangan, gawang, tim, bola dan penonton di canvas 2D.

import { BALL_RADIUS } from './physics.js';
import { PLAYER_RADIUS } from './players.js';

const STRIPES = 12; // jumlah lajur rumput selang-seling
const CROWD_ROWS = 3;

/** Penonton dibuat sekali (seeded) agar tidak berkedip tiap frame. */
export function createCrowd(pitch, rng) {
  const fans = [];
  const colors = ['#ffd23e', '#ff5a3c', '#ffffff', '#37d67a', '#7ab8ff', '#ff8fd2', '#c9a86a'];
  const addRow = (x0, y0, x1, y1, count) => {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      fans.push({
        x: x0 + (x1 - x0) * t + (rng() - 0.5) * 6,
        y: y0 + (y1 - y0) * t + (rng() - 0.5) * 4,
        color: colors[Math.floor(rng() * colors.length)],
        phase: rng() * Math.PI * 2,
        size: 2.5 + rng() * 2,
      });
    }
  };
  // Tribun atas dan bawah, tiga baris tiap sisi.
  for (let r = 0; r < CROWD_ROWS; r++) {
    const yTop = pitch.top - 34 - r * 11;
    const yBot = pitch.bottom + 34 + r * 11;
    addRow(pitch.left + 10, yTop, pitch.right - 10, yTop, 64);
    addRow(pitch.left + 10, yBot, pitch.right - 10, yBot, 64);
  }
  return fans;
}

/** Lapangan: rumput bergaris, garis batas, lingkaran tengah, area penalti, titik penalti. */
function drawPitch(ctx, pitch) {
  const stripeW = pitch.width / STRIPES;
  for (let i = 0; i < STRIPES; i++) {
    ctx.fillStyle = i % 2 === 0 ? '#2f9e4f' : '#2a8f47';
    ctx.fillRect(pitch.left + i * stripeW, pitch.top, stripeW + 1, pitch.height);
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.9)';
  ctx.fillStyle = 'rgba(255,255,255,0.9)';
  ctx.lineWidth = 3;
  // Garis luar.
  ctx.strokeRect(pitch.left, pitch.top, pitch.width, pitch.height);
  // Garis tengah + lingkaran tengah + titik tengah.
  ctx.beginPath();
  ctx.moveTo(pitch.cx, pitch.top);
  ctx.lineTo(pitch.cx, pitch.bottom);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pitch.cx, pitch.cy, 62, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pitch.cx, pitch.cy, 4, 0, Math.PI * 2);
  ctx.fill();

  // Area penalti kiri dan kanan.
  const boxW = 118;
  const boxH = 250;
  const boxY = pitch.cy - boxH / 2;
  ctx.strokeRect(pitch.left, boxY, boxW, boxH);
  ctx.strokeRect(pitch.right - boxW, boxY, boxW, boxH);
  // Kotak kiper kecil.
  ctx.strokeRect(pitch.left, pitch.cy - 78, 46, 156);
  ctx.strokeRect(pitch.right - 46, pitch.cy - 78, 46, 156);
  // Titik penalti + busur.
  ctx.beginPath();
  ctx.arc(pitch.left + 82, pitch.cy, 4, 0, Math.PI * 2);
  ctx.arc(pitch.right - 82, pitch.cy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(pitch.left + 82, pitch.cy, 52, -0.9, 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(pitch.right - 82, pitch.cy, 52, Math.PI - 0.9, Math.PI + 0.9);
  ctx.stroke();
  // Sudut.
  for (const [cx, cy] of [
    [pitch.left, pitch.top],
    [pitch.right, pitch.top],
    [pitch.left, pitch.bottom],
    [pitch.right, pitch.bottom],
  ]) {
    ctx.beginPath();
    ctx.arc(cx, cy, 10, 0, Math.PI * 2);
    ctx.stroke();
  }
}

/** Gawang: tiang + jaring garis-garis di luar garis lapangan. */
function drawGoals(ctx, pitch, time) {
  const cy = pitch.cy;
  const half = 70;
  const depth = 22;
  for (const side of ['left', 'right']) {
    const gx = side === 'left' ? pitch.left : pitch.right;
    const dir = side === 'left' ? -1 : 1;
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 1;
    for (let i = 0; i < 5; i++) {
      const y = cy - half + (i * 2 * half) / 4;
      ctx.beginPath();
      ctx.moveTo(gx, y);
      ctx.lineTo(gx + dir * depth, y);
      ctx.stroke();
    }
    for (let i = 0; i < 4; i++) {
      const x = gx + dir * ((i * depth) / 3);
      ctx.beginPath();
      ctx.moveTo(x, cy - half);
      ctx.lineTo(x, cy + half);
      ctx.stroke();
    }
    // Tiang dan mistar.
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(gx, cy - half);
    ctx.lineTo(gx + dir * depth, cy - half);
    ctx.lineTo(gx + dir * depth, cy + half);
    ctx.lineTo(gx, cy + half);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(gx, cy - half, 4, 0, Math.PI * 2);
    ctx.arc(gx, cy + half, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  void time;
}

/** Penonton: titik-titik warna di tribun; excitement 0..1 membuat mereka melompat. */
function drawCrowd(ctx, fans, excitement, time) {
  for (const f of fans) {
    const jump = excitement * Math.abs(Math.sin(time * 6 + f.phase)) * 7;
    ctx.fillStyle = f.color;
    ctx.beginPath();
    ctx.arc(f.x, f.y - jump, f.size, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Satu pemain: bayangan, badan berkostum, nomor punggung, cincin kontrol, panah arah. */
function drawPlayer(ctx, p, isControlled, time) {
  // Bayangan.
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(p.x, p.y + PLAYER_RADIUS - 2, PLAYER_RADIUS * 0.9, 5, 0, 0, Math.PI * 2);
  ctx.fill();

  const kit = p.side === 'home' ? '#d21f2b' : '#1f6fd2';
  const trim = p.side === 'home' ? '#ffd23e' : '#ffffff';

  // Cincin pemain yang dikontrol (berdenyut pelan).
  if (isControlled) {
    const pulse = 3 + Math.sin(time * 5) * 1.2;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(p.x, p.y, PLAYER_RADIUS + 5 + pulse * 0.4, 0, Math.PI * 2);
    ctx.stroke();
    // Panah arah hadap.
    ctx.strokeStyle = 'rgba(255,255,255,0.85)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x + p.faceX * (PLAYER_RADIUS + 3), p.y + p.faceY * (PLAYER_RADIUS + 3));
    ctx.lineTo(p.x + p.faceX * (PLAYER_RADIUS + 12), p.y + p.faceY * (PLAYER_RADIUS + 12));
    ctx.stroke();
  }

  // Badan + garis kostum.
  ctx.fillStyle = kit;
  ctx.strokeStyle = trim;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Kepala.
  ctx.fillStyle = '#f2c79b';
  ctx.beginPath();
  ctx.arc(p.x, p.y - 3, 5.5, 0, Math.PI * 2);
  ctx.fill();
  // Nomor punggung.
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 11px Verdana, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(String(p.number), p.x, p.y + 6);
}

/** Bola: bayangan mengikuti ketinggian (z), badan putih dengan panel hitam yang berputar. */
function drawBall(ctx, ball) {
  const lift = ball.z * 0.55;
  const shadowScale = Math.max(0.45, 1 - ball.z / 220);
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath();
  ctx.ellipse(ball.x, ball.y + BALL_RADIUS - 1, BALL_RADIUS * shadowScale, 3.5 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();

  const bx = ball.x;
  const by = ball.y - lift;
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#222222';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(bx, by, BALL_RADIUS, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // Panel hitam berputar mengikuti spin.
  ctx.fillStyle = '#222222';
  for (let i = 0; i < 3; i++) {
    const a = ball.spin + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.arc(bx + Math.cos(a) * 3.5, by + Math.sin(a) * 3.5, 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  // Kilau kecepatan saat bola melaju kencang.
  const speed = Math.hypot(ball.vx, ball.vy);
  if (speed > 260) {
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(bx - (ball.vx / speed) * 26, by - (ball.vy / speed) * 26);
    ctx.lineTo(bx - (ball.vx / speed) * 10, by - (ball.vy / speed) * 10);
    ctx.stroke();
  }
}

/**
 * Gambar seluruh frame.
 * state: { pitch, teams, ball, crowd, controlled, excitement, time, paused }
 */
export function drawGame(ctx, state) {
  const { pitch } = state;
  ctx.clearRect(0, 0, 960, 600);
  // Latar tribun (di luar lapangan).
  ctx.fillStyle = '#12351f';
  ctx.fillRect(0, 0, 960, 600);
  drawCrowd(ctx, state.crowd, state.excitement, state.time);
  drawPitch(ctx, pitch);
  drawGoals(ctx, pitch, state.time);

  // Urutkan pemain berdasarkan y agar yang di depan menutupi yang di belakang.
  const all = [...state.teams.home, ...state.teams.away].sort((a, b) => a.y - b.y);
  for (const p of all) drawPlayer(ctx, p, p === state.controlled, state.time);
  drawBall(ctx, state.ball);

  if (state.paused) {
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(0, 0, 960, 600);
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 44px Verdana, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('JEDA', 480, 290);
    ctx.font = '16px Verdana, sans-serif';
    ctx.fillText('Tekan P untuk lanjut', 480, 330);
  }
}
