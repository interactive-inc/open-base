import { IdentityBindingPeriodValue } from "@open-base/core/access/identity/domain/values/identity-binding-period.value"
import { IdentityIdValue } from "@open-base/core/access/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { IdentitySubjectValue } from "@open-base/core/access/identity/domain/values/identity-subject.value"
import { InvalidIdentityBindingError } from "@open-base/core/access/identity/domain/errors"
import { z } from "zod"

const propsSchema = z
  .object({
    id: z.custom<IdentityIdValue["value"]>((value) => IdentityIdValue.isValid(value)),
    accountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
    /** 認証方式。未知のproviderはcodeとmigrationなしに受理しない。 */
    provider: z.enum(["password", "passkey", "google", "github", "oidc"]),
    subject: z.string(),
    createdAt: z.date(),
    activatedAt: z.date().nullable(),
    revokedAt: z.date().nullable(),
  })
  .strict()

type Props = Pick<z.output<typeof propsSchema>, "id" | "accountId" | "provider"> &
  Readonly<{ subject: IdentitySubjectValue["value"]; period: IdentityBindingPeriodValue }>

type IdentityBindingState = "active" | "pending" | "revoked"

/**
 * Accountとprovider subjectのlogin binding。
 * credential secret、連絡先、人物・従業員・組織projectionは所有しない。
 */
export class IdentityBindingEntity {
  readonly id: IdentityIdValue["value"]
  readonly accountId: AccountIdValue["value"]
  readonly provider: Props["provider"]
  readonly subject: Props["subject"]
  readonly #period: IdentityBindingPeriodValue

  private constructor(props: Props) {
    this.id = props.id
    this.accountId = props.accountId
    this.provider = props.provider
    this.subject = props.subject
    this.#period = props.period
    Object.freeze(this)
  }

  static create(input: unknown): IdentityBindingEntity | InvalidIdentityBindingError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidIdentityBindingError("invalid_shape", parsed.error)
    }

    const subject = IdentitySubjectValue.create(parsed.data.subject)

    if (subject instanceof Error) {
      return new InvalidIdentityBindingError("invalid_shape", subject)
    }

    const period = new IdentityBindingPeriodValue(parsed.data)
    const issue = period.chronologyIssue()

    if (issue !== null) {
      return new InvalidIdentityBindingError(issue)
    }

    return new IdentityBindingEntity({
      id: parsed.data.id,
      accountId: parsed.data.accountId,
      provider: parsed.data.provider,
      subject: subject.value,
      period,
    })
  }

  get state(): IdentityBindingState {
    return this.#period.state
  }

  get createdAt(): Date {
    return new Date(this.#period.createdAtMs)
  }

  get activatedAt(): Date | null {
    return this.#period.activatedAtMs === null ? null : new Date(this.#period.activatedAtMs)
  }

  get revokedAt(): Date | null {
    return this.#period.revokedAtMs === null ? null : new Date(this.#period.revokedAtMs)
  }

  wasActiveAt(at: Date): boolean {
    return this.#period.contains(at)
  }
}
