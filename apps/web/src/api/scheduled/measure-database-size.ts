import type { Bindings } from "@/bindings"
import { measure } from "@/lib/telemetry"

/** D1 の有料プランの一つのDBの上限（10GB）の8割。上限に達すると書き込みが止まるので、分ける支度ができるうちに知らせる。 */
const DEFAULT_WARNING_BYTES = 8_000_000_000

/**
 * DBの大きさを測り、集計と運用ログに残す。設定した大きさを超えたら、運用ログの設定によらず警告を残す。D1 は問い合わせの結果に
 * 大きさを付けて返すので、表は読まない。
 */
export async function measureDatabaseSize(
  env: Pick<
    Bindings,
    "DB" | "OPERATION_METRICS" | "OPERATION_LOGS" | "DATABASE_SIZE_WARNING_BYTES"
  >,
) {
  const limit = Number(env.DATABASE_SIZE_WARNING_BYTES ?? DEFAULT_WARNING_BYTES)

  if (!Number.isSafeInteger(limit) || limit <= 0) {
    return new Error("database size warning configuration is invalid")
  }

  const started = Date.now()
  const result = await env.DB.prepare("SELECT 1").run()
  const bytes = result.meta.size_after
  const isOver = bytes >= limit

  measure(
    env.OPERATION_METRICS,
    "storage",
    "database_size",
    "worker",
    isOver ? "over" : "within",
    Date.now() - started,
    0,
    0,
    0,
    bytes,
  )

  const record = JSON.stringify({ event: "database_size", bytes, warning_bytes: limit })

  if (isOver) {
    console.warn(record)
  } else if (env.OPERATION_LOGS === "1") {
    console.log(record)
  }

  return { bytes, isOver }
}
