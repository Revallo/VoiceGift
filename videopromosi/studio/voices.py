# Makes every spoken line of the promo videos with Microsoft's neural TTS (edge-tts), as 48 kHz mono WAV,
# and writes voices/manifest.json with each line's length.  Run:  python voices.py
import asyncio, json, os, subprocess, sys
import edge_tts

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'voices')
F, M = 'id-ID-GadisNeural', 'id-ID-ArdiNeural'

LINES = {
    # Tutorial: a narrator, and the voice "Sari" records on the gift
    'tut-n1': (F, '+8%', '+0Hz', 'Kado dari suara teman-temanmu. Cuma tiga langkah.'),
    'tut-n2': (F, '+6%', '+0Hz', 'Satu. Login pakai Google. Sekali tap.'),
    'tut-n3': (F, '+6%', '+0Hz', 'Pilih momen, pilih kado, tulis namanya.'),
    'tut-n4': (F, '+4%', '+0Hz', 'Dua. Rekam suaramu.'),
    'tut-sari': (M, '+0%', '-2Hz', 'Selamat Natal, Rina! Semoga damai selalu.'),
    'tut-n5': (F, '+6%', '+0Hz', 'Tulisannya muncul sendiri. Tinggal cek.'),
    'tut-n6': (F, '+6%', '+0Hz', 'Tiga. Kirim link ke grup. Teman-temanmu rekam diam-diam.'),
    'tut-n7': (F, '+2%', '+0Hz', 'Bikin kadomu sekarang. Link di bio.'),
    # Christmas: two friends' voices on the tree
    'natal-dinda': (F, '+4%', '+6Hz', 'Selamat Natal, Kak Rina! Makasih udah jadi kakak terbaik.'),
    'natal-bayu': (M, '+6%', '+3Hz', 'Merry Christmas, Rin! Semoga tahun depan makin bahagia.'),
    # Mother's Day: one child's voice
    'ibu-sinta': (F, '-6%', '+4Hz', 'Bu, makasih ya, buat semuanya. Sinta sayang Ibu.'),
}

async def make(key, voice, rate, pitch, text):
    mp3 = os.path.join(OUT, key + '.mp3')
    for attempt in range(4):
        try:
            await edge_tts.Communicate(text, voice, rate=rate, pitch=pitch).save(mp3)
            break
        except Exception as e:  # the service drops a connection now and then
            if attempt == 3: raise
            await asyncio.sleep(2)
    wav = os.path.join(OUT, key + '.wav')
    # trim the silence TTS leaves at both ends, so a line starts on its cue
    flt = 'silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-50dB,areverse'
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', mp3, '-af', flt, '-ar', '48000', '-ac', '1', wav], check=True)
    os.remove(mp3)
    dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav], capture_output=True, text=True).stdout)
    return key, round(dur, 3), text

async def main():
    os.makedirs(OUT, exist_ok=True)
    keys = sys.argv[1:] or list(LINES)
    path = os.path.join(OUT, 'manifest.json')
    man = json.load(open(path, encoding='utf-8')) if os.path.exists(path) else {}
    for k in keys:
        key, dur, text = await make(k, *LINES[k])
        man[key] = {'dur': dur, 'text': text}
        print(f'{key:12s} {dur:5.2f}s  {text}')
    json.dump(man, open(path, 'w', encoding='utf-8'), indent=1, ensure_ascii=False)

asyncio.run(main())
