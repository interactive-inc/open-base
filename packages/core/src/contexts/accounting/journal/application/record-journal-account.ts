import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { JournalAccountEntity } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import { AccountChangeValue } from "@open-base/core/accounting/journal/domain/values/account-change.value"

type Deps = Readonly<{
  journalAccountRepository: JournalAccountRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  code: string
  name: string
  category: "asset" | "liability" | "equity" | "revenue" | "expense"
  valid_from: string
  valid_until: string | null
  sub_accounts: { code: string; name: string; valid_from: string; valid_until: string | null }[]
  status: "active" | "voided"
  change: { type: "registered" } | { type: "updated" } | { type: "voided" }
  reason: string
  key: string
}>

/**
 * 勘定科目の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 番号の重複は保存の前に確かめ、同時の登録はデータベースが拒否する。
 */
export class RecordJournalAccount {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new AccountChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      code: props.code,
      name: props.name,
      category: props.category,
      valid_from: props.valid_from,
      valid_until: props.valid_until,
      sub_accounts: props.sub_accounts,
      status: props.status,
      change: props.change,
      reason: props.reason,
    })

    const loaded = await this.deps.journalAccountRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: props.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const account = loaded.latest
      ? loaded.latest.change(command)
      : JournalAccountEntity.open(command, {
          codeTaken: (
            await this.deps.journalAccountRepository.findActiveByCodes([command.code])
          ).some((other) => other.id !== command.id),
        })

    if (account instanceof ApplicationError) {
      return account
    }

    return this.deps.journalAccountRepository.save(account, props.key)
  }
}
