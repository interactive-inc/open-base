import { describe, expect, test } from "vitest"
import { SystemCaseTrendPeriodValue } from "@open-base/core/approval/workflow/domain/values/system-case-trend-period.value"

describe("手続き件数の推移を集計する期間", () => {
  test("うるう年でも年が切り替わっても UTC の直近6か月を使う", () => {
    const period = new SystemCaseTrendPeriodValue({
      now: new Date("2024-03-01T08:59:59.999+09:00"),
    })
    expect(period.labels).toEqual([
      "2023-09",
      "2023-10",
      "2023-11",
      "2023-12",
      "2024-01",
      "2024-02",
    ])
    expect(period.start.toISOString()).toBe("2023-09-01T00:00:00.000Z")
    const next = new SystemCaseTrendPeriodValue({ now: new Date("2024-03-01T09:00:00+09:00") })
    expect(next.labels).toEqual(["2023-10", "2023-11", "2023-12", "2024-01", "2024-02", "2024-03"])
    expect(next.start.toISOString()).toBe("2023-10-01T00:00:00.000Z")
  })

  test("入力や取り出した日時を変えても集計の開始は変わらない", () => {
    const now = new Date("2025-01-31T23:59:59Z")
    const period = new SystemCaseTrendPeriodValue({ now })
    now.setTime(0)
    period.start.setTime(0)
    expect(period.start.toISOString()).toBe("2024-08-01T00:00:00.000Z")
    expect(Object.isFrozen(period.labels)).toBe(true)
  })
})
