import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"

const cursorSchema = z.object({
  version: z.literal(1),
  employeeId: z.string().min(1),
  from: z.string().nullable(),
  to: z.string().nullable(),
  anchorRowId: z.number().int().nonnegative(),
  eventOn: z.string(),
  recordedAt: z.number().int().nonnegative(),
  id: z.string().min(1),
  limit: z.number().int().min(1).max(100),
})

type Props = Omit<z.infer<typeof cursorSchema>, "version">

/** 人事発令の履歴の続きを読む位置。最初に読んだ範囲と件数も持ち、途中で条件が変わった要求を見分ける。 */
export class EmployeeLifecycleEventCursorValue {
  readonly employeeId
  readonly from
  readonly to
  readonly anchorRowId
  readonly eventOn
  readonly recordedAt
  readonly id
  readonly limit

  constructor(props: Props) {
    this.employeeId = props.employeeId
    this.from = props.from
    this.to = props.to
    this.anchorRowId = props.anchorRowId
    this.eventOn = props.eventOn
    this.recordedAt = props.recordedAt
    this.id = props.id
    this.limit = props.limit
    Object.freeze(this)
  }

  /** 復号済みの続きの位置。条件との一致は読み取る前に確かめる。 */
  static parse(value: unknown): EmployeeLifecycleEventCursorValue | CompanyValidationError {
    const result = cursorSchema.safeParse(value)

    return result.success
      ? new EmployeeLifecycleEventCursorValue(result.data)
      : new CompanyValidationError("履歴カーソルが不正です", "invalid_lifecycle_cursor", {
          cause: result.error,
        })
  }

  static decode(text: string): EmployeeLifecycleEventCursorValue | CompanyValidationError {
    try {
      return EmployeeLifecycleEventCursorValue.parse(
        JSON.parse(atob(text.replaceAll("-", "+").replaceAll("_", "/"))),
      )
    } catch (cause) {
      return new CompanyValidationError("履歴カーソルが不正です", "invalid_lifecycle_cursor", {
        cause,
      })
    }
  }

  matches(query: Pick<Props, "employeeId" | "from" | "to" | "limit">): boolean {
    return (
      this.employeeId === query.employeeId &&
      this.from === query.from &&
      this.to === query.to &&
      this.limit === query.limit
    )
  }

  encode(): string {
    return btoa(
      JSON.stringify({
        version: 1,
        employeeId: this.employeeId,
        from: this.from,
        to: this.to,
        anchorRowId: this.anchorRowId,
        eventOn: this.eventOn,
        recordedAt: this.recordedAt,
        id: this.id,
        limit: this.limit,
      }),
    )
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/u, "")
  }
}
