<script setup lang="ts">
import {
  Avatar as TAvatar, ConfigProvider as TConfigProvider, Dropdown as TDropdown, Input as TInput,
  MessagePlugin,
} from 'tdesign-vue-next'
import { onBeforeUnmount, ref, watch } from 'vue'
import AppSidebar from './components/AppSidebar.vue'
import { useRoute, useRouter } from 'vue-router'
import { currentUser, logout } from './api/auth'
import {
  ChevronDownIcon, Desktop1Icon, HelpCircleIcon, LocationIcon, NotificationIcon, SearchIcon, TaskTimeIcon,
} from 'tdesign-icons-vue-next'


const route = useRoute()
const uiConfig = { dialog: { placement: 'center' } } as const
const desktop = window.matchMedia('(min-width: 1200px)')
const defaultCollapsed = () => !desktop.matches || route.name === 'resources'
const collapsed = ref(defaultCollapsed())
// 只在跨过断点时改变默认布局，同一宽度范围内保留用户的收放选择。
function adaptSidebar() { collapsed.value = defaultCollapsed() }
desktop.addEventListener('change', adaptSidebar)
onBeforeUnmount(() => desktop.removeEventListener('change', adaptSidebar))
const search = ref('')
const router = useRouter()
const signingOut = ref(false)
async function signOut() {
  if (signingOut.value) return
  signingOut.value = true
  try {
    await logout()
    await router.replace({name:'login'})
  } catch { void MessagePlugin.error('退出失败，请检查网络后重试') }
  finally { signingOut.value = false }
}
const page = ref<{ searchChassis?: (term:string)=>void; searchGlobal?: (term:string)=>void; keyword?:string }>()
function searchLabel() {
  return route.name === 'catalog' ? '搜索组件' : route.name === 'chains' ? '搜索链路' : route.name==='monitor' ? '搜索主机' : '搜索机箱号'
}
watch(()=>route.name,(_,from)=>{
  search.value=''
  if (!from || from==='login' || route.name==='resources') adaptSidebar()
  else if (window.innerWidth <= 760) collapsed.value = true
})
watch(()=>page.value?.keyword,term=>{ search.value=term ?? '' })
function submitSearch(term:string) {
  if (route.name==='catalog' || route.name==='chains') page.value?.searchGlobal?.(term)
  else page.value?.searchChassis?.(term)
}
const tools = [
  { icon: Desktop1Icon, name: '工作台' }, { icon: TaskTimeIcon, name: '任务' }, { icon: NotificationIcon, name: '通知' }, { icon: HelpCircleIcon, name: '帮助' },
]
</script>

<template>
  <RouterView v-if="route.name === 'login'" />
  <template v-else-if="currentUser">
  <header class="topbar">
    <div class="brand-lockup">
      <img class="brand-icon" src="./assets/shell/brand-icon.svg" alt="" />
      <span class="brand-wordmark"><img class="brand" src="./assets/shell/wordmark.png" alt="构序云" /></span>
    </div>
    <div class="top-actions">
      <t-input v-if="['resources','monitor','catalog','chains'].includes(String(route.name))" v-model="search" class="global-search" :placeholder="route.name==='resources' ? '请输入搜索内容' : searchLabel()" clearable
        :aria-label="searchLabel()" @enter="submitSearch(search)" @clear="submitSearch('')">
        <template #prefix-icon><SearchIcon size="20px" /></template>
      </t-input>
      <span v-for="{ icon, name } in tools" :key="name" class="tool-symbol" :title="name + '（暂未开放）'" aria-disabled="true">
        <component :is="icon" size="20px" />
      </span>
      <span class="header-divider"></span><span class="env"><LocationIcon size="20px" />ZONE-1</span>
      <t-dropdown trigger="click" placement="bottom-right" :options="[{content:'退出登录', value:'logout', onClick:signOut}]">
        <button type="button" class="user" :disabled="signingOut" aria-haspopup="menu">
          <t-avatar size="24px" image="/avatar.png" /> <span>{{ currentUser.displayName }}</span><ChevronDownIcon />
        </button>
      </t-dropdown>
    </div>
  </header>
  <AppSidebar v-model:collapsed="collapsed" />
  <main>
    <t-config-provider :global-config="uiConfig">
      <RouterView v-slot="{ Component }">
        <!-- 同一业务模块内返回列表保留筛选、分页和滚动位置，切换模块后释放列表。 -->
        <KeepAlive :key="route.path.split('/')[1]" include="ComponentCatalogView,ChainRepositoryView">
          <component :is="Component" :key="route.path" ref="page" />
        </KeepAlive>
      </RouterView>
    </t-config-provider>
  </main>
  </template>
</template>
