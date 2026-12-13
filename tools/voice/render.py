#!/usr/bin/env python3
"""Renders the broadcast clips the pickleball-heroes render does not have (this game's names, the toss and break lines),
in the same voices and speeds, with Kokoro-82M (Apache-2.0, runs on this Mac).
  ~/.cache/pickleball/ttsenv/bin/python tools/voice/render.py [--limit N]
Reads ~/.cache/pickleball/voice-web/missing.json (written by `node tools/voice/pack.mjs plan`), writes one 24 kHz mono
16-bit WAV per clip into ~/.cache/pickleball/voice-web/<voice>/<key>.wav.
Loudness: each new clip is brought to the loudness its voice's existing pickleball-heroes clips have on the same meter
(BS.1770 K-weighted, gated), so a spliced name sits level with the words around it; peaks are kept under -1.5 dBFS.
"""
import argparse, glob, json, math, os, sys
import numpy as np
import soundfile as sf
from scipy.signal import lfilter

SR = 24000
CACHE = os.path.expanduser("~/.cache/pickleball/voice-web")
HEROES = os.environ.get("HEROES_VOICE", os.path.expanduser("~/pickeball-heroes/.claude/worktrees/agent-a2bd45482d0ab896d/unreal/Saved/VoiceRender"))
PEAK = 10 ** (-1.5 / 20)

def _biquad(kind, fc, gain, q, rate):
    a_ = 10 ** (gain / 40); w0 = 2 * math.pi * fc / rate; al = math.sin(w0) / (2 * q); c = math.cos(w0); s = math.sqrt(a_)
    if kind == "shelf":
        b = [a_ * ((a_ + 1) + (a_ - 1) * c + 2 * s * al), -2 * a_ * ((a_ - 1) + (a_ + 1) * c), a_ * ((a_ + 1) + (a_ - 1) * c - 2 * s * al)]
        a = [(a_ + 1) - (a_ - 1) * c + 2 * s * al, 2 * ((a_ - 1) - (a_ + 1) * c), (a_ + 1) - (a_ - 1) * c - 2 * s * al]
    else:
        b = [(1 + c) / 2, -(1 + c), (1 + c) / 2]; a = [1 + al, -2 * c, 1 - al]
    return np.array(b) / a[0], np.array(a) / a[0]

SHELF = _biquad("shelf", 1500.0, 4.0, 1 / math.sqrt(2), SR)
HPASS = _biquad("hp", 38.0, 0.0, 0.5, SR)

def loudness(x):
    """BS.1770 integrated loudness (LUFS), gated; clips under 0.4 s are measured whole."""
    y = lfilter(*HPASS, lfilter(*SHELF, x))
    n = int(0.4 * SR); hop = int(0.1 * SR)
    if len(y) < n: return -0.691 + 10 * math.log10(np.mean(y * y) + 1e-12)
    blocks = np.array([np.mean(y[i:i + n] ** 2) for i in range(0, len(y) - n + 1, hop)])
    lk = -0.691 + 10 * np.log10(blocks + 1e-12)
    g = blocks[lk > -70]
    if not len(g): return -70.0
    rel = -0.691 + 10 * math.log10(np.mean(g)) - 10
    g = blocks[(lk > -70) & (lk > rel)]
    return -0.691 + 10 * math.log10(np.mean(g) + 1e-12)

def voice_target(voice, cache={}):
    """The mean loudness of this voice's existing clips on this meter (names and short pieces, like what is rendered here)."""
    if voice in cache: return cache[voice]
    files = []
    for man in [os.path.join(HEROES, "manifest.json"), os.path.join(HEROES, "v", voice, "manifest.json")]:
        if not os.path.exists(man): continue
        rows = [r for r in json.load(open(man)) if r["voice"] == voice and r["kind"] in ("name", "static", "number")]
        files += [os.path.join(os.path.dirname(man), r["file"]) for r in rows[:60]]
    vals = []
    for f in files:
        x, sr = sf.read(f, dtype="float32")
        if x.ndim > 1: x = x.mean(1)
        if len(x) > SR * 0.3: vals.append(loudness(x))
    cache[voice] = float(np.median(vals)) if vals else -16.0
    print("voice", voice, "target %.1f LUFS on this meter (%d reference clips)" % (cache[voice], len(vals)), flush=True)
    return cache[voice]

def level(x, target):
    """Gain to the target loudness, then a soft limiter on the peaks only (turning the whole clip down instead left
    names 1 to 3 dB under the words around them). Two passes: the limiter takes a little loudness back."""
    for _ in range(3):
        x = x * (10 ** ((target - loudness(x)) / 20))
        knee = 0.5 * PEAK
        a = np.abs(x); over = a > knee
        x = np.where(over, np.sign(x) * (knee + (PEAK - knee) * np.tanh((a - knee) / (PEAK - knee))), x)
        if abs(loudness(x) - target) < 0.3: break
    return x.astype(np.float32)

def relevel():
    """Re-level every clip already in the cache (after a change to level())."""
    job = json.load(open(os.path.join(CACHE, "missing.json")))
    for i, c in enumerate(job["clips"]):
        if not os.path.exists(c["out"]): continue
        x, _ = sf.read(c["out"], dtype="float32")
        if len(x) > SR * 0.05: sf.write(c["out"], level(x, voice_target(c["voice"])), SR, subtype="PCM_16")
        if i % 500 == 0: print("relevel", i, flush=True)

def render(pipes, voice, text, speed):
    from kokoro import KPipeline
    lang = voice[0]
    if lang not in pipes: pipes[lang] = KPipeline(lang_code=lang, repo_id="hexgrad/Kokoro-82M")
    parts = [np.asarray(a) for _, _, a in pipes[lang](text, voice=voice, speed=speed)]
    x = np.concatenate(parts) if parts else np.zeros(1, dtype=np.float32)
    nz = np.where(np.abs(x) > 0.01)[0]  # trim silence at both ends, keep a few ms (as the pickleball-heroes render)
    if len(nz): x = x[max(0, nz[0] - 120): nz[-1] + 600]
    return x.astype(np.float32)

def main():
    p = argparse.ArgumentParser(); p.add_argument("--limit", type=int, default=0); p.add_argument("--relevel", action="store_true"); a = p.parse_args()
    if a.relevel: relevel(); return
    job = json.load(open(os.path.join(CACHE, "missing.json")))
    speed = job["speed"]; clips = job["clips"]
    if a.limit: clips = clips[:a.limit]
    pipes = {}
    for i, c in enumerate(clips):
        if os.path.exists(c["out"]): continue
        text = c["text"] + ("." if c["kind"] in ("name", "number", "score", "shot") else "")
        x = render(pipes, c["voice"], text, speed[c["role"]])
        if len(x) > SR * 0.05: x = level(x, voice_target(c["voice"]))
        os.makedirs(os.path.dirname(c["out"]), exist_ok=True)
        sf.write(c["out"], x, SR, subtype="PCM_16")
        if i % 200 == 0: print(i, "of", len(clips), c["voice"], repr(c["text"]), flush=True)
    print("rendered", len(clips), "clips into", CACHE)

if __name__ == "__main__":
    main()
