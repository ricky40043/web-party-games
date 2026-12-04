import { defineConfig } from '@playwright/test'
import audit from './playwright.new-game.config'
export default defineConfig({...audit,testMatch:'phone-visual.spec.ts',outputDir:'test-results/phone-visual'})
