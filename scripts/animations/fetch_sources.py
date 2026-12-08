#!/usr/bin/env python3
"""Download free motion sources into a local cache (never into Git).

Re-runnable: finished files are skipped by SHA256 manifest, partial files resume
with HTTP Range, failures are listed and can be retried with --only.
Usage: python3 -I scripts/animations/fetch_sources.py [--only id,id] [--cache DIR]
"""
import argparse, hashlib, json, os, sys, time, urllib.request, zipfile, pathlib

SOURCES = [
  {"id": "kinemiq-glb", "url": "https://github.com/Kinemiq/free-game-animations/releases/download/v1.0/KinemIQ_Free_Animations_CC0_GLB.zip",
   "license": "CC0-1.0", "licenseUrl": "https://creativecommons.org/publicdomain/zero/1.0/", "author": "KinemIQ", "mocap": True,
   "page": "https://github.com/Kinemiq/free-game-animations"},
  {"id": "accad-female1", "url": "https://accad.ohio-state.edu/sites/accad.osu.edu/files/Female1_bvh.zip",
   "license": "CC-BY-3.0", "licenseUrl": "https://creativecommons.org/licenses/by/3.0/", "author": "ACCAD, The Ohio State University", "mocap": True,
   "page": "https://accad.ohio-state.edu/research/motion-lab/mocap-system-and-data"},
  {"id": "accad-male1", "url": "https://accad.ohio-state.edu/sites/accad.osu.edu/files/Male1_bvh.zip",
   "license": "CC-BY-3.0", "licenseUrl": "https://creativecommons.org/licenses/by/3.0/", "author": "ACCAD, The Ohio State University", "mocap": True,
   "page": "https://accad.ohio-state.edu/research/motion-lab/mocap-system-and-data"},
  {"id": "accad-male2", "url": "https://accad.ohio-state.edu/sites/accad.osu.edu/files/Male2_bvh.zip",
   "license": "CC-BY-3.0", "licenseUrl": "https://creativecommons.org/licenses/by/3.0/", "author": "ACCAD, The Ohio State University", "mocap": True,
   "page": "https://accad.ohio-state.edu/research/motion-lab/mocap-system-and-data"},
  {"id": "100style", "url": "https://zenodo.org/records/8127870/files/100STYLE.zip?download=1",
   "license": "CC-BY-4.0", "licenseUrl": "https://creativecommons.org/licenses/by/4.0/", "author": "Ian Mason, Sebastian Starke, Taku Komura (100STYLE)", "mocap": True,
   "page": "https://www.ianxmason.com/100style/"},
]

def sha256(p):
  h = hashlib.sha256()
  with open(p, "rb") as f:
    for chunk in iter(lambda: f.read(1 << 20), b""): h.update(chunk)
  return h.hexdigest()

def download(url, dest, tries=5):
  part = dest.with_suffix(dest.suffix + ".part")
  for attempt in range(1, tries + 1):
    try:
      have = part.stat().st_size if part.exists() else 0
      req = urllib.request.Request(url, headers={"User-Agent": "wpg-anim-fetch/1.0", **({"Range": f"bytes={have}-"} if have else {})})
      with urllib.request.urlopen(req, timeout=60) as r:
        mode = "ab" if have and r.status == 206 else "wb"
        with open(part, mode) as f:
          while True:
            b = r.read(1 << 20)
            if not b: break
            f.write(b)
      part.rename(dest); return
    except Exception as e:  # retry with backoff, keep .part for resume
      print(f"  attempt {attempt} failed: {e}", file=sys.stderr); time.sleep(min(30, 2 ** attempt))
  raise RuntimeError(f"download failed: {url}")

def main():
  ap = argparse.ArgumentParser()
  ap.add_argument("--cache", default=os.path.expanduser("~/.cache/wpg3d/anim-src"))
  ap.add_argument("--only", default="")
  a = ap.parse_args()
  cache = pathlib.Path(a.cache); cache.mkdir(parents=True, exist_ok=True)
  manifest_p = cache / "manifest.json"
  manifest = json.loads(manifest_p.read_text()) if manifest_p.exists() else {}
  only = set(filter(None, a.only.split(",")))
  failed = []
  for s in SOURCES:
    if only and s["id"] not in only: continue
    zip_p = cache / f"{s['id']}.zip"; out = cache / s["id"]
    done = manifest.get(s["id"])
    if done and zip_p.exists() and out.exists() and done.get("sha256") == sha256(zip_p):
      print(f"skip {s['id']} (verified)"); continue
    try:
      print(f"fetch {s['id']}")
      if not zip_p.exists(): download(s["url"], zip_p)
      digest = sha256(zip_p)
      with zipfile.ZipFile(zip_p) as z:
        for n in z.namelist():  # refuse path traversal
          if n.startswith("/") or ".." in pathlib.PurePosixPath(n).parts: raise RuntimeError(f"unsafe path {n}")
        z.extractall(out)
      manifest[s["id"]] = {**s, "sha256": digest, "bytes": zip_p.stat().st_size, "fetchedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())}
      manifest_p.write_text(json.dumps(manifest, indent=2))
    except Exception as e:
      print(f"FAILED {s['id']}: {e}", file=sys.stderr); failed.append(s["id"])
  if failed: print("retry with --only " + ",".join(failed)); sys.exit(1)

if __name__ == "__main__": main()
