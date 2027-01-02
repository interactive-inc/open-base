import { createContext } from "@open-base/core/lib/database/create-context"
import type { Bindings } from "@/bindings"
import { archivePort } from "@/api/http/app/archive-port"
import { AuditArchiveAdapter } from "@open-base/core/collection/collection/infrastructure/adapters/audit-archive.adapter"

/** 監査の保管先の設定を開く。保管先を設定していなければ何も返さず、片方だけの設定は誤りとして止める。 */
export async function openArchive(env: Bindings) {
  const { APP_AUDIT_ARCHIVE: service, APP_AUDIT_PUBLIC_KEY: jwk } = env
  if (service === undefined && jwk === undefined) {
    return
  }
  if (!service || !jwk) {
    throw new Error("Incomplete archive configuration")
  }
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
