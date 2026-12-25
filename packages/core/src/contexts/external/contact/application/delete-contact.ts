import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  contactsRepository: ContactRepository
}>

type Props = Readonly<{
  id: string
  expected_revision: number
  /** 請求書か問い合わせのどれかの版が、この連絡先を指しているか。上の業務のことなので、入口が確かめて渡す。 */
  isReferenced: boolean
}>

/**
 * 連絡先を全ての版ごと消す。連絡先の中身は危険度の低い記録として、誤って記録した連絡先も取り消した連絡先も消せる。
 * 宣伝のメールの同意か拒否、電話かFAXを断られた記録を持つ連絡先は、証拠を残し、断った人にまた声を掛けないために消さず、取消に
 * して残す。どれも後の版でも消せないので、どの版に記録したかを問わず断る。請求書か問い合わせが指す連絡先も消さない。
 * 読んだ最新の版を前提にし、消したことは監査に残し、アドレスや番号は残さない。再送は無い連絡先として返す。
 */
export class DeleteContact {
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
      return new ConflictError("contact_referenced")
    }

    const result = await this.deps.contactsRepository.delete(command)

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result instanceof NotFoundError) {
      return new NotFoundError("contact_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("contact_revision_conflict", undefined, { cause: result })
    }

    // 連絡先を指す同じ所有者の記録は無いので、triggerが断るのは同意か拒否、電話かFAXを断られた記録がある連絡先だけ。
    return new ConflictError("contact_consent_retained", undefined, { cause: result })
  }
}
