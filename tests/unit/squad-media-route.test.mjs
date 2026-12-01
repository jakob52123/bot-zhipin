import { expect, it, vi } from 'vitest'
import { onRequest } from '../../functions/squad-media/[slug]/[file].ts'

const clip = '/squad-media/ugc-video-team/ref.mp4'
const cover = '/squad-media/ugc-video-team/poster.jpg'
const origin = 'https://test.invalid'
const data = Uint8Array.from({ length: 10 }, (_, i) => i)
const validator = '"sample-clip"'

function setup({ manifest = { [clip]: data.length, [cover]: 512 }, fileType = 'video/mp4' } = {}) {
  const assets = vi.fn(async (url, options) => {
    switch (url.pathname) {
      case '/api-data/squad-media.json': return Response.json(manifest)
      case clip: return new Response(options?.method === 'HEAD' ? null : data, {
        headers: { 'Content-Type': fileType, ETag: validator },
      })
      default: throw new Error('unexpected asset path')
    }
  })
  const next = vi.fn(async () => new Response('poster'))
  const ask = (path, init) => onRequest({ request: new Request(origin + path, init), env: { ASSETS: { fetch: assets } }, next })
  return { assets, next, ask }
}

it.each([
  ['bytes=0-0', 0, 0], ['bytes=2-4', 2, 4], ['bytes=5-', 5, 9], ['bytes=-3', 7, 9],
  ['bytes=2-999', 2, 9], ['bytes=-999', 0, 9], ['BYTES=7-8', 7, 8],
])('GET %s returns the exact selected bytes and headers', async (Range, first, last) => {
  const { ask, assets } = setup()
  const res = await ask(clip + '?client-query=1', { headers: { Range } })
  expect(res.status).toBe(206)
  expect(res.headers.get('Content-Range')).toBe(`bytes ${first}-${last}/10`)
  expect(res.headers.get('Content-Length')).toBe(String(last - first + 1))
  expect(res.headers.get('Content-Type')).toBe('video/mp4')
  expect(res.headers.get('Accept-Ranges')).toBe('bytes')
  expect(new Uint8Array(await res.arrayBuffer())).toEqual(data.subarray(first, last + 1))
  expect(String(assets.mock.calls[1][0])).toBe(origin + clip)
  expect(assets.mock.calls[1][1]).toEqual({ method: 'GET' })
})

it.each(['bytes=10-', 'bytes=5-4', 'bytes=-0', 'bytes=-', 'bytes=0-1,3-4', 'bytes=99999999999999999999999-', 'items=1-2'])('rejects invalid or unsupported %s', async (Range) => {
  const res = await setup().ask(clip, { headers: { Range } })
  expect(res.status).toBe(416)
  expect(res.headers.get('Content-Range')).toBe('bytes */10')
  expect(res.headers.get('Accept-Ranges')).toBe('bytes')
  expect(await res.text()).toBe('')
})

it('GET and HEAD supply full metadata; HEAD ignores Range and has no body', async () => {
  const { ask, assets } = setup()
  const full = await ask(clip)
  expect(full.status).toBe(200)
  expect(new Uint8Array(await full.arrayBuffer())).toEqual(data)
  const head = await ask(clip, { method: 'HEAD', headers: { Range: 'bytes=0-0' } })
  expect(head.status).toBe(200)
  expect(head.headers.get('Accept-Ranges')).toBe('bytes')
  expect(head.headers.get('Content-Type')).toBe('video/mp4')
  expect(head.headers.get('Content-Length')).toBe('10')
  expect(head.headers.has('Content-Range')).toBe(false)
  expect(head.body).toBeNull()
  expect(assets.mock.lastCall[1]).toEqual({ method: 'HEAD' })
})

it('If-Range with a stale or weak validator returns the whole clip', async () => {
  const { ask } = setup()
  for (const value of ['"stale"', `W/${validator}`, validator]) {
    const res = await ask(clip, { headers: { Range: 'bytes=0-0', 'If-Range': value } })
    expect(res.status).toBe(value === validator ? 206 : 200)
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(value === validator ? data.slice(0, 1) : data)
  }
})

it('only manifest paths can be fetched; a static fallback is not a clip; jpg uses the static route', async () => {
  const { ask, assets, next } = setup()
  for (const path of [clip.replace('ugc-video-team', 'unknown'), clip.replace('ref.mp4', 'unlisted.mp4'), clip.replace('ref', '%72ef'), '/squad-media/ugc-video-team/ref.mp4/extra']) {
    expect((await ask(path)).status).toBe(404)
  }
  expect(assets.mock.calls.every(([url]) => url.pathname === '/api-data/squad-media.json')).toBe(true)
  expect(await (await ask(cover)).text()).toBe('poster')
  expect(next).toHaveBeenCalledTimes(1)
  expect((await setup({ fileType: 'text/html' }).ask(clip)).status).toBe(404)
  expect((await setup({ manifest: { bogus: true } }).ask(clip)).status).toBe(404)
  expect((await setup({ manifest: { [clip]: 5_000_001 } }).ask(clip)).status).toBe(404)
  expect((await setup({ manifest: { [clip]: 11 } }).ask(clip, { headers: { Range: 'bytes=0-0' } })).status).toBe(500)
})

it('rejects methods other than GET or HEAD before reading assets', async () => {
  const { ask, assets } = setup()
  for (const method of ['POST', 'OPTIONS', 'PUT']) {
    const res = await ask(clip, { method })
    expect(res.status).toBe(405)
    expect(res.headers.get('Allow')).toBe('GET, HEAD')
  }
  expect(assets).not.toHaveBeenCalled()
})
