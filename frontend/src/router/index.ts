import { createRouter, createWebHistory } from 'vue-router'

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'home', component: () => import('@/views/HomeView.vue'), meta: { title: '派對遊戲機' } },
    { path: '/practice', name: 'practice', props: route => ({ initialGame: typeof route.query.game === 'string' ? route.query.game : undefined }), component: () => import('@/components/LocalPractice.vue'), meta: { title: '單人試玩 - 派對遊戲機' } },
    { path: '/solo', name: 'solo-party', props: route => ({ initialGame: typeof route.query.game === 'string' ? route.query.game : undefined }), component: () => import('@/views/SoloPartyView.vue'), meta: { title: '單機／聚會直玩 - 派對遊戲機' } },
    { path: '/join/:roomId?', name: 'join', component: () => import('@/views/JoinView.vue'), props: true, meta: { title: '加入遊戲 - 派對遊戲機' } },
    { path: '/host/:roomId', name: 'host', component: () => import('@/views/HostView.vue'), props: true, meta: { title: '主畫面 - 派對遊戲機' } },
    { path: '/play/:roomId', name: 'play', component: () => import('@/views/PlayerView.vue'), props: true, meta: { title: '控制器 - 派對遊戲機' } },
    { path: '/credits', name: 'credits', component: () => import('@/views/CreditsView.vue'), meta: { title: '素材與授權 - 派對遊戲機' } },
    { path: '/dev/animations', name: 'animation-preview', component: () => import('@/views/AnimationPreview.vue'), meta: { title: '動畫預覽 - 派對遊戲機' } },
    { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/views/NotFoundView.vue') },
  ],
})

router.beforeEach((to) => {
  if (to.meta?.title) document.title = to.meta.title as string
})

export default router
