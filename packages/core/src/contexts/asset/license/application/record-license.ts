import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { LicenseAssignmentRepository } from "@open-base/core/asset/license/infrastructure/repositories/license-assignment.repository"
import { sameJson } from "@open-base/core/lib/utils"
import { LicenseEntity } from "@open-base/core/asset/license/domain/entities/license.entity"
import { LicenseChangeValue } from "@open-base/core/asset/license/domain/values/license-change.value"

type Deps = Readonly<{
  licenseRepository: LicenseRepository
  licenseAssignmentRepository: LicenseAssignmentRepository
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
  verification?:
    | {
        evidence: "registry" | "document" | "self_reported" | "website" | "business_card" | "other"
        checked_on: string
      }
    | undefined
  key: string
  /** 会社の今日。確かめた日が今日より後の版を断る。 */
  today: string
  /** 担当者が今日在籍しているか。 */
  isOwnerActive: boolean
  /** 参照する契約の版が、今日有効な契約か。契約を新しく指すときだけ使う。 */
  isContractActive: boolean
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
    const command = new LicenseChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      unit: props.unit,
      seats: props.seats,
      renews_on: props.renews_on,
      owner_id: props.owner_id,
      contract: props.contract,
      action: props.action,
      reason: props.reason,
      verification: props.verification,
    })

    const loaded = await this.deps.licenseRepository.load(props.id, props.key)

    if (loaded.replay) {
      return sameJson(loaded.replay.version, command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    const counts = loaded.latest
      ? await this.deps.licenseAssignmentRepository.countActive([loaded.latest.id])
      : null

    const license = loaded.latest
      ? loaded.latest.change(command, { assigned: counts?.get(props.id) ?? 0 })
      : LicenseEntity.open(command)

    if (license instanceof ApplicationError) {
      return license
    }

    if (command.verification && command.verification.checked_on > props.today) {
      return new ConflictError("license_checked_in_future")
    }

    const previous = loaded.latest?.version ?? null

    if (command.changesOwner(previous) && !props.isOwnerActive) {
      return new ConflictError("license_owner_unavailable")
    }

    if (command.changesContract(previous) && !props.isContractActive) {
      return new ConflictError("license_contract_unavailable")
    }

    return this.deps.licenseRepository.save(license, props.key)
  }
}
