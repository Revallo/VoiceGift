# Cara kerja API ASR di VoiceGift

**ASR** (*Automatic Speech Recognition*) mengubah suara menjadi teks. VoiceGift memakai API BRONCI milik Taiwan Mobile untuk mendapatkan transkrip dan mengirim kembali teks yang sudah diperiksa pengguna. Pasangan rekaman dan transkrip ini bisa dipakai untuk mengevaluasi atau melatih model pengenalan suara.

## Contoh satu rekaman

| Tahap | Teks |
|---|---|
| Yang diucapkan pengirim | “Selamat ulang tahun, semoga panjang umur.” |
| Hasil ASR awal | “Selamat ulang tahun, semoga panjang rumah.” |
| Setelah diperiksa pengirim | “Selamat ulang tahun, semoga panjang umur.” |

Saat pengirim menyimpan caption, VoiceGift menyimpan teks yang sudah diperiksa untuk ditampilkan pada gift. Kalau rekaman punya ID tugas BRONCI, VoiceGift juga mencoba mengirim koreksi ke tugas tersebut. ID ini menghubungkan transkrip dengan rekaman yang tepat.

Kalau pengiriman ke BRONCI gagal, caption tetap tersimpan di VoiceGift. Tim bisa melihat kegagalan di `/admin/asr` dan menekan **Retry** untuk mengirim ulang.

## Tiga versi transkrip

| Versi | Fungsi |
|---|---|
| `original` | Hasil pengenalan suara pertama. BRONCI tetap menyimpannya sebagai acuan. |
| `cached` | Draf sementara yang disimpan lewat editor tim. Draf belum menjadi koreksi resmi. |
| `edited` | Koreksi resmi terbaru. Menyimpan koreksi baru menggantikan koreksi resmi sebelumnya. |

## Panduan editor tim

Buka `/admin/asr` dengan kunci admin, lalu pilih rekaman di **TWM transcripts**. Daftar ini mencakup pesan suara dan balasan terima kasih yang sudah punya caption dan ID tugas TWM.

| Tombol | Yang dilakukan |
|---|---|
| **Load published** | Membuka koreksi resmi terbaru. Kalau belum ada, membuka hasil asli. |
| **Load draft** | Membuka draf. Kalau draf belum ada, membuka teks resmi. |
| **Save draft** | Menyimpan teks sementara agar bisa dilanjutkan nanti. |
| **Publish correction** | Menjadikan teks di editor sebagai koreksi resmi di BRONCI. |
| **Check version** | Memeriksa status versi dan waktu edit terakhir dari BRONCI. |
| **Get DIA link** | Meminta tautan untuk membuka transkrip DIA yang mencerminkan koreksi resmi terbaru. |
| **Delete draft** | Menghapus draf sementara. Versi resmi tetap ada. |
| **Restore original** | Menghapus koreksi resmi di BRONCI sehingga hasil asli kembali berlaku. |

**Sebelum melakukan reset**, pastikan nomor tugasnya benar. BRONCI hanya mempertahankan satu versi koreksi terbaru. Jika koreksi itu masih dibutuhkan, simpan salinannya terlebih dahulu.

Perubahan dari editor tim tidak mengubah caption yang dibaca penerima gift. Setelah menerbitkan koreksi atau melakukan reset, tekan **Refresh** untuk memperbarui ringkasan. Kolom **Team overrides** mencatat tindakan tim yang mengganti atau mereset versi resmi secara terpisah dari caption pengguna.

## Cara membaca angka untuk laporan

| Pertanyaan | Angka yang dilihat |
|---|---|
| Berapa suara yang sudah masuk ke gift? | **Gift voices** di `/admin/analytics`. Balasan terima kasih dihitung terpisah di **Voice replies**. |
| Berapa caption yang sudah diperiksa? | **Captions checked** di `/admin/analytics` atau `/admin/asr`, termasuk teks yang sudah benar tanpa perubahan. |
| Berapa caption yang diubah pengguna? | **Fixed by the speaker**. Ini menghitung rekaman yang teksnya berubah, bukan jumlah kata yang salah. |
| Berapa yang berhasil dikirim ke BRONCI? | **Saved on TWM** di `/admin/analytics`, atau **Correction saved on TWM** di `/admin/asr`. Angka ini berdasarkan status sinkronisasi yang tercatat di VoiceGift. |

Contoh laporan dengan angka simulasi. Dari **100** rekaman yang caption-nya sudah diperiksa, **80** punya ID tugas TWM dan **76** berhasil disinkronkan. Tingkat keberhasilan sinkronisasi untuk tugas TWM adalah **76 ÷ 80 = 95%**. Periksa status empat tugas sisanya dan telusuri 20 rekaman tanpa ID TWM secara terpisah.

Sinkronisasi yang berhasil menunjukkan BRONCI menerima teks. Untuk memastikan rekaman sudah digunakan dalam pelatihan model, tim perlu konfirmasi dari pengelola ASR.

## Referensi teknis

Server VoiceGift memakai gateway `https://asrapi.bronci.ai/gateway`. Login dilakukan di server lewat `POST /api/v1/login`. Setiap tugas memiliki alamat dasar `/api/v1/subtitle/tasks/{id}`. Tabel berikut menggunakan jalur relatif terhadap alamat tugas tersebut.

| Metode | Jalur | Tujuan |
|---|---|---|
| GET | Alamat tugas tanpa tambahan | Membaca `subtitleStatus` dan `lastEditTime` |
| GET | `/subtitle-json` | Mengambil versi resmi |
| GET | `/subtitle-json?editor=1&category=dia` | Mengambil draf jika tersedia |
| PUT | `/subtitle-json` | Menyimpan `category=dia` dengan `type=cached` atau `type=edited` di badan JSON |
| DELETE | `/subtitle-json` | Menghapus draf |
| DELETE | `/subtitle-json?type=edited` | Menghapus koreksi resmi |
| GET | `/subtitle-link?type=DIA` | Meminta tautan DIA |

Menurut penjelasan Hoan, format SRT, CSV, dan TSV dari `subtitle-link` tetap memuat hasil asli. Untuk memeriksa koreksi terbaru, gunakan `subtitle-json` atau DIA.

**Status verifikasi.** Alur editor sudah diuji dengan simulasi BRONCI. Format respons tautan DIA dan keberhasilan sinkronisasi di server produksi masih perlu diverifikasi.

Kode terkait tersedia di [klien BRONCI](../lib/twm-asr.js), [sinkronisasi caption](../lib/asr.js), [API admin](../api/asr.js), dan [tes simulasi](../tests/subtitles.mjs).
