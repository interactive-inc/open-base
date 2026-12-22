import {
  MinutesSignatureValue,
  type MinutesSignatureCommand,
} from "@open-base/core/governance/resolution/domain/values/minutes-signature.value"
import type { MeetingVersion } from "@open-base/core/governance/resolution/domain/entities/meeting.entity"
import type { MinutesVersion } from "@open-base/core/governance/resolution/domain/entities/minutes.entity"
import { minutesSignaturesRules } from "@open-base/core/governance/resolution/lib/minutes-signatures-rules"

export type MinutesSignatureFailure =
  | "resolution_minutes_not_found"
  | "resolution_signature_target_invalid"
  | "resolution_signer_not_attendee"
  | "resolution_signature_method_mismatch"
  | "resolution_signature_verified_in_future"

/** 署名を記録するときに読む、議事録の最新の版、その版が指す会議の版、今の時刻。 */
export type MinutesSignatureContext = Readonly<{
  minutes: MinutesVersion | null
  /** 議事録の最新の版が固定した会議の版。 */
  meeting: MeetingVersion | null
  now: Date
}>

type Props = Readonly<{
  id: string
  meetingId: string
  minutesRevision: number
  attendeeId: string
  method: "signature" | "name_and_seal" | "electronic_signature"
  verification: {
    attachment_id: string
    sha256: string
    outcome: "verified" | "failed"
    verifier: string
    verified_at: string
  }
  note: string | null
}>

/**
 * 議事録の署名の記録。議事録の最新の版が下書きで、その版を指すときだけ記録する。署名する人は、その下書きが指す会議に
 * 出席した取締役か監査役に限り、方法は議事録の形に合わせる。署名と検証はこの基盤では行わず、受け取った検証の結果を
 * 残す。
 */
export class MinutesSignatureEntity {
  readonly id
  readonly meetingId
  readonly minutesRevision
  readonly attendeeId
  readonly method
  readonly verification
  readonly note

  private constructor(props: Props) {
    this.id = props.id
    this.meetingId = props.meetingId
    this.minutesRevision = props.minutesRevision
    this.attendeeId = props.attendeeId
    this.method = props.method
    this.verification = props.verification
    this.note = props.note
    Object.freeze(this)
  }

  static record(
    input: MinutesSignatureCommand,
    context: MinutesSignatureContext,
  ): MinutesSignatureEntity | MinutesSignatureFailure {
    const command = new MinutesSignatureValue(input)
    const minutes = context.minutes
    if (!minutes || !context.meeting) return "resolution_minutes_not_found"
    if (minutes.revision !== command.minutes_revision || minutes.snapshot.status !== "draft")
      return "resolution_signature_target_invalid"
    if (!minutesSignaturesRules.signerIds(context.meeting.snapshot).includes(command.attendee_id))
      return "resolution_signer_not_attendee"
    if (!minutesSignaturesRules.signatureMethodFits(minutes.snapshot.form, command.method))
      return "resolution_signature_method_mismatch"
    if (Date.parse(command.verification.verified_at) > context.now.getTime())
      return "resolution_signature_verified_in_future"
    return new MinutesSignatureEntity({
      id: command.id,
      meetingId: command.meeting_id,
      minutesRevision: command.minutes_revision,
      attendeeId: command.attendee_id,
      method: command.method,
      verification: command.verification,
      note: command.note,
    })
  }
}
