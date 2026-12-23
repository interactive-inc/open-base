import { ConflictError } from "@open-base/core/lib/errors"
import type { TaxProfileChangeValue } from "@open-base/core/accounting/tax/domain/values/tax-profile-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: TaxProfileChangeValue
}>

/**
 * 消費税の登録情報の版。登録した版は変えず、変更、訂正、取消を新しい版として足す。相手は最初の版から変えず、
 * 取り消した後は版を足さない。
 */
export class TaxProfileEntity {
  private static readonly SUBJECT_KEY_PATTERN = /^(?:self|counterparty:[0-9a-f-]{36})$/

  readonly version

  constructor(props: Props) {
    this.version = props.version

    if (!TaxProfileEntity.SUBJECT_KEY_PATTERN.test(this.subjectKey)) {
      throw new Error("inconsistent tax profile")
    }

    Object.freeze(this)
  }

  /** 最初の版。登録だけができる。 */
  static open(command: TaxProfileChangeValue) {
    if (command.expected_revision !== 0) {
      return new ConflictError("tax_profile_revision_conflict")
    }

    if (command.change.type !== "registered") {
      return new ConflictError("invalid_tax_profile_transition")
    }

    return new TaxProfileEntity({ version: command })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /** 自社か取引先かを表す一つの文字列。 */
  get subjectKey() {
    return this.version.subjectKey
  }

  /** 取引先の名称と版が最新かを保存の前に確かめる版か。取消の版では、前の版のまま変えないので確かめない。 */
  get checksCounterparty() {
    return this.version.subject.type === "counterparty" && this.version.change.type !== "voided"
  }

  /** 次の版。 */
  change(command: TaxProfileChangeValue) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("tax_profile_revision_conflict")
    }

    if (this.version.status === "voided") {
      return new ConflictError("tax_profile_voided")
    }

    if (command.id !== this.id || !this.allows(command)) {
      return new ConflictError("invalid_tax_profile_transition")
    }

    return new TaxProfileEntity({ version: command })
  }

  private allows(command: TaxProfileChangeValue) {
    if (command.subjectKey !== this.subjectKey) {
      return false
    }

    switch (command.change.type) {
      case "registered":
        return false
      case "updated":
        return command.keepsHistoryOf(this.version)
      case "corrected":
        return true
      case "voided":
        return command.hasSameContent(this.version)
    }
  }
}
