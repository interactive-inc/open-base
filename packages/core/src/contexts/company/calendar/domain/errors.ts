import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"

/** 求めた暦が無い。期間のどれかの年に暦が無いときも、開いている日を推測せずにこれを返す。 */
export class CalendarNotFoundError extends NotFoundError {
  constructor(options?: ErrorOptions) {
    super("calendar_not_found", undefined, options)

    this.name = "CalendarNotFoundError"
  }
}

/** 読んだ版が最新でない。 */
export class CalendarRevisionConflictError extends ConflictError {
  constructor(options?: ErrorOptions) {
    super("calendar_revision_conflict", undefined, options)

    this.name = "CalendarRevisionConflictError"
  }
}
