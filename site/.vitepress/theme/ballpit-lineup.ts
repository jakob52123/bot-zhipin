// 球池的名单：小队的岗位怎么插进货架上挑出来的那些里。纯函数，不碰 DOM。

/**
 * 前 keep 个位置（坐在站名和搜索框上的）留给货架上的 Bot，岗位均匀地插在后面：
 * 大小是按位置轮着来的，这样五个岗位有大有小，不会挤在一起。货架不够长时岗位顶上。
 */
export function mixIn<T>(shelf: readonly T[], roles: readonly T[], keep: number): T[] {
  const head = shelf.slice(0, keep), rest = shelf.slice(keep)
  const out: T[] = [...head]
  const total = rest.length + roles.length
  for (let at = 0, used = 0; at < total; at++) {
    const due = used < roles.length && at >= Math.floor((used + .5) * total / roles.length)
    out.push(due || at - used >= rest.length ? roles[used++] : rest[at - used])
  }
  return out
}
