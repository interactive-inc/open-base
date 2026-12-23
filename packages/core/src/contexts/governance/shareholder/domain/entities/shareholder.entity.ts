import { type ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ShareholderChangeValue
  /** 記録した主体と時刻。まだ保存していない版では null。 */
  recorded: Readonly<{ accountId: string; requestId: string; at: string }> | null
}>

/**
 * 株主名簿の記載の版。氏名か名称と住所は名簿に書いたとおりに残す。区分は最初の版から変えず、有効日は前の版より前に
 * しない。社外の人物や従業員の記録とは結び付けず、結び付けても記載の値は変えない。
 */
export class ShareholderEntity {
  readonly version
  readonly recorded

  constructor(props: Props) {
    this.version = props.version
    this.recorded = props.recorded
    Object.freeze(this)
  }

  static open(command: ShareholderChangeValue): ShareholderEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("shareholder_revision_conflict")
    }

    return new ShareholderEntity({ version: command, recorded: null })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  change(command: ShareholderChangeValue): ShareholderEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("shareholder_revision_conflict")
    }

    if (command.kind !== this.version.kind) {
      return new ConflictError("shareholder_kind_fixed")
    }

    if (command.effective_on < this.version.effective_on) {
      return new ConflictError("shareholder_effective_backward")
    }

    return new ShareholderEntity({ version: command, recorded: null })
  }

  /**
   * 読む人に返す記載。個人の株主の氏名、住所、理由は個人の株主の情報を読む権限が無い人には返さず、記載の識別子、版、
   * 区分だけを返す。法人の株主はそのまま返す。
   */
  disclosedTo(viewer: Readonly<{ personal: boolean }>) {
    if (this.version.kind === "individual" && !viewer.personal) {
      return {
        id: this.id,
        revision: this.revision,
        kind: this.version.kind,
        recorded_at: this.recorded?.at ?? null,
        withheld: true as const,
      }
    }

    return {
      id: this.id,
      kind: this.version.kind,
      name: this.version.name,
      address: this.version.address,
      effective_on: this.version.effective_on,
      reason: this.version.reason,
      record_id: this.id,
      revision: this.revision,
      actor_account_id: this.recorded?.accountId ?? null,
      recorded_at: this.recorded?.at ?? null,
      request_id: this.recorded?.requestId ?? null,
      withheld: false as const,
    }
  }
}
