/** 性能計測で送る項目を選び、新しい値に写す。元のイベントを含めない。 */
export class PerformanceFieldsService {
  span(op: string | undefined, attributes: Readonly<Record<string, unknown>> | undefined) {
    const data: Record<string, string | number> = {}

    if (op === "http.client") {
      return { op, description: "HTTP", data }
    }

    if (op !== "db.query" || attributes?.["db.system.name"] !== "cloudflare-d1") {
      return null
    }

    data["db.system.name"] = "cloudflare-d1"

    for (const key of [
      "cloudflare.d1.duration",
      "cloudflare.d1.rows_read",
      "cloudflare.d1.rows_written",
    ]) {
      const value = attributes[key]

      if (typeof value === "number" && Number.isFinite(value)) {
        data[key] = value
      }
    }

    return { op, description: "D1", data }
  }

  browserMeasurements(source: Readonly<Record<string, Readonly<{ value: unknown }>>> | undefined) {
    const result: Record<string, { value: number; unit: "none" | "millisecond" }> = {}

    for (const key of ["fcp", "lcp", "ttfb", "cls"]) {
      const value = source?.[key]?.value

      if (typeof value === "number" && Number.isFinite(value)) {
        result[key] = { value, unit: key === "cls" ? "none" : "millisecond" }
      }
    }

    return result
  }
}
