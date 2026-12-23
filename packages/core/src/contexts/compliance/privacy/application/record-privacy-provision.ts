import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { PrivacyProvisionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"
import { PrivacyProvisionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-provision.entity"

type Deps = Readonly<{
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
  today: string
  /** 相手が組織のとき、その組織が記録されているか。 */
  isCounterpartyOrganizationKnown: boolean
  /** 相手と本人のうち社外の人物が、すべて記録されているか。 */
  arePeopleKnown: boolean
  /** 本人のうち従業員が、すべて今日の名簿にいるか。 */
  areSubjectEmployeesKnown: boolean
}>

/**
 * 第三者提供か受領の記録の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。相手と本人の
 * うち台帳を指すものは、記録されていることを確かめる。保存の期限は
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
    const command = new PrivacyProvisionValue(
      omitKeys(props, [
        "key",
        "today",
        "isCounterpartyOrganizationKnown",
        "arePeopleKnown",
        "areSubjectEmployeesKnown",
      ]),
    )

    const loaded = await this.deps.provisionsRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isSameAs(command)
        ? {
            id: props.id,
            revision: loaded.replay.revision,
            retain_until: loaded.replay.retainUntil,
          }
        : new ConflictError("idempotency_key_reused")
    }

    const provision = loaded.latest
      ? loaded.latest.change(command, props.today)
      : PrivacyProvisionEntity.open(command, props.today)

    if (provision instanceof ApplicationError) {
      return provision
    }

    if (props.counterparty.type === "organization" && !props.isCounterpartyOrganizationKnown) {
      return new NotFoundError("organization_not_found")
    }

    if (!props.arePeopleKnown) {
      return new NotFoundError("person_not_found")
    }

    if (!props.areSubjectEmployeesKnown) {
      return new NotFoundError("employee_not_found")
    }

    const saved = await this.deps.provisionsRepository.save(provision, props.key)

    if (saved instanceof ApplicationError) {
      return saved
    }

    return { ...saved, retain_until: provision.retainUntil }
  }
}
