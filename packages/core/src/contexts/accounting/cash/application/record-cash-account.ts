import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { CashAccountRepository } from "@open-base/core/accounting/cash/infrastructure/repositories/cash-account.repository"
import { CashAccountChangeValue } from "@open-base/core/accounting/cash/domain/values/cash-account-change.value"
import { CashAccountEntity } from "@open-base/core/accounting/cash/domain/entities/cash-account.entity"

type Deps = Readonly<{ cashAccountRepository: CashAccountRepository }>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  kind: "ordinary" | "checking" | "savings" | "cash" | "other"
  bank: { name: string; branch_name: string | null } | null
  number_last4: string | null
  currency: string
  status: "active" | "closed"
  reason: string
  key: string
}>

/** 自社の口座の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。 */
export class RecordCashAccount {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CashAccountChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      kind: props.kind,
      bank: props.bank,
      number_last4: props.number_last4,
      currency: props.currency,
      status: props.status,
      reason: props.reason,
    })

    const loaded = await this.deps.cashAccountRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.version.equals(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if ((loaded.latest?.revision ?? 0) !== props.expected_revision) {
      return new ConflictError("cash_account_revision_conflict")
    }

    const account = loaded.latest ? loaded.latest.change(command) : CashAccountEntity.open(command)

    if (account instanceof ApplicationError) {
      return account
    }

    return this.deps.cashAccountRepository.save(account, props.key)
  }
}
