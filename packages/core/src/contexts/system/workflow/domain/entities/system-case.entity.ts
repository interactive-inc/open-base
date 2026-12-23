import { SystemCaseIdValue } from "@open-base/core/system/workflow/domain/values/system-case-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import { z } from "zod"

const referenceNameSchema = z
  .string()
  .min(1)
  .max(100)
  .regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/)

const propsSchema = z
  .object({
    id: z.custom<SystemCaseIdValue["value"]>((value) => SystemCaseIdValue.isValid(value)),
    subject: z
      .object({
        context: referenceNameSchema,
        kind: referenceNameSchema,
        id: z.string().min(1).max(512),
        version: z.string().min(1).max(255),
      })
      .strict(),
    proposalDigest: z.custom<ProposalDigestValue["value"]>((value) =>
      ProposalDigestValue.isValid(value),
    ),
    createdByAccountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
    status: z.enum(["pending", "approved", "rejected", "returned", "cancelled", "executed"]),
    createdAt: z.date(),
    updatedAt: z.date(),
  })
  .strict()

type Props = z.output<typeof propsSchema>
type CreateInput = Readonly<{
  id: string
  subject: Readonly<Props["subject"]>
  proposalDigest: ProposalDigestValue["value"]
  createdByAccountId: AccountIdValue["value"]
  status: Props["status"]
  createdAt: Date
  updatedAt: Date
}>

/** 業務payloadを持たず、変更不能な対象版と提案digestだけを追跡するSystem案件。 */
export class SystemCaseEntity {
  readonly id: SystemCaseIdValue["value"]
  readonly subject: Readonly<Props["subject"]>
  readonly proposalDigest: ProposalDigestValue["value"]
  readonly createdByAccountId: AccountIdValue["value"]
  readonly status: Props["status"]
  readonly #createdAtEpochMilliseconds: number
  readonly #updatedAtEpochMilliseconds: number

  private constructor(props: Props) {
    this.id = props.id

    this.subject = Object.freeze({
      context: props.subject.context,
      kind: props.subject.kind,
      id: props.subject.id,
      version: props.subject.version,
    })

    this.proposalDigest = props.proposalDigest
    this.createdByAccountId = props.createdByAccountId
    this.status = props.status
    this.#createdAtEpochMilliseconds = props.createdAt.getTime()
    this.#updatedAtEpochMilliseconds = props.updatedAt.getTime()
    Object.freeze(this)
  }

  static create(input: CreateInput): SystemCaseEntity | InvalidSystemWorkflowError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidSystemWorkflowError("invalid_shape", parsed.error)
    }

    if (parsed.data.updatedAt.getTime() < parsed.data.createdAt.getTime()) {
      return new InvalidSystemWorkflowError("invalid_chronology")
    }

    return new SystemCaseEntity(parsed.data)
  }

  get createdAt(): Date {
    return new Date(this.#createdAtEpochMilliseconds)
  }

  get updatedAt(): Date {
    return new Date(this.#updatedAtEpochMilliseconds)
  }
}
