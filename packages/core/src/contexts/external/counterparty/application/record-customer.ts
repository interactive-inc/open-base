import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import type { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"

type Deps = Readonly<{
  customersRepository: CustomerRepository
  isKnownOrganization: IsKnownOrganization
  isKnownPerson: IsKnownPerson
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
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
  reason?: string | undefined
  key: string
}>

/**
 * 取引先の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば断る。主体の組織か人物が記録されていることと、
 * 別の取引先が指していないことは最初の版で確かめる。後の版では主体を変えない。
 */
export class RecordCustomer {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = { ...omitKeys(props, ["key"]), aliases: props.aliases ?? [] }
    const loaded = await this.deps.customersRepository.load(command.id, props.key)

    if (loaded.replay) {
      return CustomerEntity.isSame(loaded.replay, command)
        ? { id: loaded.replay.id, revision: loaded.replay.expected_revision + 1 }
        : new ConflictError("idempotency_key_reused")
    }

    const latest = loaded.latest

    if (command.expected_revision !== 0) {
      if (latest?.expected_revision !== command.expected_revision - 1) {
        return new ConflictError("customer_revision_conflict")
      }

      const next = CustomerEntity.change(latest, command)

      return next
        ? this.deps.customersRepository.save(next, props.key)
        : new ConflictError("invalid_customer_transition")
    }

    const isKnownSubject =
      command.subject.type === "organization"
        ? await this.deps.isKnownOrganization.execute({ id: command.subject.id })
        : await this.deps.isKnownPerson.execute({ id: command.subject.id })

    if (!isKnownSubject) {
      return new NotFoundError("counterparty_subject_not_found")
    }

    if (await this.deps.customersRepository.isSubjectTaken(command.id, command.subject.id)) {
      return new ConflictError("counterparty_subject_taken")
    }

    if (latest) {
      return new ConflictError("customer_revision_conflict")
    }

    const customer = CustomerEntity.change(null, command)

    if (!customer) {
      return new ConflictError("invalid_customer_transition")
    }

    return this.deps.customersRepository.save(customer, props.key)
  }
}
