# Garuda Kickoff

[![make.fun · best-soccer-game-20261207-1600](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/best-soccer-game-20261207-1600/xsrazy/makefun-best-soccer-game/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/best-soccer-game-20261207-1600/xsrazy/makefun-best-soccer-game/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600?utm_source=github&utm_medium=readme&utm_campaign=best-soccer-game-20261207-1600)

Pertandingan sepak bola 5 lawan 5 di browser: **Garuda Merah vs Komodo Biru**.
Lapangan lengkap dengan dua gawang, area penalti, papan skor dan jam
pertandingan. Satu laga berlangsung 2 menit (jam tampil sebagai 90:00
terkompresi) dan diakhiri layar full-time dengan hasil dan statistik.

## Cara main

- **WASD / tombol panah** — gerakkan pemain yang dikontrol (lingkaran putih).
  Kontrol otomatis pindah ke pemain Garuda terdekat dari bola.
- **Spasi** — umpan ke rekan; dekat gawang lawan berubah jadi tembakan melambung.
- **Klik mouse** — umpan atau tembak ke arah titik yang diklik.
- **Shift** — sprint, menguras stamina; stamina rendah membuat pemain lebih lambat.
- **P** — jeda, **Enter** — main lagi sesudah full-time.

Rekan setim membuka ruang saat menyerang, lawan melakukan pressing saat
bertahan, kiper menjaga gawang dan menendang jauh bila memegang bola.
Gol memicu banner GOOOL, sorakan penonton dan selebrasi sebelum kickoff ulang.

## Jalankan lokal

Sajikan folder `game/` dari server statis mana pun, lalu buka
`http://localhost:8080/` di Chrome desktop. Contoh:

```sh
cd game && python3 -m http.server 8080
```

Tidak ada build step dan tidak ada network request: semua file, suara
(WebAudio sintetis) dan gambar digambar langsung di canvas.

## Struktur source

- `game/index.html` — halaman, scoreboard, overlay menu dan full-time
- `game/css/style.css` — tampilan halaman, scoreboard, overlay, HUD
- `game/js/main.js` — bootstrap, game loop, state machine pertandingan
- `game/js/physics.js` — fisika bola (gesekan, pantul, tembakan melambung, gol)
- `game/js/players.js` — pemain, AI rekan dan lawan, pressing, stamina
- `game/js/render.js` — lapangan, gawang, tim, bola dan penonton
- `game/js/audio.js` — suara sintetis WebAudio (tendangan, gol, peluit)
- `game/js/input.js` — keyboard dan mouse

Screenshot memakai state asli game yang di-seed lewat query param,
misal `?scene=kickoff`, `?scene=play`, `?scene=goal`, `?scene=fulltime`.

## Lisensi

MIT — lihat `LICENSE`.
