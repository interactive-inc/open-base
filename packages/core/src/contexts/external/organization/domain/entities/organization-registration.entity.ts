import { ConflictError } from "@open-base/core/lib/errors"

/** 登録の結果。新しく作った（created）、版を足した（updated）、足すものが無く版を足さなかった（unchanged）。 */
export type OrganizationRegistrationOutcome = "created" | "updated" | "unchanged"

export type OrganizationRegistrationResult = Readonly<{
  id: string
  revision: number
  outcome: OrganizationRegistrationOutcome
}>

type Props = Readonly<{
  idempotencyKey: string
  requestDigest: string
  organizationId: string
  revision: number
  outcome: OrganizationRegistrationOutcome
}>

/**
 * 組織の登録の受付。同じ人の同じ冪等キーの再送を、受け付けた依頼の要約（`request_digest`）で照合し、足した版か照合した
 * 版を同じ結果として返す。要約が違えば冪等キーの使い回しとして拒否する。
 */
export class OrganizationRegistrationEntity {
  readonly idempotencyKey
  readonly requestDigest
  readonly organizationId
  readonly revision
  readonly outcome

  constructor(props: Props) {
    this.idempotencyKey = props.idempotencyKey
    this.requestDigest = props.requestDigest
    this.organizationId = props.organizationId
    this.revision = props.revision
    this.outcome = props.outcome
    Object.freeze(this)
  }

  get result(): OrganizationRegistrationResult {
    const organization_id = this.organizationId
    const revision = this.revision
    const outcome = this.outcome
    return { id: organization_id, revision, outcome }
  }

  replay(requestDigest: string): OrganizationRegistrationResult | ConflictError {
    return this.requestDigest === requestDigest
      ? this.result
      : new ConflictError("idempotency_key_reused")
  }
}
