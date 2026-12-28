<script setup lang="ts">
// 遊戲內可找到的素材署名頁（CC BY／CC BY-SA 素材必須標示作者、授權、來源與修改）。
import { computed } from 'vue'
import { CLIPS } from '@/animations/catalog'
import { VOCAL_CATEGORY_LABELS, VOCAL_TRACKS } from '@/games/298-stage-star/vocal-catalog'

const sources = computed(() => {
  const m = new Map<string, { author: string; license: string; licenseUrl: string; url: string; mocap: boolean; clips: string[] }>()
  for (const c of CLIPS) {
    const k = c.source.author + c.source.url
    const e = m.get(k) ?? { author: c.source.author, license: c.source.license, licenseUrl: c.source.licenseUrl, url: c.source.url, mocap: c.source.mocap, clips: [] }
    e.clips.push(c.name); m.set(k, e)
  }
  return [...m.values()]
})
</script>
<template>
  <main class="min-h-[100dvh] bg-slate-950 px-4 py-8 text-slate-100">
    <div class="mx-auto max-w-4xl space-y-8">
      <h1 class="text-2xl font-black">素材與授權</h1>

      <section class="space-y-3" data-testid="vocal-credits-section">
        <h2 class="text-lg font-bold">#298 舞台搶鏡王・真人歌聲（{{ VOCAL_TRACKS.length }} 首）</h2>
        <p class="text-sm text-slate-300">
          以下各剪輯檔皆已修改並各自沿用原授權條款公開（CC BY-SA 檔維持相同授權，CC BY 檔標示作者，CC0 檔維持原樣；不統一改為其他授權）。未經授權人背書。
        </p>
        <div class="grid gap-3">
          <article
            v-for="(t, i) in VOCAL_TRACKS"
            :key="t.id"
            class="rounded-xl bg-slate-900 p-4 text-sm leading-6 border border-white/10"
            data-testid="vocal-credit-item"
          >
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div class="font-bold text-amber-200">
                #{{ String(i + 1).padStart(2, '0') }} {{ t.title }}
              </div>
              <span class="rounded-full bg-slate-800 px-2.5 py-0.5 text-xs text-sky-300">
                {{ VOCAL_CATEGORY_LABELS[t.category] === t.label ? t.label : `${VOCAL_CATEGORY_LABELS[t.category]} · ${t.label}` }}
              </span>
            </div>
            <div class="mt-1 text-slate-200">
              詞曲作者：{{ t.composer }}（詞曲授權：{{ t.compositionLicense }}）
            </div>
            <div class="text-slate-200">演唱者：{{ t.performer }}</div>
            <div>
              來源：<a :href="t.sourceUrl" class="break-all underline text-sky-300" target="_blank" rel="noopener">{{ t.sourceUrl }}</a>
            </div>
            <div>
              錄音與剪輯檔授權：<a :href="t.licenseUrl" class="font-semibold underline text-emerald-300" target="_blank" rel="noopener">{{ t.license }}（{{ t.licenseUrl }}）</a>
            </div>
            <div class="text-slate-300">修改說明：{{ t.modifications }}</div>
            <div class="mt-1 text-xs text-slate-400">
              剪輯檔：<a :href="`/${t.file}`" class="underline hover:text-slate-200" target="_blank" rel="noopener">/{{ t.file }}</a>
            </div>
            <div class="mt-1 break-all font-mono text-[11px] text-slate-400">
              <div>原檔 SHA256：{{ t.rawSha256 }}</div>
              <div>剪輯檔 SHA256：{{ t.clipSha256 }}</div>
            </div>
          </article>
        </div>
      </section>

      <section class="space-y-3">
        <h2 class="text-lg font-bold">角色動作（{{ CLIPS.length }} 段）</h2>
        <p class="text-sm text-slate-300">所有動作皆經重定向至各角色骨架、重新取樣為 30 FPS、移除根位移（原地化）、接地校正，部分裁切或擷取循環段落。未經授權人背書。</p>
        <article v-for="s in sources" :key="s.author + s.url" class="rounded-xl bg-slate-900 p-4 text-sm leading-6" data-testid="credit-source">
          <div class="font-bold">{{ s.author }}{{ s.mocap ? '（真人動作捕捉）' : '（手工動畫）' }}</div>
          <div>來源：<a :href="s.url" class="underline" target="_blank" rel="noopener">{{ s.url }}</a></div>
          <div>授權：<a :href="s.licenseUrl" class="underline" target="_blank" rel="noopener">{{ s.license }}</a></div>
          <div class="text-slate-400">使用於：{{ s.clips.join('、') }}</div>
        </article>
      </section>

      <p class="text-sm text-slate-400">其他 3D 模型、材質與環境光的授權見專案 THIRD_PARTY_ASSETS.md。</p>
      <a href="/" class="inline-block rounded-lg bg-slate-800 px-4 py-2">回首頁</a>
    </div>
  </main>
</template>
