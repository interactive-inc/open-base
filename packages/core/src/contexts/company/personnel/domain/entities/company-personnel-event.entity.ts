import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"
import { PersonnelActionSummaryValue } from "@open-base/core/company/personnel/domain/values/personnel-action-summary.value"

const schema = z
  .object({
    sequence: z.number().int().positive(),
    id: z.string().min(1).max(255),
    employeeId: z.string().min(1).max(255),
    kind: z.enum([
      "hire",
      "rehire",
      "primary_assignment_started",
      "transferred",
      "concurrent_assignment_started",
      "assignment_ended",
      "position_changed",
      "manager_changed",
      "department_responsibility_started",
      "department_responsibility_ended",
      "leave_started",
      "returned",
      "retired",
      "corrected",
      "initial_state",
      "employment_revised",
    ]),
    eventOn: z.string().date(),
    recordedAt: z.number().int().nonnegative(),
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    correctsActionId: z.string().nullable(),
    correctedByActionId: z.string().nullable(),
    summary: z.unknown(),
  })
  .readonly()

type Props = Omit<z.infer<typeof schema>, "summary"> &
  Readonly<{ summary: PersonnelActionSummaryValue["detail"] }>
type CompanyEmploymentEffect = Readonly<{
  kind: "hire" | "rehire" | "retired"
  eventOn: string
  effectiveOn: string
}>

/** 記録時点・発効日・訂正元を区別した、追記済み人事発令。 */
export class CompanyPersonnelEventEntity {
  readonly sequence
  readonly id
  readonly employeeId
  readonly kind
  readonly eventOn
  readonly recordedAt
  readonly fingerprint
  readonly correctsActionId
  readonly correctedByActionId
  readonly summary

  private constructor(props: Props) {
    this.sequence = props.sequence
    this.id = props.id
    this.employeeId = props.employeeId
    this.kind = props.kind
    this.eventOn = props.eventOn
    this.recordedAt = props.recordedAt
    this.fingerprint = props.fingerprint
    this.correctsActionId = props.correctsActionId
    this.correctedByActionId = props.correctedByActionId
    this.summary = props.summary
    Object.freeze(this)
  }

  static create(input: unknown): CompanyPersonnelEventEntity | CompanyValidationError {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      return new CompanyValidationError("人事発令の形式が不正です", "personnel_action_invalid", {
        cause: parsed.error,
      })
    }

    const summary = PersonnelActionSummaryValue.create(parsed.data.summary)

    if (summary instanceof CompanyValidationError) {
      return summary
    }

    const value = { ...parsed.data, summary: summary.detail }

    if (
      value.kind !== value.summary.kind ||
      value.eventOn !== value.summary.eventOn ||
      (value.summary.kind === "corrected" &&
        value.correctsActionId !== value.summary.correctsActionId)
    ) {
      return new CompanyValidationError(
        "人事発令の記録と要約が一致しません",
        "personnel_action_invalid",
      )
    }

    return new CompanyPersonnelEventEntity(value)
  }

  employmentEffect(): CompanyEmploymentEffect | null | CompanyValidationError {
    const kind =
      this.summary.kind === "corrected" ? this.summary.replacementKind : this.summary.kind

    if (kind !== "hire" && kind !== "rehire" && kind !== "retired") {
      return null
    }

    const eventOn =
      this.summary.kind === "corrected" ? this.summary.replacementEventOn : this.summary.eventOn

    if (eventOn === undefined) {
      return new CompanyValidationError(
        "訂正後の発効日が記録されていません",
        "personnel_action_invalid",
      )
    }

    if (kind !== "retired") {
      return { kind, eventOn, effectiveOn: eventOn }
    }

    const eventDate = CalendarDateValue.create(eventOn)
    const effectiveOn = eventDate instanceof Error ? eventDate : eventDate.next()

    if (effectiveOn instanceof Error) {
      return new CompanyValidationError(
        "退職日の翌日を解決できません",
        "personnel_action_invalid",
        { cause: effectiveOn },
      )
    }

    return { kind, eventOn, effectiveOn }
  }
}
