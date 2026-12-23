#!/usr/bin/env python3
"""Curated clip list → clips.json. Every clip is a distinct source take (no mirrors / renames)."""
import json
ACCAD = dict(author="ACCAD Motion Capture Lab, The Ohio State University", license="CC-BY-3.0", licenseUrl="https://creativecommons.org/licenses/by/3.0/", url="https://accad.ohio-state.edu/research/motion-lab/mocap-system-and-data", mocap=True)
QUAT = dict(author="Quaternius", license="CC0-1.0", licenseUrl="https://creativecommons.org/publicdomain/zero/1.0/", mocap=False)
U1 = "quaternius-ual1/Universal Animation Library[Standard]/Unreal-Godot/"
U2 = "quaternius-ual2/Universal Animation Library 2[Standard]/Unreal-Godot/"
sources = {
 "ual1": dict(file=U1+"UAL1_Standard.glb", rmFile=U1+"UAL1_Standard_RM.glb", url="https://quaternius.itch.io/universal-animation-library", **QUAT),
 "ual2": dict(file=U2+"UAL2_Standard.glb", rmFile=U2+"UAL2_Standard_RM.glb", url="https://quaternius.itch.io/universal-animation-library-2", **QUAT),
 "accad-m2": dict(file="accad-male2/x.bvh", restFile="accad-male2/Male2_A1_Stand.bvh", **ACCAD),
 "accad-m1": dict(file="accad-male1/x.bvh", restFile="accad-male1/Male1_A1_Stand.bvh", **ACCAD),
 "100style": dict(file="100style/100STYLE/x.bvh", restFile="100style/100STYLE/Neutral/Neutral_ID.bvh", author="Ian Mason, Sebastian Starke, Taku Komura (100STYLE dataset)", license="CC-BY-4.0", licenseUrl="https://creativecommons.org/licenses/by/4.0/", url="https://zenodo.org/records/8127870", mocap=True,
   boneMap=dict(hips="Hips",spine="Chest",chest="Chest2",upperChest="Chest4",neck="Neck",head="Head",leftShoulder="LeftCollar",leftUpperArm="LeftShoulder",leftLowerArm="LeftElbow",leftHand="LeftWrist",rightShoulder="RightCollar",rightUpperArm="RightShoulder",rightLowerArm="RightElbow",rightHand="RightWrist",leftUpperLeg="LeftHip",leftLowerLeg="LeftKnee",leftFoot="LeftAnkle",leftToes="LeftToe",rightUpperLeg="RightHip",rightLowerLeg="RightKnee",rightFoot="RightAnkle",rightToes="RightToe")),
 # One GLB per clip, all on the same Unreal-style skeleton. README: "The art assets (3d models, rigs, animations) are all licensed under CC0".
 "mesh2motion": dict(file="mesh2motion/x.glb", author="Mesh2Motion (Scott Petrovic and contributors)", license="CC0-1.0", licenseUrl="https://creativecommons.org/publicdomain/zero/1.0/", url="https://github.com/Mesh2Motion/mesh2motion-app", mocap=False),
 "accad-f1": dict(file="accad-female1/x.bvh", restFile="accad-female1/Female1_A01_Stand.bvh", **ACCAD),
 # CMU Graphics Lab Motion Capture Database (BVH conversion by B. Hahne; frame 0 of every take is a T-pose).
 "cmu": dict(file="cmu/x.bvh", restFile="@self", author="CMU Graphics Lab Motion Capture Database (mocap.cs.cmu.edu; created with funding from NSF EIA-0196217), BVH conversion by B. Hahne",
   license="CMU-free", licenseUrl="https://mocap.cs.cmu.edu/faqs.php", url="https://mocap.cs.cmu.edu/", mocap=True,
   boneMap=dict(hips="Hips",spine="LowerBack",chest="Spine",upperChest="Spine1",neck="Neck",head="Head",leftShoulder="LeftShoulder",leftUpperArm="LeftArm",leftLowerArm="LeftForeArm",leftHand="LeftHand",rightShoulder="RightShoulder",rightUpperArm="RightArm",rightLowerArm="RightForeArm",rightHand="RightHand",leftUpperLeg="LeftUpLeg",leftLowerLeg="LeftLeg",leftFoot="LeftFoot",leftToes="LeftToeBase",rightUpperLeg="RightUpLeg",rightLowerLeg="RightLeg",rightFoot="RightFoot",rightToes="RightToeBase")),
}
clips = []
def add(id, name, cat, pack, src, take, **kw): clips.append(dict(id=id, name=name, category=cat, pack=pack, source=src, take=take, **kw))
L = dict(loop=True)
LOCO = dict(loop=True, locomotion=True)
# ---------- Quaternius UAL1 (hand-keyed) ----------
for id, name, cat, pack, take, kw in [
 ("idle","待機","locomotion","core","Idle_Loop",L), ("idle-talk","聊天待機","emote","social","Idle_Talking_Loop",L),
 ("walk","走路","locomotion","core","Walk_Loop",LOCO), ("walk-formal","正式步行","locomotion","core","Walk_Formal_Loop",LOCO),
 ("jog","慢跑","locomotion","core","Jog_Fwd_Loop",LOCO), ("sprint","衝刺","locomotion","core","Sprint_Loop",LOCO),
 ("crouch-idle","蹲姿待機","locomotion","core","Crouch_Idle_Loop",L), ("crouch-walk","蹲走","locomotion","core","Crouch_Fwd_Loop",LOCO),
 ("jump-start","起跳","jump","core","Jump_Start",{}), ("jump-air","滯空","jump","core","Jump_Loop",dict(loop=True,airborne=True)), ("jump-land","落地","jump","core","Jump_Land",{}),
 ("roll","翻滾","jump","core","Roll",{}),
 ("punch-jab","刺拳","combat","combat","Punch_Jab",{"events":{"hit":0.25}}), ("punch-cross","直拳","combat","combat","Punch_Cross",{"events":{"hit":0.3}}),
 ("sword-idle","持劍待機","combat","combat","Sword_Idle",L), ("sword-spin","迴旋斬","combat","combat","Sword_Attack",{"events":{"hit":0.55}}),
 ("hit-chest","胸口受擊","reaction","core","Hit_Chest",{}), ("hit-head","頭部受擊","reaction","core","Hit_Head",{}),
 ("death","倒下","reaction","core","Death01",{}),
 ("pistol-idle","持槍待機","shooting","shooting","Pistol_Idle_Loop",L), ("pistol-aim","瞄準","shooting","shooting","Pistol_Aim_Neutral",L),
 ("pistol-aim-up","向上瞄準","shooting","shooting","Pistol_Aim_Up",L), ("pistol-aim-down","向下瞄準","shooting","shooting","Pistol_Aim_Down",L),
 ("pistol-shoot","開槍","shooting","shooting","Pistol_Shoot",{"events":{"fire":0.05}}), ("pistol-reload","換彈","shooting","shooting","Pistol_Reload",{}),
 ("spell-enter","施法準備","special","special","Spell_Simple_Enter",{}), ("spell-idle","施法蓄力","special","special","Spell_Simple_Idle_Loop",L),
 ("spell-cast","施放","special","special","Spell_Simple_Shoot",{"events":{"release":0.2}}), ("spell-exit","收招","special","special","Spell_Simple_Exit",{}),
 ("push","推","interaction","interaction","Push_Loop",L), ("pickup","撿起","interaction","interaction","PickUp_Table",{"events":{"grab":0.5}}),
 ("interact","互動按壓","interaction","interaction","Interact",{}), ("kneel-fix","跪地修理","interaction","interaction","Fixing_Kneeling",L),
 ("idle-torch","高舉物品","interaction","interaction","Idle_Torch_Loop",L),
 ("sit-down","坐下","interaction","social","Sitting_Enter",{}), ("sit-idle","坐著","interaction","social","Sitting_Idle_Loop",L),
 ("sit-talk","坐著聊天","interaction","social","Sitting_Talking_Loop",L), ("stand-up","起立","interaction","social","Sitting_Exit",{}),
 ("drive","開車","sports","sports","Driving_Loop",L), ("swim","游泳","sports","sports","Swim_Fwd_Loop",dict(loop=True,locomotion=True,airborne=True)), ("swim-idle","踩水","sports","sports","Swim_Idle_Loop",dict(loop=True,airborne=True)),
 ("dance","跳舞","emote","social","Dance_Loop",L),
]: add(id,name,cat,pack,"ual1",take,**kw)
# ---------- Quaternius UAL2 (hand-keyed) ----------
for id, name, cat, pack, take, kw in [
 ("climb","攀爬","jump","core","ClimbUp_1m",{}), ("knockback","擊退","reaction","core","Hit_Knockback",{}), ("get-up","起身","reaction","core","LayToIdle",{}),
 ("ninja-jump","大跳起跳","jump","core","NinjaJump_Start",{}), ("ninja-air","大跳滯空","jump","core","NinjaJump_Idle_Loop",dict(loop=True,airborne=True)), ("ninja-land","大跳落地","jump","core","NinjaJump_Land",{}),
 ("slide-start","滑壘開始","jump","core","Slide_Start",{}), ("slide","滑行","jump","core","Slide_Loop",L), ("slide-exit","滑行起身","jump","core","Slide_Exit",{}),
 ("punch-hook","勾拳","combat","combat","Melee_Hook",{"events":{"hit":0.3}}),
 ("sword-a","揮劍・上斬","combat","combat","Sword_Regular_A",{"events":{"hit":0.3}}), ("sword-b","揮劍・橫斬","combat","combat","Sword_Regular_B",{"events":{"hit":0.3}}),
 ("sword-c","揮劍・突刺","combat","combat","Sword_Regular_C",{"events":{"hit":0.3}}), ("sword-combo","劍連段","combat","combat","Sword_Regular_Combo",{}),
 ("sword-heavy","重劍連擊","combat","combat","Sword_Heavy_Combo",{}), ("sword-dash","突進斬","combat","combat","Sword_Dash",{}), ("sword-block","持劍格擋","combat","combat","Sword_Block",{}),
 ("shield-idle","舉盾","combat","combat","Idle_Shield_Loop",L), ("shield-bash","盾擊","combat","combat","Shield_OneShot",{}), ("shield-dash","盾衝","combat","combat","Shield_Dash",{}),
 ("shield-break","破防","reaction","combat","Idle_Shield_Break",{}),
 ("throw","過肩投擲","sports","sports","OverhandThrow",{"events":{"release":0.45}}), ("chop","揮斧／木槌","sports","sports","TreeChopping_Loop",{"loop":True,"events":{"impact":0.55}}),
 ("carry-walk","搬運行走","interaction","interaction","Walk_Carry_Loop",LOCO), ("open-chest","開寶箱","interaction","interaction","Chest_Open",{}),
 ("eat","吃東西","interaction","interaction","Consume",{}), ("harvest","採收","interaction","interaction","Farm_Harvest",{}), ("plant","播種","interaction","interaction","Farm_PlantSeed",{}),
 ("water","澆水","interaction","interaction","Farm_Watering",{}), ("phone","講電話","emote","social","Idle_TalkingPhone_Loop",L),
 ("idle-fold-arms","抱胸等待","emote","social","Idle_FoldArms_Loop",L), ("idle-lantern","提燈","interaction","interaction","Idle_Lantern_Loop",L),
 ("rail-idle","倚欄","emote","social","Idle_Rail_Loop",L), ("rail-call","倚欄呼喊","emote","social","Idle_Rail_Call",{}),
 ("nod-yes","點頭","emote","social","Yes",{}), ("shake-no","搖頭","emote","social","Idle_No_Loop",L),
 ("zombie-idle","殭屍待機","special","special","Zombie_Idle_Loop",L), ("zombie-walk","殭屍走","special","special","Zombie_Walk_Fwd_Loop",LOCO), ("zombie-scratch","殭屍抓","special","special","Zombie_Scratch",{}),
]: add(id,name,cat,pack,"ual2",take,**kw)
# ---------- ACCAD (real motion capture) ----------
A = "auto"
for id, name, cat, pack, src, take, kw in [
 ("walk-mocap","走路（動捕）","locomotion","core","accad-m2","Male2_B3_Walk.bvh",dict(loop=True,locomotion=True,cycle=[0.9,1.4])),
 ("run-mocap","跑步（動捕）","locomotion","core","accad-m2","Male2_C3_Run.bvh",dict(loop=True,locomotion=True,cycle=[0.55,1.0])),
 ("walk-mocap-f","走路（動捕・女）","locomotion","core","accad-f1","Female1_B03_Walk1.bvh",dict(loop=True,locomotion=True,cycle=[0.9,1.4])),
 ("walk-back","後退走","locomotion","core","accad-m2","Male2_B5_WalkBackwards.bvh",dict(loop=True,locomotion=True,cycle=[0.9,1.5])),
 ("run-back","後退跑","locomotion","core","accad-m2","Male2_C7_RunBackwards.bvh",dict(loop=True,locomotion=True,cycle=[0.5,1.0])),
 ("strafe-left","左側移","locomotion","core","accad-m2","Male2_B22_SideStepLeft.bvh",dict(trim=A)),
 ("strafe-right","右側移","locomotion","core","accad-m2","Male2_B23_SideStepRight.bvh",dict(trim=A)),
 ("run-start","起跑","locomotion","core","accad-m2","Male2_C1_StandToRun.bvh",dict(trim=A)),
 ("run-stop","急停","locomotion","core","accad-m2","Male2_C2_RunToStand.bvh",dict(trim=A)),
 ("run-turn-180","跑步迴轉","locomotion","core","accad-m2","Male2_C16_RunTurnAround.bvh",dict(trim=A)),
 ("walk-turn-180","走路迴轉","locomotion","core","accad-m2","Male2_B15_WalkTurnAround.bvh",dict(trim=A)),
 ("skip","蹦跳步","locomotion","core","accad-f1","Female1_A13_Skipping.bvh",dict(loop=True,locomotion=True,cycle=[0.6,1.3])),
 ("crawl","爬行","locomotion","core","accad-m2","Male2_A11_Crawl.bvh",dict(loop=True,locomotion=True,cycle=[1.0,2.4])),
 ("crouch-down","蹲下","locomotion","core","accad-m2","Male2_A7_Crouch.bvh",dict(trim=A)),
 ("lie-down","躺下","reaction","core","accad-m2","Male2_A8_CrouchToLie.bvh",dict(trim=A)),
 ("lie-get-up","躺姿起身","reaction","core","accad-m2","Male2_A10_LieToCrouch.bvh",dict(trim=A)),
 ("idle-sway","重心搖擺待機","locomotion","core","accad-m2","Male2_A2_Sway.bvh",dict(loop=True,cycle=[2.0,4.0])),
 ("look-around","東張西望","emote","social","accad-m2","Male2_A4_LookAround.bvh",dict(trim=[1.0,9.0])),
 ("swing-arms","甩手暖身","emote","social","accad-m2","Male2_A3_SwingArms.bvh",dict(loop=True,cycle=[0.8,2.0])),
 ("hop","單腳跳","jump","core","accad-m2","Male2_B17_WalkToHopToWalk.bvh",dict(trim=A)),
 ("leap","跨步飛躍","jump","core","accad-m2","Male2_B18_WalkToLeapToWalk.bvh",dict(trim=A)),
 ("running-jump","助跑跳","jump","core","accad-m2","Male2_C19_RunToJumpToWalk.bvh",dict(trim=A)),
 ("pickup-box","搬起箱子","interaction","interaction","accad-m2","Male2_A5_PickUpBox.bvh",dict(trim=A)),
 ("carry-box-walk","抱箱行走","interaction","interaction","accad-m2","Male2_B20_WalkWithBox.bvh",dict(loop=True,locomotion=True,cycle=[0.9,1.4])),
 ("putdown-box","放下箱子","interaction","interaction","accad-m2","Male2_B21_PutDownBoxToWalk.bvh",dict(trim=A)),
 ("cartwheel","側翻","special","special","accad-f1","Female1_D6_CartWheel.bvh",dict(trim=A)),
 ("bow","鞠躬","emote","social","accad-m2","Male2_D7_WalkToBow.bvh",dict(trim=[2.0,6.1])),
 ("victory-mocap","勝利歡呼","emote","social","accad-m2","Male2_D9_Victory1.bvh",dict(trim=[0.0,6.0])),
 ("victory-mocap-2","勝利慶祝","emote","social","accad-m2","Male2_D10_Victory2.bvh",dict(trim=[2.4,8.0])),
 ("wave","揮手打招呼","emote","social","accad-f1","Female1_A01_Stand.bvh",dict(window=[1.0,3.2],overlay="wave-right",notes="身體、頭與左手為 Female1_A01_Stand 1.0–3.2 秒的真人站姿動捕；右手舉高揮動為本專案原創關鍵影格（免費動捕集沒有乾淨的單手招手；舊版取自 Victory2 0.8–2.4 秒，身體側轉下蹲、不像招手，已替換）")),
 ("cheer","雙手高舉歡呼","emote","social","accad-f1","Female1_D4_RandomStuff.bvh",dict(window=[1.0,3.3],notes="RandomStuff 錄製中 1.0–3.3 秒的雙手高舉片段")),
 ("taunt","挑釁","emote","social","accad-m2","Male2_D11_ReadyToTaunt1ToReady.bvh",dict(trim=A)),
 ("warm-up","熱身","emote","social","accad-m2","Male2_D9_WarmUpToReadyToWarmUp.bvh",dict(trim=[0.0,4.0])),
 ("fight-ready","備戰","combat","combat","accad-m2","Male2_D1_StandToReady.bvh",dict(trim=A)),
 ("fight-bounce","備戰跳步","combat","combat","accad-m2","Male2_E8_Bounce.bvh",dict(loop=True,cycle=[0.5,1.2])),
 ("fight-advance","前進步","combat","combat","accad-m2","Male2_E4_QuickAdvance.bvh",dict(trim=A)),
 ("fight-retreat","後撤步","combat","combat","accad-m2","Male2_E6_QuickRetreat.bvh",dict(trim=A)),
 ("jab-left","左刺拳（動捕）","combat","combat","accad-m2","Male2_E1_JabLeft.bvh",dict(trim=A)),
 ("jab-right","右刺拳（動捕）","combat","combat","accad-m2","Male2_E2_JabRight.bvh",dict(trim=A)),
 ("cross-left","左直拳","combat","combat","accad-m2","Male2_E3_CrossLeft.bvh",dict(trim=A)),
 ("cross-right","右直拳","combat","combat","accad-m2","Male2_E4_CrossRight.bvh",dict(trim=A)),
 ("hook-left","左勾拳","combat","combat","accad-m2","Male2_E5_HookLeft.bvh",dict(trim=A)),
 ("hook-right","右勾拳","combat","combat","accad-m2","Male2_E6_HookRight.bvh",dict(trim=A)),
 ("uppercut-left","左上勾拳","combat","combat","accad-m2","Male2_E7_UppercutLeft.bvh",dict(trim=A)),
 ("uppercut-right","右上勾拳","combat","combat","accad-m2","Male2_E8_UppercutRight.bvh",dict(trim=A)),
 ("body-hook-left","左腹勾","combat","combat","accad-m2","Male2_E9_BodyHookLeft.bvh",dict(trim=A)),
 ("backfist","反手拳","combat","combat","accad-m2","Male2_E12_BackfistRight.bvh",dict(trim=A)),
 ("block-high","高位格擋","combat","combat","accad-m2","Male2_E17_BlockMiddleHigh.bvh",dict(trim=A)),
 ("block-low","低位格擋","combat","combat","accad-m2","Male2_E18_BlockMiddleLow.bvh",dict(trim=A)),
 ("block-left","左側格擋","combat","combat","accad-m2","Male2_E11_BlockLeftHigh.bvh",dict(trim=A)),
 ("dodge-left","向左閃避","combat","combat","accad-m2","Male2_E19_DodgeLeft.bvh",dict(trim=A)),
 ("dodge-right","向右閃避","combat","combat","accad-m2","Male2_E20_DodgeRight.bvh",dict(trim=A)),
 ("duck","下潛閃躲","combat","combat","accad-m2","Male2_E21_DuckLeft.bvh",dict(trim=A)),
 ("quick-step-left","快速左閃","combat","combat","accad-m2","Male2_C24_QuickSidestepLeft.bvh",dict(trim=A)),
 ("quick-step-right","快速右閃","combat","combat","accad-m2","Male2_C25_QuickSidestepRight.bvh",dict(trim=A)),
 ("kick-front","前踢","combat","combat","accad-m2","Male2_G2_FrontKick.bvh",dict(trim=A,events={"hit":0.45})),
 ("kick-side","側踢","combat","combat","accad-m2","Male2_G1_SidekickLeadingLeft.bvh",dict(trim=A)),
 ("kick-roundhouse","迴旋踢","combat","combat","accad-m2","Male2_G9_RoundhouseRight.bvh",dict(trim=A)),
 ("kick-crescent","新月踢","combat","combat","accad-m2","Male2_G12_CrescentLeft.bvh",dict(trim=A)),
 ("kick-push","推踢","combat","combat","accad-m2","Male2_G18_PushKickRight.bvh",dict(trim=A)),
 ("kick-spin-back","轉身後踢","combat","combat","accad-m2","Male2_G4_SpinningBackKick.bvh",dict(trim=A)),
 ("kick-back","後踢","combat","combat","accad-m2","Male2_G5_BackKick.bvh",dict(trim=A)),
 ("kick-axe","下劈踢","combat","combat","accad-m2","Male2_G6_AxeKick.bvh",dict(trim=A)),
 ("kick-double","二段踢","combat","combat","accad-m2","Male2_G16_DoubleKick.bvh",dict(trim=A)),
 ("capoeira","卡波耶拉","special","special","accad-m2","Male2_G7_Capoeira.bvh",dict(trim=A)),
]: add(id,name,cat,pack,src,take,**kw)
# ---------- CMU Graphics Lab (cut to single repetitions by hand-speed analysis, reviewed frame by frame) ----------
for id,name,cat,pack,take,w,kw in [
 ("archery","拉弓射箭","shooting","shooting","79_86",[0.7,3.4],{}),
 ("row-stroke","坐姿划槳","sports","sports","79_95",[1.0,6.5],dict(loop=True,lowerFrom="sit-idle",rootMotion="keep",notes="上半身為 CMU 79_95 划槳動捕，下半身與骨盆取自 sit-idle（Quaternius）坐姿")),
 ("arm-wrestle","比腕力","sports","sports","22_17",[1.2,6.9],dict(loop=True)),
 ("golf-swing","高爾夫揮桿","sports","sports","64_01",[0.9,3.6],{}),
 ("bat-swing","棒球揮棒","sports","sports","124_07",[2.0,4.4],{}),
 ("pitch","投球","sports","sports","124_01",[1.2,4.6],{}),
 ("kick-ball","踢球射門","sports","sports","10_01",[3.6,6.2],{}),
 ("shoot-hoop","投籃","sports","sports","124_03",[2.4,4.4],{}),
 ("throw-disc","擲飛盤","sports","sports","79_92",[0.6,4.4],{}),
 ("skate-push","滑板蹬地","sports","sports","134_06",[0.3,2.4],{}),
 ("ride","騎車姿勢","sports","sports","85_09",[0.3,2.0],dict(loop=True)),
 ("high-five","擊掌","interaction","social","20_11",[0.3,1.9],{}),
 ("conduct","指揮","emote","social","120_04",[1.8,8.4],dict(loop=True)),
 ("flag-signal","揮旗指揮","emote","social","13_26",[1.0,7.0],dict(loop=True)),
 ("surprised","驚訝","emote","social","120_15",[3.0,5.6],{}),
 ("laugh","大笑","emote","social","79_70",[0.5,5.6],{}),
 ("cry","哭泣","emote","social","79_72",[0.6,7.0],dict(loop=True)),
 ("scared","害怕縮身","emote","social","79_73",[4.4,6.4],{}),
 ("cheer-open","張臂歡呼","emote","social","79_69",[0.7,5.8],{}),
 ("flex","秀肌肉","emote","social","79_94",[1.5,6.5],{}),
 ("shiver","冷到發抖","reaction","core","80_41",[1.0,6.5],dict(loop=True)),
 ("dizzy","暈眩搖晃","reaction","core","137_15",[2.2,9.0],dict(loop=True)),
 ("drum","打鼓","interaction","interaction","79_18",[0.5,6.0],dict(loop=True)),
 ("fish-cast","拋竿收線","interaction","interaction","79_34",[0.4,5.4],{}),
 ("dig-shovel","鏟土","interaction","interaction","79_04",[0.5,3.0],{}),
 ("chop-wood","劈柴","interaction","interaction","79_01",[1.6,3.0],{}),
 ("hammer-nail","敲釘子","interaction","interaction","62_07",[0.6,2.0],{}),
 ("stir","攪拌","interaction","interaction","79_13",[0.5,5.0],dict(loop=True)),
 ("rake","耙地","interaction","interaction","79_87",[1.0,5.8],dict(loop=True)),
 ("tug-pull","拔河拉繩","sports","sports","81_07",[4.0,9.4],dict(loop=True)),
 # Picked by the owner from the 2026-12-11 candidate reel (numbers refer to 14-動作候選 video).
 ("jump-joy","原地跳上跳下（女勝利，#10）","emote","social","49_02",[0.3,8.0],dict(loop=True)),
 ("wave-hello","揮手打招呼（女，#24）","emote","social","141_16",[0.3,2.45],{}),
 ("wave-big","大揮手（男，#25）","emote","social","143_25",[0.3,5.45],{}),
 ("laugh-point","捧腹大笑（笑零分的人，#34）","emote","social","14_17",[2.0,10.0],dict(loop=True)),
 ("dance-twist","扭扭舞（#35）","dance","social","141_12",[0.3,4.65],dict(loop=True)),
 ("dance-chicken","小雞舞（#36）","dance","social","143_34",[0.3,6.45],dict(loop=True)),
 ("dance-macarena","瑪卡蓮娜舞（#37）","dance","social","143_35",[0.3,10.0],dict(loop=True)),
 ("dance-groove","律動舞（#43）","dance","social","111_05",[0.3,7.65],dict(loop=True,facing="median")),
 ("superhero","超級英雄姿勢（總冠軍，#46）","emote","social","55_22",[5.0,13.0],dict(loop=True)),
]: add(id,name,cat,pack,"cmu",take+".bvh",window=w,**kw)
# ---------- original gestures over captured standing / hopping bodies ----------
add("wave-cute","可愛揮手（女）","emote","social","accad-f1","Female1_A02_Sway.bvh",window=[2.0,4.4],overlay="wave-cute",notes="身體為 Female1_A02_Sway 真人站姿動捕；臉旁小幅揮手為本專案原創關鍵影格")
add("clap","拍手","emote","social","accad-m1","Male1_A1_Stand.bvh",window=[0.4,3.0],overlay="clap",notes="身體為 Male1_A1_Stand 真人站姿動捕；雙手拍擊為本專案原創關鍵影格（免費動捕集沒有乾淨的拍手）")
add("cheer-fist","握拳振臂（男）","emote","social","accad-m2","Male2_A1_Stand.bvh",window=[0.4,3.6],overlay="cheer-fist",notes="身體為 Male2_A1_Stand 真人站姿動捕；右手握拳振臂為本專案原創關鍵影格")
import os
if os.environ.get('CMU_REVIEW'):
  import re as _re
  for take,w in json.load(open(os.environ['CMU_REVIEW'])).items():
    clips.append(dict(id="cmu-"+take,name=take,category="candidate",pack="candidates",source="cmu",take=take+".bvh",window=w,trim="auto"))
if os.environ.get('CANDIDATES'):
  for id,src,take,w in [("cand-d4a","accad-f1","Female1_D4_RandomStuff.bvh",[1.0,3.3]),("cand-d4b","accad-f1","Female1_D4_RandomStuff.bvh",[11.8,14.4]),("cand-d4c","accad-f1","Female1_D4_RandomStuff.bvh",[5.8,7.5]),("cand-d5","accad-f1","Female1_D5_RandomStuff2.bvh",[6.2,8.0]),("cand-d5a","accad-f1","Female1_D5_RandomStuff2.bvh",[1.0,3.0]),("cand-v1","accad-m2","Male2_D9_Victory1.bvh",[2.4,4.9]),("cand-v2","accad-m2","Male2_D10_Victory2.bvh",[0.8,2.4]),("cand-d2","accad-f1","Female1_D2_Wait.bvh",[21.8,24.3])]:
    clips.append(dict(id=id,name=id,category="candidate",pack="candidates",source=src,take=take,window=w))
  takes=[]
# ---------- 100STYLE (real motion capture, stylised locomotion) ----------
import csv, os
CUTS={}
_cf=os.path.expanduser("~/.cache/wpg3d/anim-src/100style/100STYLE/Frame_Cuts.csv")
if os.path.exists(_cf):
  for row in csv.DictReader(open(_cf)): CUTS[row["STYLE_NAME"]]=row
def style(id,name,cat,pack,sty,kind,extra=None,**kw):
  kw.update(extra or {})
  c=CUTS.get(sty)
  if not c: return
  a,b=int(c[kind+"_START"])/60,int(c[kind+"_STOP"])/60
  if kind=="ID": w=[a+1,min(b-0.5,a+13)]; kw.setdefault("cycle",[2.0,4.5])
  elif kind=="FW": w=[a+6,min(b,a+16)]; kw.setdefault("cycle",[0.9,1.7]); kw["locomotion"]=True
  else: w=[a+4,min(b,a+12)]; kw.setdefault("cycle",[0.5,1.1]); kw["locomotion"]=True
  add(id,name,cat,pack,"100style",f"{sty}/{sty}_{kind}.bvh",loop=True,window=[round(w[0],2),round(w[1],2)],**kw)
for args in [
 ("sad-idle","沮喪待機","emote","social","Depressed","ID"), ("sad-walk","垂頭喪氣走","emote","social","Depressed","FW"),
 ("happy-idle","雀躍待機","emote","social","Elated","ID"),
 ("angry-idle","生氣待機","emote","social","Angry","ID"), ("proud-idle","得意待機","emote","social","Proud","ID"),
 ("strut","神氣走","emote","social","Strutting","FW"), ("tired-walk","疲憊走","emote","social","Old","FW"),
 ("balance-walk","平衡走","sports","sports","Balance","FW"),
 ("tiptoe","躡手躡腳","locomotion","core","Tiptoe","FW"), ("bunny-hop","雙腳跳行","jump","core","TwoFootJump","FW"),
 ("high-knees","高抬腿跑","sports","sports","HighKnees","FR"), ("airplane-run","飛機跑","emote","social","Aeroplane","FR"),
 ("wave-walk","邊走邊揮手","emote","social","Waving","FW"), ("wave-idle","站著揮手","emote","social","Waving","ID"),
 ("limp","跛行","reaction","core","LimpLeft","FW"), ("march","踏步行進","locomotion","core","March","FW"),
 ("robot-walk","機器人走","emote","social","Robot","FW"), ("penguin-walk","企鵝走","emote","social","Penguin","FW"),
 ("chicken-walk","小雞走","emote","social","Chicken","FW"),
 # in-place dance styles (performed idles), split into feminine / masculine dance pools at runtime.
 # Reviewed and rejected: GracefulArms (one arm frozen out), FairySteps / Robot (barely move), SwingShoulders (turns its back), Star (static).
 # Standing idles for the lobby / picker (replace the arms-down sway as the default ready pose).
 ("idle-akimbo","叉腰待機","emote","social","Akimbo","ID"), ("idle-hands-back","背手待機","emote","social","ArmsBehindBack","ID"),
 ("idle-arms-crossed","抱胸待機","emote","social","ArmsFolded","ID"), ("idle-pockets","插口袋待機","emote","social","HandsInPockets","ID"),
 ("dance-wiggle","扭臀舞","dance","social","WiggleHips","ID"), ("dance-bouncy","彈跳舞步","dance","social","BouncyLeft","ID"),
 ("dance-wild","狂野手舞","dance","social","WildArms","ID"), ("dance-whirl","旋臂舞","dance","social","WhirlArms","ID"),
 ("dance-morris","踢踏民俗舞","dance","social","Morris","ID"), ("dance-arms-round","大繞臂舞","dance","social","SwingArmsRound","ID"),
]: style(*args)
style("cheer-jump","雙腳跳歡呼（女）","emote","social","TwoFootJump","FR",extra=dict(overlay="cheer-arms-up",notes="身體為 100STYLE TwoFootJump（FR 錄製，轉為原地）雙腳跳動捕；雙手 V 字揮舞為本專案原創關鍵影格"))
# ---------- Ninja / blade / rifle set (2026-12-23) ----------
M2M = "mesh2motion"
def m2m(id,name,cat,pack,file,take,**kw): add(id,name,cat,pack,M2M,take,file=file+".glb",**kw)
m2m("run-ninja","忍者跑（動漫）","locomotion","core","run-anime","Run_Anime",loop=True,locomotion=True)
m2m("run-stealth","潛行快跑","locomotion","core","run-stealth","Run_Stealth",loop=True,locomotion=True)
# Ninja run: arms and trunk of the Rocket capture (hands trailing behind) over the long, high-kneed stride of Run_Anime.
add("run-ninja-back","忍者跑（雙手向後）","locomotion","core","100style","Rocket/Rocket_FR.bvh",loop=True,locomotion=True,cycle=[0.5,0.9],lowerFrom="run-ninja",lowerFit=0.35,notes="上半身為 100STYLE Rocket 動捕，骨盆與腿為 Mesh2Motion Run_Anime（CC0）")
m2m("knife-throw","擲飛刀","combat","shooting","knife-throw","Knife_Throw",trim=[0.1,1.0])
# The same throw in two parts, for games that load first and release on a second press.
m2m("knife-ready","舉苦無預備","combat","shooting","knife-throw","Knife_Throw",trim=[0,0.22],part=True)
m2m("knife-release","苦無出手","combat","shooting","knife-throw","Knife_Throw",trim=[0.22,1.0],part=True)
m2m("slash-combo","單手刀連斬","combat","combat","one-hand-slash-combo","One_Hand_Slash_Combo")
m2m("jump-slash","跳劈","combat","combat","jump-attack","Attack_Jump")
m2m("slash-heavy","雙手橫斬","combat","combat","two-handed-horizontal-swing","Two_Handed_Horizontal_Swing",trim=[0.2,1.35])
m2m("slash-overhead","雙手下劈","combat","combat","two-handed-overhead-slam","Two_Handed_Overhead_Slam",trim=[0.25,1.5])
m2m("blade-idle","持刀待機","combat","combat","one-hand-weapon-idle","One Hand Weapon Idle",loop=True)
m2m("rifle-idle","持步槍待機","shooting","shooting","rifle-idle","Rifle_Idle",loop=True)
m2m("rifle-fire","步槍掃射","shooting","shooting","rifle-fire","Rifle_Fire")
m2m("rifle-run","持步槍跑","shooting","shooting","rifle-run","Rifle_Run",loop=True,locomotion=True)
m2m("rifle-run-fire","邊跑邊掃射","shooting","shooting","rifle-fire","Rifle_Fire",loop=True,locomotion=True,lowerFrom="rifle-run",lowerFit=0,notes="上半身為 Rifle_Fire，骨盆與腿為 Rifle_Run")
m2m("rifle-walk","持步槍走","shooting","shooting","rifle-walk","Rifle_Walk",loop=True,locomotion=True)
m2m("rifle-reload","步槍換彈","shooting","shooting","rifle-reload","Rifle_Reload")
ids=[c["id"] for c in clips]; assert len(ids)==len(set(ids)), "duplicate id"
def span(c): w=c.get("window") or (c.get("trim") if isinstance(c.get("trim"),list) else None); return w or [0,1e9]
real=[c for c in clips if c["category"]!="candidate" and "lowerFit" not in c and "part" not in c]  # part / lowerFit clips reuse a take over other legs on purpose
for i,a in enumerate(real):
  for b in real[i+1:]:
    if (a["source"],a["take"])==(b["source"],b["take"]):
      wa,wb=span(a),span(b)
      assert wa[1]<=wb[0] or wb[1]<=wa[0], f"overlapping segments of one take: {a['id']} / {b['id']}"
REJECTED=[{"source":"100style","take":"HandsBetweenLegs/HandsBetweenLegs_ID.bvh","reason":"站姿整段彎腰到膝蓋，當待機姿勢會像跌倒，不收錄"},{"source":"accad-f1","take":"Female1_C03_Run.bvh","reason":"只有 36 幀，找不到接縫誤差 <0.05 的完整步態週期（0.35），不收錄"},{"source":"100style","take":"Drunk/Drunk_FW.bvh","reason":"醉步不具週期性，循環接縫誤差 0.50，不收錄"},{"source":"100style","take":"Elated/Elated_FW.bvh","reason":"循環接縫誤差 0.30（放寬週期範圍後仍超標），不收錄"},{"source":"100style","take":"Rushed/Rushed_FR.bvh","reason":"循環接縫誤差 0.71，不收錄"},{"source":"kinemiq-glb","take":"全部 34 段","reason":"README 載明動作即 Quaternius UAL 重定向版本，與 UAL 原檔重複，依去重規則不另計"}]
json.dump({"sources":sources,"clips":clips,"rejected":REJECTED}, open("clips.json","w"), ensure_ascii=False, indent=1)
print(len(clips),"clips")
