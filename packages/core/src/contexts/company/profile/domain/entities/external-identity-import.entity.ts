import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { z } from "zod"

const schema = z
  .object({
    commandId: z.string().regex(/^\S{1,200}$/),
    expectedRevision: z
      .number()
      .int()
      .nonnegative()
      .max(Number.MAX_SAFE_INTEGER - 1),
    reason: z.string().trim().min(1).max(2_000),
    identities: z
      .array(
        z
          .object({
            subject: z
              .string()
              .refine(
                (value): boolean =>
                  IdentitySubjectValue.create(value) instanceof IdentitySubjectValue,
              ),
            sourceRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
            email: z.email().max(254),
            name: z.string().trim().min(1).max(200),
            accountId: z
              .custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value))
              .nullable(),
            initialRoleId: z
              .custom<IamRoleIdValue["value"]>((value) => IamRoleIdValue.isValid(value))
              .nullable(),
            newEmployee: z
              .object({
                hireDate: z.string().refine((value): boolean => CalendarDateValue.isValid(value)),
                employmentType: z.enum(EmploymentTypeValue.types),
              })
              .strict()
              .readonly()
              .nullable(),
          })
          .strict()
          .readonly(),
      )
      .min(1)
      .max(25)
      .readonly(),
  })
  .strict()
  .readonly()

type Props = z.output<typeof schema>

/** 外部の版を持つidentity同期。新しい雇用の開始日・区分は入力された事実だけを使う。 */
export class ExternalIdentityImportEntity {
  readonly commandId: Props["commandId"]
  readonly expectedRevision: Props["expectedRevision"]
  readonly reason: Props["reason"]
  readonly identities: Props["identities"]

  private constructor(props: Props) {
    this.commandId = props.commandId
    this.expectedRevision = props.expectedRevision
    this.reason = props.reason
    this.identities = props.identities
    Object.freeze(this)
  }

  static create(input: unknown): ExternalIdentityImportEntity | Error {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      return new Error("invalid external identity import", { cause: parsed.error })
    }

    if (!hasUniqueKeys(parsed.data.identities, (identity) => identity.subject)) {
      return new Error("duplicate external identity subject")
    }

    const accountIds = parsed.data.identities.flatMap((identity) =>
      identity.accountId === null ? [] : [identity.accountId],
    )

    if (new Set(accountIds).size !== accountIds.length) {
      return new Error("duplicate target Account")
    }

    return new ExternalIdentityImportEntity(parsed.data)
  }

  /** DBで未登録と判定された新規Account候補だけを検証し、既存identityの更新を含めない。 */
  validateNewAccountEmails(emails: ReadonlyArray<string>): Error | null {
    // SQLiteのlower()と同じくASCIIの大小文字だけを揃える。
    const normalized = emails.map((email) =>
      email.replace(/[A-Z]/g, (character) => character.toLowerCase()),
    )

    return new Set(normalized).size === normalized.length
      ? null
      : new Error("duplicate new Account email")
  }

  async fingerprint(actorAccountId: string): Promise<string | Error> {
    const canonical = CanonicalSystemJsonValue.create({
      provider: "oidc",
      actorAccountId,
      commandId: this.commandId,
      expectedRevision: this.expectedRevision,
      reason: this.reason,
      identities: this.identities,
    })

    if (canonical instanceof Error) {
      return canonical
    }

    const digest = await ProposalDigestValue.create(canonical)

    return digest.value
  }
}
