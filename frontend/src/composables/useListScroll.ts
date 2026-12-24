import { nextTick, onActivated, ref, watch, type WatchSource } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

// 列表被 KeepAlive 移出文档后，浏览器会清零内部滚动容器的位置。
// 在路由离开前记录位置，返回时等表格完成布局再恢复。
export function useListScroll(results: string, changes: WatchSource[], extra?: string) {
  const root = ref<HTMLElement>()
  const selectors = extra ? [results, extra] : [results]
  let positions: { selector: string; top: number; left: number }[] = []

  onBeforeRouteLeave(() => {
    positions = selectors.flatMap(selector => {
      const el = root.value?.querySelector(selector)
      return el ? [{ selector, top: el.scrollTop, left: el.scrollLeft }] : []
    })
  })
  onActivated(async () => {
    if (!positions.length) return
    await nextTick()
    for (const {selector, top, left} of positions) {
      root.value?.querySelector(selector)?.scrollTo(left, top)
    }
    positions = []
  })
  // 翻页或重新筛选从首行开始，不改变分类树的阅读位置。
  watch(changes, () => {
    const el = root.value?.querySelector(results)
    if (el) el.scrollTop = 0
  }, { flush:'post' })
  return root
}
