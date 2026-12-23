import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IdentitySubjectValue } from "@open-base/core/system/identity/domain/values/identity-subject.value"
import { InvalidIdentityBindingError } from "@open-base/core/system/identity/domain/errors"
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

type Props = Omit<z.output<typeof propsSchema>, "subject"> &
  Readonly<{ subject: IdentitySubjectValue["value"] }>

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
  readonly #createdAtEpochMilliseconds: number
  readonly #activatedAtEpochMilliseconds: number | null
  readonly #revokedAtEpochMilliseconds: number | null

  private constructor(props: Props) {
    this.id = props.id
    this.accountId = props.accountId
    this.provider = props.provider
    this.subject = props.subject
    this.#createdAtEpochMilliseconds = props.createdAt.getTime()
    this.#activatedAtEpochMilliseconds = props.activatedAt?.getTime() ?? null
    this.#revokedAtEpochMilliseconds = props.revokedAt?.getTime() ?? null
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

    const createdAt = parsed.data.createdAt
    const activatedAt = parsed.data.activatedAt
    const revokedAt = parsed.data.revokedAt

    if (activatedAt !== null && activatedAt.getTime() < createdAt.getTime()) {
      return new InvalidIdentityBindingError("activation_before_creation")
    }

    if (revokedAt !== null && revokedAt.getTime() < createdAt.getTime()) {
      return new InvalidIdentityBindingError("revocation_before_creation")
    }

    if (activatedAt !== null && revokedAt !== null && revokedAt.getTime() < activatedAt.getTime()) {
      return new InvalidIdentityBindingError("revocation_before_activation")
    }

    return new IdentityBindingEntity({ ...parsed.data, subject: subject.value })
  }

  get state(): IdentityBindingState {
    if (this.#revokedAtEpochMilliseconds !== null) {
      return "revoked"
    }

    return this.#activatedAtEpochMilliseconds === null ? "pending" : "active"
  }

  get createdAt(): Date {
    return new Date(this.#createdAtEpochMilliseconds)
  }

  get activatedAt(): Date | null {
    return this.#activatedAtEpochMilliseconds === null
      ? null
      : new Date(this.#activatedAtEpochMilliseconds)
  }

  get revokedAt(): Date | null {
    return this.#revokedAtEpochMilliseconds === null
      ? null
      : new Date(this.#revokedAtEpochMilliseconds)
  }

  wasActiveAt(at: Date): boolean {
    const atEpochMilliseconds = at.getTime()

    return (
      Number.isFinite(atEpochMilliseconds) &&
      this.#activatedAtEpochMilliseconds !== null &&
      atEpochMilliseconds >= this.#activatedAtEpochMilliseconds &&
      (this.#revokedAtEpochMilliseconds === null ||
        atEpochMilliseconds < this.#revokedAtEpochMilliseconds)
    )
  }
}
