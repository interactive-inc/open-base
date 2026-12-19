import {
  journalAccountCommandSchema,
  type JournalAccountCommand,
} from "@open-base/core/accounting/journal/domain/account-command"
import { JournalAccountEntity } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import type { JournalAccountRepository } from "@open-base/core/accounting/journal/infrastructure/repositories/journal-account.repository"

type Repository = Pick<JournalAccountRepository, "load" | "findActiveByCodes" | "save">

/**
 * 勘定科目の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 番号の重複は保存の前に確かめ、同時の登録はデータベースが拒否する。
 */
export async function saveJournalAccount(
  repository: Repository,
  input: JournalAccountCommand,
  key: string,
) {
  const command = journalAccountCommandSchema.parse(input)
  const { replay, latest } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(replay.snapshot) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  const taken =
    latest === null &&
    (await repository.findActiveByCodes([command.code])).some((other) => other.id !== command.id)
  const account = JournalAccountEntity.change(latest, command, { codeTaken: taken })
  if (typeof account === "string") return account
  return repository.save(account, key)
}
