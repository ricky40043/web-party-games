import { test, expect } from '@playwright/test'

test('101 dragon: capture real GLB arena and dragon', async ({ page }, info) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  for (const n of [4, 8]) {
    await page.goto('/e2e/visual-audit-harness.html?artStyle=detailed')
    await page.waitForFunction(() => Array.isArray((window as any).auditGames))
    await page.evaluate(async count => {
      const runtimePath = '/src/sdk/runtime.ts'
      const gamePath = '/src/games/101-dragon-raid/index.ts'
      const { GameRuntime } = await import(runtimePath)
      const { default: game } = await import(gamePath)
      const stage = document.getElementById('stage')!
      stage.style.width = '1920px'
      stage.style.height = '1080px'
      const colors = ['red','blue','yellow','green','purple','orange','cyan','pink']
      const hex = ['#ea666f','#5ca5e7','#e6c34f','#6cc69a','#a68fe4','#e5a567','#65c7cf','#d589ad']
      const players = Array.from({length: count}, (_, i) => ({id:'p'+i,name:'P'+(i+1),avatar:'🐻',color:colors[i],hex:hex[i],character:'bear',emoji:'🐻'}))
      const rt = new GameRuntime({game,roundId:'dragon-art-capture-'+count,practice:true,players,stage,sendToPlayers:()=>{},onResult:()=>{}})
      await rt.init()
      rt.start()
      ;(window as any).dragonCaptureRuntime = rt
    }, n)
    const canvas = page.locator('canvas[data-testid="dragon-raid-3d"]')
    await expect(canvas).toHaveAttribute('data-render-engine','webgl',{timeout:30000})
    await expect(canvas).toHaveAttribute('data-dungeon-props','glb',{timeout:30000})
    await expect(canvas).toHaveAttribute('data-dungeon-rubble','glb',{timeout:30000})
    await expect(canvas).toHaveAttribute('data-dragon-model','glb',{timeout:30000})
    await expect(canvas).toHaveAttribute('data-dragon-asset','vinish-shadow-dragon',{timeout:30000})
    await expect(canvas).toHaveAttribute('data-dragon-clips','5',{timeout:30000})
    await expect(canvas).toHaveAttribute('data-temple-art','glb',{timeout:30000})
    await expect(canvas).toHaveAttribute('data-dragon-animation','idle',{timeout:30000})
    await page.waitForTimeout(1200)
    await page.locator('#stage').screenshot({path:info.outputPath('101-dragon-raid-'+n+'p.png')})
    await page.evaluate(() => (window as any).dragonCaptureRuntime.destroy())
  }
})
