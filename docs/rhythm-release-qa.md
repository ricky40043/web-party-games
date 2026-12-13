# A–D music acceptance checklist (draft, not release approval)

The twelve rhythm games generate their active score and timing from the same
transport. Standard games render the selected built-in arrangement and its
chart guides together. 020 schedules its live demonstration patterns on that
audio clock. 034 performs a single piano arrangement of Beethoven’s Ode to Joy at 100 BPM. Its left-hand attacks are the conductor’s quarter-note targets. The handset uses the synchronized
transport for presentation and judging.

The MP3 experiments below document earlier timing work. The playable scores
above use the built-in arrangements. Physical-device listening checks still
apply. For local video review, compare recorded audio onsets against the
recorded frame markers and report those raw differences separately from the
audio's beat-to-beat difference against the planned score.

## Provenance and repeatable measurements

`python3 scripts/music/probe.py frontend/public/media/music --auditions ./auditions`
from the repository root, with FFmpeg available. It checks file SHA-256 and
exact decoded duration for all 20, estimates an initial audible onset in 10 ms
RMS windows at −50 dBFS, and compares two 100 ms loudness windows on each side
of each candidate splice. Candidate WAVs emulate the current 25 ms pre-seam blend
or mark a track's first six seconds with clicks. They are QA artifacts, not release
assets. RMS similarity supports triage; it cannot establish that phrase, harmony,
perceived meter or instrumental beat are correct. The script does not change MP3s
or the catalog. Separately run `python3 scripts/music/test_catalog.py`.

| Song | Candidate or observation | Acceptance / implementation note |
| --- | --- | --- |
| A03 | RMS begins ~1.98 s; first source-grid candidate 1.9758 s, not 0.0561 s | 0.0561, 0.5360, 1.0159, 1.4959 are silent. Preserve measured source times, but do not show graded cues or grant/penalize input before playback reaches the reviewed audible beat. Confirm aligned onset and any count-in on a phone and host. |
| A05 | RMS begins ~0.50 s; first source-grid candidate 0.5338 s | 0.0324 is silent. Same separation of source grid and graded chart. Do not shift the entire grid or MP3, and don't mistake first audible beat for a bar downbeat. |
| D03 | Current 37.0957→2.7837 s pre/post loudness mismatch 24.7/12.3 dB. Candidate A 37.0957→18.8073, 2.1/0.6 dB; candidate B 34.8109→14.2327, 0.2/0.0 dB. | Zero-based indices 64→32 and 60→24, all preserve 4-beat phase and can reach 45 s without silence. Listen to both at normal level; choose for phrase/meter, not RMS alone. 0.5039 s first selected phase has bass evidence, but 2x subdivision is strong. |
| D05 | Current 37.0009→2.7088 s mismatch 13.6/4.3 dB. Candidate 37.0009→11.8630, 2.4/3.3 dB. | Zero-based 64→20, equal phase and enough headroom. 0.4141 phase is plausible for the kick; audible leading 0.125 s transient is not automatically the downbeat. Audition phase and seam both. |

The opt-in build now uses a separate chart policy in
`frontend/src/sdk/rhythm-timeline.ts`, not edits to the measured grid or MP3s.
A03 excludes source beat indices 0–3 and A05 excludes index 0. The runtime
also drops inputs stamped before the first retained beat so that a tap sent
during silence cannot receive a score or stray penalty simply because it
arrived later. The game's own count-in still applies: for 019 the first
playable source beat and the first graded chart note are not always the same.

D03 candidate B (60→24) and D05 candidate (64→20) are staged for audition
only. The runtime checks index bounds, phase and source/decoded headroom;
the splice planner includes exactly one cue at the audio seam. Diagnostic
two-sided RMS mismatch is lower than the old splice, but listening for
phrase continuity and correct meter remains required. Regenerate original
and candidate audition files with the command above; no 45-second WAVs
or audition files are shipped. Production remains off by default.

## Browser/mobile and multiplayer gates

Use separate builds with the opt-in flag off/on. Keep the production default
off until all affected games are approved. Use the same unaltered MP3 SHA in all
runs. Capture game ID, track ID, source beat, transport time, feedback/score and
OS/browser/version with each test. Pin/force track choice only in the test
harness; any exposed song selection must retain the five-track minimum per pool.
Never estimate end-to-end phone input latency from only a synthetic clock test.

1. **Off/default + failure recovery.** Start 018, 020, 034 and one expansion rhythm game
   from direct practice and a hosted room. Verify original sound/rules, room start,
   pause/replay and rejoin, and no new music fetch while off. With flag on, simulate
   missing catalog/file, decode failure, initial autoplay rejection and then a
   legitimate user gesture. The round must remain operable; confirm no duplicate
   sound, stale overlays or false hits.
2. **On + measured judgment.** Test 018 with B02 (~134 BPM, not its prompt 128) and
   B03 or B05 (~120 BPM). For the same expected beat, deliver at exact target,
   just within each existing judging threshold, and just beyond that threshold.
   Once across each boundary is sufficient to prove unchanged rule behavior;
   include wrong-button and double-input cases where the game supports them.
   Run on host first, then physical iOS Safari and Android Chrome. A synthetic
   Chromium phone test does not replace headset/speaker latency listening.
3. **A03/A05 in an assigned game.** Use 019 (A03 and A05 are actually in its pool).
   Before the retained first beat, touching cannot gain or lose a judged beat.
   If a count-in is kept, it is clearly non-scoring on host and phone. At and after
   the first retained beat, audio hit/cue and scoring agree. Confirm restart,
   mid-round pause/resume and playback position across the intro.
4. **40→45 extension.** Test 033 with its B-pool splice and in addition use a QA
   45-second transport to audition D03/D05 (D is not in the 033 pool). Play
   2 s either side of the seam, then play the full 45 s. No dropouts, double hits,
   duplicate cues near the seam or changes to measured beat period. A/B-listen to
   each proposed splice; document selected indices or reject them. Verify timing
   after pause immediately near the seam and after a second pass/restart.
5. **020 independence.** Compare an identical input sequence with music off and
   with D03/D05 on. Imitation cues, scoring and timing must match; backing remains
   independently adjustable and quieter than the game's cue sounds.
6. **034 ramp.** Compare supported duration(s) with original `beatSchedule()`: first
   judged beat at 1.000 s; accelerate from near 90 to near 120 BPM; identical hit
   bands, combo, and cue times, HUDs agree. Draft must not allow a fixed ~110 BPM C
   track to replace the ramp. Before enabling 034, pitch-preserving audio measured
   beats must be aligned to the original target schedule and passed by listening
   and autoplay/pause/restart checks.
7. **Actual multiplayer.** Two phone clients join one host. Run 018 dynamically,
   and 020 as independent backing; confirm both players get the same cue yet
   individual timing/score. Include one reconnect, pause/resume, retry, and rapid
   change of round/track; verify no ghost note or duplicate AudioContext/source,
   no autoplay hang, and room remains joinable. Verify close/restart releases sound.
8. **Remaining games and catalog.** Smoke-test 035, 036, 250, 251, 265 in addition
   to cases above: links resolve, every group is playable, game input/round
   advances, and no exposed rules change. Confirm content-type, actual build
   artifacts and assets relative to Vite BASE_URL. Save end-to-end logs/trace
   and repeat at production-like host URL before requesting approval.

For an isolated preview only: `cd frontend && VITE_ENABLE_GEMINI_RHYTHM=true npm run dev`. The draft deliberately excludes 034 even when enabled. Do not enable the flag on production before release approval.

### 034 isolated pitch-preserving experiment

A separate offline QA pass rendered all five C-pool tracks at 40.000 seconds
without changing their original MP3s. The target remained the original 68-beat
schedule (first at 1.0000 s and last at 39.3206 s), not a constant BPM chart.
C03 gave the best sampled timing (56 strong source transients, 4.3 ms
median and 19.3 ms p95 absolute displacement from the target); one sampled
peak was about 90 ms early and unmeasured beats still need review. C05 had
five sampled peaks outside 80 ms. These are onset diagnostics, not perceived
timing or device latency. No pilot WAVs are shipped and 034 stays disabled.
