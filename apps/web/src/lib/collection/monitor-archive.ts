import type { Bindings } from "@/bindings"
import { flushArchive } from "@/lib/collection/flush-archive"
import { openArchive } from "@/lib/collection/open-archive"

export async function monitorArchive(env: Bindings, operation: "deliver" | "verify") {
  try {
    if (operation === "deliver") {
      return await flushArchive(env)
    }
    const config = await openArchive(env)
    if (config) {
      await config.adapter.verifyNext(config.archive, config.key)
    }
  } catch (error) {
    if (env.APP_AUDIT_NOTIFY) {
      const response = await env.APP_AUDIT_NOTIFY.fetch(
        new Request("https://notify.example.com/archive", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "audit_failure", operation, at: Date.now() }),
          signal: AbortSignal.timeout(5000),
        }),
      )
      if (!response.ok) {
        throw new Error("Audit notification unavailable", { cause: error })
      }
    }
    throw error
  }
}
