import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { BankAccountRepository } from "@open-base/core/external/bank-account/infrastructure/repositories/bank-account.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { BankAccountChangeValue } from "@open-base/core/external/bank-account/domain/values/bank-account-change.value"
import { BankAccountEntity } from "@open-base/core/external/bank-account/domain/entities/bank-account.entity"

type Deps = Readonly<{
  bankAccountRepository: BankAccountRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  counterparty_id: string
  bank_code: string | null
  bank_name: string
  branch_code: string | null
  branch_name: string | null
  type: "ordinary" | "checking" | "savings" | "other"
  number: string
  holder_name: string
  holder_name_kana?: string | null | undefined
  status: "active" | "closed"
  reason: string
  verification?:
    | {
        evidence: "registry" | "document" | "self_reported" | "website" | "business_card" | "other"
        checked_on: string
      }
    | undefined
  key: string
  /** 会社の今日。確かめた日が今日より後の版を断る。 */
  today: string
  /** 最初の版で、持ち主の取引先が記録されているか。 */
  isCounterpartyKnown: boolean
}>

/**
 * 取引先の口座の版を一つ足す。登録、番号と名義の訂正、使わなくなったことを、どれも次の版で表すので、前の番号は履歴に残る。
 * 同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。取引先が記録されていることは最初の版だけで確かめる。同じ取引先に
 * 同じ使用中の口座がもうあれば断る。二つに分かれると、片方だけを直して古い番号へ払うことがあるため。
 */
export class RecordBankAccount {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new BankAccountChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      counterparty_id: props.counterparty_id,
      bank_code: props.bank_code,
      bank_name: props.bank_name,
      branch_code: props.branch_code,
      branch_name: props.branch_name,
      type: props.type,
      number: props.number,
      holder_name: props.holder_name,
      holder_name_kana: props.holder_name_kana,
      status: props.status,
      reason: props.reason,
      verification: props.verification,
    })

    const loaded = await this.deps.bankAccountRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const account = loaded.latest ? loaded.latest.change(command) : BankAccountEntity.open(command)

    if (account instanceof ApplicationError) {
      return account
    }

    if (command.verification && command.verification.checked_on > props.today) {
      return new ConflictError("bank_account_checked_in_future")
    }

    if (loaded.latest === null && !props.isCounterpartyKnown) {
      return new ConflictError("bank_account_counterparty_unavailable")
    }

    if (command.status === "active" && (await this.deps.bankAccountRepository.hasSame(command))) {
      return new ConflictError("bank_account_duplicate")
    }

    return this.deps.bankAccountRepository.save(account, props.key)
  }
}
