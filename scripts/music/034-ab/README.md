# 034 C02 isolated A/B review (not a release gate pass)

## Scope / provenance

- Base main: `b6175c4320ac201fe80cdd674ab586d1ccb4a4b5`; #81 is already merged.
- Production 034 scoring source: `frontend/src/games/034-conductor/logic.ts`, blob `6274351de36cf828f2f351eec49b11b67a94370b`. Compile that file rather than maintaining a duplicate scoring implementation.
- C02 input: [run 47552017067 artifact 15946281250](https://github.com/ricky40043/web-party-games/actions/runs/47552017067/artifacts/15946281250), `conductor/C02-034-qa.wav`, SHA-256 `986f6ccaaa8aa5585459d77c4d3c8955b9a2457ef148d23b65df58fbeba56854`. C04 is a backup only; no candidate WAV is committed.
- A uses the production beatSchedule(40), original 1320/880 Hz accent/metronome envelope, scheduled on Web Audio rather than the production frame-driven 3D renderer. B plays the original C02 candidate PCM with the same 68-beat scoring chart (not measured onsets as the scoring chart).
- Independent synthetic inputs follow the same monotonic-clock target offsets (0, +100, +190, -40 ms). Both variants run in two independent Chromium browser contexts each, not an actual WebSocket room. No physical sensors are simulated as real devices. The production audio feature flag, 034 runtime, 020 scoring and deployment configuration are unchanged.

## Reproduce outside the repo

Requirements: Python 3, playwright 1.57.0, numpy, scipy, Chromium, Node/TypeScript (from frontend dependencies), unzip. Use a local scratch directory so WAVs, masks and generated outputs never enter production assets.

```sh
QA=$(mktemp -d)
cp scripts/music/034-ab/{preview.html,run_qa.py,analyze_capture.py} "$QA/"
unzip -p /path/to/rhythm-audition-candidates.zip conductor/C02-034-qa.wav > "$QA/C02-034-qa.wav"
# Verify candidate SHA-256 above before running.
(cd frontend && npx --no-install tsc src/games/034-conductor/logic.ts --target es2022 --module es2022 --skipLibCheck --outDir "$QA/compiled")
CHROMIUM=/usr/bin/chromium python "$QA/run_qa.py"
# Run analysis even if the PCM coverage assertion fails; preserve exit status.
python "$QA/analyze_capture.py" "$QA"
```

The runner embeds the compiled module in about:blank, avoids network and uses a local autoplay override solely for this headless harness. For manual audition, inline compiled/logic.js in preview.html in place of the /*__LOGIC__*/ marker, open the resulting HTML on a normal browser, choose A or choose C02 WAV and B, press Unlock audio then Start/restart. Pause and resume are independent buttons. Real browser autoplay policies and human hearing remain untested. The tool does not enable the game feature flag.

## Actual local results (Chromium 144.0.7559.96)

The first HTTP/file navigation was blocked by the local browser administrator policy; offline set_content succeeded without changing policy. Initial 256-sample marker-only run passed the 68/68 scoring and lifecycle assertions. A subsequent PCM capture at 256 samples failed its 95% coverage gate (A1 67.30%). The final run used 1024-sample ScriptProcessor with coverage masks; all four full rounds completed, missing bytes and corrupt audio decoded/fell back to A, pause for 1.2 s froze both clocks and events, restart returned to beat zero, and all AudioContexts closed. No page errors. The final test exits **1** only at the PCM coverage assertion; do not treat that as a pass.

| Context | Score | Perfect / Good / OK | Beat marker & input counts | PCM coverage | Callback audio vs judge P95 absolute ms | Input jitter P95 ms |
| --- | ---: | --- | --- | ---: | ---: | ---: |
| A1 | 212 | 34 / 17 / 17 | 68 / 68 | 92.583% | 15.22 | 3.95 |
| A2 | 212 | 34 / 17 / 17 | 68 / 68 | 92.600% | 6.53 | 3.80 |
| B1 | 212 | 34 / 17 / 17 | 68 / 68 | 90.944% | 5.76 | 3.75 |
| B2 | 212 | 34 / 17 / 17 | 68 / 68 | 90.806% | 15.06 | 3.51 |

| Pair | Render callback receipt delta P95 absolute ms | Judge timestamp at callback delta P95 ms | Synthetic input receipt delta P95 ms | Scored offset delta P95 ms |
| --- | ---: | ---: | ---: | ---: |
| A1/A2 | 25.36 | 25.43 | 3.70 | 4.00 |
| B1/B2 | 33.26 | 33.06 | 3.30 | 4.00 |

These are same-machine browser clock/callback diagnostics, not acoustic latency. A scheduled grid marker is **not** a waveform onset. ScriptProcessor is deprecated and may add buffering/drop sample coverage; the sandbox cannot navigate localhost for AudioWorklet. Independent PCM analysis uses +/-100 ms matching, >=95% observed samples per window and separate gap/no-onset states. Final observed windows: A1 12 matches / 53 gaps / 3 no onset, A2 9 / 56 / 3, B1 0 / 65 / 3, B2 0 / 67 / 1. B runtime onset timing is **inconclusive**, not 0% actual musical beat alignment. Previous standalone C02 source WAV analysis 66/68 remains a separate measurement.

Raw evidence produced by the runner: events.csv, pairs.csv, results.json, captures.json, rendered WAVs, per-sample coverage masks, independent onset CSVs and clock_summary.csv. The evidence bundle is supplied separately in the project chat; no raw binary or generated audio is placed in Git. D03/D05 original/staged/alternative seam excerpts are in a separate audition package from the same artifact, not listened to or approved.

## Remaining gates

A proper secure-context AudioWorklet capture or hardware loopback is needed to remove this ScriptProcessor capture limitation. Also still required: actual room WebSocket/host scoring with two phones, iPhone Safari, Android, human audition of C02/C04 and D03/D05, audio output latency, mobile unlock policy, physical sensors and full 3D gameplay. This is a draft review only: do not merge, deploy, or enable production rhythm music.
