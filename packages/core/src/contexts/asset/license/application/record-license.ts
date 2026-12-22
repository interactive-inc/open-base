import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsContractActive } from "@open-base/core/commerce/contract/interface/queries/is-contract-active"
import type { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { LicenseEntity } from "@open-base/core/asset/license/domain/entities/license.entity"

type Deps = Readonly<{
  licenseRepository: LicenseRepository
  licenseAssignmentRepository: LicenseAssignmentRepository
  isContractActive: IsContractActive
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  unit: string
  seats: number
  renews_on: string | null
  owner_id: string
  contract: { id: string; revision: number; counterparty_id: string } | null
  action: "register" | "amend" | "end"
  reason?: string | undefined
  key: string
  today: string
  /** 担当者が今日在籍しているか。 */
  isOwnerActive: boolean
}>

/**
 * 契約の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 席数を減らす変更と終了は、回収していない割当の数を読んで確かめ、同時の割当はtriggerが拒否する。
 */
export class RecordLicense {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const change = omitKeys(props, ["key", "today", "isOwnerActive"])
    const loaded = await this.deps.licenseRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest

    if (replay) {
      const stored = omitKeys(replay.snapshot, ["status"])

      return sameJson(stored, change)
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const counts = latest
      ? await this.deps.licenseAssignmentRepository.countActive([latest.id])
      : null

    const license = LicenseEntity.change(latest, change, {
      assigned: counts?.get(props.id) ?? 0,
    })

    if (license instanceof ApplicationError) {
      return license
    }

    if (license.checksOwner && !props.isOwnerActive) {
      return new ConflictError("license_owner_unavailable")
    }

    if (
      license.checksContract &&
      license.contract &&
      !(await this.deps.isContractActive.execute({
        contract: license.contract,
        counterpartyId: license.contract.counterparty_id,
        date: props.today,
      }))
    ) {
      return new ConflictError("license_contract_unavailable")
    }

    return this.deps.licenseRepository.save(license, props.key)
  }
}
