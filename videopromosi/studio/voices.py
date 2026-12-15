# Makes every spoken line of the promo videos with Microsoft's neural TTS (edge-tts), as 48 kHz mono WAV,
# and writes voices/manifest.json with each line's length.  Run:  python voices.py
import asyncio, json, os, subprocess, sys
import edge_tts

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'voices')
F, M = 'id-ID-GadisNeural', 'id-ID-ArdiNeural'
A = 'en-US-AvaMultilingualNeural'  # smoother, conversational; reads Indonesian (tried for the funny cut on 11 Dec 2026; Gadis was kept)

LINES = {
    # 2026-12-11: livelier (asked by Revallo): faster, a little higher, exclamation marks for a brighter read
    # Tutorial: a narrator, and the voice "Sari" records on the gift
    'tut-n1': (F, '+20%', '+8Hz', 'Kado dari suara teman-temanmu! Cuma tiga langkah!'),
    'tut-n2': (F, '+18%', '+8Hz', 'Satu! Login pakai Google. Sekali tap!'),
    'tut-n3': (F, '+18%', '+8Hz', 'Pilih momen, pilih kado, tulis namanya!'),
    'tut-n4': (F, '+16%', '+8Hz', 'Dua! Rekam suaramu!'),
    'tut-sari': (M, '+10%', '+3Hz', 'Selamat Natal, Rina! Semoga damai selalu!'),
    'tut-n5': (F, '+18%', '+8Hz', 'Tulisannya muncul sendiri. Tinggal cek!'),
    'tut-n6': (F, '+18%', '+8Hz', 'Tiga! Kirim link ke grup. Teman-temanmu rekam diam-diam!'),
    'tut-n7': (F, '+14%', '+8Hz', 'Yuk, bikin kadomu sekarang! Link di bio!'),
    # The funny cut of the tutorial ("lucu", 11 Dec 2026): the same three steps, said the way a friend would
    'luc-n1': (F, '+20%', '+2Hz', 'Kado buat dia, kaos kaki lagi?'),
    'luc-n2': (F, '+18%', '+2Hz', 'Tahun ini, kasih yang bisa dia denger.'),
    'luc-n3': (F, '+20%', '+2Hz', 'Satu. Login, sekali tap.'),
    'luc-n4': (F, '+20%', '+2Hz', 'Ketik namanya. Jangan typo nama gebetan.'),
    'luc-n5': (F, '+18%', '+2Hz', 'Dua. Rekam suaramu.'),
    'luc-n6': (F, '+20%', '+2Hz', 'Suara cempreng? Ada efeknya.'),
    'luc-n7': (F, '+20%', '+2Hz', 'Tiga. Lempar link ke grup. Yang biasanya cuma read doang, ikut rekam.'),
    'luc-n8': (F, '+12%', '+2Hz', 'Cari sekarang di website, mai vois gift, dot kom.'),
    # Christmas: two friends' voices on the tree
    'natal-dinda': (F, '+14%', '+10Hz', 'Selamat Natal, Kak Rina! Makasih udah jadi kakak terbaik!'),
    'natal-bayu': (M, '+14%', '+5Hz', 'Merry Christmas, Rin! Semoga tahun depan makin bahagia!'),
    # Birthday: two friends far from Dimas
    'ultah-raka': (M, '+14%', '+4Hz', 'Happy birthday, Dim! Sehat-sehat, makin sukses ya!'),
    'ultah-nadia': (F, '+22%', '+10Hz', 'Selamat ultah, Dimas! Kangen banget, cepet pulang ya!'),
    # Mother's Day: one child's voice (still warm, a little brighter)
    'ibu-sinta': (F, '+4%', '+7Hz', 'Bu, makasih ya, buat semuanya! Sinta sayang Ibu!'),
    # "In this town" (2026-12-12, the TikTok trend's story format): one deadpan narrator, fast and a little high,
    # the way the trend's narrators sound; each word's time is kept (manifest "words") for the one-word captions
    'town-n1': (M, '+28%', '+14Hz', 'In this town, semua yang ulang tahun, cuma dapet ini.'),
    'town-hbd': (M, '+20%', '+14Hz', 'HBD.'),  # played on the beat, three times
    'town-n2': (M, '+22%', '+14Hz', 'Tapi Dimas beda.'),
    'town-n3': (M, '+28%', '+14Hz', 'Teman-temannya rekam suara. Diam-diam.'),
    'town-n4': (M, '+26%', '+14Hz', 'Satu lilin, satu suara.'),
    'town-n5': (M, '+28%', '+14Hz', 'Sekarang, satu kota minta dibikinin juga.'),
    'town-n6': (M, '+24%', '+14Hz', 'In this town, ulang tahun bisa didengar.'),
    # the 45 s cut: a roll call of the town, the plan, midnight, the callback
    'town-l1': (M, '+28%', '+14Hz', 'Pak RT ultah, dapet stiker.'),
    'town-l2': (M, '+28%', '+14Hz', 'Tante Sri ultah, dapet hbd, huruf kecil semua.'),
    'town-l3': (M, '+28%', '+14Hz', 'Doni ultah, dapet HBD dari mantannya. Telat dua tahun.'),
    'town-l4': (M, '+28%', '+14Hz', 'Dimas kerja di Jepang. Ultahnya jam dua belas malam. Sendirian.'),
    'town-l5': (M, '+28%', '+14Hz', 'Jadi teman-temannya bikin rencana.'),
    'town-l6': (M, '+28%', '+14Hz', 'Rencana satu. Rekam suara.'),
    'town-l7': (M, '+28%', '+14Hz', 'Rencana dua. Dimas jangan sampai tahu.'),
    'town-l8': (M, '+28%', '+14Hz', 'Jam dua belas tepat, Dimas buka linknya.'),
    'town-l9': (M, '+24%', '+14Hz', 'Dimas diam. Lama.'),
    'town-l10': (M, '+28%', '+14Hz', 'Waktu satu kota ngetik HBD, teman-teman Dimas ngomong langsung.'),
}

async def make(key, voice, rate, pitch, text):
    mp3 = os.path.join(OUT, key + '.mp3')
    marks = []
    for attempt in range(4):
        try:
            marks = []
            com = edge_tts.Communicate(text, voice, rate=rate, pitch=pitch, boundary='WordBoundary')
            with open(mp3, 'wb') as f:
                async for chunk in com.stream():
                    if chunk['type'] == 'audio': f.write(chunk['data'])
                    elif chunk['type'] == 'WordBoundary': marks.append((chunk['offset'] / 1e7, chunk['duration'] / 1e7, chunk['text']))
            break
        except Exception as e:  # the service drops a connection now and then
            if attempt == 3: raise
            await asyncio.sleep(2)
    # where the sound starts in the untrimmed file (the trim below cuts it), so word times match the WAV
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', mp3, '-f', 's16le', '-ac', '1', '-ar', '48000', '-'], capture_output=True).stdout
    import numpy as np
    x = np.abs(np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768)
    lead = int(np.argmax(x > 10 ** (-50 / 20))) / 48000
    words = [{'t': round(max(0, o - lead), 3), 'd': round(d, 3), 'w': w} for o, d, w in marks]
    wav = os.path.join(OUT, key + '.wav')
    # trim the silence TTS leaves at both ends, so a line starts on its cue
    flt = 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse'
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', mp3, '-af', flt, '-ar', '48000', '-ac', '1', wav], check=True)
    os.remove(mp3)
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], capture_output=True, text=True).stdout)
    return key, round(dur, 3), text, words

async def main():
    os.makedirs(OUT, exist_ok=True)
    keys = sys.argv[1:] or list(LINES)
    path = os.path.join(OUT, 'manifest.json')
    man = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    for k in keys:
        key, dur, text, words = await make(k, *LINES[k])
        man[key] = {'dur': dur, 'text': text, 'words': words}
        print(f'{key:12s} {dur:5.2f}s  {text}')
        print('             ' + ' '.join(f"{w['w']}@{w['t']}" for w in words))
    json.dump(man, open(path, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

asyncio.run(main())
