# Anime 150 replacement: staged intake, not a completed library

Baseline main f9648a2fdd463b3d662d1546b3d78990db39aa02: nine approved GLBs, 148 existing selectable characters. Do not remove the legacy roster until 150 replacements actually pass release acceptance.

Source https://broadside2037.com/free-3d-anime-characters ; terms https://broadside2037.com/licence (CC0 subset only). The publisher advertises 1,754 rigged avatars, mostly shared-body streetwear variations, not individually crafted JRPG heroes. No purchases, no paid/holder-only assets, no third-party anime IP.

Node 22, from repo root:
```sh
node scripts/anime-150-intake.mjs --self-test
node scripts/anime-150-intake.mjs discover /tmp/party-anime-150
node scripts/anime-150-intake.mjs download /tmp/party-anime-150 5
# only after reviewing the first sample and checking provider download terms:
node scripts/anime-150-intake.mjs download /tmp/party-anime-150 150
```
Discovery does not overwrite the candidate list. Download checks individual source page and embedded CC0, SHA, humanoid skeleton, triangles, embedded textures; never overwrites raw files; stops on first failure. HTML structure and direct download endpoint may change; stop rather than guessing. The script is not visual acceptance. Do not commit raw assets before review.

Release gates:
- 150 visually distinct original anime characters, reject recolors and weak faces; actual full-body render contact sheets.
- Blender VRM conversion or compatible runtime, retarget ten existing SDK clips (idle/run/jump/attack/swing/hit/fall/wave/victory/lose); existing GLB gate <=5 MiB, <=20k triangles, skin and textures, ten clips. Preserve provenance, rights and hashes.
- Integrate stable IDs across picker, portal, lobby, game actors and server validation; migrate saved IDs, update inventory, portraits and tests. Remove old 148 from selectable roster only after new 150 work; delete unused legacy files after reference audit.
- Real browser WebGL, fallback, multiplayer, mobile and physical iPhone acceptance. Do not merge or deploy a partial library.

Evidence: three synthetic candidate/license checks executed in authoring environment. No real source downloads, conversion, human visual acceptance or runtime integration; complete CLI self-test not executed in Node here. No claim of 150 completed characters.
