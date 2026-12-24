import { FilterIcon } from 'tdesign-icons-vue-next'
import type { State } from '@popperjs/core'
import type { TableColumnFilter, TableProps } from 'tdesign-vue-next'

// 由 Table 管理下拉、选中态和高亮。隐藏默认结果行，给漏斗补上键盘入口。
export const compactFilters = {
  filterRow: () => null,
  filterIcon: (h, { col }) => h('button', {
    type: 'button',
    class: 'filter-trigger',
    'aria-label': '筛选' + (col.filter?.label || ''),
  }, [h(FilterIcon, { size: '16px' })]),
} satisfies Pick<TableProps, 'filterRow' | 'filterIcon'>

// 表头弹层默认以点击触发。焦点随弹层进入选项，Esc 只收起本层，不关闭外层设备对话框。
// 监听器只绑定在 Table 每次打开时创建、关闭时销毁的弹层上。
const filterPopup = {
  popperOptions: {
    onFirstUpdate({ elements: { reference, popper } }: State) {
      if (!(reference instanceof HTMLElement)) return
      const button = reference.querySelector('button')
      // 等 Vue 移除弹层入场时的 visibility:hidden，避免把焦点送到隐藏控件。
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!popper.isConnected || !reference.contains(document.activeElement)) return
        const option = popper.querySelector<HTMLElement>('label.t-is-checked') ?? popper.querySelector('label')
        option?.focus({ preventScroll:true })
      }))
      popper.addEventListener('keydown', event => {
        if (event.key !== 'Escape' || event.isComposing) return
        event.stopPropagation()
        event.preventDefault()
        button?.click()
        button?.focus({ preventScroll:true })
      })
    },
  },
}

// 单选立即生效并收起。清除当前列时保留其他列的条件。
export function singleFilter(label: string, values: readonly string[], all = '全部'): TableColumnFilter {
  return {
    label,
    type: 'single',
    popupProps: filterPopup,
    list: [{ label: all, value: '' }, ...values.map(value => ({ label: value, value }))],
    confirmEvents: ['onChange'],
  }
}

export function multipleFilter(label:string, values:readonly string[]): TableColumnFilter {
  return { label, type:'multiple', popupProps:filterPopup, list:values.map(value=>({label:value,value})) }
}
