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
  if (!response?.ok) {
    throw new Error("Exception notification unavailable")
  }
}
