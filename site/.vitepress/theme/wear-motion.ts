// 墨镜怎么动：掉下来戴好、悬停滑下来露眼、复制后重播。
// 每只头像自己持有一份状态（createShades），时间都来自 live/clock 的共享时钟，这里不起计时器。
import { now } from './live/clock'

/** 掉落起点在脸上方多高、悬停时往下滑多少（头像画布的单位，身体半径约 100）。 */
export const DROP_FROM = -190
export const PEEK = 46
/** 排好队以后等一拍再掉；一只接一只隔多久。人多时收紧，整排不超过 MAX_WAVE 秒。 */
const LEAD = .25, GAP = .13, MAX_WAVE = 1.3
const STIFF = 260, DAMP = 17
// 离目标很近就当停住了。
const STILL = .05

export type ShadesPhase = 'worn' | 'queued' | 'falling'

/** 一副墨镜的位置：一根弹簧。默认戴好（y = 0），服务端和首帧就是这个样子。 */
export function createShades(landed: () => void = () => {}) {
  let y = 0, v = 0, last = 0, startAt = 0
  let phase: ShadesPhase = 'worn'
  return {
    get y() { return y },
    get phase() { return phase },
    /** 收到头顶外面，到点再掉。再叫一次就是重排：上一次没掉完的作废。 */
    begin(at: number) { y = DROP_FROM; v = 0; startAt = at; phase = 'queued' },
    /** 立刻戴稳：减少动效、卸载前。 */
    settle() { y = 0; v = 0; phase = 'worn' },
    tick(t: number, peek: boolean) {
      const dt = Math.min(.034, Math.max(0, t - last))
      last = t
      if (phase === 'queued') {
        if (t < startAt) return
        phase = 'falling'
      }
      const target = peek ? PEEK : 0
      if (phase === 'worn' && Math.abs(target - y) < STILL && Math.abs(v) < 1) { y = target; v = 0; return }
      v += ((target - y) * STIFF - v * DAMP) * dt
      y += v * dt
      if (phase === 'falling' && y > -2) { phase = 'worn'; landed() }
    },
  }
}

/** 掉落队伍里的一个位置。order 只有合影给（布局里从左到右第几个）。 */
export interface DropSeat { el: Element; order?: number; begin(at: number): void }
export const dropTimes = (count: number, from: number) => {
  const gap = Math.min(GAP, MAX_WAVE / Math.max(1, count))
  return Array.from({ length: count }, (_, index) => from + LEAD + index * gap)
}
function run(seats: DropSeat[]) {
  dropTimes(seats.length, now()).forEach((at, index) => seats[index].begin(at))
}
const running = (seat: DropSeat) => seat.el.getAttribute('data-running') === 'true'

/** 合影用：全队都在画面里才一起开始，按布局次序掉；有人还没进屏就都先戴着等。 */
export function createDropGroup() {
  const members = new Set<DropSeat>(), waiting = new Set<DropSeat>()
  return {
    join(seat: DropSeat) { members.add(seat) },
    leave(seat: DropSeat) { members.delete(seat); waiting.delete(seat) },
    request(seat: DropSeat) { waiting.add(seat) },
    cancel(seat: DropSeat) { waiting.delete(seat) },
    /** 等着的人每帧来问一次：到齐了就走。 */
    poll() {
      if (!waiting.size || ![...members].every((seat) => waiting.has(seat) && running(seat))) return
      const seats = [...waiting].sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      waiting.clear()
      run(seats)
    },
  }
}
export type DropGroup = ReturnType<typeof createDropGroup>

// 其余头像（卡片、阵容、流程图、小头像）：同一帧进屏的排成一队，按屏幕上的横坐标从左到右，同一列的从上到下。
let queue = new Set<DropSeat>()
export const soloDrops = {
  request(seat: DropSeat) {
    if (!queue.size) queueMicrotask(flush)
    queue.add(seat)
  },
  cancel(seat: DropSeat) { queue.delete(seat) },
}
function flush() {
  const seats = [...queue].map((seat) => ({ seat, box: seat.el.getBoundingClientRect() }))
  queue = new Set()
  seats.sort((a, b) => a.box.left - b.box.left || a.box.top - b.box.top)
  run(seats.map(({ seat }) => seat))
}
