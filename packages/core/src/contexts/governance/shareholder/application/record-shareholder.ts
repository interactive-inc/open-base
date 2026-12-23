import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { sameJson } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ShareholderChangeValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-change.value"
import { ShareholderEntity } from "@open-base/core/governance/shareholder/domain/entities/shareholder.entity"

type Deps = Readonly<{
  shareholdersRepository: ShareholderRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  kind: "individual" | "corporation"
  name: string
  address: string
  effective_on: string
  reason: string
  key: string
}>

/**
 * 株主名簿の記載の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。氏名と住所は受け取った
 * まま残し、社外の人物や従業員を探して結び付けることはしない。版の競合は保存の側で後の方を取り消す。
 */
export class RecordShareholder {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new ShareholderChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      kind: props.kind,
      name: props.name,
      address: props.address,
      effective_on: props.effective_on,
      reason: props.reason,
    })

    const loaded = await this.deps.shareholdersRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const shareholder = loaded.latest
      ? loaded.latest.change(command)
      : ShareholderEntity.open(command)

    if (shareholder instanceof ApplicationError) {
      return shareholder
    }

    return this.deps.shareholdersRepository.save(shareholder, props.key)
  }
}
