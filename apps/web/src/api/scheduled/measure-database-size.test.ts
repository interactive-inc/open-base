import { afterEach, expect, test, vi } from "vitest"
import { measureDatabaseSize } from "@/api/scheduled/measure-database-size"

afterEach(() => vi.restoreAllMocks())

/** 大きさだけを返すDBと、書いた集計の数値。 */
function environment(bytes: number) {
  const points: unknown[] = []
  const DB = {
    prepare: () => ({ run: async () => ({ success: true, meta: { size_after: bytes } }) }),
  } as unknown as D1Database
  return {
    points,
    env: {
      DB,
      OPERATION_METRICS: {
        writeDataPoint: (point?: AnalyticsEngineDataPoint) => {
          points.push([point?.indexes, point?.blobs, point?.doubles?.at(-1)])
        },
      },
    },
  }
}

test("DBの大きさを集計に残し、既定か設定の大きさに達したときだけ警告する", async () => {
  const warn = vi.spyOn(console, "warn").mockReturnValue()
  const small = environment(7_999_999_999)
  expect(await measureDatabaseSize(small.env)).toEqual({ bytes: 7_999_999_999, isOver: false })
  expect(small.points).toEqual([
    [["storage"], ["database_size", "worker", "within"], 7_999_999_999],
  ])
  expect(warn).not.toHaveBeenCalled()
  expect(await measureDatabaseSize(environment(8_000_000_000).env)).toMatchObject({ isOver: true })
  expect(
    await measureDatabaseSize({
      ...environment(400_000_000).env,
      DATABASE_SIZE_WARNING_BYTES: "400000000",
    }),
  ).toMatchObject({ isOver: true })
  expect(warn).toHaveBeenCalledTimes(2)
  expect(
    await measureDatabaseSize({ ...small.env, DATABASE_SIZE_WARNING_BYTES: "8GB" }),
  ).toBeInstanceOf(Error)
})
