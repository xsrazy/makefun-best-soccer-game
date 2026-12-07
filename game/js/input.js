// Input: keyboard (WASD/panah, Spasi, Shift, P, Enter) dan klik mouse di canvas.

export const ACTION_KICK = 1; // Spasi ditekan (edge)
export const ACTION_PAUSE = 2; // P ditekan (edge)
export const ACTION_CONFIRM = 4; // Enter ditekan (edge)

/** Buat pengelola input; canvas dipakai untuk mengubah klik jadi koordinat dunia. */
export function createInput(canvas, onWorldClick) {
  const keys = new Set();
  let actions = 0;
  let clickPoint = null;

  const keyMap = {
    KeyW: 'up',
    ArrowUp: 'up',
    KeyS: 'down',
    ArrowDown: 'down',
    KeyA: 'left',
    ArrowLeft: 'left',
    KeyD: 'right',
    ArrowRight: 'right',
    ShiftLeft: 'sprint',
    ShiftRight: 'sprint',
  };

  function onKeyDown(e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (e.repeat) return;
    if (e.code === 'Space') actions |= ACTION_KICK;
    if (e.code === 'KeyP') actions |= ACTION_PAUSE;
    if (e.code === 'Enter') actions |= ACTION_CONFIRM;
    const mapped = keyMap[e.code];
    if (mapped) keys.add(mapped);
  }

  function onKeyUp(e) {
    const mapped = keyMap[e.code];
    if (mapped) keys.delete(mapped);
  }

  function onPointerDown(e) {
    const rect = canvas.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 960;
    const y = ((e.clientY - rect.top) / rect.height) * 600;
    clickPoint = { x, y };
    if (onWorldClick) onWorldClick(clickPoint);
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);

  return {
    /** Vektor gerak saat ini (-1..1 per sumbu) + apakah sprint ditekan. */
    moveVector() {
      let x = 0;
      let y = 0;
      if (keys.has('left')) x -= 1;
      if (keys.has('right')) x += 1;
      if (keys.has('up')) y -= 1;
      if (keys.has('down')) y += 1;
      const len = Math.hypot(x, y);
      if (len > 1) {
        x /= len;
        y /= len;
      }
      return { x, y, sprint: keys.has('sprint') };
    },
    /** Ambil (dan kosongkan) aksi edge sejak frame sebelumnya. */
    takeActions() {
      const a = actions;
      actions = 0;
      return a;
    },
    /** Ambil (dan kosongkan) klik terakhir di canvas, dalam koordinat dunia. */
    takeClick() {
      const c = clickPoint;
      clickPoint = null;
      return c;
    },
    /** Apakah ada tombol gerak yang sedang ditekan. */
    hasMovement() {
      return keys.has('left') || keys.has('right') || keys.has('up') || keys.has('down');
    },
    destroy() {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      canvas.removeEventListener('pointerdown', onPointerDown);
    },
  };
}
