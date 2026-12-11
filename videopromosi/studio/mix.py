# The soundtrack of a promo video, from its cues (render.mjs writes them from compose.js): original music made here
# note by note (no samples, no one else's melody), sound effects made here, and the TTS voices; the music ducks under
# every voice. 48 kHz stereo WAV.   python mix.py build/<name>.cues.json build/<name>.wav
import json, sys, wave, os
import numpy as np

SR = 48000
HERE = os.path.dirname(os.path.abspath(__file__))
rs = np.random.RandomState(7)

def secs(n): return np.arange(int(n * SR)) / SR
def midi(n): return 440.0 * 2 ** ((n - 69) / 12)
NOTE = {'C': 0, 'C#': 1, 'Db': 1, 'D': 2, 'D#': 3, 'Eb': 3, 'E': 4, 'F': 5, 'F#': 6, 'Gb': 6, 'G': 7, 'G#': 8, 'Ab': 8, 'A': 9, 'A#': 10, 'Bb': 10, 'B': 11}
def n2m(s):  # 'F#5' → midi
    name, octv = s[:-1], int(s[-1]); return 12 * (octv + 1) + NOTE[name]
CH = {'maj': [0, 4, 7], 'min': [0, 3, 7], 'maj7': [0, 4, 7, 11], 'add9': [0, 4, 7, 14], 'min7': [0, 3, 7, 10], 'sus2': [0, 2, 7], '7': [0, 4, 7, 10]}

def put(buf, x, t, gain=1.0, pan=0.0):
    i = int(round(t * SR))
    if i >= buf.shape[1] or i + len(x) <= 0: return
    j0 = max(0, -i); i = max(0, i)
    x = x[j0:j0 + buf.shape[1] - i]
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    buf[0, i:i + len(x)] += x * gain * l * 1.414
    buf[1, i:i + len(x)] += x * gain * r * 1.414

def mixn(*xs):
    out = np.zeros(max(len(x) for x in xs))
    for x in xs: out[:len(x)] += x
    return out

def put2(buf, P, t):
    i = int(round(t * SR)); m = min(P.shape[1], buf.shape[1] - i)
    if m > 0: buf[:, i:i + m] += P[:, :m]

def lowpass(x, fc, order=2):
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR)
    X *= 1 / np.sqrt(1 + (f / fc) ** (2 * order)); return np.fft.irfft(X, n)
def highpass(x, fc, order=2):
    n = len(x); X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR) + 1e-9
    X *= 1 / np.sqrt(1 + (fc / f) ** (2 * order)); return np.fft.irfft(X, n)

# ---------------------------------------------------------------- instruments
def piano(f, dur, vel=0.7, bright=1.0):
    t = secs(dur + 1.8); out = np.zeros_like(t)
    for k in range(1, 9):
        fk = f * k * np.sqrt(1 + 0.00035 * k * k)
        if fk > 16000: break
        a = (1 / k ** 1.25) * (bright if k > 2 else 1)
        out += a * np.sin(2 * np.pi * fk * t + rs.rand() * 0.3) * np.exp(-t * (0.9 + k * 0.55) * (220 / max(f, 110)) ** 0.25)
    att = np.minimum(1, t / 0.004)
    rel = np.where(t > dur, np.exp(-(t - dur) * 5), 1)
    hammer = np.exp(-t * 60) * rs.randn(len(t)) * 0.02
    return (out * att * rel + hammer) * vel * 0.35

def celesta(f, dur=1.6, vel=0.6):
    t = secs(dur); mod = np.sin(2 * np.pi * f * 1.0 * t) * 1.2 * np.exp(-t * 6)
    x = np.sin(2 * np.pi * f * t + mod) * np.exp(-t * 2.6) + 0.35 * np.sin(2 * np.pi * f * 4.0 * t) * np.exp(-t * 7)
    return x * np.minimum(1, t / 0.002) * vel * 0.3

def bell(f, dur=3.2, vel=0.6):
    t = secs(dur)
    idx = 2.2 * np.exp(-t * 2.5)
    x = np.sin(2 * np.pi * f * t + idx * np.sin(2 * np.pi * f * 3.5 * t))
    x += 0.4 * np.sin(2 * np.pi * f * 2.76 * t) * np.exp(-t * 3) + 0.25 * np.sin(2 * np.pi * f * 5.4 * t) * np.exp(-t * 5)
    return x * np.exp(-t * 1.25) * np.minimum(1, t / 0.002) * vel * 0.25

def pluck(f, dur=0.5, vel=0.6, cutoff=2600):
    t = secs(dur + 0.4)
    x = sum(((-1) ** k) / k * np.sin(2 * np.pi * f * k * t) for k in range(1, 12) if f * k < 12000)
    x = x * np.exp(-t * 7) * np.minimum(1, t / 0.003)
    return lowpass(x, cutoff, 2) * vel * 0.32

def pad(freqs, dur, vel=0.5, cutoff=1800, attack=1.2, release=1.4):
    t = secs(dur + release); out = np.zeros((2, len(t)))
    for f in freqs:
        for side, det in ((0, -0.08), (1, 0.08), (0, 0.13), (1, -0.13)):
            ff = f * 2 ** (det / 12); ph = rs.rand() * 6.28
            saw = sum(np.sin(2 * np.pi * ff * k * t + ph * k) / k for k in range(1, 10) if ff * k < 9000)
            out[side] += saw
    env = np.minimum(1, t / attack) * np.where(t > dur, np.exp(-(t - dur) * 3.2 / release), 1)
    out = np.stack([lowpass(out[0], cutoff, 2), lowpass(out[1], cutoff, 2)]) * env
    return out * vel * 0.05 / max(1, len(freqs) ** 0.5)

def sub(f, dur, vel=0.6):
    t = secs(dur + 0.3)
    x = np.sin(2 * np.pi * f * t) + 0.25 * np.sin(4 * np.pi * f * t)
    return x * np.minimum(1, t / 0.01) * np.exp(-t * 1.6) * np.where(t > dur, np.exp(-(t - dur) * 12), 1) * vel * 0.5

def kick(vel=0.6):
    t = secs(0.5); f = 48 + 75 * np.exp(-t * 32)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 9) * vel
def shaker(vel=0.3, length=0.09):
    t = secs(length); x = highpass(rs.randn(len(t)), 6500, 2)
    return x * np.exp(-t * 55) * np.minimum(1, t / 0.006) * vel * 0.25
def sleigh(vel=0.35):
    t = secs(0.35); x = highpass(rs.randn(len(t)), 7000, 2) * np.exp(-t * 18) * 0.25
    for fq in (6200, 7400, 8100, 9300): x += 0.05 * np.sin(2 * np.pi * fq * t + rs.rand() * 6) * np.exp(-t * 14)
    return x * vel
def snap(vel=0.3):
    t = secs(0.15); x = lowpass(highpass(rs.randn(len(t)), 1200, 2), 6000, 2)
    return x * np.exp(-t * 40) * vel * 0.4

def chord(root, kind, octv=4):
    r = n2m(root + str(octv)); return [midi(r + i) for i in CH[kind]]

# ---------------------------------------------------------------- effects
def fx(name, o, key_pent):
    g = o.get('g', 1.0)
    if name == 'tap':
        t = secs(0.08); x = np.sin(2 * np.pi * 1900 * t) * np.exp(-t * 90) * 0.25 + highpass(rs.randn(len(t)), 3000) * np.exp(-t * 200) * 0.08
        return x * g, 0.0
    if name == 'key':
        t = secs(0.05); x = highpass(rs.randn(len(t)), 2500) * np.exp(-t * 160) * 0.18 + np.sin(2 * np.pi * (1500 + rs.rand() * 400) * t) * np.exp(-t * 120) * 0.08
        return x * g, rs.rand() * 0.4 - 0.2
    if name == 'tick':
        t = secs(0.06); x = (np.sin(2 * np.pi * 2600 * t) * 0.5 + highpass(rs.randn(len(t)), 4000) * 0.3) * np.exp(-t * 140)
        return x * 0.35 * g, 0.0
    if name == 'chime':
        i = o.get('i', 0); m = key_pent[i % len(key_pent)] + 12 * (i // len(key_pent))
        return mixn(bell(midi(m), 2.6, 0.55), celesta(midi(m + 12), 1.2, 0.3)) * g, (i % 5 - 2) * 0.18
    if name == 'notif':
        return (celesta(midi(88), 1.0, 0.5) + np.concatenate([np.zeros(int(0.12 * SR)), celesta(midi(95), 1.2, 0.5)])[:int(1.0 * SR)]) * g, 0.0
    if name == 'pop':
        t = secs(0.12); f = 380 + 700 * (1 - np.exp(-t * 60))
        return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 38) * 0.35 * g, 0.15
    if name == 'send':
        t = secs(0.25); f = 500 + 1400 * (t / 0.25)
        return (np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 16) * 0.18 + highpass(rs.randn(len(t)), 3000) * np.exp(-t * 20) * 0.05) * g, -0.1
    if name == 'paste':
        t = secs(0.1); return (np.sin(2 * np.pi * 1200 * t) * np.exp(-t * 60) * 0.12) * g, 0.0
    if name == 'check':
        return (celesta(midi(key_pent[2] + 24), 0.9, 0.35) + np.concatenate([np.zeros(int(0.09 * SR)), celesta(midi(key_pent[4] + 24), 0.9, 0.35)])[:int(0.9 * SR)]) * g, 0.0
    if name == 'whoosh':
        n = int(0.7 * SR); t = secs(0.7); x = rs.randn(n)
        X = np.fft.rfft(x); f = np.fft.rfftfreq(n, 1 / SR); X *= np.exp(-((np.log(f + 1) - np.log(1800)) ** 2) / 1.2); x = np.fft.irfft(X, n)
        x *= np.sin(np.pi * t / 0.7) ** 2 * 3
        return x * 0.5 * g, 0.0
    if name == 'impact':
        t = secs(2.5); f = 40 + 40 * np.exp(-t * 8)
        boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 2.2) * 0.6
        root = key_pent[0]
        return (boom + bell(midi(root + 12), 2.5, 0.5) + bell(midi(root + 19), 2.5, 0.3)) * g, 0.0
    if name in ('shimmer', 'star'):
        dur = 2.2 if name == 'shimmer' else 3.0; out = np.zeros(int(dur * SR))
        for k in range(26 if name == 'shimmer' else 40):
            m = key_pent[k % 5] + 24 + 12 * (k % 3 == 0); st = (k / (26 if name == 'shimmer' else 40)) * dur * 0.6 + rs.rand() * 0.05
            c = celesta(midi(m), 0.9, 0.12 + 0.1 * rs.rand()); i = int(st * SR)
            out[i:i + len(c)] += c[:len(out) - i]
        if name == 'star':
            for m in (0, 7, 12, 16, 19): b = bell(midi(key_pent[0] + 12 + m), 3.0, 0.32); out[:len(b)] += b[:len(out)]
        return out * g, 0.0
    return np.zeros(10), 0.0

# ---------------------------------------------------------------- music, per video
def music(spec, D):
    style = spec['style']; buf = np.zeros((2, int((D + 3) * SR)))
    if style == 'natal':
        bpm = 92; beat = 60 / bpm; t0 = spec['start']; fin = spec['finale']; end = spec['end']
        pent = ['D', 'E', 'F#', 'A', 'B']
        # the dark before midnight: a low drone and a slow swell
        p = pad(chord('D', 'sus2', 2), t0 + 0.6, 0.5, 600, attack=1.0); put2(buf, p, 0)
        prog = [('D', 'add9'), ('B', 'min7'), ('G', 'maj7'), ('A', 'sus2')]
        bar = beat * 4; t = t0; k = 0
        mel = [['F#5', 'A5', 'D6', 'E6'], ['F#5', 'D6', 'B5', 'A5'], ['G5', 'B5', 'D6', 'F#6'], ['E5', 'A5', 'C#6', 'E6']]
        while t < fin - 0.3:
            root, kind = prog[k % 4]; ch = chord(root, kind, 4)
            P = pad(chord(root, kind, 3), min(bar, fin - t), 0.55, 1500); put2(buf, P, t)
            put(buf, sub(midi(n2m(root + '2')), bar * 0.9, 0.55), t)
            arp = sorted(ch + [c * 2 for c in ch])
            for s in range(8):
                ts = t + s * beat / 2
                if ts >= fin - 0.2: break
                put(buf, celesta(arp[[0, 2, 4, 3, 5, 4, 2, 1][s] % len(arp)] * 2, 1.4, 0.45), ts, 0.8, (s % 2) * 0.5 - 0.25)
                if k >= 1: put(buf, sleigh(0.22 + 0.1 * (s % 2 == 0)), ts, 1, 0.3)
            for j, nn in enumerate(mel[k % 4]):
                put(buf, bell(midi(n2m(nn)), 2.0, 0.32), t + j * beat, 0.8, -0.2)
            t += bar; k += 1
        # the star: a full chord, the bells, the sleigh, then the end card's open D
        for (root, kind, a, b) in (('D', 'add9', fin, fin + 2.6), ('G', 'maj7', fin + 2.6, end), ('D', 'add9', end, D + 1)):
            P = pad(chord(root, kind, 3) + chord(root, kind, 4), b - a, 0.75, 2400, attack=0.15 if a == fin else 0.6, release=2.0)
            put2(buf, P, a)
            put(buf, sub(midi(n2m(root + '2')), b - a, 0.6), a)
            for s in range(int((b - a) / (beat / 2))):
                ts = a + s * beat / 2
                arp = sorted(chord(root, kind, 5))
                put(buf, celesta(arp[s % len(arp)] * (2 if s % 4 == 3 else 1), 1.2, 0.35), ts, 0.7, (s % 2) * 0.6 - 0.3)
                if a < end: put(buf, sleigh(0.3), ts, 1, 0.3)
        for j, nn in enumerate(['A5', 'D6', 'F#6', 'A6']): put(buf, bell(midi(n2m(nn)), 3.0, 0.3), fin + j * beat, 0.8)
        return buf, [n2m(x + '5') for x in pent]
    if style == 'ibu':
        bpm = 70; beat = 60 / bpm; bloom = spec['bloom']; end = spec['end']
        pent = ['Eb', 'F', 'G', 'Bb', 'C']
        seq = [(0, 'Eb', 'add9'), (3.43, 'C', 'min7'), (6.86, 'Ab', 'maj7'), (bloom + 1.33, 'Eb', 'add9'), (bloom + 4.76, 'Bb', 'sus2'), (bloom + 6.4, 'Ab', 'add9'), (end, 'Eb', 'add9')]
        for i, (a, root, kind) in enumerate(seq):
            b = seq[i + 1][0] if i + 1 < len(seq) else D + 1
            ch = chord(root, kind, 4)
            put(buf, piano(midi(n2m(root + '2')), b - a, 0.5), a, 1, -0.1)
            put(buf, piano(midi(n2m(root + '3')), b - a, 0.35), a, 1, -0.1)
            n8 = int((b - a) / (beat / 2))
            arp = sorted(ch + [ch[1] * 2, ch[2] * 2])
            for s in range(n8):
                pat = [0, 2, 4, 2, 3, 2, 1, 2]
                put(buf, piano(arp[pat[s % 8] % len(arp)], beat * 0.9, 0.32 + 0.08 * (s % 4 == 0), 0.8), a + s * beat / 2, 1, 0.25 - (s % 2) * 0.5)
            if a >= bloom - 0.1:
                P = pad(chord(root, kind, 3), b - a, 0.6, 1300, attack=1.0); put2(buf, P, a)
                put(buf, sub(midi(n2m(root + '2')), b - a, 0.4), a)
        for j, nn in enumerate(['G5', 'Bb5', 'Eb6']): put(buf, piano(midi(n2m(nn)), 1.6, 0.3), 0.3 + j * beat * 2, 0.9, 0.2)
        for j, nn in enumerate(['Bb5', 'Eb6', 'G6', 'Bb6']): put(buf, bell(midi(n2m(nn)), 3.0, 0.25), end + 0.1 + j * beat / 2, 0.9)
        return buf, [n2m(x + '5') for x in pent]
    if style == 'tutorial':
        bpm = 104; beat = 60 / bpm; bar = 4 * beat; end = spec['end']
        pent = ['F', 'G', 'A', 'C', 'D']
        prog = [('F', 'add9'), ('C', 'sus2'), ('D', 'min7'), ('Bb', 'maj7')]
        t = 0.0; k = 0
        while t < end - 0.1:
            root, kind = prog[k % 4]; b = min(t + bar, end)
            P = pad(chord(root, kind, 3), b - t, 0.45, 1600, attack=0.3); put2(buf, P, t)
            ch = sorted(chord(root, kind, 4) + [c * 2 for c in chord(root, kind, 4)])
            for s in range(8):
                ts = t + s * beat / 2
                if ts >= end - 0.05: break
                put(buf, pluck(ch[[0, 3, 2, 4, 1, 3, 2, 5][s] % len(ch)], 0.3, 0.5, 2200 + 1200 * (k % 2)), ts, 0.85, (s % 2) * 0.5 - 0.25)
                if t >= 4.4: put(buf, shaker(0.35 + 0.15 * (s % 2)), ts, 1, 0.35)
            for q in range(4):
                tb = t + q * beat
                if tb >= end - 0.05: break
                if t >= 4.4 and q in (0, 2): put(buf, kick(0.55), tb)
                if t >= 4.4 and q in (1, 3): put(buf, snap(0.35), tb, 1, -0.2)
                put(buf, sub(midi(n2m(root + '2')), beat * 0.85, 0.45), tb)
            t += bar; k += 1
        P = pad(chord('F', 'add9', 3) + chord('F', 'add9', 4), D - end, 0.8, 2200, attack=0.1, release=2.5); put2(buf, P, end)
        for j, nn in enumerate(['A5', 'C6', 'F6', 'G6', 'A6']): put(buf, bell(midi(n2m(nn)), 3.0, 0.3), end + j * beat / 2, 0.9)
        put(buf, sub(midi(n2m('F2')), 3.0, 0.6), end)
        return buf, [n2m(x + '5') for x in pent]
    if style == 'ultah':
        # a light pop groove in G (plucks; drums once the cake is up), a hush on the blow, then the bells play
        # the first two lines of "Happy Birthday to You" (public domain) over a full chord
        bpm = 100; beat = 60 / bpm; bar = 4 * beat; rise = spec['rise']; blow = spec['blow']; end = spec['end']
        pent = ['G', 'A', 'B', 'D', 'E']
        prog = [('G', 'add9'), ('E', 'min7'), ('C', 'maj7'), ('D', 'sus2')]
        t = 0.0; k = 0
        while t < blow - 0.05:
            root, kind = prog[k % 4]; b = min(t + bar, blow)
            P = pad(chord(root, kind, 3), b - t, 0.4 if t < rise else 0.5, 1400 if t < rise else 2100, attack=0.3); put2(buf, P, t)
            ch = sorted(chord(root, kind, 4) + [c * 2 for c in chord(root, kind, 4)])
            for s in range(8):
                ts = t + s * beat / 2
                if ts >= blow - 0.05: break
                put(buf, pluck(ch[[0, 3, 2, 4, 1, 3, 2, 5][s] % len(ch)], 0.3, 0.45 if ts < rise else 0.55, 2000 + 1200 * (k % 2)), ts, 0.85, (s % 2) * 0.5 - 0.25)
                if ts >= rise: put(buf, shaker(0.35 + 0.15 * (s % 2)), ts, 1, 0.35)
            for q in range(4):
                tb = t + q * beat
                if tb >= blow - 0.05: break
                if tb >= rise and q in (0, 2): put(buf, kick(0.55), tb)
                if tb >= rise and q in (1, 3): put(buf, snap(0.35), tb, 1, -0.2)
                put(buf, sub(midi(n2m(root + '2')), beat * 0.85, 0.4), tb)
            t += bar; k += 1
        cel = blow + 0.55; hb = 0.62
        for (root, kind, a, b) in (('G', 'add9', cel, cel + 3.6 * hb), ('D', 'sus2', cel + 3.6 * hb, end), ('G', 'add9', end, D + 1)):
            P = pad(chord(root, kind, 3) + chord(root, kind, 4), b - a, 0.7, 2400, attack=0.12 if a == cel else 0.5, release=2.0); put2(buf, P, a)
            put(buf, sub(midi(n2m(root + '2')), b - a, 0.55), a)
            for s in range(int((b - a) / (beat / 2))):
                ts = a + s * beat / 2; arp = sorted(chord(root, kind, 5))
                put(buf, celesta(arp[s % len(arp)], 1.0, 0.25), ts, 0.7, (s % 2) * 0.6 - 0.3)
        tune = [('D5', 0), ('D5', 0.75), ('E5', 1), ('D5', 2), ('G5', 3), ('F#5', 4), ('D5', 6), ('D5', 6.75), ('E5', 7), ('D5', 8), ('A5', 9), ('G5', 10)]
        for nn, b in tune: put(buf, bell(midi(n2m(nn)), 2.2, 0.34), cel + b * hb, 0.9, 0.1)
        return buf, [n2m(x + '5') for x in pent]
    if style == 'town':
        # "In this town" (2026-12-12): a looping half-time beat in A minor (808, kick, clap, hats, a pluck riff) that
        # stops dead for the quiet moment(s) in `drops`, then the end card's open chord and bells
        bpm = spec.get('bpm', 80); beat = 60 / bpm; step = beat / 4; bar = 16 * step; end = spec['end']; drops = spec.get('drops', [])
        pent = ['A', 'C', 'D', 'E', 'G']
        prog = [('A', 'min7'), ('F', 'maj7'), ('C', 'add9'), ('G', 'sus2')]
        riff = [0, None, 2, 3, None, 2, 4, None, 3, None, 2, 0, None, 1, 2, None]
        def b808(f, dur, vel=0.7):
            t = secs(dur); fr = f * (1 + 0.5 * np.exp(-t * 30))
            x = np.sin(2 * np.pi * np.cumsum(fr) / SR) * np.exp(-t * 2.2) * np.minimum(1, t / 0.004)
            return np.tanh(x * 1.6) * vel * 0.55
        def clap(vel=0.5):
            t = secs(0.3); n = highpass(lowpass(rs.randn(len(t)), 5000, 2), 900, 2)
            env = sum(np.exp(-np.maximum(0, t - d) * 90) * (t >= d) for d in (0, 0.011, 0.023)) + 0.6 * np.exp(-np.maximum(0, t - 0.03) * 18) * (t >= 0.03)
            return n * env * vel * 0.3
        t = 0.0; k = 0
        while t < end - 0.01:
            root, kind = prog[k % 4]
            P = pad(chord(root, kind, 3), min(bar, end - t), 0.32, 1300, attack=0.2); put2(buf, P, t)
            scale = sorted(chord(root, kind, 4) + [c * 2 for c in chord(root, kind, 4)])
            for s in range(16):
                ts = t + s * step
                if ts >= end - 0.02: break
                if s in (0, 6, 10): put(buf, kick(0.6), ts); put(buf, b808(midi(n2m(root + '1')) * (1.5 if s == 10 and k % 2 else 1), step * (6 if s == 0 else 4), 0.75), ts)
                if s in (4, 12): put(buf, clap(0.55), ts, 1, 0.05)
                if s % 2 == 0 or s in (13, 15) and k % 2: put(buf, shaker(0.3 + 0.12 * (s % 4 == 2)), ts, 1, 0.3)
                if riff[s] is not None: put(buf, pluck(scale[riff[s] % len(scale)] * 2, 0.22, 0.42, 2600), ts, 0.8, (s % 3 - 1) * 0.3)
            t += bar; k += 1
        # the quiet moments: the beat just stops (a 25 ms fade), then comes back on its grid
        tt = np.arange(buf.shape[1]) / SR; mask = np.ones(buf.shape[1])
        for a, b in drops:
            mask = np.minimum(mask, np.clip(np.maximum((a - tt) / 0.025, (tt - b) / 0.025), 0, 1))
        buf *= mask
        for (root, kind, a, b) in (('C', 'add9', end, end + 2.2), ('A', 'min7', end + 2.2, D + 1)):
            P = pad(chord(root, kind, 3) + chord(root, kind, 4), b - a, 0.7, 2200, attack=0.1 if a == end else 0.6, release=2.2); put2(buf, P, a)
            put(buf, sub(midi(n2m(root + '2')), b - a, 0.55), a)
        for j, nn in enumerate(['E5', 'G5', 'C6', 'D6', 'E6']): put(buf, bell(midi(n2m(nn)), 3.0, 0.3), end + 0.05 + j * beat / 2, 0.9)
        return buf, [n2m(x + '5') for x in pent]
    raise SystemExit('unknown style ' + style)

def reverb(buf, secs_=2.6, wet=0.22):
    n = int(secs_ * SR); t = np.arange(n) / SR
    out = np.zeros_like(buf)
    for c in range(2):
        ir = rs.randn(n) * np.exp(-t * 6.9 / secs_); ir = lowpass(ir, 5200, 1); ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR)); ir /= np.sqrt(np.sum(ir ** 2))
        L = len(buf[c]) + n; N = 1 << int(np.ceil(np.log2(L)))
        y = np.fft.irfft(np.fft.rfft(buf[c], N) * np.fft.rfft(ir, N), N)[: len(buf[c])]
        out[c] = buf[c] * (1 - wet * 0.4) + y * wet
    return out

def read_wav(path):
    with wave.open(path) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
        assert w.getframerate() == SR and w.getnchannels() == 1
    return x

def main(cues_path, out_path):
    C = json.load(open(cues_path, encoding='utf-8'))
    D = C['duration']; n = int((D + 3) * SR)
    mus, pent = music(C['music'], D)
    mus = mus[:, :n] if mus.shape[1] >= n else np.pad(mus, ((0, 0), (0, n - mus.shape[1])))
    fxb = np.zeros((2, n)); vox = np.zeros((2, n)); presence = np.zeros(n)
    for c in C['cues']:
        if c['kind'] == 'sfx':
            x, pan = fx(c['name'], c, pent); put(fxb, x, c['t'], 0.55, pan)
        elif c['kind'] == 'voice':
            x = read_wav(os.path.join(HERE, 'voices', c['key'] + '.wav'))
            x = highpass(x, 90, 2)
            g = 0.95 if c.get('narrator') else 1.0
            put(vox, x, c['t'], g, 0.0 if c.get('narrator') else 0.06)
            i = int(c['t'] * SR); presence[i:i + len(x)] = 1
    # the music steps back under every voice (a smooth 60 ms down, 400 ms up)
    k = np.ones(int(0.06 * SR)) / int(0.06 * SR)
    pres = np.convolve(presence, np.ones(int(0.4 * SR)) / int(0.4 * SR), mode='same')
    pres = np.clip(np.convolve(pres, k, mode='same') * 1.6, 0, 1)
    duck = 1 - 0.62 * pres
    music_gain = 0.55
    bed = reverb(mus * music_gain * duck + fxb, 2.8, 0.26)
    voice = vox * 0.92 + reverb(vox, 1.2, 0.08) * 0.0
    voice = voice + 0.06 * reverb(vox, 1.4, 1.0)
    # balance: under a voice the bed sits ~13 dB below it (measured, not guessed)
    on = pres > 0.6
    if on.any():
        vr = np.sqrt(np.mean(voice[:, on] ** 2)) + 1e-9; br = np.sqrt(np.mean(bed[:, on] ** 2)) + 1e-9
        under = C['music'].get('under', 13)  # "In this town": the beat sits closer (9 dB), as in the trend's videos
        bed *= (vr * 10 ** (-under / 20)) / br
        print(f'  voice {20*np.log10(vr):.1f} dB, bed under voice was {20*np.log10(br):.1f} dB -> {20*np.log10(vr)-under:.1f} dB')
    mix = bed + voice
    # a gentle fade at both ends, then a soft ceiling
    t = np.arange(n) / SR
    mix *= np.minimum(1, t / 0.05) * np.clip((D + 0.0 - t) / 1.2, 0, 1) ** 1.5
    peak = np.max(np.abs(mix)) + 1e-9
    mix = np.tanh(mix / peak * 1.25) / np.tanh(1.25) * 0.92
    mix = mix[:, : int(D * SR)]
    with wave.open(out_path, 'w') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((np.clip(mix.T, -1, 1) * 32767).astype(np.int16).tobytes())
    print(f'  sound: {out_path}  ({D:.1f}s, {sum(1 for c in C["cues"] if c["kind"] == "voice")} voices, {sum(1 for c in C["cues"] if c["kind"] == "sfx")} effects)')

if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
