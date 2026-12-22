import { ConflictError } from "@open-base/core/lib/errors"
import {
  AffiliationChangeValue,
  type AffiliationRoleCommand,
} from "@open-base/core/external/affiliation/domain/values/affiliation-change.value"

type Props = Readonly<{
  id: string
  baseRevision: number
  affiliationId: string
  role: "drafter" | "approver" | "influencer" | "user"
  evidence: "document" | "meeting" | "other" | "business_card" | "self_reported" | "inferred"
  checkedOn: string
  status: "active" | "retracted"
  reason: string | undefined
}>

/**
 * 所属に付けた決裁の流れでの役割の版。所属と役割は最初の版から変えず、取り下げた役割には版を足さない。確かめた日は
 * 記録する日より後にしない。
 */
export class AffiliationRoleEntity {
  readonly id
  readonly baseRevision
  readonly affiliationId
  readonly role
  readonly evidence
  readonly checkedOn
  readonly status
  readonly reason

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.affiliationId = props.affiliationId
    this.role = props.role
    this.evidence = props.evidence
    this.checkedOn = props.checkedOn
    this.status = props.status
    this.reason = props.reason
    Object.freeze(this)
  }

  static change(
    previous: AffiliationRoleCommand | null,
    input: AffiliationRoleCommand,
    today: string,
  ): AffiliationRoleEntity | ConflictError {
    const next = Object.freeze(AffiliationChangeValue.affiliationRoleCommandSchema.parse(input))

    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision) {
      return new ConflictError("affiliation_role_revision_conflict")
    }

    if (previous?.status === "retracted") {
      return new ConflictError("affiliation_role_retracted")
    }

    if (
      previous &&
      (previous.id !== next.id ||
        previous.affiliation_id !== next.affiliation_id ||
        previous.role !== next.role)
    ) {
      return new ConflictError("affiliation_role_subject_fixed")
    }

    if (next.checked_on > today) {
      return new ConflictError("affiliation_role_checked_in_future")
    }

    return new AffiliationRoleEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      affiliationId: next.affiliation_id,
      role: next.role,
      evidence: next.evidence,
      checkedOn: next.checked_on,
      status: next.status,
      reason: next.reason,
    })
  }
}
