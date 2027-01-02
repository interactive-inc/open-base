import type { Bindings } from "@/bindings"
import { AuditCheckpointValue } from "@open-base/core/collection/collection/domain/values/audit-checkpoint.value"
import type { ArchivePort } from "@open-base/core/collection/collection/infrastructure/adapters/archive-port"

/** 監査の保管先の Worker を、版の順に読み書きする接続点にする。 */
export function archivePort(service: NonNullable<Bindings["APP_AUDIT_ARCHIVE"]>): ArchivePort {
  async function request(sequence: number, body?: string) {
    const response = await service.fetch(
      new Request("https://archive.example.com/" + sequence, {
        method: body ? "PUT" : "GET",
        body,
        signal: AbortSignal.timeout(5000),
      }),
    )
    if (!body && response.status === 404) {
      return null
    }
    if (!response.ok) {
      throw new Error("Audit archive unavailable")
    }
    return new AuditCheckpointValue(await response.json())
  }
  return {
    read: (sequence) => request(sequence),
    append: async (sequence, previous, envelope) => {
      const result = await request(sequence, JSON.stringify({ previous, envelope }))
      if (!result) {
        throw new Error("Missing receipt")
      }
      return result
    },
  }
}
