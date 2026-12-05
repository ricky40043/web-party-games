# High-quality character upgrade — asset integration, NOT completed visual upgrade

148 existing IDs are preserved. The inventory contains 148 asset jobs; there are currently **0 actual approved high-quality GLBs**. No asset was generated, downloaded or licensed in this change. Original meshes are still visible as fallback until approved models are supplied. This is intentionally not a visual completion claim.

The shared PartyCharacter class now supports opt-in animated GLBs via a generated manifest; preview, portal and common game renderers use the same path. It retains existing player root, heading, nameplate and collision semantics. Models are loaded only when an attached actor updates. Byte fetches are deduplicated and bounded; each actor parses its own resources. Real authored animation clips are required, not a rigid figure sliding in place. The preview explicitly labels fallback quality.

Import workflow: create/obtain permitted assets; independently review fidelity, animation and provenance; store GLB + metadata under frontend/public/character-models; run npm run characters:publish (fails unless every one of 148 passes structural validation); then run build, game/preview/lobby tests, real-device visual review. Audit is a structural gate, not a substitute for human model quality review. No Flow, external asset request or paid generation is performed.

Outstanding: 148 models, metadata, visual acceptance, model-specific rig/animation retargeting if needed, special non-shared game renderers, and deployment. No main merge in this PR.
