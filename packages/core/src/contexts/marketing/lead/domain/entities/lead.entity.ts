import { ConflictError } from "@open-base/core/lib/errors"
import type { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"

type Props = Readonly<{ version: LeadChangeValue }>

/**
 * リードの版。対象外にした相手が後で問い合わせてくることがあるので、状態はどの向きにも直せる。電話を断られた記録と、宣伝の
 * メールの同意と拒否は、もう一度声を掛けてしまうことを防ぐために、一度記録したものを消さず、日を前に戻さない。
 */
export class LeadEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: LeadChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("lead_revision_conflict")
    }

    return new LeadEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 残した方を指す、重複のリードか。 */
  get isDuplicate() {
    return this.version.excluded_reason === "duplicate"
  }

  /** 断られた記録か、宣伝のメールの同意の証拠を持つか。どれも後の版で消せないので、持つリードは消さない。 */
  get isRetained() {
    return (
      this.version.call_refusal !== null ||
      Boolean(this.version.marketing_email?.consent ?? this.version.marketing_email?.refusal)
    )
  }

  /** 次の版。 */
  change(command: LeadChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("lead_revision_conflict")
    }

    if (!this.isKept(this.version.call_refusal, command.call_refusal)) {
      return new ConflictError("lead_call_refusal_removed")
    }

    if (
      !this.isKept(this.version.marketing_email?.consent, command.marketing_email?.consent) ||
      !this.isKept(this.version.marketing_email?.refusal, command.marketing_email?.refusal)
    ) {
      return new ConflictError("lead_marketing_record_removed")
    }

    return new LeadEntity({ version: command })
  }

  /** 電話か宣伝のメールを断られた記録を、残した方も持つか。残した方だけを見て、断られた相手にまた声を掛けることを防ぐ。 */
  isRefusalKeptBy(survivor: LeadEntity) {
    return (
      this.isKept(this.version.call_refusal, survivor.version.call_refusal) &&
      this.isKept(this.version.marketing_email?.refusal, survivor.version.marketing_email?.refusal)
    )
  }

  /** 日付のある記録を、もう一方が同じ日かそれより後の日で持つか。元の記録が無ければ真。 */
  private isKept(
    recorded: Readonly<{ on: string }> | null | undefined,
    other: Readonly<{ on: string }> | null | undefined,
  ) {
    return !recorded || Boolean(other && other.on >= recorded.on)
  }
}
