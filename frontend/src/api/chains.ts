import { http } from './http'

export interface ChainNode { label: string; kind: 'capture'|'clean'|'extract'|'output'; input: string; output: string }
export interface Chain {
  id: string; name: string; identifier: string; description: string
  scene: string; object: string; capability: string; tags: string[]
  owner: string; updated: string; public: boolean; trashed: boolean
  versions: number; nodes: ChainNode[]
  createdAt: string; updatedAt: string; updatedBy: string; autoRebuild: number
  events?: {id:string; action:string; at:string; operator:string}[]
}
export interface ChainInput { name: string; identifier: string; description: string; scene: string; object: string; capability: string }
export interface ChainDetailInput { name: string; description: string; public: boolean; tags: string[]; autoRebuild: number }
export interface ChainCatalog { items: Chain[]; newThisMonth: number; month: string }

export async function getChains(signal?: AbortSignal) {
  return (await http.get<ChainCatalog>('/chains',{signal})).data
}
export async function getChainDetail(id:string,signal?:AbortSignal) {
  return (await http.get<Chain>('/chains/'+encodeURIComponent(id),{signal})).data
}
export async function updateChainDetail(id:string,input:ChainDetailInput) {
  return (await http.patch<Chain>('/chains/'+encodeURIComponent(id),input)).data
}
export async function updateChainTopology(id:string,nodes:ChainNode[]) {
  return (await http.patch<Chain>('/chains/'+encodeURIComponent(id),{nodes})).data
}
export async function createChain(input: ChainInput) {
  return (await http.post<Chain>('/chains',input)).data
}
export async function changeChain(id:string,action:'trash'|'restore'|'deploy') {
  await http.post('/chains/'+encodeURIComponent(id)+'/action',{action})
}
