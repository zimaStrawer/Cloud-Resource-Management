import { http } from './http'
import type { Catalog, ComponentInput, AssetAction, ComponentDetail, ComponentVersion, VersionInput, ComponentRegistration, DeviceAsset } from './catalogTypes'

export async function getCatalog(signal: AbortSignal) {
  return (await http.get<Catalog>('/components', { signal })).data
}
export async function getDevices(signal: AbortSignal) {
  return (await http.get<DeviceAsset[]>('/devices', { signal })).data
}
export async function saveComponent(input: ComponentInput, id?: string) {
  // 表单只提交可编辑字段，来源、负责人及生命周期由服务端生成。
  if (id) await http.patch('/components/' + encodeURIComponent(id), input)
  else await http.post('/components', input)
}
export async function registerComponent(input: ComponentRegistration) {
  // 页面把组件级和版本级字段一次提交，服务端返回新建资源 ID 用于跳转详情。
  return (await http.post<{id:string}>('/components', input)).data
}
export async function uploadComponentImage(file: File) {
  // 本地镜像以原始文件流上传，文件名放在请求头，响应为后端生成的镜像引用。
  return (await http.post<{image:string}>('/component-images', file, {
    headers:{'Content-Type':'application/octet-stream','X-File-Name':encodeURIComponent(file.name)},
    timeout:120000,
  })).data.image
}
export async function changeComponent(id: string, action: AssetAction) {
  await http.post('/components/' + encodeURIComponent(id) + '/action', { action })
}

export async function getComponentDetail(id: string, signal?: AbortSignal) {
  return (await http.get<ComponentDetail>('/components/' + encodeURIComponent(id), {signal})).data
}
export async function createComponentVersion(id: string, input: VersionInput) {
  return (await http.post<ComponentVersion>('/components/' + encodeURIComponent(id) + '/versions', input)).data
}
export async function updateComponentVersion(id: string, versionId: string, input: VersionInput) {
  return (await http.patch<ComponentVersion>('/components/' + encodeURIComponent(id) + '/versions/' + encodeURIComponent(versionId), input)).data
}
export async function activateComponentVersion(id: string, versionId: string) {
  await http.post('/components/' + encodeURIComponent(id) + '/versions/' + encodeURIComponent(versionId) + '/activate', {})
}
