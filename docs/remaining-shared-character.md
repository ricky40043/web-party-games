# Remaining 63 character routes review

Baseline 218be4da8459f2f8a1b57ef6ac45c2366599fbca. PR #85's report had 232 matches and 63 manual-review games because it inspected index.ts only. Reviewed the 63 in its artifact 15958096689. Sixty already instantiate PartyCharacter through local scene3d modules or buildShowStage. Three lack player 3D actors: 085 taxi, 108 bingo cannon and 111 pinball. The revised audit follows reachable local imports and recognizes buildShowStage and existing shared expansion routes. It must return no missing/manual paths; static evidence is not runtime acceptance.

- 085: add selected characters as miniature visual crew markers on the taxi; NPC passenger, collision, driving and fare logic unchanged. Crew reacts to pickup/delivery.
- 108: add selected characters as operators in the free space between the team board and cannon. Only the firing player's actor attacks, using the existing shot event with added visual-only playerId.
- 111: render a live shared-model operator in each table's portrait slot; swing on flipper, victory on bonus, lose when out. Preserve fallback avatar without WebGL and keep table physics unchanged.
- Custom camera renders expose the existing opt-in scene audit. Dispose loaded actor models on scene exit.
- Tests use two already-approved GLBs as controls; not the new VRoid model. No 150-model claim. No full visual or physical phone validation yet. CI records actual game canvas actors and screenshots.

No changes to 034 or other rhythm logic; no change to roster, game rules, backend, or production deployment. Separate from #86 pilot conversion. Verify static report and all three runtime tests before merging.
