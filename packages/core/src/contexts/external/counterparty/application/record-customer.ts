import {
  UnprocessableError,
  ApplicationError,
  ConflictError,
  NotFoundError,
} from "@open-base/core/lib/errors"
import type { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"

type Deps = Readonly<{
  customersRepository: CustomerRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  code?: string | null | undefined
  subject: { type: "organization" | "person"; id: string }
  status: "active" | "inactive"
  aliases?: string[] | undefined
  party_type?: "organization" | "individual" | undefined
  relationships?:
    | {
        role: "customer" | "supplier" | "partner"
        starts_on: string | null
        ends_on: string | null
      }[]
    | undefined
  owner_employee_id?: string | null | undefined
  reason?: string | undefined
  key: string
  /** 最初の版で、主体の組織か人物が記録されているか。 */
  isSubjectKnown: boolean
  /** 担当の従業員が在籍しているか。担当を指定しなければ false。 */
  isOwnerActive: boolean
}>

/**
 * 取引先の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。主体の組織か人物が記録されていることと、
 * 別の取引先が指していないことは最初の版で確かめる。後の版では主体を変えない。担当の従業員の在籍は、担当を決めるか替える
 * ときだけ確かめるので、担当が退職した後も、ほかの項目を直せる。会社の番号は、別の取引先の最新の版が持っていれば断る。
 */
export class RecordCustomer {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new CustomerChangeValue({
      id: props.id,
      expected_revision: props.expected_revision,
      name: props.name,
      code: props.code,
      aliases: props.aliases ?? [],
      subject: props.subject,
      status: props.status,
      party_type: props.party_type,
      relationships: props.relationships,
      owner_employee_id: props.owner_employee_id,
      reason: props.reason,
    })

    const loaded = await this.deps.customersRepository.load(props.id, props.key)

    if (loaded.replay) {
      return loaded.replay.isRecordOf(command)
        ? { id: loaded.replay.id, revision: loaded.replay.revision }
        : new ConflictError("idempotency_key_reused")
    }

    if (!CustomerChangeValue.acceptsText(command)) {
      return new UnprocessableError("individual_number_detected")
    }

    if (props.expected_revision !== 0) {
      if (loaded.latest?.revision !== props.expected_revision) {
        return new ConflictError("customer_revision_conflict")
      }

      const next = loaded.latest.change(command)

      if (next instanceof ApplicationError) {
        return next
      }

      if (next.changesOwner(loaded.latest) && !props.isOwnerActive) {
        return new ConflictError("counterparty_owner_unavailable")
      }

      return this.save(next, props.key)
    }

    if (!props.isSubjectKnown) {
      return new NotFoundError("counterparty_subject_not_found")
    }

    if (await this.deps.customersRepository.isSubjectTaken(props.id, props.subject.id)) {
      return new ConflictError("counterparty_subject_taken")
    }

    if (loaded.latest) {
      return new ConflictError("customer_revision_conflict")
    }

    const customer = CustomerEntity.open(command)

    if (customer instanceof ApplicationError) {
      return customer
    }

    if (customer.changesOwner(null) && !props.isOwnerActive) {
      return new ConflictError("counterparty_owner_unavailable")
    }

    return this.save(customer, props.key)
  }

  private async save(customer: CustomerEntity, key: string) {
    if (await this.deps.customersRepository.isCodeTaken(customer)) {
      return new ConflictError("counterparty_code_taken")
    }

    return this.deps.customersRepository.save(customer, key)
  }
}
