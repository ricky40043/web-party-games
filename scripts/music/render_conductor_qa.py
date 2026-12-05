"""Render pitch-preserving 034 audition candidates. Never writes production assets."""
import argparse
import hashlib
import json
import subprocess
import tempfile
import wave
from pathlib import Path

SR = 44100
DURATION = 40

def schedule():
    beats = []
    t = 1.0
    while t <= DURATION - .3:
        beats.append(round(t, 4))
        t += 60 / (90 + 30 * min(1, max(0, t / DURATION)))
    return beats

def run(*args):
    subprocess.run(args, check=True)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--music", type=Path, default=Path("frontend/public/media/music"))
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    if args.out.resolve().is_relative_to(Path("frontend/public").resolve()):
        raise ValueError("QA output must not be placed in public assets")
    args.out.mkdir(parents=True, exist_ok=True)
    catalog = json.loads((args.music / "catalog.json").read_text())
    target = schedule()
    report = []
    for track in catalog["tracks"]:
        if track["id"] not in catalog["gamePools"]["034"]:
            continue
        source = track["beats"][:len(target)]
        if len(source) != len(target):
            raise ValueError("Insufficient beats")
        # Add actual input/output boundaries. Source and target are sample frames.
        with tempfile.TemporaryDirectory() as tmp:
            wav = Path(tmp) / "source.wav"
            mapping = Path(tmp) / "map.txt"
            run("ffmpeg", "-v", "error", "-y", "-i", str(args.music / track["file"]),
                "-ar", str(SR), "-ac", "2", "-c:a", "pcm_s16le", str(wav))
            with wave.open(str(wav)) as w:
                frames = w.getnframes()
            points = [(0, 0)] + [(round(a*SR), round(b*SR)) for a,b in zip(source,target)] + [(frames, DURATION*SR)]
            if not all(a<c and b<d for (a,b),(c,d) in zip(points,points[1:])):
                raise ValueError("Non-monotonic map")
            mapping.write_text("".join(f"{a} {b}\n" for a,b in points))
            dst = args.out / (track["id"] + "-034-qa.wav")
            run("rubberband", "--duration", str(DURATION), "--timemap", str(mapping), str(wav), str(dst))
            with wave.open(str(dst)) as w:
                actual = w.getnframes()/w.getframerate()
            if abs(actual-DURATION) > .12:
                raise ValueError(f"{dst}: output duration {actual}")
            (args.out / (track["id"]+"-map.txt")).write_text(mapping.read_text())
            report.append({"id":track["id"],"sourceSha256":hashlib.sha256((args.music/track["file"]).read_bytes()).hexdigest(),
                           "duration":actual,"targetBeats":target,"file":dst.name,
                           "status":"UNREVIEWED; map targets are not measured output transients"})
    if len(report)!=5:
        raise ValueError("Expected five C-pool candidates")
    (args.out/"report.json").write_text(json.dumps(report, indent=2))
    print("Rendered five audition candidates; listening and measured onset verification still required")

if __name__ == "__main__":
    main()
