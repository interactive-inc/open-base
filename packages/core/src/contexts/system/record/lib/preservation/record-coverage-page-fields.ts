import type { RecordCoveragePageEntity } from "@open-base/core/system/record/domain/entities/record-coverage-page.entity"

/** 監査と保存に使う確定済みの項目だけを元の順序で取り出す。 */
export function coveragePageFields(value: RecordCoveragePageEntity) {
  return Object.freeze({
    id: value.id,
    freezeId: value.freezeId,
    sourceNamespace: value.sourceNamespace,
    ownerContext: value.ownerContext,
    recordKind: value.recordKind,
    sequence: value.sequence,
    previousDigest: value.previousDigest,
    afterCursor: value.afterCursor,
    nextCursor: value.nextCursor,
    purpose: value.purpose,
    checkedAt: value.checkedAt,
    actorAccountId: value.actorAccountId,
    records: value.records,
  })
}
