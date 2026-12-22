import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { omitKeys } from "@open-base/core/lib/object/omit-keys"
import { sameJson } from "@open-base/core/lib/object/same-json"
import { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"

type Deps = Readonly<{
  today: string
  /**
   * 相手と本人のうち台帳を指すものが記録されていることを確かめ、保存と同じバッチで同じ条件を確かめる文を返す。
   */
  checkReferences: (
    command: Omit<Props, "key">,
  ) => Promise<readonly WriteEffect[] | ApplicationError>
  provisionsRepository: PrivacyProvisionRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  direction: "received" | "provided"
  counterparty:
    | { type: "organization"; organization_id: string }
    | { type: "person"; person_id: string }
    | { type: "text"; name: string; address: string | null }
  counterparty_representative: string | null
  country: string
  subjects: (
    | { type: "person"; person_id: string }
    | { type: "employee"; employee_id: string }
    | { type: "text"; description: string }
  )[]
  data_items: string[]
  legal_basis: "other" | "consent" | "opt_out" | "statutory_exception"
  recording_method: "contract" | "each" | "bulk"
  contract_reference: string | null
  first_provided_on: string
  last_provided_on: string
  acquisition: { method: "other" | "document" | "declaration"; description: string } | null
  opt_out_published: boolean | null
  reason: string
  key: string
}>

/**
 * 第三者提供か受領の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。保存の期限は
 * 版ごとに計算して残す。
 */
export class RecordPrivacyProvision {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const loaded = await this.deps.provisionsRepository.load(props.id, props.key)
    const replay = loaded.replay
    const latest = loaded.latest
    if (replay) {
      const snapshot = omitKeys(replay.snapshot, ["retain_until"])
      return sameJson(snapshot, omitKeys(props, ["key"]))
        ? { id: props.id, revision: replay.revision, retain_until: replay.snapshot.retain_until }
        : new ConflictError("idempotency_key_reused")
    }
    const provision = PrivacyProvisionEntity.change(
      latest,
      omitKeys(props, ["key"]),
      this.deps.today,
    )
    if (provision instanceof ApplicationError) return provision
    const references = await this.deps.checkReferences(props)
    if (references instanceof ApplicationError) return references
    const saved = await this.deps.provisionsRepository.save(provision, props.key, references)
    if (saved instanceof ApplicationError) return saved
    return { ...saved, retain_until: provision.retainUntil }
  }
}
