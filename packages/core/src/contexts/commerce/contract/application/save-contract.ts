import {
  contractCommandSchema,
  type ContractCommand,
} from "@open-base/core/commerce/contract/domain/contract-command"
import { ContractEntity } from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import type { ContractRepository } from "@open-base/core/commerce/contract/infrastructure/repositories/contract.repository"

type Repository = Pick<ContractRepository, "load" | "save">

/**
 * 契約の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 取引先と原本の照合は合成側が準備し、版の追記と同じバッチで確かめる。
 */
export async function saveContract(
  repository: Repository,
  input: ContractCommand,
  key: string,
  prepareReferences: (contract: ContractEntity) => Promise<readonly D1PreparedStatement[]>,
) {
  const command = contractCommandSchema.parse(input)
  const { replay, latest } = await repository.load(command.id, key)
  if (replay) {
    const { deadline_on: _deadline, ...stored } = replay.snapshot
    return JSON.stringify(stored) === JSON.stringify(command)
      ? { id: stored.id, revision: replay.revision }
      : "idempotency_key_reused"
  }
  const contract = ContractEntity.change(latest, command)
  if (typeof contract === "string") return contract
  return repository.save(contract, key, await prepareReferences(contract))
}
