import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { BookingRepository } from "@open-base/core/asset/booking/infrastructure/repositories/booking.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { RevisionToDelete } from "@open-base/core/lib/validation/revision-to-delete"

type Deps = Readonly<{
  bookingRepository: BookingRepository
}>

type Props = Readonly<{
  readonly id: string
  readonly expected_revision: number
  employeeId: string
}>

/**
 * 本人の予約を全ての版ごと消す。予約は危険度の低い記録なので、取り消した予約も、始まった予約や終わった予約も消せる。
 * 他の人の予約は無いものとして扱う。読んだ最新の版を前提にし、消したことは監査に残す。再送は無い予約として返す。
 */
export class DeleteBooking {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const result = await this.deps.bookingRepository.delete(
      new RevisionToDelete({ id: props.id, expected_revision: props.expected_revision }),
      props.employeeId,
    )
    if (result instanceof NotFoundError)
      return new NotFoundError("booking_unavailable", undefined, { cause: result })
    if (result instanceof ApplicationError)
      return new ConflictError("booking_revision_conflict", undefined, { cause: result })
    return result
  }
}
