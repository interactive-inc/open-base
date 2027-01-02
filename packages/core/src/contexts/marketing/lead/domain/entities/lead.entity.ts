import { ConflictError } from "@open-base/core/lib/errors"
import type { LeadChangeValue } from "@open-base/core/marketing/lead/domain/values/lead-change.value"

type Props = Readonly<{ version: LeadChangeValue }>

/** 取引開始の依頼。相手の組織と人物は、記録したか、確かめたもの。 */
type Conversion = Readonly<{
  expected_revision: number
  organization_id: string | null
  person_id: string | null
}>

/**
 * リードの版。対象外にした相手が後で問い合わせてくることがあるので、状態はどの向きにも直せる。取引を始めた状態にするのは
 * 取引開始（`convert`）だけで、相手を記録しないまま始めたことにするのを防ぐ。電話とFAXを断られた記録と、宣伝のメールの同意と
 * 拒否は、もう一度声を掛けてしまうことを防ぐために、一度記録したものを消さず、日を前に戻さない。メールが届かなかった日は、
 * 記録する日より後にしない。
 */
export class LeadEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: LeadChangeValue, today: string) {
    if (command.expected_revision !== 0) {
      return new ConflictError("lead_revision_conflict")
    }

    if (command.status === "converted") {
      return new ConflictError("lead_conversion_required")
    }

    if (command.email_undeliverable_on && command.email_undeliverable_on > today) {
      return new ConflictError("lead_undeliverable_in_future")
    }

    return new LeadEntity({ version: command.carriedFrom(null) })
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
      this.version.fax_refusal !== null ||
      Boolean(this.version.marketing_email?.consent ?? this.version.marketing_email?.refusal)
    )
  }

  /** 次の版。 */
  change(command: LeadChangeValue, today: string) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("lead_revision_conflict")
    }

    if (command.status === "converted" && this.version.status !== "converted") {
      return new ConflictError("lead_conversion_required")
    }

    if (!this.isKept(this.version.call_refusal, command.call_refusal)) {
      return new ConflictError("lead_call_refusal_removed")
    }

    if (!this.isKept(this.version.fax_refusal, command.fax_refusal)) {
      return new ConflictError("lead_fax_refusal_removed")
    }

    if (
      (this.version.marketing_email?.consent || this.version.marketing_email?.refusal) &&
      this.version.email?.toLowerCase() !== command.email?.toLowerCase()
    ) {
      return new ConflictError("lead_marketing_address_fixed")
    }

    if (
      !this.isKept(this.version.marketing_email?.consent, command.marketing_email?.consent) ||
      !this.isKept(this.version.marketing_email?.refusal, command.marketing_email?.refusal)
    ) {
      return new ConflictError("lead_marketing_record_removed")
    }

    if (command.email_undeliverable_on && command.email_undeliverable_on > today) {
      return new ConflictError("lead_undeliverable_in_future")
    }

    return new LeadEntity({ version: command.carriedFrom(this.version) })
  }

  /** この版を足した依頼の再送か。取引を始めた日のように依頼に入らない項目は、この版が引き継いだ値と比べる。 */
  isRecordOf(command: LeadChangeValue) {
    return this.version.equals(command.carriedFrom(this.version))
  }

  /**
   * 取引を始められない理由。始められれば null。対象外のリードは、理由を外して状態を戻すまで始められない。相手や商談を記録
   * する前に確かめ、閉じるときにもう一度確かめる。
   */
  refuseConversion(expectedRevision: number) {
    if (this.version.status === "converted") {
      return new ConflictError("lead_converted")
    }

    if (expectedRevision !== this.revision) {
      return new ConflictError("lead_revision_conflict")
    }

    return this.version.status === "excluded" ? new ConflictError("lead_excluded") : null
  }

  /** 取引を始めた次の版。 */
  convert(conversion: Conversion & Readonly<{ converted_on: string }>) {
    return (
      this.refuseConversion(conversion.expected_revision) ??
      new LeadEntity({ version: this.version.converted(conversion) })
    )
  }

  /** この版を足した取引開始の再送か。日付の変わった後の再送も見分けるために、取引を始めた日は比べない。 */
  isConversionOf(conversion: Conversion & Readonly<{ id: string }>) {
    return (
      this.id === conversion.id &&
      this.version.status === "converted" &&
      this.version.expected_revision === conversion.expected_revision &&
      this.version.organization_id === conversion.organization_id &&
      this.version.person_id === conversion.person_id
    )
  }

  /** 電話かFAXか宣伝のメールを断られた記録を、残した方も持つか。残した方だけを見て、断られた相手にまた声を掛けることを防ぐ。 */
  isRefusalKeptBy(survivor: LeadEntity) {
    return (
      this.isKept(this.version.call_refusal, survivor.version.call_refusal) &&
      this.isKept(this.version.fax_refusal, survivor.version.fax_refusal) &&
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
