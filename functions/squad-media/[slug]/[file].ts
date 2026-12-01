import type { PagesFunction } from '@cloudflare/workers-types'
import type { Env } from '../../_lib/types'
import { SQUAD_MEDIA_LIMIT } from '../../../scripts/lib/squad-reference.mjs'

const manifest = '/api-data/squad-media.json'
const pathPattern = /^\/squad-media\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-z0-9]+(?:-[a-z0-9]+)*\.(mp4|jpg)$/
const allow = 'GET, HEAD'
const error = (status: number, headers = {}) => new Response(null, {
  status, headers: { 'Cache-Control': 'no-store', ...headers },
})

// 支持浏览器用的单段请求。结尾超过文件大小时截到最后一个字节；起点越界则拒绝。
function parseRange(value: string, size: number): [number, number] | null {
  const match = /^bytes=(\d*)-(\d*)$/i.exec(value)
  if (!match || (!match[1] && !match[2]) || size === 0) return null
  const [, first, last] = match
  if (!first) return Number(last) > 0 ? [Math.max(0, size - Number(last)), size - 1] : null
  const start = Number(first)
  const end = last ? Math.min(Number(last), size - 1) : size - 1
  return start < size && end >= start ? [start, end] : null
}

async function publishedSize(assets: Env['ASSETS'], url: URL, limit: number): Promise<number | null> {
  try {
    const response = await assets.fetch(new URL(manifest, url.origin))
    if (!response.ok) return null
    const data = await response.json<Record<string, unknown>>()
    const size = data && Object.hasOwn(data, url.pathname) ? data[url.pathname] : null
    return typeof size === 'number' && Number.isSafeInteger(size) && size > 0 && size <= limit ? size : null
  } catch {
    return null
  }
}

export const onRequest: PagesFunction<Env> = async ({ request, env, next }) => {
  const url = new URL(request.url)
  if (!pathPattern.test(url.pathname)) return error(404)
  if (request.method !== 'GET' && request.method !== 'HEAD') return error(405, { Allow: allow })
  const poster = url.pathname.endsWith('.jpg')
  const size = await publishedSize(env.ASSETS, url, poster ? SQUAD_MEDIA_LIMIT.poster : SQUAD_MEDIA_LIMIT.video)
  if (size === null) return error(404)
  if (poster) return next()

  // Pages 的静态资源不保证实现 Range。内部只发干净的全段请求，按字节在边缘切片；源文件发布时限 5 MB。
  const asset = await env.ASSETS.fetch(new URL(url.pathname, url.origin), { method: request.method })
  if (asset.status !== 200 || asset.headers.get('Content-Type')?.split(';')[0].trim() !== 'video/mp4') return error(404)
  const headers = new Headers(asset.headers)
  // Pages 的静态 HEAD 可能不带 Content-Length；发布清单记录实际复制的字节数。
  headers.set('Content-Length', String(size))
  headers.set('Accept-Ranges', 'bytes')
  headers.set('X-Content-Type-Options', 'nosniff')
  const range = request.headers.get('Range')
  const ifRange = request.headers.get('If-Range')
  const sameAsset = ifRange === null || (!ifRange.startsWith('W/') &&
    (ifRange === headers.get('ETag') || ifRange === headers.get('Last-Modified')))
  if (request.method === 'HEAD' || range === null || !sameAsset) {
    return new Response(request.method === 'HEAD' ? null : asset.body, { headers })
  }

  const bounds = parseRange(range, size)
  if (!bounds) {
    await asset.body?.cancel()
    return error(416, { 'Accept-Ranges': 'bytes', 'Content-Range': `bytes */${size}` })
  }
  const body = new Uint8Array(await asset.arrayBuffer())
  if (body.length !== size) return error(500)
  const [start, end] = bounds
  headers.set('Content-Length', String(end - start + 1))
  headers.set('Content-Range', `bytes ${start}-${end}/${size}`)
  return new Response(body.subarray(start, end + 1), { status: 206, headers })
}
