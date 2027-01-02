import type { AuditCheckpointValue } from "@open-base/core/collection/collection/domain/values/audit-checkpoint.value"

/** 監査の保管先との接続点。配備ごとの保管先は、製品の側で組み立てて渡す。 */
export type ArchivePort = {
  read: (sequence: number) => Promise<AuditCheckpointValue | null>
  append: (sequence: number, previous: string, envelope: string) => Promise<AuditCheckpointValue>
}
