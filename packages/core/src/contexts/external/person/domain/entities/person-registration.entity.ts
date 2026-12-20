/** 登録の結果。新しく作った（created）、版を足した（updated）、足すものが無く版を足さなかった（unchanged）。 */
export type PersonRegistrationOutcome = "created" | "updated" | "unchanged"

export type PersonRegistrationResult = Readonly<{
  id: string
  revision: number
  outcome: PersonRegistrationOutcome
}>

type Snapshot = Readonly<{
  idempotency_key: string
  request_digest: string
  person_id: string
  revision: number
  outcome: PersonRegistrationOutcome
}>

/**
 * 人物の登録の受付。同じ人の同じ冪等キーの再送を、受け付けた依頼の要約（`request_digest`）で照合し、足した版か照合した
 * 版を同じ結果として返す。要約が違えば冪等キーの使い回しとして拒否する。
 */
export class PersonRegistrationEntity {
  constructor(readonly snapshot: Snapshot) {
    Object.freeze(this)
  }

  get result(): PersonRegistrationResult {
    const { person_id, revision, outcome } = this.snapshot
    return { id: person_id, revision, outcome }
  }

  replay(requestDigest: string): PersonRegistrationResult | "idempotency_key_reused" {
    return this.snapshot.request_digest === requestDigest ? this.result : "idempotency_key_reused"
  }
}
