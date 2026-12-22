import { createContext } from "@open-base/core/lib/database/execution-context"
import type { Bindings } from "@/bindings"
import { auditCheckpoint } from "@open-base/core/app/collection/lib/audit-checkpoint"
import {
  AuditArchiveAdapter,
  type ArchivePort,
} from "@open-base/core/app/collection/infrastructure/adapters/audit-archive.adapter"

export function archivePort(service: NonNullable<Bindings["APP_AUDIT_ARCHIVE"]>): ArchivePort {
  async function request(sequence: number, body?: string) {
    const response = await service.fetch(
      new Request("https://archive.example.com/" + sequence, {
        method: body ? "PUT" : "GET",
        body,
        signal: AbortSignal.timeout(5000),
      }),
    )
    if (!body && response.status === 404) return null
    if (!response.ok) throw new Error("Audit archive unavailable")
    return auditCheckpoint.checkpointSchema.parse(await response.json())
  }
  return {
    read: (sequence) => request(sequence),
    append: async (sequence, previous, envelope) => {
      const result = await request(sequence, JSON.stringify({ previous, envelope }))
      if (!result) throw new Error("Missing receipt")
      return result
    },
  }
}
async function openArchive(env: Bindings) {
  const { APP_AUDIT_ARCHIVE: service, APP_AUDIT_PUBLIC_KEY: jwk } = env
  if (service === undefined && jwk === undefined) return
  if (!service || !jwk) throw new Error("Incomplete archive configuration")
  const key = await crypto.subtle.importKey(
    "jwk",
    JSON.parse(jwk),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["verify"],
  )
  const adapter = new AuditArchiveAdapter(createContext(env.DB))
  return { adapter, key, archive: archivePort(service) }
}
export async function flushArchive(env: Bindings) {
  const config = await openArchive(env)
  if (!config) return
  const { adapter, key, archive } = config
  await adapter.deliver(archive, key, 40)
  await adapter.guard(900000).all()
}
export async function monitorArchive(env: Bindings, operation: "deliver" | "verify") {
  try {
    if (operation === "deliver") return await flushArchive(env)
    const config = await openArchive(env)
    if (config) await config.adapter.verifyNext(config.archive, config.key)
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
      if (!response.ok) throw new Error("Audit notification unavailable", { cause: error })
    }
    throw error
  }
}
