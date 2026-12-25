import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { BankAccountRepository } from "@open-base/core/external/bank-account/infrastructure/repositories/bank-account.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  bankAccountRepository: BankAccountRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 他の業務のどれかの版が、この口座を指しているか。上の業務のことなので、入口が確かめて渡す。 */
  isReferenced: boolean
}>

/**
 * 取引先の口座を全ての版ごと消す。誤って登録した口座と、名義の本人から消すように求められた口座に使い、使わなくなっただけの
 * 口座は閉じて残す。他の業務が指す口座は、どこへ払うと決めたのか読めなくなるので消さない。読んだ最新の版を前提にし、消した
 * ことは番号と名義を入れずに監査に残す。再送は無い口座として返す。
 */
export class DeleteBankAccount {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (props.isReferenced) {
      return new ConflictError("bank_account_referenced")
    }

    const result = await this.deps.bankAccountRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
    )

    if (result instanceof NotFoundError) {
      return new NotFoundError("bank_account_not_found", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("bank_account_revision_conflict", undefined, { cause: result })
    }

    return result
  }
}
