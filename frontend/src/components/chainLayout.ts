import type { ChainNode } from '../api/chains'

export const nodeKinds = { capture: '采', clean: '洗', extract: '析', output: '出' }

// 目前接口只保存有序节点，卡片和详情共用顺序预览，不虚构额外端口。
export function layoutNodes(nodes: ChainNode[]) {
  return nodes.map((node, index) => {
    const row = Math.floor(index / 3)
    const col = index % 3
    const x = 68 + (row % 2 ? 2 - col : col) * 309
    const y = 98 + row * 164
    let path = ''
    if (index > 0) {
      if (!col) path = 'M' + (x + 120) + ' ' + (y - 64) + 'v64'
      else if (row % 2) path = 'M' + (x + 309) + ' ' + (y + 50) + 'h-69'
      else path = 'M' + (x - 69) + ' ' + (y + 50) + 'h69'
    }
    return { ...node, index, x, y, path }
  })
}
