import type { Bindings } from "@/bindings"
import {
  collectionExceptionActions,
  collectionHistoryExceptions,
} from "@open-base/core/database/schema/app/collection/collections"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"

export async function notifyException(env: Bindings, message: Record<string, unknown>) {
  const response = await env.APP_AUDIT_NOTIFY?.fetch(
    new Request("https://notify.example.com/exception", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(message),
      signal: AbortSignal.timeout(5000),
    }),
  )
  if (!response?.ok) throw new Error("Exception notification unavailable")
}
export async function remindReviews(env: Bindings) {
  if (!env.APP_AUDIT_NOTIFY) return
  const rows = await toD1Statement(
    env.DB,
    sql`SELECT id,organization_id,issuer,expires_at FROM ${collectionHistoryExceptions} x WHERE expires_at<=${Date.now()} AND NOT EXISTS(SELECT 1 FROM ${collectionExceptionActions} WHERE exception_id=x.id AND action='review') ORDER BY expires_at,id LIMIT 100`,
  ).all()
  if (rows.results.length)
    await notifyException(env, { action: "pending_reviews", items: rows.results })
}
