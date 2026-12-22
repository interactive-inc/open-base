import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { JournalAccountEntity } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"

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
    const loaded = await this.deps.journalAccountRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay)
      return sameJson(replay.snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    const taken =
      latest === null &&
      (await this.deps.journalAccountRepository.findActiveByCodes([props.code])).some(
        (other) => other.id !== props.id,
      )
    const account = JournalAccountEntity.change(latest, omitKeys(props, ["key"]), {
      codeTaken: taken,
    })
    if (account instanceof ApplicationError) return account
    return this.deps.journalAccountRepository.save(account, props.key)
  }
}
