import { omitKeys } from "@open-base/core/lib/utils"
import type { DisclosePreservedRecordIndexPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/disclose-preserved-record-index-persistence.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"

type Candidate = Readonly<{
  record: PreservedRecordEntity
  policy: PreservedRecordDisclosurePolicyEntity
}>

type Props = Readonly<{
  accountId: string
  action: "read" | "export"
  purpose: string
  sourceNamespace: string | null
  ownerContext: string | null
  recordKind: string | null
  sourceRecordId: string | null
  after: string | null
  limit: number
}>

/** 現在の資格で開示できる原記録を探し、閲覧監査を確定してから一覧を返す。 */
export class DisclosePreservedRecordIndex {
  constructor(
    private readonly c: Context,
    private readonly persistence: ReturnType<
      DisclosePreservedRecordIndexPersistenceAdapter["withAuthorization"]
    >,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const search = PreservedRecordDisclosurePolicyEntity.prepareSearch(
      omitKeys(props, ["accountId"]),
      props.accountId,
    )

    if (search instanceof Error) {
      return search
    }

    const at = this.c.var.now()

    const page: { after: string | null; complete: boolean; permitted: Candidate[] } = {
      after: search.after,
      complete: false,
      permitted: [],
    }

    while (!page.complete && page.permitted.length <= search.limit) {
      const candidates = await this.persistence.findCandidates(search, page.after, at)

      if (candidates instanceof Error) {
        return candidates
      }

      page.complete = candidates.length < 51

      for (const candidate of candidates) {
        page.after = candidate.record.id

        if (
          candidate.policy.permits({
            recordId: candidate.record.id,
            accountId: props.accountId,
            action: search.action,
            purpose: search.purpose,
            at,
          })
        ) {
          page.permitted.push(candidate)
        }

        if (page.permitted.length > search.limit) {
          break
        }
      }
    }

    const now = this.c.var.now()

    const records = page.permitted.slice(0, search.limit).map((candidate) => ({
      recordId: candidate.record.id,
      source: candidate.record.source.fields(),
      finalizedAt: candidate.record.finalizedAt,
    }))

    const nextCursor =
      page.permitted.length > search.limit ? (records.at(-1)?.recordId ?? null) : null

    const audit = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: props.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordSearched,
      targetType: "system:preserved-record-search",
      targetId: props.accountId,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({ action: search.action, purpose: search.purpose }),
      beforeJson: null,
      afterJson: null,
      metadataJson: JSON.stringify({
        recordIds: records.map((record) => record.recordId),
        nextCursor,
      }),
      occurredAt: now,
    })

    if (audit instanceof Error) {
      return audit
    }

    const written = await this.persistence.write({
      policies: page.permitted.map((candidate) => candidate.policy),
      accountId: props.accountId,
      action: search.action,
      purpose: search.purpose,
      at: now,
      audit,
    })

    if (written instanceof Error) {
      return written
    }

    return Object.freeze({ records, nextCursor })
  }
}
