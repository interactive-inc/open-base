import { verificationReceiptFields } from "@open-base/core/system/record/lib/preservation/record-retirement-verification-receipt-fields"
import { coveragePageFields } from "@open-base/core/system/record/lib/preservation/record-coverage-page-fields"
import { restoreAuditEvent } from "@open-base/core/system/audit/lib/events/restore-audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { recordStorageKeyFingerprintsSchema } from "@open-base/core/system/record/lib/preservation/record-storage-key-fingerprint"
import { z } from "zod"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/workflow/proposal-digest.value"
import type { RecordRetirementVerificationPlanEntity } from "@open-base/core/system/record/domain/entities/record-retirement-verification-plan.entity"
import type { RecordCoveragePageEntity } from "@open-base/core/system/record/domain/entities/record-coverage-page.entity"

const digestSchema = z.string().regex(/^[0-9a-f]{64}$/)
const receiptSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    planId: z.uuid(),
    planDigest: digestSchema,
    ordinal: z.number().int().positive().safe(),
    coveragePageId: z.uuid(),
    coveragePageDigest: digestSchema,
    previousReceiptDigest: digestSchema.nullable(),
    storageKeys: recordStorageKeyFingerprintsSchema,
    actorAccountId: z.string().trim().min(1).max(255),
    checkedAt: z.iso.datetime(),
    auditEventId: z.uuid(),
  })
  .readonly()
type Props = z.output<typeof receiptSchema> & Readonly<{ digest: string }>
type VerifiedPosition = Readonly<{
  plan: RecordRetirementVerificationPlanEntity
  page: RecordCoveragePageEntity
  previous: RecordRetirementVerificationReceiptEntity | null
}>

/** 固定した計画の一ページを検査した時点と順序を残す。現在の撤去許可は表さない。 */
export class RecordRetirementVerificationReceiptEntity {
  readonly id
  readonly planId
  readonly planDigest
  readonly ordinal
  readonly coveragePageId
  readonly coveragePageDigest
  readonly previousReceiptDigest
  readonly storageKeys
  readonly actorAccountId
  readonly checkedAt
  readonly auditEventId

  readonly digest

  private constructor(props: Props) {
    this.digest = props.digest
    this.id = props.id
    this.planId = props.planId
    this.planDigest = props.planDigest
    this.ordinal = props.ordinal
    this.coveragePageId = props.coveragePageId
    this.coveragePageDigest = props.coveragePageDigest
    this.previousReceiptDigest = props.previousReceiptDigest
    this.storageKeys = props.storageKeys
    this.actorAccountId = props.actorAccountId
    this.checkedAt = props.checkedAt
    this.auditEventId = props.auditEventId
    Object.freeze(this)
  }

  static async create(input: unknown, position: VerifiedPosition) {
    const receipt = await this.parse(input)

    if (receipt instanceof Error) {
      return receipt
    }

    const value = verificationReceiptFields(receipt)
    const target = position.plan.target(value.ordinal)

    if (target instanceof Error) {
      return target
    }

    const page = coveragePageFields(position.page)

    if (
      value.planId !== target.planId ||
      value.planDigest !== target.planDigest ||
      value.coveragePageId !== page.id ||
      value.coveragePageDigest !== position.page.digest ||
      target.freezeId !== page.freezeId ||
      target.sourceNamespace !== page.sourceNamespace ||
      target.ownerContext !== page.ownerContext ||
      target.purpose !== page.purpose ||
      target.recordKind !== page.recordKind ||
      target.sequence !== page.sequence ||
      Date.parse(value.checkedAt) < Date.parse(position.plan.createdAt) ||
      Date.parse(value.checkedAt) < Date.parse(page.checkedAt)
    ) {
      return new Error("retirement verification differs from plan position")
    }

    const previous = position.previous

    if (previous === null) {
      if (value.ordinal !== 1 || value.previousReceiptDigest !== null) {
        return new Error("retirement verification must start at first position")
      }
    } else if (
      value.id === previous.id ||
      value.planId !== previous.planId ||
      value.planDigest !== previous.planDigest ||
      value.ordinal !== previous.ordinal + 1 ||
      value.previousReceiptDigest !== previous.digest ||
      Date.parse(value.checkedAt) < Date.parse(previous.checkedAt)
    ) {
      return new Error("retirement verification does not continue previous receipt")
    }

    return receipt
  }

  static async restore(input: unknown, expectedDigest: string) {
    const receipt = await this.parse(input)

    if (receipt instanceof Error) {
      return receipt
    }

    return receipt.digest === expectedDigest
      ? receipt
      : new Error("retirement receipt digest differs")
  }

  audit() {
    return restoreAuditEvent({
      eventId: this.auditEventId,
      actorAccountId: this.actorAccountId,
      action: SYSTEM_AUDIT_ACTIONS.systemRecordRetirementPageVerified,
      targetType: "system:record-retirement-receipt",
      targetId: this.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        required_permission_keys: ["system:admin"],
        principal_kind: "human",
        step_up: true,
      }),
      beforeJson: null,
      afterJson: JSON.stringify(verificationReceiptFields(this)),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(this.checkedAt),
    })
  }

  private static async parse(
    input: unknown,
  ): Promise<RecordRetirementVerificationReceiptEntity | Error> {
    const parsed = receiptSchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    const value = parsed.data

    if ((value.ordinal === 1) !== (value.previousReceiptDigest === null)) {
      return new Error("retirement receipt predecessor invalid")
    }

    const canonical = CanonicalSystemJsonValue.create(value)

    if (canonical instanceof Error) {
      return canonical
    }

    const digest = await ProposalDigestValue.create(canonical)

    if (digest instanceof Error) {
      return digest
    }

    return new RecordRetirementVerificationReceiptEntity({ ...value, digest: digest.toString() })
  }
}
