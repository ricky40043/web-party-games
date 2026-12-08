<script setup lang="ts">
// 遊戲內可找到的素材署名頁（CC BY 素材必須標示作者、授權與修改）。
import { computed } from 'vue'
import { CLIPS } from '@/animations/catalog'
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
    <div class="mx-auto max-w-3xl space-y-6">
      <h1 class="text-2xl font-black">素材與授權</h1>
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
