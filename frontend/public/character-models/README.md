# Approved character assets only

This directory currently has **zero** approved GLBs. Do not present the procedural fallback as an upgraded character.

Import an independently reviewed, legally usable, self-contained rigged GLB named by the character ID (see docs/character-model-inventory.json). Add a sibling `<id>.json` metadata file with: `{"source":"source or original creation record","rights":"permission/ownership record","reviewed":true,"front":"+Z"}`.

Each GLB must contain an animated skin, all ten named clips (idle/run/jump/attack/swing/hit/fall/wave/victory/lose), embedded textures, no external URIs, <= 5 MiB, <= 20,000 indexed or non-indexed triangles (approximate primitive count). Asset review must also check actual appearance, pose, animation, team identification and permissions. No automatically sourced fan models or copyrighted game rips.

Run `npm run characters:publish` from frontend only after all 148 have been supplied and reviewed. It generates the manifest; `npm run characters:audit` verifies the manifest and reports actual completeness.
