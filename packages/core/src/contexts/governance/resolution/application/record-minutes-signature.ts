import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { MinutesSignatureRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes-signature.repository"
import type { MinutesRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/minutes.repository"
import type { MeetingRepository } from "@open-base/core/governance/resolution/infrastructure/repositories/meeting.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"

type Deps = Readonly<{
  signaturesRepository: MinutesSignatureRepository
  minutesRepository: MinutesRepository
  meetingsRepository: MeetingRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: 0
  meeting_id: string
  minutes_revision: number
  attendee_id: string
  method: "signature" | "name_and_seal" | "electronic_signature"
  verification: {
    attachment_id: string
    sha256: string
    outcome: "verified" | "failed"
    verifier: string
    verified_at: string
  }
  note: string | null
  key: string
  now: Date
}>

/**
 * 議事録の署名の記録を一件足す。同じ冪等キーの再送は記録済みの署名を返し、内容が違えば拒否する。同じ識別子の記録は足さ
 * ない。議事録の最新の版が下書きで、その版が指す会議に出席した取締役か監査役の署名だけを記録する。署名も検証もせず、外で
 * 検証した結果を受け取ったまま残す。
 */
export class RecordMinutesSignature {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.signaturesRepository.load(props.id, props.key)
    const replay = loaded.replay
    const existing = loaded.existing
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key", "now"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    if (existing) return new ConflictError("resolution_signature_exists")
    const minutes = await this.deps.minutesRepository.readLatest(props.meeting_id)
    const meeting = minutes
      ? await this.deps.meetingsRepository.readRevision(
          props.meeting_id,
          minutes.snapshot.meeting_revision,
        )
      : null
    const signature = MinutesSignatureEntity.record(omitKeys(props, ["key", "now"]), {
      minutes,
      meeting,
      now: props.now,
    })
    if (signature instanceof ApplicationError) return signature
    return this.deps.signaturesRepository.save(signature, props.key)
  }
}
