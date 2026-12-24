import { boardKinds } from '../src/api/types'
import type { Board, Chassis, PowerAction, ResourceQuery } from '../src/api/types'

const pad = (n: number) => String(n).padStart(2, '0')

export function createInventory(): Chassis[] {
  return Array.from({ length: 30 }, (_, index) => {
    const number = index + 1
    let positions = [2, 4, 7, 10]
    if ([1, 3].includes(number)) positions = [1, 2, 3, 4, 5, 6, 9, 12]
    if (number === 30) positions = [2, 7]
    const nodes = positions.map((slot, i): Board => {
      const id = 'CH-' + pad(number) + '-' + pad(slot)
      const offline = (number === 2 || number === 5) && slot === 2
      const fault = ((number === 2 || number === 5) && slot === 10) || (number >= 12 && number <= 25 && i === 0)
      return {
        id, slot, name: 'ND-' + ['A','C','G','A'][i % 4] + pad(slot),
        ip: id === 'CH-04-02' ? '10.24.8.32' : '192.168.' + number + '.' + slot,
        kind: id === 'CH-04-02' ? 'ARM边缘型' : boardKinds[i % 4], status: offline ? '离线' : fault ? '异常' : '在线',
        load: offline ? null : { cpu: i === 2 ? 2 : 42, memory: fault ? 92 : i === 2 ? 70 : 10, gpu: i === 2 ? 7 : 47 },
      }
    })
    return { id: 'CH-' + pad(number), model: '12 槽模块化机箱', slots: 12, cores: number <= 5 ? 128 : number <= 15 ? 32 : 64,
      memoryGB: number <= 5 ? 256 : number <= 15 ? 64 : 128, gpus: number <= 6 ? 2 : 1, temperature: number === 5 ? 39 : 27, temperatureWarning: number === 5, fan: 6200, nodes }
  })
}

export function queryResources(inventory: Chassis[], query: ResourceQuery) {
  const keyword = query.keyword.trim().toLowerCase()
  const matches = inventory.filter(box => {
    if (query.field === 'chassis' && !box.id.toLowerCase().includes(keyword)) return false
    return box.nodes.some(node => {
      if (query.status && node.status !== query.status) return false
      if (query.kind && node.kind !== query.kind) return false
      if (query.alertsOnly && node.status === '在线') return false
      if (query.field === 'ip') return node.ip.includes(keyword)
      if (query.field === 'node') return node.name.toLowerCase().includes(keyword)
      return true
    })
  })
  // total 是筛选后的机箱数。概览卡按整个资源池计算，翻页时不会跟着变化。
  const all = inventory.flatMap(box => box.nodes)
  const online = all.filter(node => node.status === '在线').length
  const sum = (key: 'cores' | 'memoryGB' | 'gpus') => inventory.reduce((n, box) => n + box[key], 0)
  const start = (query.page - 1) * query.pageSize
  return { items: matches.slice(start, start + query.pageSize), total: matches.length,
    summary: { total: all.length, abnormal: all.length - online, online, cores: sum('cores'),
      memoryTB: Number((sum('memoryGB') / 1024).toFixed(1)), gpus: sum('gpus') } }
}

export function applyPower(inventory: Chassis[], ids: string[], action: PowerAction) {
  const all = inventory.flatMap(box => box.nodes)
  const targets = all.filter(node => ids.includes(node.id))
  if (!ids.length || targets.length !== new Set(ids).size) throw new Error('包含无效的节点 ID')
  for (const node of targets) {
    node.status = action === '下电' ? '离线' : '在线'
    node.load = action === '下电' ? null : { cpu: 4, memory: 12, gpu: 0 }
  }
}
