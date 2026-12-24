import type { Board, NodeDiagnostics, SensorReading, TrendRange } from '../src/api/types'

// 同一节点的三个时间窗使用同一段模拟历史，交叠时间点的读数一致。
const end = Date.UTC(2026, 7, 10, 1, 45)
const minute = 60_000
const windows: Record<TrendRange, number> = { '15m': 15, '1h': 60, '24h': 1440 }
const hourProfile = [
  [32,35,44,59,67,64,59,61,78,98,86,57,43,52,66,55,45,56,79,97,87,62,47,55,73,79,61,36,27,28,15],
  [37,63,72,62,48,45,61,82,78,59,51,62,52,45,54,68,72,60,48,41,52,67,75,65,58,57,71,82,88,82,66],
  [20,20,21,24,27,28,25,21,21,24,29,26,29,33,36,33,30,31,41,50,48,41,36,36,36,35,29,21,17,17,20],
]
function sample(series: number, minutesAgo: number, board: Board) {
  const profile = hourProfile[series]
  const phase = board.id === 'CH-04-02' ? 0 : board.slot + Number(board.id.slice(3,5))
  if (minutesAgo > 60) {
    const hour = (minutesAgo - 60) / 60
    const variation = 16 * Math.sin(hour * 0.8 + phase) + 10 * Math.sin(hour * 2.3 + phase)
    return Math.round(Math.max(0, Math.min(100, profile[phase % 30] + variation)))
  }
  const position = ((60 - minutesAgo + phase + 1800) % 60) / 2
  const index = Math.floor(position)
  if (minutesAgo === 0 && phase === 0) return profile[30]
  return Math.round(profile[index] + (profile[index + 1] - profile[index]) * (position - index))
}

export function getDiagnostics(board: Board, range: TrendRange): NodeDiagnostics {
  const duration = windows[range]
  const elapsed = Array.from({ length: 61 }, (_, i) => duration * (60 - i) / 60)
  const online = board.status !== '离线'
  const sensorTimes = Array.from({ length: 25 }, (_, i) => end - (24 - i) * 15 * minute)
  const sensors: SensorReading[] = [
    { name: '板卡温度', unit: '°C', domain: [0, 100], limit: 85, values: [40,45,51,54,52,53,58,66,68,65,62,63,66,67,64,61,58,62,68,69,64,63,65,64,62] },
    { name: '供电电压', unit: 'V', domain: [10, 14], normalBand: [11.4,12.6], values: [11.8,11.9,12,12.02,12,12,12.1,12.24,12.28,12.22,12.18,12.21,12.24,12.23,12.16,12.1,12.15,12.24,12.27,12.2,12.17,12.16,12.18,12.16,12.1] },
    { name: '工作电流', unit: 'A', domain: [0, 8], limit: 6.5, values: [4.3,4.5,4.4,4.6,4.45,4.58,4.7,4.55,4.64,4.49,4.6,4.7,4.57,4.69,4.56,4.89,6.65,4.98,4.6,4.65,4.49,4.62,4.51,4.68,4.6] },
  ]
  return {
    board, identifier: board.kind === 'ARM边缘型' ? 'vibration-feature-extractor' : board.name.toLowerCase(),
    activated: online, os: 'EdgeOS 3.2 LTS', processor: 'ARM64 · 32核', accelerator: 'NPU ×1 · 16GB',
    hardware: '64GB 内存 · 256GB 系统盘 · 双千兆网络 · 固件 v2.1.3', updatedBy: null, observedAt: end,
    times: elapsed.map(offset => end - offset * minute),
    series: online ? ['CPU', '内存', '磁盘'].map((label, i) => ({ label, values: elapsed.map(offset => sample(i, offset, board)) })) : [],
    sensorTimes, sensors: sensors.map(sensor => ({ ...sensor, values: online ? sensor.values : [] })),
  }
}
