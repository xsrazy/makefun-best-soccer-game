// Suara sintetis WebAudio: tendangan, umpan, peluit dan sorakan — tanpa file audio.

/** AudioContext dibuat (dan dilanjutkan) hanya sesudah gestur pengguna. */
export function createAudio() {
  let ctx = null;
  let master = null;
  let enabled = true;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') void ctx.resume();
      return ctx;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
    } catch {
      return null;
    }
    return ctx;
  }

  /** Nada pendek dengan envelope turun (untuk peluit dan bunyi klik). */
  function tone(freq, duration, type, volume, when = 0, slideTo = null) {
    const ac = ensure();
    if (!ac || !enabled) return;
    const t0 = ac.currentTime + when;
    const osc = ac.createOscillator();
    const gain = ac.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo !== null) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + duration);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(volume, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    osc.connect(gain);
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + duration + 0.05);
  }

  /** Derau (noise) dengan filter — dipakai untuk tendangan dan sorakan penonton. */
  function noise(duration, volume, filterFreq, when = 0, type = 'bandpass') {
    const ac = ensure();
    if (!ac || !enabled) return;
    const t0 = ac.currentTime + when;
    const len = Math.max(1, Math.floor(ac.sampleRate * duration));
    const buffer = ac.createBuffer(1, len, ac.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buffer;
    const filter = ac.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = filterFreq;
    const gain = ac.createGain();
    gain.gain.setValueAtTime(volume, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(master);
    src.start(t0);
    src.stop(t0 + duration + 0.05);
  }

  return {
    /** Panggil dari gestur (klik / tombol) agar konteks audio hidup. */
    unlock() {
      ensure();
    },
    setEnabled(value) {
      enabled = value;
    },
    /** Tendangan keras: bunyi "thump" rendah. */
    kick(power = 1) {
      noise(0.09, 0.5 * power, 320, 0, 'lowpass');
      tone(150, 0.09, 'sine', 0.5 * power, 0, 70);
    },
    /** Umpan ringan: bunyi lebih lembut dan pendek. */
    pass() {
      noise(0.06, 0.28, 700, 0, 'bandpass');
      tone(320, 0.06, 'sine', 0.18, 0, 210);
    },
    /** Peluit: dua nada — panjang untuk kickoff/full-time, pendek untuk gol. */
    whistle(long = true) {
      if (long) {
        tone(2350, 0.5, 'square', 0.12);
        tone(2350, 0.9, 'square', 0.12, 0.6);
      } else {
        tone(2350, 0.22, 'square', 0.12);
      }
    },
    /** Sorakan penonton: derau naik lalu mereda, plus beberapa peluit kecil. */
    cheer() {
      noise(1.6, 0.32, 900, 0, 'bandpass');
      noise(1.2, 0.2, 1600, 0.25, 'highpass');
      tone(880, 0.12, 'sine', 0.06, 0.1, 1320);
      tone(880, 0.12, 'sine', 0.05, 0.45, 1320);
    },
    /** Bunyi saat bola membentur tiang/gawang. */
    post() {
      tone(620, 0.16, 'triangle', 0.3, 0, 240);
      noise(0.08, 0.25, 1800, 0, 'bandpass');
    },
  };
}
