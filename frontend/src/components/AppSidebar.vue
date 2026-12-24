<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Button as TButton, Menu as TMenu, MenuGroup as TMenuGroup, MenuItem as TMenuItem, Submenu as TSubmenu } from 'tdesign-vue-next'

interface Section {
  id: string
  title: string
  items?: { title: string; path?: string }[]
}
const groups: { title: string; sections: Section[] }[] = [
  { title: '总览', sections: [
    { id: 'overview', title: '资源总览' },
  ] },
  { title: '核心资源', sections: [
    { id: 'devices', title: '设备资源管理', items: [{ title: '节点资源', path: '/' }] },
    { id: 'components', title: '算法组件管理', items: [{ title: '组件列表', path: '/components' }, { title: '创建新组件', path: '/components/new' }] },
    { id: 'chains', title: '业务链路管理', items: [
      { title: '链路管理', path: '/chains' }, { title: '运行状态' }, { title: '数据记录' }, { title: '数据回放' },
    ] },
    { id: 'monitor', title: '运行状态监控', items: [{ title: '主机监控', path: '/monitor' }] },
  ] },
  { title: '平台管理', sections: [
    { id: 'users', title: '用户管理' },
    { id: 'logs', title: '日志管理' },
  ] },
]
const collapsed = defineModel<boolean>('collapsed', { required: true })
const route = useRoute()
// 详情归入所属列表，等路由守卫确认切换后再更新高亮。
const active = computed(() => route.name === 'component-detail' ? '/components' : route.name === 'chain-detail' ? '/chains' : route.path)
const section = computed(() => active.value.split('/')[1] || 'devices')
const expanded = ref([section.value])
watch(section, id => { expanded.value = [id] })

// 收起时 TDesign 的浮层开关也会发出 expand，不能覆盖常驻菜单的展开项。
function onExpand(keys: (string | number)[]) {
  if (!collapsed.value) expanded.value = keys.map(String)
}
async function toggleSection(id: string) {
  if (collapsed.value) {
    collapsed.value = false
    // 先让 Menu 恢复展开布局，再打开用户点选的分组。
    await nextTick()
    expanded.value = [id]
  } else {
    expanded.value = expanded.value.includes(id) ? expanded.value.filter(key => key !== id) : [...expanded.value, id]
  }
}
</script>

<template>
  <nav class="sidebar" :class="{ wide: !collapsed }" aria-label="主导航">
    <t-menu :expanded="expanded" @expand="onExpand" :value="active" :collapsed="collapsed" :width="[211, 50]">
      <t-menu-group v-for="group in groups" :key="group.title" :title="group.title">
        <!-- 切换形态时释放悬浮菜单与关闭定时器，避免关闭事件清空刚点选的分组。 -->
        <t-submenu v-for="entry in group.sections" :key="entry.id + (collapsed ? '-popup' : '')" :value="entry.id"
          :disabled="!entry.items" :aria-disabled="!entry.items" :aria-label="entry.title" :class="{ current: section === entry.id }"
          :tabindex="entry.items ? 0 : undefined" :aria-expanded="entry.items ? !collapsed && expanded.includes(entry.id) : undefined"
          @keydown.enter.self.prevent="toggleSection(entry.id)" @keydown.space.self.prevent="toggleSection(entry.id)"
          @click="collapsed && entry.items && toggleSection(entry.id)">
          <template #icon>
            <span class="nav-symbol" :class="entry.id"
              :title="entry.items ? entry.title : entry.title + '（暂未开放）'" />
          </template>
          <template #title><span :title="entry.items ? undefined : '暂未开放'">{{ entry.title }}</span></template>
          <t-menu-item v-for="item in entry.items" :key="item.title" :value="item.path || item.title" :to="item.path"
            :router-link="!!item.path" :disabled="!item.path" :aria-disabled="!item.path" :aria-current="active === item.path ? 'page' : undefined"
            :title="item.path ? undefined : '暂未开放'">{{ item.title }}</t-menu-item>
        </t-submenu>
      </t-menu-group>
      <template #operations>
        <t-button variant="text" class="nav-toggle" :aria-label="collapsed ? '展开导航' : '收起导航'" :aria-expanded="!collapsed" @click="collapsed = !collapsed">
          <img v-if="collapsed" src="../assets/shell/indent-right.svg" alt="" />
          <img v-else src="../assets/shell/indent-left.svg" alt="" />
        </t-button>
      </template>
    </t-menu>
  </nav>
</template>

<style scoped>
.sidebar { z-index: 3; position: fixed; inset: 48px auto 0 0; background: var(--surface-subtle); }
.sidebar .t-default-menu { display: block; background: inherit; --td-comp-size-l: 38px; --td-comp-margin-xs: 4.2px; --td-brand-color-light: #e6edfa; }
.sidebar :deep(.t-menu) { padding: 6px; }
.sidebar:not(.wide) :deep(.t-menu-group__title) { display:none; }
.sidebar:not(.wide) :deep(.t-menu-group + .t-menu-group) { margin-top:4.2px; }
.wide :deep(.t-menu) { padding: 0 8.44px 12px; }
.wide :deep(.t-menu-group__title) { padding: 17px 17px 0; font-size: 12px; line-height: 21.1px; }
.wide :deep(.t-menu-group + .t-menu-group) { margin-top: 4.2px; }
.wide :deep(.t-submenu > .t-menu__item) { padding: 0 17px; color: var(--td-text-color-secondary); }
.wide :deep(.t-menu__sub .t-menu__item.t-is-disabled) { color: var(--td-text-color-secondary); }
.wide :deep(.t-menu__sub .t-menu__item) { padding-left: 46.4px; }
.sidebar :deep(.t-submenu.current > .t-menu__item) { color: var(--td-brand-color); background: transparent; }
.sidebar :deep(.t-submenu:focus-visible > .t-menu__item) { outline: 2px solid var(--td-brand-color); outline-offset: -2px; }
.sidebar :deep(.t-submenu:focus-visible) { outline: none; }
.nav-symbol { flex: none; width: 21.11px; height: 21.11px; mask-position: center; mask-repeat: no-repeat; background: #000; }
.current .nav-symbol { background: var(--td-brand-color); }
.nav-symbol.chains { background: currentColor; }
.nav-symbol.overview { mask-image: url('../assets/shell/overview.svg'); }
.nav-symbol.devices { mask-image: url('../assets/shell/devices.svg'); }
.current .nav-symbol.devices { mask:none; background: url('../assets/shell/devices-active.svg') center no-repeat; }
.nav-symbol.components { mask-image: url('../assets/shell/components.svg'); }
.nav-symbol.chains { mask-image: url('../assets/shell/chains.svg'); }
.nav-symbol.monitor { mask-image: url('../assets/shell/monitor.svg'); }
.nav-symbol.users { mask-image: url('../assets/shell/users.svg'); }
.nav-symbol.logs { mask-image: url('../assets/shell/logs.svg'); }
.wide .nav-symbol { margin-right: 8.44px; }
.wide :deep(.t-fake-arrow) { width: 17px; height: 17px; background: #000; mask: url('../assets/shell/chevron-down.svg') center no-repeat; }
.wide :deep(.t-fake-arrow--active) { background: currentColor; mask-image: url('../assets/shell/chevron-up.svg'); }
.wide :deep(.t-fake-arrow > *) { display: none; }
.sidebar :deep(.t-menu__operations:not(:empty)) { padding: 0; flex: none; }
.sidebar .nav-toggle { width: 100%; height: 58px; padding: 0; border-radius: 0; }
.wide .nav-toggle { justify-content: flex-start; padding-left: 25px; }
.nav-toggle img { display: block; }
@media (max-width: 760px) {
  .wide { box-shadow: 4px 0 10px #18233212; }
}
</style>
