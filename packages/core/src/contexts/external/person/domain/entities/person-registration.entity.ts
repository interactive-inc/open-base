import { ConflictError } from "@open-base/core/lib/errors"

type PersonRegistrationResult = Readonly<{
  id: string
  revision: number
  outcome: Props["outcome"]
}>

type Props = Readonly<{
  idempotencyKey: string
  requestDigest: string
  personId: string
  revision: number
  /** 新しく作った（created）、版を足した（updated）、足すものが無く版を足さなかった（unchanged）。 */
  outcome: "created" | "updated" | "unchanged"
}>

/**
 * 人物の登録の受付。同じ人の同じ冪等キーの再送を、受け付けた依頼の要約（`request_digest`）で照合し、足した版か照合した
 * 版を同じ結果として返す。要約が違えば冪等キーの使い回しとして拒否する。
 */
export class PersonRegistrationEntity {
  readonly idempotencyKey
  readonly requestDigest
  readonly personId
  readonly revision
  readonly outcome

  constructor(props: Props) {
    this.idempotencyKey = props.idempotencyKey
    this.requestDigest = props.requestDigest
    this.personId = props.personId
    this.revision = props.revision
    this.outcome = props.outcome
    Object.freeze(this)
  }

  get result(): PersonRegistrationResult {
    const person_id = this.personId

    return { id: person_id, revision: this.revision, outcome: this.outcome }
  }

  replay(requestDigest: string): PersonRegistrationResult | ConflictError {
    return this.requestDigest === requestDigest
      ? this.result
      : new ConflictError("idempotency_key_reused")
  }
}
