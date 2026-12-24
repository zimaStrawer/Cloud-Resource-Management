export const sources = ['项目自研', '平台内置', '第三方'] as const
export const systems = ['Ubuntu（Linux）', 'Windows Server 2022', 'Debian（Linux）', 'Kylin（Linux）'] as const
export const states = ['已启用', '待激活', '已停用', '草稿'] as const
export const architectures = ['x86_64', 'ARM64', 'RISC-V'] as const
export type AssetState = typeof states[number]
export type AssetSource = typeof sources[number]
export interface Category { label: string; children: string[] }
export interface DeviceAsset {
  id: string; model: string; manufacturer: string; type: string; protocol: string; firmware: string
}
export interface ComponentInput {
  name: string; identifier: string; description: string; category: string
  os: typeof systems[number]; arch: typeof architectures[number]
}
export interface CatalogAsset extends ComponentInput {
  id: string; status: AssetState; source: AssetSource; version: string; config: string
  owner: string; updated: string; trashed: boolean; draft: boolean
}
export interface Catalog { categories: Category[]; items: CatalogAsset[] }
export type AssetAction = 'trash' | 'restore' | 'enable' | 'disable'

export interface DataPort { name: string; format: string; description: string }
export interface ComponentVersion {
  id: string; name: string; description: string; image: string; created: string; creator: string
  cpuRequest: number; cpuLimit: number; memoryRequest: number; memoryLimit: number
  accelerator: boolean; inputs: DataPort[]; outputs: DataPort[]
  imageSource?: ImageSource; architecture?: typeof architectures[number]
  acceleratorType?: 'GPU' | 'NPU'; acceleratorMode?: '整卡独占' | '共享切分'; acceleratorCount?: number
}
export interface ComponentEvent { id: string; action: string; operator: string; at: string }
export interface ComponentDetail extends CatalogAsset {
  categoryPath: string; visibility: string; device: string; created: string; creator: string; updatedBy: string
  deviceIds?: string[]
  versions: ComponentVersion[]; events: ComponentEvent[]
}
export interface VersionInput {
  acceleratorType?: 'GPU' | 'NPU'; acceleratorMode?: '整卡独占' | '共享切分'; acceleratorCount?: number
  name: string; description: string; image: string
  cpuRequest: number; cpuLimit: number; memoryRequest: number; memoryLimit: number
  accelerator: boolean; inputs: DataPort[]; outputs: DataPort[]
}
export type ImageSource = 'local' | 'registry' | 'url'
export interface ComponentRegistration {
  component: ComponentInput & { visibility: '平台公开' | '仅本项目'; device: string; deviceIds: string[] }
  version: VersionInput & {
    imageSource: ImageSource; architecture: typeof architectures[number]
    acceleratorType: 'GPU' | 'NPU'; acceleratorMode: '整卡独占' | '共享切分'; acceleratorCount: number
  }
  mode: 'draft' | 'register'
}
