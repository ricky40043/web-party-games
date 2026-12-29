<script setup lang="ts">
import JoinBadge from './JoinBadge.vue'

const showSettings = defineModel<boolean>({ default: false })
</script>

<template>
  <JoinBadge v-slot="{ code, count, limit, full, invite }">
    <!-- 右上角單一齒輪設定按鈕：所有設定與控制皆收納於此，絕不遮擋遊戲 HUD -->
    <div class="pointer-events-none fixed right-2.5 top-2.5 z-40" data-testid="host-topbar" @keydown.esc.stop="showSettings = false">
      <div class="pointer-events-auto relative">
        <button
          data-testid="quality-toggle"
          class="relative z-50 grid h-10 w-10 place-items-center rounded-full border border-white/25 bg-slate-950/75 text-xl text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-slate-900"
          type="button"
          title="設定與派對控制"
          aria-label="設定與派對控制"
          aria-controls="host-settings-panel"
          :aria-expanded="showSettings"
          @click="showSettings = !showSettings"
        >
          ⚙️
        </button>

        <!-- 點擊外部自動關閉背景遮罩 -->
        <div v-if="showSettings" class="fixed inset-0 z-40" @click="showSettings = false" />

        <div
          v-if="showSettings"
          id="host-settings-panel"
          data-testid="quality-menu"
          class="absolute right-0 top-12 z-50 max-h-[calc(100dvh-4.25rem)] w-72 max-w-[calc(100vw-1.25rem)] overflow-y-auto rounded-2xl border border-white/15 bg-slate-900/95 p-3 shadow-2xl backdrop-blur-md"
        >
          <section class="mb-2.5 rounded-xl bg-white/10 p-3 text-sm text-white" data-testid="host-invite">
            <h2 class="font-bold">邀請玩家加入</h2>
            <p class="my-2 flex justify-between tabular-nums">
              <span>房號 <strong class="tracking-widest text-party-300">{{ code }}</strong></span>
              <span>{{ count }} / {{ limit }} 人</span>
            </p>
            <button
              type="button"
              data-testid="host-invite-open"
              class="w-full rounded-lg bg-party-300 py-2 font-bold text-slate-950 disabled:bg-slate-300"
              :disabled="full"
              @click="showSettings = false; invite()"
            >{{ full ? '已滿' : '顯示 QR Code' }}</button>
          </section>
          <slot />
        </div>
      </div>
    </div>
  </JoinBadge>
</template>
