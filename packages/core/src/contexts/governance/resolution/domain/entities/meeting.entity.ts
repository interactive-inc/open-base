import { ConflictError } from "@open-base/core/lib/errors"
import type { FrozenReferencesValue } from "@open-base/core/governance/resolution/domain/values/frozen-references.value"
import type { MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"
import type { MinutesSignatureEntity } from "@open-base/core/governance/resolution/domain/entities/minutes-signature.entity"
import { RetentionPeriodValue } from "@open-base/core/governance/resolution/domain/values/retention-period.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: MeetingChangeValue
  /** 出席者ごとに固定した、会議の日の版。 */
  frozen: FrozenReferencesValue
}>

/** 会議の版を足すときに合成側が用意する、会社の今日と、出席者ごとに固定した会議の日の版。 */
type MeetingContext = Readonly<{ today: string; frozen: FrozenReferencesValue }>

/**
 * 株主総会、取締役会か監査役会の版。会議体は最初の版から変えない。取りやめた会議には版を足さず、開催した会議を予定や取りやめに
 * 戻さない。開催した会議は今日より後の日にしない。出席する取締役、監査役、会計参与、株主は、合成側が会議の日の版を
 * 読んで固定したものを持つ。再任の日に前の任期と後の任期の両方で同じ人を出席させると二度数えるので拒む。会議を開く
 * 手続きの適否と定足数は判定しない。
 */
export class MeetingEntity {
  readonly version
  readonly frozen

  constructor(props: Props) {
    this.version = props.version
    this.frozen = props.frozen
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: MeetingChangeValue, context: MeetingContext) {
    if (command.expected_revision !== 0) {
      return new ConflictError("resolution_meeting_revision_conflict")
    }

    return MeetingEntity.settle(command, context)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 記録した賛否を開催日の在任人数と照合する。決議の成否は変更しない。 */
  auditBoardTally(votes: Readonly<{ for: number; against: number; abstained: number }> | null) {
    if (
      this.version.body !== "audit_board" ||
      this.frozen.audit_board_size === undefined ||
      votes === null
    ) {
      return null
    }

    const total = votes.for + votes.against + votes.abstained
    const attending = this.frozen.officers.length

    return {
      members: this.frozen.audit_board_size,
      attending,
      total,
      exceeds_attendance: total > attending,
      for_over_half: total > attending ? null : votes.for * 2 > this.frozen.audit_board_size,
    }
  }

  /** 議事録を備え置く期間。開催した会議だけが持つ。支店の写しが要らない場合（会社法318条3項ただし書）かは判定しない。 */
  get retention() {
    if (this.version.status !== "held") {
      return []
    }

    // 株主総会は318条2項、取締役会は371条1項、監査役会は394条1項により本店に10年。
    const minutes = new RetentionPeriodValue({
      document: "minutes",
      place: "head_office",
      years: 10,
      from: this.version.held_on,
    })

    if (this.version.body !== "shareholders") {
      return [minutes]
    }

    // 株主総会の議事録の写しは318条3項により支店に5年。
    return [
      minutes,
      new RetentionPeriodValue({
        document: "minutes_copy",
        place: "branch",
        years: 5,
        from: this.version.held_on,
      }),
    ]
  }

  /**
   * 議事録のある版について、確定の前に署名を求める出席者のうち、検証の済んだ署名がまだ無い人。同じ人の署名は後に記録した
   * ものが前のものに代わるので、後の記録の検証が失敗なら署名が無いものとして扱う。
   */
  unsignedSigners(minutesRevision: number, signatures: readonly MinutesSignatureEntity[]) {
    const latest = new Map(
      signatures
        .filter((signature) => signature.version.minutes_revision === minutesRevision)
        .map((signature) => [signature.version.attendee_id, signature.version]),
    )

    return this.version.requiredSignerIds.filter(
      (attendeeId) => !latest.get(attendeeId)?.isVerified,
    )
  }

  /** 次の版。 */
  change(command: MeetingChangeValue, context: MeetingContext) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("resolution_meeting_revision_conflict")
    }

    if (command.body !== this.version.body) {
      return new ConflictError("resolution_meeting_body_fixed")
    }

    if (this.version.status === "cancelled") {
      return new ConflictError("resolution_meeting_closed")
    }

    if (this.version.status === "held" && command.status !== "held") {
      return new ConflictError("resolution_meeting_status_invalid")
    }

    return MeetingEntity.settle(command, context)
  }

  /** 最初の版と次の版に共通の確かめ。固定した版が出席者と合わないのは、組み立てる側の誤りなので例外にする。 */
  private static settle(command: MeetingChangeValue, context: MeetingContext) {
    if (command.status === "held" && command.held_on > context.today) {
      return new ConflictError("resolution_meeting_held_in_future")
    }

    if (!command.references.isFrozenBy(context.frozen)) {
      throw new Error("frozen references do not match the attendees")
    }

    if (context.frozen.hasDuplicateHolder()) {
      return new ConflictError("resolution_officer_holder_duplicate")
    }

    return new MeetingEntity({ version: command, frozen: context.frozen })
  }
}
