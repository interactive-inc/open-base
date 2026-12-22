import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  customersRepository: CustomerRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 他の業務のどれかの版が、この取引先を指しているか。上の業務のことなので、入口が確かめて渡す。 */
  isReferenced: boolean
}>

/**
 * 取引先を全ての版ごと消す。誤って登録した取引先や、取引の記録を持たないまま使わなくなった取引先を片付けるためのもので、
 * 他の業務のどの版かが指している取引先は消さない。取引の記録を持つ取引先は利用停止（inactive）にして残す。読んだ最新の
 * 版を前提にし、消したことは監査に残す。消した取引先が指していた組織か人物は、別の取引先から指せるようになる。再送は
 * 無い取引先として返す。
 */
export class DeleteCustomer {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete({
      id: props.id,
      expected_revision: props.expected_revision,
    })

    if (props.isReferenced) {
      return new ConflictError("counterparty_referenced")
    }

    const result = await this.deps.customersRepository.delete(command)

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("counterparty_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("counterparty_revision_conflict", undefined, { cause: result })
    }

    return new ConflictError("counterparty_referenced", undefined, { cause: result })
  }
}
