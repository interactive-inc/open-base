import { PerformanceFieldsService } from "@open-base/core/system/audit/domain/services/performance-fields.service"
import { expect, test } from "vitest"

const fields = new PerformanceFieldsService()
const attributes = {
  "db.system.name": "cloudflare-d1",
  "cloudflare.d1.duration": 0.125,
  "cloudflare.d1.rows_read": 0,
  "cloudflare.d1.rows_written": 4,
  "db.query.text": "SELECT 1",
  "http.url": "https://example.test/",
  other: { value: 123 },
}

test("実行時間と読み書きした行数を数値のまま写す", () => {
  expect(fields.span("db.query", attributes)).toEqual({
    op: "db.query",
    description: "D1",
    data: {
      "db.system.name": "cloudflare-d1",
      "cloudflare.d1.duration": 0.125,
      "cloudflare.d1.rows_read": 0,
      "cloudflare.d1.rows_written": 4,
    },
  })
})

test("HTTP にはアドレスや属性を持たせず、未対応の計測は除く", () => {
  expect(fields.span("http.client", attributes)).toEqual({
    op: "http.client",
    description: "HTTP",
    data: {},
  })
  expect(fields.span("db.query", { "db.system.name": "other" })).toBeNull()
  expect(fields.span("db.query", undefined)).toBeNull()
  expect(fields.span("other", attributes)).toBeNull()
})

test("文字列と非有限数を計測値にしない", () => {
  expect(
    fields.span("db.query", {
      ...attributes,
      "cloudflare.d1.duration": NaN,
      "cloudflare.d1.rows_read": "123",
      "cloudflare.d1.rows_written": Infinity,
    }),
  ).toEqual({ op: "db.query", description: "D1", data: { "db.system.name": "cloudflare-d1" } })
})

test("画面では表示速度とレイアウトのずれだけを単位を指定して返す", () => {
  const input = {
    fcp: { value: 120, unit: "unknown" },
    lcp: { value: 148 },
    ttfb: { value: 90 },
    cls: { value: 0 },
    name: { value: 15 },
  }
  expect(fields.browserMeasurements(input)).toEqual({
    fcp: { value: 120, unit: "millisecond" },
    lcp: { value: 148, unit: "millisecond" },
    ttfb: { value: 90, unit: "millisecond" },
    cls: { value: 0, unit: "none" },
  })
  expect(fields.browserMeasurements({ cls: { value: "0" }, ttfb: { value: NaN } })).toEqual({})
  expect(fields.browserMeasurements(undefined)).toEqual({})
})
