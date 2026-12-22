import type { RecordSourceFreezeEntity } from "@open-base/core/system/record/domain/entities/record-source-freeze.entity"

/** 監査と永続化で照合する項目を保存順に固定する。 */
export function sourceFreezeFields(value: RecordSourceFreezeEntity) {
  return Object.freeze({
    id: value.id,
    sourceNamespace: value.sourceNamespace,
    ownerContext: value.ownerContext,
    actorAccountId: value.actorAccountId,
    reason: value.reason,
    createdAt: value.createdAt,
    auditEventId: value.auditEventId,
    revision: value.revision,
    release: value.release,
  })
}
