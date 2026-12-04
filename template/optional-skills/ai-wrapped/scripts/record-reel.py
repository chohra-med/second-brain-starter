#!/usr/bin/env python3
"""Render the AI Wrapped reel page to an mp4, one exact frame at a time.
Usage: record-reel.py <reel.html> <out.mp4> [--fps 30] [--music FILE] [--music-offset S] [--sfx-dir DIR] [--stills DIR]
The page exposes seek(seconds); each frame is seek(i / fps) and one screenshot, so the result is the same on any machine.
Writes <out>.cue.json beside the mp4 (scene names, times and the sound plan, for review tools).
Sound: --music is the bed, started --music-offset seconds in so its first beat lands on frame 0 (it loops only when it
is shorter than the film). --sfx-dir is a folder with whoosh/, pop/ and tick/ files: the page's sound plan says where a
whoosh, a hit or a tick belongs and this script places them. The mix is then set to -14 LUFS. With neither flag the
film gets a silent sound track. Use only sounds you have the right to use. Needs Python Playwright (Chromium) and ffmpeg."""
import sys, json, re, pathlib, subprocess, argparse
from playwright.sync_api import sync_playwright
ap = argparse.ArgumentParser(); ap.add_argument("src"); ap.add_argument("out")
ap.add_argument("--fps", type=int, default=30); ap.add_argument("--music"); ap.add_argument("--music-offset", type=float, default=0.0)
ap.add_argument("--sfx-dir"); ap.add_argument("--stills")
a = ap.parse_args()
src, out = pathlib.Path(a.src).resolve(), pathlib.Path(a.out).resolve()
out.parent.mkdir(parents=True, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1080, "height": 1920}, device_scale_factor=1)
    pg.goto(src.as_uri(), wait_until="networkidle")
    reel = pg.evaluate("window.reelReady")
    dur = reel["duration"]; frames = int(round(dur * a.fps))
    cue = {"film": "ai-wrapped-reel", "fps": a.fps, "duration": dur, "sample": reel["sample"],
           "cues": [{"card": c["card"], "id": c["id"], "fromMs": round(c["from"] * 1000), "toMs": round(c["to"] * 1000), "props": {"head": c["head"]}} for c in reel["cues"]],
           "beats": [{"idea": c["idea"], "see": c["see"], "changes": c["changes"]} for c in reel["cues"]],
           "beat": reel.get("beat"), "sfx": reel.get("sfx", [])}
    out.with_suffix(".cue.json").write_text(json.dumps(cue, indent=1) + "\n")
    if a.stills:  # one still from the middle of each scene, for a contact sheet or a review page
        d = pathlib.Path(a.stills); d.mkdir(parents=True, exist_ok=True)
        for i, c in enumerate(reel["cues"]):
            pg.evaluate(f"seek({min(c['to'] - 0.1, (c['from'] + c['to']) / 2 + 0.3):.3f})"); pg.screenshot(path=str(d / f"frame-{i + 1:02d}-mid.png"))
    silent = out.with_suffix(".video.mp4")
    cmd = ["ffmpeg", "-loglevel", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", str(a.fps), "-i", "-",
           "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "17", "-preset", "medium", "-t", f"{dur:.3f}", str(silent)]
    ff = subprocess.Popen(cmd, stdin=subprocess.PIPE)
    for i in range(frames):
        pg.evaluate(f"seek({i / a.fps:.5f})")
        ff.stdin.write(pg.screenshot(type="jpeg", quality=97))
        if i % 150 == 0: print(f"frame {i} of {frames}", flush=True)
    ff.stdin.close()
    if ff.wait() != 0: sys.exit("ffmpeg failed")
    b.close()

def run(cmd): return subprocess.run(cmd, capture_output=True, text=True)
# ---- the sound: bed + placed sounds, mixed, then set to -14 LUFS
KINDS = {"whoosh": ("whoosh", -7.0), "hit": ("pop", -5.0), "tick": ("tick", -11.0)}  # folder, peak level in dBFS before the cue's own gain
ins, parts, placed = [], [], []
if a.music:
    blen = float(run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", a.music]).stdout.strip() or 0)
    if blen - a.music_offset >= dur + 0.2: ins += ["-ss", f"{a.music_offset:.3f}", "-i", a.music]; pre = ""
    else: ins += ["-i", a.music]; pre = "silenceremove=start_periods=1:start_threshold=-45dB:stop_periods=1:stop_duration=0.5:stop_threshold=-45dB,aloop=loop=-1:size=2880000,"
    parts.append(f"[0:a]aresample=48000,{pre}atrim=0:{dur:.3f},volume=-6dB,afade=t=in:d=0.08,afade=t=out:st={dur - 1.2:.2f}:d=1.2,aformat=channel_layouts=stereo[m0]")
if a.sfx_dir:
    files = {k: sorted(f for f in (pathlib.Path(a.sfx_dir) / d).glob("*") if f.suffix.lower() in (".ogg", ".wav", ".mp3", ".flac")) for k, (d, _) in KINDS.items()}
    peak, turn = {}, {}
    for c in reel.get("sfx", []):
        fs = files.get(c["kind"]) or []
        if not fs: continue
        f = fs[turn.get(c["kind"], 0) % len(fs)]; turn[c["kind"]] = turn.get(c["kind"], 0) + 1
        if f not in peak:
            m = re.search(r"max_volume: (-?[\d.]+) dB", run(["ffmpeg", "-hide_banner", "-i", str(f), "-af", "volumedetect", "-f", "null", "-"]).stderr); peak[f] = float(m.group(1)) if m else 0.0
        idx = sum(1 for x in ins if x == "-i")
        ins += ["-i", str(f)]
        g = KINDS[c["kind"]][1] + c.get("gain", 0) - peak[f]
        parts.append(f"[{idx}:a]aresample=48000,aformat=channel_layouts=stereo,volume={g:.1f}dB,adelay={round(c['at'] * 1000)}:all=1[m{idx}]")
        placed.append({"at": c["at"], "kind": c["kind"], "file": f.parent.name + "/" + f.name, "peakDb": round(KINDS[c["kind"]][1] + c.get("gain", 0), 1)})
if parts:
    n = len(parts); wav = out.with_suffix(".mix.wav")
    labels = "".join(re.search(r"\[m\d+\]$", p_).group(0) for p_ in parts)
    graph = ";".join(parts) + f";{labels}amix=inputs={n}:normalize=0:duration=longest,atrim=0:{dur:.3f},apad=whole_dur={dur:.3f}[mix]"
    r = run(["ffmpeg", "-loglevel", "error", "-y", *ins, "-filter_complex", graph, "-map", "[mix]", "-ar", "48000", str(wav)])
    if r.returncode: sys.exit("sound mix failed: " + r.stderr[-800:])
    m = re.search(r'"input_i"\s*:\s*"(-?[\d.]+)"', run(["ffmpeg", "-hide_banner", "-i", str(wav), "-af", "loudnorm=I=-14:TP=-1.5:print_format=json", "-f", "null", "-"]).stderr)
    gain = -14.0 - float(m.group(1)) if m else 0.0
    af = f"volume={gain:.2f}dB,alimiter=limit=0.6:attack=3:release=60:level=disabled"
    r = run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(silent), "-i", str(wav), "-af", af, "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-t", f"{dur:.3f}", "-movflags", "+faststart", str(out)])
    wav.unlink(missing_ok=True)
    print(f"sound: bed {'yes' if a.music else 'no'}, {len(placed)} placed sounds, mix gain {gain:+.1f} dB to reach -14 LUFS")
else:
    r = run(["ffmpeg", "-loglevel", "error", "-y", "-i", str(silent), "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-t", f"{dur:.3f}", "-movflags", "+faststart", str(out)])
if r.returncode: sys.exit("ffmpeg failed: " + r.stderr[-800:])
silent.unlink(missing_ok=True)
if placed:
    cj = json.loads(out.with_suffix(".cue.json").read_text()); cj["sfxPlaced"] = placed; cj["music"] = pathlib.Path(a.music).name if a.music else None
    out.with_suffix(".cue.json").write_text(json.dumps(cj, indent=1) + "\n")
print("wrote", out, f"{frames} frames at {a.fps} fps, {dur:.1f} s")
