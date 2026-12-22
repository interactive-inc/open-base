import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { omitKeys } from "@open-base/core/lib/utils"
import type { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { type CounterpartySubject } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { CustomerEntity } from "@open-base/core/external/counterparty/domain/entities/customer.entity"

type Deps = Readonly<{
  customersRepository: CustomerRepository
}> &
  CustomerReferences<WriteEffect>

/** 合成側が組織と人物の公開操作から用意する。取引先は組織と人物のcontextを直接読まない。 */
export type CustomerReferences<Effect extends object> = Readonly<{
  /** 指す組織か人物が記録されているか。 */
  isKnownSubject: (subject: CounterpartySubject) => Promise<boolean>
  /** 指す組織か人物が記録されていることを、保存と同じバッチで確かめる文。 */
  requireKnownSubject: (subject: CounterpartySubject) => Effect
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
 * 取引先の版を一つ足す。主体の組織か人物は最初の版で記録されていることと、別の取引先が指していないことを読んで
 * 確かめ、保存と同じバッチでも確かめる。後の版では主体を変えない。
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
    const previous = await this.deps.customersRepository.load(command.id, command.expected_revision)

    if (!previous && command.expected_revision !== 0) {
      return new ConflictError("customer_revision_conflict")
    }

    const entity = CustomerEntity.change(previous, command)

    if (!entity) {
      return new ConflictError("invalid_customer_transition")
    }

    if (previous) {
      return this.deps.customersRepository.save(entity, props.key, [])
    }

    if (!(await this.deps.isKnownSubject(command.subject))) {
      return new NotFoundError("counterparty_subject_not_found")
    }

    if (await this.deps.customersRepository.isSubjectTaken(command.id, command.subject.id)) {
      return new ConflictError("counterparty_subject_taken")
    }

    return this.deps.customersRepository.save(entity, props.key, [
      this.deps.requireKnownSubject(command.subject),
      this.deps.customersRepository.requireSubjectFree(command.id, command.subject.id),
    ])
  }
}
