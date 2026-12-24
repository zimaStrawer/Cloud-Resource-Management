<script setup lang="ts">
import { Input as TInput, Tooltip as TTooltip, Tree as TTree, type TreeProps } from 'tdesign-vue-next'
import { computed, ref, watch } from 'vue'
import { CaretRightSmallIcon, CaretDownSmallIcon, Folder1FilledIcon, FolderOpen1FilledIcon, FrameFilledIcon, HelpCircleIcon, IndentLeftIcon, IndentRightIcon, SearchIcon } from 'tdesign-icons-vue-next'
import type { Category } from '../api/catalogTypes'

const props = defineProps<{ categories: Category[]; counts: Record<string, number>; total: number; modelValue: string }>()
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
const collapsed = ref(false)
const keyword = ref('')
const expanded = ref<string[]>([])
const searchTerm = computed(() => keyword.value.trim())
const searchExpanded = ref<string[] | null>(null)
watch(searchTerm, () => { searchExpanded.value = null })
const groups = computed(() => props.categories.map(group => {
  const children = group.children.map(label=>({label,value:label,count:props.counts[label] || 0}))
  return {label:group.label,value:group.label,count:group.children.reduce((sum,label)=>sum+(props.counts[label] || 0),0),children}
}))
const treeFilter = computed<TreeProps['filter']>(() => searchTerm.value
  ? node =>
      (node.label || '').includes(searchTerm.value) || node.getParents().some(parent => parent.label?.includes(searchTerm.value))
  : undefined)
const openKeys = computed(() => searchTerm.value
  ? searchExpanded.value ?? groups.value.map(group => group.value)
  : expanded.value)
const expand: TreeProps['onExpand'] = values => {
  if (searchTerm.value) searchExpanded.value = values.map(String)
  else expanded.value = values.map(String)
}
const activate: TreeProps['onActive'] = (_values, {node}) => {
  emit('update:modelValue', String(node.value))
}
watch(() => props.modelValue, value => {
  const parent = props.categories.find(group=>group.children.includes(value))
  if (parent && !expanded.value.includes(parent.label)) expanded.value.push(parent.label)
})
</script>
<template>
  <aside class="catalog-tree" :class="{ closed: collapsed }" aria-label="组件分类">
    <div class="tree-heading"><template v-if="!collapsed"><strong>分类</strong><t-tooltip content="按业务能力筛选组件"><HelpCircleIcon size="16px" /></t-tooltip></template>
      <button :aria-label="collapsed ? '展开分类' : '收起分类'" :title="collapsed ? '展开分类' : '收起分类'" @click="collapsed=!collapsed"><component :is="collapsed ? IndentRightIcon : IndentLeftIcon" /></button>
    </div>
    <template v-if="!collapsed">
      <div class="tree-search"><t-input v-model="keyword" placeholder="请输入分类名称" clearable><template #suffix-icon><SearchIcon /></template></t-input></div>
      <div class="tree-scroll">
        <button class="tree-all" :class="{ selected: !modelValue }" :aria-pressed="!modelValue" @click="emit('update:modelValue','')"><FrameFilledIcon /> 全部组件（{{ total }}）</button>
        <!-- 搜索和浏览分开维护展开状态，避免清空搜索时树组件恢复全部展开的缓存。 -->
        <t-tree :key="searchTerm ? 'search' : 'browse'" :data="groups" :filter="treeFilter" :expanded="openKeys" line hover expand-on-click-node allow-fold-node-on-filter activable :actived="modelValue ? [modelValue] : []" :transition="false"
          empty="暂无匹配的分类"
          @expand="expand" @active="activate">
          <template #icon="{node}"><component v-if="!node.isLeaf()" :is="node.expanded ? CaretDownSmallIcon : CaretRightSmallIcon" /></template>
          <template #label="{node}"><span class="tree-label"><component v-if="node.data.children?.length" :is="node.expanded ? FolderOpen1FilledIcon : Folder1FilledIcon" /><span class="tree-name">{{ node.label }}<span class="tree-count">（{{ node.data.count }}）</span></span></span></template>
        </t-tree>
      </div>
    </template>
  </aside>
</template>
<style scoped>
.catalog-tree { width:224px; flex:none; display:flex; flex-direction:column; min-height:0; border:1px solid var(--td-component-border); border-radius:3px; }
.catalog-tree.closed { width:40px; }
.tree-heading { height:47px; flex:none; padding:0 12px 0 16px; display:flex; align-items:center; gap:4px; border-bottom:1px solid var(--td-component-stroke); }
.tree-heading strong { font-weight:500; }
.tree-heading > .t-icon { color:var(--td-text-color-placeholder); }
.tree-heading button { margin-left:auto; }
.tree-heading button,.tree-all { background:transparent; color:inherit; border:0; display:flex; align-items:center; }
.closed .tree-heading { padding:0; justify-content:center; }
.closed .tree-heading button { margin:0; }
.tree-search { padding:8px 7px; }
.tree-scroll { overflow:auto; padding:0 7px; scrollbar-width:thin; }
.tree-all { width:100%; gap:8px; height:30px; margin-block:4px; padding:0 8px; border-radius:3px; }
.tree-all.selected { color:var(--td-brand-color); background:var(--surface-subtle); }
.tree-label { display:flex; gap:8px; align-items:center; line-height:22px; }
.tree-name { overflow:hidden; white-space:nowrap; text-overflow:ellipsis; }
.tree-count { color:var(--td-text-color-secondary); }
.catalog-tree :deep(.tree-label > .t-icon) { flex:none; color:#bdcfd9; }
.catalog-tree :deep(.t-tree__item) { height:38px; padding-left:calc(24px * var(--level)); cursor:pointer; }
.catalog-tree :deep(.t-tree__item--open),
.catalog-tree :deep(.t-tree__item[data-level="1"]) { height:34px; }
.catalog-tree :deep(.t-tree__icon) { width:16px; }
.catalog-tree :deep(.t-tree__icon .t-icon) { color:var(--td-text-color-secondary); }
.catalog-tree :deep(.t-tree__label) { min-width:0; margin-left:4px; padding:2px 4px; }
.catalog-tree :deep(.t-tree__label.t-is-active) { background:var(--surface-subtle); color:var(--td-brand-color); }
.catalog-tree :deep(.t-tree__line) { left:8px; bottom:50%; height:34px; }
.catalog-tree :deep(.t-tree__line::before) { box-sizing:border-box; height:100%; width:12px; border-color:var(--td-component-stroke); }
.catalog-tree :deep(.t-tree__line--first) { height:22px; }
@media(max-width:1150px) { .catalog-tree:not(.closed){width:194px;} }
</style>
