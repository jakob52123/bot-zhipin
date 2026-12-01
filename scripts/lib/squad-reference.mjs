// 参考片的公开路径与大小上限；不读盘，供校验、发布和页面摘要共用。
export const SQUAD_MEDIA_PATH = '/squad-media'
export const SQUAD_MEDIA_LIMIT = { video: 5_000_000, poster: 512_000 }

export function squadMediaPath(slug, file) {
  return `${SQUAD_MEDIA_PATH}/${slug}/${file}`
}

export function referenceSummary(slug, { video, poster, tags, lines }) {
  return {
    video: squadMediaPath(slug, video),
    poster: squadMediaPath(slug, poster),
    tags: [...tags],
    lines: lines.map(({ at, en, zh }) => {
      const sec = Math.floor(at)
      const time = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`
      return { at, time, en, zh }
    }),
  }
}
