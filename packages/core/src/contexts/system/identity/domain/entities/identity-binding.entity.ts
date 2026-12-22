import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  type IdentityProvider,
  identityProviderSchema,
} from "@open-base/core/system/identity/lib/authentication/identity-provider"
import {
  type IdentityId,
  zIdentityId,
} from "@open-base/core/system/identity/lib/authentication/identity-id"
import {
  type IdentitySubject,
  identitySubjectSchema,
} from "@open-base/core/system/identity/lib/authentication/identity-subject"
import { InvalidIdentityBindingError } from "@open-base/core/system/identity/domain/errors"
import { z } from "zod"

const propsSchema = z
  .object({
    id: zIdentityId,
    accountId: zAccountId,
    provider: identityProviderSchema,
    subject: identitySubjectSchema,
    createdAt: z.date(),
    activatedAt: z.date().nullable(),
    revokedAt: z.date().nullable(),
  })
  .strict()

type Props = z.output<typeof propsSchema>

type IdentityBindingState = "active" | "pending" | "revoked"

/**
 * Accountとprovider subjectのlogin binding。
 * credential secret、連絡先、人物・従業員・組織projectionは所有しない。
 */
export class IdentityBindingEntity {
  readonly id: IdentityId
  readonly accountId: AccountId
  readonly provider: IdentityProvider
  readonly subject: IdentitySubject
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

    return new IdentityBindingEntity(parsed.data)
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

  activate(at: Date): IdentityBindingEntity | InvalidIdentityBindingError {
    if (this.state === "revoked") {
      return new InvalidIdentityBindingError("revoked_identity_activation")
    }

    if (this.state === "active") {
      return this
    }

    return IdentityBindingEntity.create({ ...this.toProps(), activatedAt: at })
  }

  revoke(at: Date): IdentityBindingEntity | InvalidIdentityBindingError {
    if (this.state === "revoked") {
      return this
    }

    return IdentityBindingEntity.create({ ...this.toProps(), revokedAt: at })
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

  private toProps(): Props {
    return {
      id: this.id,
      accountId: this.accountId,
      provider: this.provider,
      subject: this.subject,
      createdAt: this.createdAt,
      activatedAt: this.activatedAt,
      revokedAt: this.revokedAt,
    }
  }
}
