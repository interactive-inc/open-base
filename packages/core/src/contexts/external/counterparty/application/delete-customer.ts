import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  customersRepository: CustomerRepository
}> &
  CustomerDeletionReferences<WriteEffect>

/** 合成側が他の業務の公開操作から用意する。 */
export type CustomerDeletionReferences<Effect extends object> = Readonly<{
  /**
   * 商談、見積、受注、契約、購買、請求書、入金、経費、仕訳、消費税の登録、案件、ライセンス、問い合わせ、取引先の追加の
   * 項目のどれもこの取引先を指していないことを確かめる文。
   */
  unreferenced: (counterpartyId: string) => readonly Effect[]
}>

type Props = Readonly<{ id: string; expected_revision: number }>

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
    const command = new RevisionToDelete(props)

    const result = await this.deps.customersRepository.delete(
      command,
      this.deps.unreferenced(command.id),
    )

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
