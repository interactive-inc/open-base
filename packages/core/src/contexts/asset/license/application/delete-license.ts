import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { LicenseRepository } from "@open-base/core/asset/license/infrastructure/repositories/license.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  licenseRepository: LicenseRepository
}>

type Props = Readonly<{ id: string; expected_revision: number }>

/**
 * ソフトウェアの契約を全ての版ごと消す。契約の記録は危険度の低い記録なので、終了した契約も誤って登録した契約も消せる。
 * 割当のどれかの版が契約を指している間は消さず、割当を先に消す。読んだ最新の版を前提にする。
 * 再送は無い契約として返す。
 */
export class DeleteLicense {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.licenseRepository.delete(new RevisionToDelete(props))

    if (result instanceof NotFoundError) {
      return new NotFoundError("license_unavailable", undefined, { cause: result })
    }

    if (result instanceof ApplicationError && result.code === "catalog_revision_conflict") {
      return new ConflictError("license_revision_conflict", undefined, { cause: result })
    }

    if (result instanceof ApplicationError) {
      return new ConflictError("license_referenced", undefined, { cause: result })
    }

    return result
  }
}
