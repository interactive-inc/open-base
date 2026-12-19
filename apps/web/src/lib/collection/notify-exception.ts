import type { Bindings } from "@/bindings"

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
  const rows = await env.DB.prepare(
    `SELECT id,organization_id,issuer,expires_at FROM collection_history_exceptions x WHERE expires_at<=? AND NOT EXISTS(SELECT 1 FROM collection_exception_actions WHERE exception_id=x.id AND action='review') ORDER BY expires_at,id LIMIT 100`,
  )
    .bind(Date.now())
    .all()
  if (rows.results.length)
    await notifyException(env, { action: "pending_reviews", items: rows.results })
}
