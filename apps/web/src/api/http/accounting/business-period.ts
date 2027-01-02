import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"

const HOUR = 3_600_000

type Props = Readonly<{ from: string; to: string }>

/**
 * 会社の時間帯の日の範囲（両端を含む）を、時刻の範囲に直す。`startsAt` を含み、`endsAt` を含まない。時刻から日を求める
 * 決まりは `businessDateOf` の一つだけにし、その日に変わる瞬間を二分探索で求める。
 */
export function businessPeriod(c: Context<HonoEnv>, props: Props) {
  const startOf = (day: string, offsetDays: number) => {
    const midnight = Date.parse(`${day}T00:00:00.000Z`) + offsetDays * 24 * HOUR
    const date = new Date(midnight).toISOString().slice(0, 10)

    // 時間帯の差は UTC から前に12時間、後ろに14時間までに収まる。
    let before = midnight - 15 * HOUR
    let reached = midnight + 15 * HOUR

    while (reached - before > 1) {
      const middle = Math.floor((before + reached) / 2)

      if (c.var.businessDateOf(new Date(middle).toISOString()) >= date) {
        reached = middle
      } else {
        before = middle
      }
    }

    return new Date(reached).toISOString()
  }

  return { startsAt: startOf(props.from, 0), endsAt: startOf(props.to, 1) }
}
