import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { MeetingEntity } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import type { MinutesEntity } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import type { MinutesSignatureValue } from "@open-base/core/governance/resolution/domain/values/minutes-signature.value"

type Props = Readonly<{ version: MinutesSignatureValue }>

/**
 * 議事録の署名の記録。議事録の最新の版が下書きで、その版を指すときだけ記録する。署名する人は、その下書きが指す会議に
 * 出席した取締役か監査役に限り、方法は議事録の形に合わせる。署名と検証はこの基盤では行わず、受け取った検証の結果を
 * 残す。
 */
export class MinutesSignatureEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static record(
    command: MinutesSignatureValue,
    context: Readonly<{
      minutes: MinutesEntity | null
      /** 議事録の最新の版が固定した会議の版。 */
      meeting: MeetingEntity | null
      now: Date
    }>,
  ) {
    if (!context.minutes || !context.meeting) {
      return new NotFoundError("resolution_minutes_not_found")
    }

    if (
      context.minutes.revision !== command.minutes_revision ||
      context.minutes.version.status !== "draft"
    ) {
      return new ConflictError("resolution_signature_target_invalid")
    }

    if (!context.meeting.version.signerIds.includes(command.attendee_id)) {
      return new ConflictError("resolution_signer_not_attendee")
    }

    if (!command.fitsForm(context.minutes.version.form)) {
      return new ConflictError("resolution_signature_method_mismatch")
    }

    if (Date.parse(command.verification.verified_at) > context.now.getTime()) {
      return new ConflictError("resolution_signature_verified_in_future")
    }

    return new MinutesSignatureEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  /** 追記だけの記録なので、版は一つだけ。 */
  get revision() {
    return 1
  }
}
