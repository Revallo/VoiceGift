# Video promosi Voice Gift (Desember 2026)

Video vertikal 9:16 (1080×1920, 30 fps, H.264 + AAC) untuk TikTok, Reels dan Shorts, dibuat dari tiga skrip di dokumen
"Voice Gift Launch and Holiday Promotion". Setiap skrip punya dua versi:

- **Noir**: latar hitam, emas, oranye (warna asli Voice Gift), terasa seperti film di malam hari.
- **Ivory**: latar warna kertas (paper Voice Gift), tinta hitam, oranye, terasa seperti majalah.

| File | Durasi | Isi |
| --- | --- | --- |
| `Tutorial-3-Langkah-Noir.mp4` / `-Ivory.mp4` | 37 dtk | Skrip 1. Narator + layar asli aplikasi: login Google → pilih Natal, pohon, tulis "Rina" → rekam (kata-kata muncul) → Invite → link ke grup → lampu baru muncul di pohon. |
| `Natal-Satu-Lampu-Satu-Suara-Noir.mp4` / `-Ivory.mp4` | 20,5 dtk | Skrip 2. POV jam 23:59 → 00:00 tanggal 25, notifikasi kado, pohon menyala lampu demi lampu dengan nama teman, dua suara (Dinda, Bayu), tap bintang, salju, kartu akhir "Mulai sebelum 20 Desember". |
| `Hari-Ibu-Diam-Diam-Noir.mp4` / `-Ivory.mp4` | 20,5 dtk | Skrip 3. Grup chat "Anak-anak Ibu", link dikirim, tiga balasan, buket bunga mekar satu per satu dengan nama anak, satu suara (Sinta), kartu akhir "Mulai sebelum 18 Desember". |

**Versi 11 Desember 2026** (folder `video-11-desember/`, Noir saja): alamat `myvoicegift.com` (`DOMAIN` di `studio/compose.js`),
suara lebih semangat (lebih cepat, sedikit lebih tinggi), dan satu video baru:

| File | Durasi | Isi |
| --- | --- | --- |
| `Ulang-Tahun-Tiap-Lilin-Satu-Suara-Noir.mp4` | 23,6 dtk | Ulang tahun. Grup chat "Geng SMA": Dimas ultah tapi jauh, link dikirim, tiga balasan, kue cokelat dengan lilin menyala satu per satu (nama teman), dua suara (Raka, Nadia), tekan-tahan, lilin padam, lonceng memainkan "Happy Birthday" (domain publik), kartu akhir. |

Versi 9 Desember (`voicegift-one.vercel.app`) ada di folder `videopromosi/` itu sendiri.

**Versi 12 Desember 2026** (folder `video-12-desember/`, Noir): format tren TikTok **"In this town"** (November 2026):
narator datar dan cepat, satu kata besar di tengah layar (putih, garis hitam tebal), kota malam dengan jendela menyala, beat
yang berhenti di momen sunyi. Semua gambar dibuat sendiri (bukan karakter Roblox atau gambar orang lain), musik juga; suara
tren ("huss huss") tidak dipakai: pilih sound tren-nya di aplikasi TikTok saat posting.

| File | Durasi | Isi |
| --- | --- | --- |
| `In-This-Town-Ultah-20s-Noir.mp4` | 21,3 dtk | "In this town, semua yang ulang tahun cuma dapet ini": banjir chat "HBD", "Tapi Dimas beda." (beat berhenti, satu jendela menyala), teman-teman rekam suara diam-diam, kue menyala lilin demi lilin, suara Raka, satu kota minta dibikinin juga, kartu akhir. |
| `In-This-Town-Ultah-45s-Noir.mp4` | 47,3 dtk | Versi cerita: + Pak RT (stiker), Tante Sri (hbd huruf kecil), mantan Doni (telat 2 tahun), Dimas sendirian di Jepang, rencana satu (rekam) dan dua (jangan sampai tahu), jam 00:00, kue, "Dimas diam. Lama.", callback ke chat HBD, satu kota minta juga. |

Video referensi tren (unduhan TikTok, hanya untuk dilihat) ada di `videopromosi/referensi/`, tidak masuk git.

Teks di layar sengaja sedikit dan besar, mengikuti kolom "Text on screen" di skrip. Caption + hashtag untuk unggahan ada di
dokumen skrip.

## Suara

- **Musik**: dibuat sendiri di `studio/mix.py`, not per not (celesta, lonceng, piano, pad, bass, shaker, sleigh bell).
  Bukan sampel atau lagu orang lain, jadi aman dipakai. Musik otomatis mengecil saat ada suara bicara.
- **Efek**: tap, chime tiap lampu/bunga, notifikasi, pop chat, whoosh, kilau bintang; semua dibuat di `mix.py`.
- **Suara orang**: TTS Microsoft (edge-tts, `id-ID-GadisNeural` dan `id-ID-ArdiNeural`), seperti suara demo aplikasi.
  Kalau mau lebih hidup, ganti file di `studio/voices/` dengan rekaman orang sungguhan (WAV 48 kHz mono, nama sama) lalu render ulang.
- Volume akhir dinormalkan ke −14 LUFS (standar TikTok/Instagram).

## Gambar

- Kado (pohon Natal 3D, buket bunga 3D) adalah scene asli aplikasi (`public/assets`), bukan gambar tiruan.
- Layar ponsel di tutorial adalah screenshot asli aplikasi (`studio/shots/`, dari `capture-screens.mjs`).
- Chat dan lock screen digambar sendiri (bukan tampilan WhatsApp atau merek lain).

## Render ulang

```
# sekali saja: pip install edge-tts numpy ; ffmpeg ada di PATH
python videopromosi/studio/voices.py                      # suara (TTS) → studio/voices/
DEV_LOGIN=1 node dev.mjs   lalu   node videopromosi/studio/capture-screens.mjs   # screenshot aplikasi (tutorial)
node videopromosi/studio/render.mjs natal noir            # satu video → videopromosi/*.mp4
OUT=videopromosi/video-11-desember node videopromosi/studio/render.mjs natal noir   # ke folder lain
node videopromosi/studio/render.mjs natal noir --stills 2,10,19   # cek cepat beberapa frame → studio/stills/
```

Video: `natal`, `ibu`, `ultah`, `tutorial`, `town` (In this town 20 dtk), `town45` (47 dtk); versi: `noir`, `ivory`. Semua waktu (teks, tap, lampu, suara) ada di `studio/compose.js`,
satu timeline untuk gambar dan suara.
