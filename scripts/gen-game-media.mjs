#!/usr/bin/env node
import { renameSync, writeFileSync } from 'node:fs'
import { defaultOutput, gamesInCatalog, inspectMedia, makeManifest, manifestPath } from './media-inventory.mjs'

const manifest = makeManifest(gamesInCatalog().map(game => inspectMedia(game, defaultOutput)))
const temp = manifestPath + '.' + process.pid + '.tmp'
writeFileSync(temp, JSON.stringify(manifest, null, 1) + '\n')
renameSync(temp, manifestPath)
const games = Object.values(manifest)
console.log(`gameMedia.json 共 ${games.length} 款，封面 ${games.filter(game => game.cover).length} 張、預覽 ${games.filter(game => game.preview).length} 支`)
