import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  contactsRepository: ContactRepository
}> &
  ContactDeletionReferences<WriteEffect>

/** 合成側が他の業務の公開操作から用意する。 */
export type ContactDeletionReferences<Effect extends object> = Readonly<{
  /** 請求書と問い合わせのどの版もこの連絡先を指していないことを確かめる文。 */
  unreferenced: (contactId: string) => readonly Effect[]
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * 連絡先を全ての版ごと消す。連絡先の中身は危険度の低い記録として、誤って記録した連絡先も取り消した連絡先も消せる。
 * 宣伝のメールの同意か拒否を記録した連絡先は、同意の証拠を残すために消さず、取消にして残す。同意と拒否は後の版でも
 * 消せないので、どの版に記録したかを問わず断る。請求書か問い合わせが指す連絡先も消さない。読んだ最新の版を前提にし、
 * 消したことは監査に残し、アドレスや番号は残さない。再送は無い連絡先として返す。
 */
export class DeleteContact {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = new RevisionToDelete(props)

    const result = await this.deps.contactsRepository.delete(
      command,
      this.deps.unreferenced(command.id),
    )

    if (!(result instanceof ApplicationError)) {
      return result
    }

    if (result.code === "catalog_record_unavailable") {
      return new NotFoundError("contact_not_found", undefined, { cause: result })
    }

    if (result.code === "catalog_revision_conflict") {
      return new ConflictError("contact_revision_conflict", undefined, { cause: result })
    }

    // 連絡先を指す同じ所有者の記録は無いので、triggerが断るのは同意か拒否の記録がある連絡先だけ。
    if (result.code === "catalog_record_referenced") {
      return new ConflictError("contact_consent_retained", undefined, { cause: result })
    }

    return new ConflictError("contact_referenced", undefined, { cause: result })
  }
}
