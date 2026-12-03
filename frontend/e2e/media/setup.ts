import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { chromium, type FullConfig } from '@playwright/test'
import { confirmHardware } from './frames'

export default async function setup(config: FullConfig) {
  const { launchOptions, headless, channel } = config.projects[0].use
  const browser = await chromium.launch({ ...launchOptions, headless, channel })
  try {
    const page = await browser.newPage()
    console.log(`[GPU] ${await confirmHardware(page)}`)
  } finally {
    await browser.close()
  }

  return () => {
    if (process.env.MEDIA_OUTPUT_DIR) return
    const generator = fileURLToPath(new URL('../../../scripts/gen-game-media.mjs', import.meta.url))
    execFileSync(process.execPath, [generator], { stdio: 'inherit' })
  }
}
