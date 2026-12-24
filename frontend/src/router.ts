import { createRouter, createWebHistory } from 'vue-router'
import { currentUser, restoreSession } from './api/auth'
import { http } from './api/http'

export const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/login', name: 'login', component: () => import('./views/LoginView.vue'), meta: { title: '登录' } },
    { path: '/', name: 'resources', component: () => import('./views/ResourcesView.vue'), meta: { title: '节点资源' } },
    { path: '/monitor', name: 'monitor', component: () => import('./views/ResourcesView.vue'), meta: { title: '主机监控' } },
    { path: '/components', name: 'catalog', component: () => import('./views/ComponentCatalogView.vue'), meta: { title: '组件列表' } },
    { path: '/components/new', name: 'component-create', component: () => import('./views/ComponentCreateView.vue'), meta: { title: '创建新组件' } },
    { path: '/components/:id', name: 'component-detail', component: () => import('./views/ComponentDetailView.vue'), meta: { title: '组件详情' } },
    { path: '/chains', name: 'chains', component: () => import('./views/ChainRepositoryView.vue'), meta: { title: '链路仓库' } },
    { path: '/chains/:id', name: 'chain-detail', component: () => import('./views/ChainDetailView.vue'), meta: { title: '链路详情' } },
    { path: '/:pathMatch(.*)*', redirect: '/' },
  ],
})

// 只接受应用内已注册的业务路径，保留节点抽屉和详情页参数。
export function destination(value: unknown) {
  if (typeof value !== 'string' || !/^\/(?![\/\\])/.test(value)) return '/'
  const target = router.resolve(value)
  return target.name && target.name !== 'login' ? target.fullPath : '/'
}

function loginPage(path: string) {
  return { name: 'login', query: path === '/' ? {} : { redirect: path }, replace: true }
}

router.beforeEach(async to => {
  if (to.name === 'resources' && to.query.node === 'local') return { name:'monitor', query:to.query, replace:true }
  if (currentUser.value === undefined) await restoreSession()
  if (to.name === 'login') return currentUser.value ? destination(to.query.redirect) : true
  return currentUser.value ? true : loginPage(to.fullPath)
})

router.afterEach((to, _from, failure) => {
  if (!failure) document.title = String(to.meta.title) + ' · 构序云'
})

http.interceptors.response.use(response => response, error => {
  const route = router.currentRoute.value
  if (error.response?.status === 401 && route.name !== 'login' && currentUser.value) {
    currentUser.value = null
    void router.replace(loginPage(route.fullPath))
  }
  return Promise.reject(error)
})
