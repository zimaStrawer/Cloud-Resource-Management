export type NodeStatus = '在线' | '离线' | '异常'
export type PowerAction = '上电' | '下电' | '复位'
export interface HostLoad { cpu: number; memory: number; disk: number }
export interface Board {
  source?: 'host' | 'inventory'
  observedAt?: number | null
  id: string
  name: string
  slot: number
  ip: string
  kind: string
  status: NodeStatus
  load: HostLoad | { cpu: number; memory: number; gpu: number } | null
}
export interface Chassis {
  source?: 'host' | 'inventory'
  id: string
  model: string
  slots: number
  temperatureWarning?: boolean
  temperature?: number
  fan?: number
  cores: number
  memoryGB: number
  gpus: number | null
  diskGB?: number
  nodes: Board[]
}
export interface ResourceQuery {
  scope?: 'inventory' | 'host'
  focusNode?: string
  page: number
  pageSize: number
  field: 'ip' | 'chassis' | 'node'
  keyword: string
  status: string
  kind: string
  alertsOnly: boolean
}
export interface ResourcePage {
  source: 'host' | 'example' | 'inventory'
  page: number
  kinds: string[]
  canSimulate: boolean
  observedAt?: number | null
  items: Chassis[]
  total: number
  summary: { total: number; abnormal: number; online: number; cores: number; memoryTB: number; gpus: number | null; load?: HostLoad | null; freeGB?: number | null }
}
export const boardKinds = ['通用计算型', '异构加速型', '高速互联型', '网络通信型', 'ARM边缘型']

export type TrendRange = '15m' | '1h' | '24h'

export interface ChartSeries {
  label: string
  values: number[]
}

export interface SensorReading {
  name: string
  unit: string
  domain: [number, number]
  values: number[]
  times: number[]
  current: boolean
  limit?: number
  normalBand?: [number, number]
}

export interface NodeDiagnostics {
  source: ResourcePage['source']
  chassis?: Omit<Chassis, 'nodes'>
  canSimulate?: boolean
  board: Board
  identifier: string
  activated: boolean
  os?: string
  processor?: string
  accelerator?: string
  cores?: number
  hardware?: string
  updatedBy?: string | null
  observedAt: number | null
  bucketMs?: number
  times: number[]
  series: ChartSeries[]
  sensorGroup?: string
  sensors: SensorReading[]
}

export function canPower(status: NodeStatus, action: PowerAction) {
  return action === '上电' ? status === '离线' : status !== '离线'
}
