# Approved character assets

Each `<id>.glb` here replaces that character's procedural mesh; every other ID keeps the procedural fallback.
Every GLB has a sibling `<id>.json` (`source`, `rights`, `reviewed`, `front`) and may have `<id>.webp`, a portrait
rendered from the same GLB that replaces the atlas frame in the picker and player chips.

Structural rules (enforced by `scripts/character-models.mjs`): animated skin, all ten clips
(idle/run/jump/attack/swing/hit/fall/wave/victory/lose), embedded textures, no external URIs, <= 5 MiB,
<= 20,000 triangles; portrait WebP <= 200 KiB. Run `node ../scripts/character-models.mjs --write` from `frontend/`
after adding or removing files, then `npm run test && npm run build`.

## Anime series leads (2026-12-06)

One lead per anime series, generated locally: single reference image -> TripoSR mesh -> Blender cleanup,
front-projected texture bake, hand-annotated joints, automatic weights, ten procedurally keyed clips.
**These are unlicensed fan derivatives of third-party characters.** The reference images belong to their rights
holders (URLs are in each `<id>.json`). They were deployed on the repository owner's explicit instruction with that
risk accepted; remove any of them on a rights-holder request. Acceptance was on emulated phones (Playwright,
390x844) and desktop host renders; not yet checked on a physical phone.
