import {
  taxProfileCommandSchema,
  type TaxProfileCommand,
} from "@open-base/core/accounting/tax/domain/tax-profile-command"
import { TaxProfileEntity } from "@open-base/core/accounting/tax/domain/entities/tax-profile.entity"
import type { TaxProfileRepository } from "@open-base/core/accounting/tax/infrastructure/repositories/tax-profile.repository"

type Repository = Pick<TaxProfileRepository, "load" | "save">

/**
 * 消費税の登録情報の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 取引先の照合は合成側が準備し、版の追記と同じバッチで確かめる。
 */
export async function saveTaxProfile(
  repository: Repository,
  input: TaxProfileCommand,
  key: string,
  prepareReferences: (profile: TaxProfileEntity) => readonly D1PreparedStatement[],
) {
  const command = taxProfileCommandSchema.parse(input)
  const { replay, latest } = await repository.load(command.id, key)
  if (replay) {
    const { subject_key: _key, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const profile = TaxProfileEntity.change(latest, command)
  if (typeof profile === "string") return profile
  return repository.save(profile, key, prepareReferences(profile))
}
