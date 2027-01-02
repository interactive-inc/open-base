import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CashAccountRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-account.repository"
import type { CashBalanceRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-balance.repository"
import { CashBalanceChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-balance-change.value"
import { CashBalanceEntity } from "@open-base/core/accounting/cash/domain/entities/cash-balance.entity"

type Deps = Readonly<{
  cashAccountRepository: CashAccountRepository
  cashBalanceRepository: CashBalanceRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  account_id: string
  balance_on: string
  amount_minor: number
  verification: {
    evidence: "registry" | "document" | "self_reported" | "website" | "business_card" | "other"
    checked_on: string
  }
  status: "recorded" | "voided"
  reason: string
  key: string
  /** 会社の今日の日付。 */
  today: string
}>

/**
 * 確かめた残高の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。同じ口座の同じ日の残高は一つだけにし、
 * どちらが正しいかを後から選ばせない。まだ来ていない日の残高は予想なので受けない。
 */
export class RecordCashBalance {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CashBalanceChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      account_id: props.account_id,
      balance_on: props.balance_on,
      amount_minor: props.amount_minor,
      verification: props.verification,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.cashBalanceRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("cash_balance_revision_conflict")
    }

    const balance = loaded.latest ? loaded.latest.change(command) : CashBalanceEntity.open(command)

    if (balance instanceof ApplicationError) {
      return balance
    }

    // 残高の日は確かめた日より後にならないので、確かめた日だけを比べれば足りる。
    if (command.verification.checked_on > props.today) {
      return new ConflictError("cash_balance_checked_in_future")
    }

    if (
      !loaded.latest &&
      !(await this.deps.cashAccountRepository.find(command.account_id))?.isOpen
    ) {
      return new ConflictError("cash_account_unavailable")
    }

    if (
      command.status === "recorded" &&
      (await this.deps.cashBalanceRepository.isDayTaken(command))
    ) {
      return new ConflictError("cash_balance_duplicate")
    }

    return this.deps.cashBalanceRepository.save(balance, props.key)
  }
}
