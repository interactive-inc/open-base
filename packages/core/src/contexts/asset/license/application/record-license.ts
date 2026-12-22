import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { LicenseEntity } from "@open-base/core/asset/license/domain/entities/license.entity"

type Deps = Readonly<{
  licenseRepository: LicenseRepository
  assignments: Readonly<{
    countActive: (licenseIds: readonly string[]) => Promise<ReadonlyMap<string, number>>
  }>
}> &
  LicenseReferences<WriteEffect>

/** 合成側が Company と契約の台帳の公開操作から用意する。 */
export type LicenseReferences<Effect extends object> = Readonly<{
  /** 担当者が今日在籍しているか。 */
  isActiveEmployee: (employeeId: string) => Promise<boolean>
  /** 参照する契約の版が有効かを、版の追記と同じバッチで確かめる文。 */
  contract: (
    contract: Readonly<{ id: string; revision: number; counterparty_id: string }>,
  ) => readonly Effect[]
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
    const loaded = await this.deps.licenseRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay) {
      const stored = omitKeys(replay.snapshot, ["status"])
      return sameJson(stored, omitKeys(props, ["key"]))
        ? { id: stored.id, revision: replay.revision }
        : new ConflictError("idempotency_key_reused")
    }
    const assigned = latest
      ? ((await this.deps.assignments.countActive([latest.id])).get(latest.id) ?? 0)
      : 0
    const license = LicenseEntity.change(latest, omitKeys(props, ["key"]), { assigned })
    if (license instanceof ApplicationError) return license
    if (license.checksOwner && !(await this.deps.isActiveEmployee(license.ownerId)))
      return new ConflictError("license_owner_unavailable")
    const contract = license.contract
    return this.deps.licenseRepository.save(
      license,
      props.key,
      license.checksContract && contract ? this.deps.contract(contract) : [],
    )
  }
}
