import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import {
  type IamRoleId,
  iamRoleIdSchema,
} from "@open-base/core/system/authorization/lib/access/iam-role"
import { InvalidRoleBindingError } from "@open-base/core/system/authorization/domain/errors"
import {
  type RoleBindingId,
  type RoleBindingResource,
  roleBindingIdSchema,
  roleBindingResourceSchema,
} from "@open-base/core/system/authorization/lib/access/role-binding"
import { z } from "zod"

const propsSchema = z
  .object({
    id: roleBindingIdSchema,
    accountId: zAccountId,
    roleId: iamRoleIdSchema,
    resource: roleBindingResourceSchema.nullable(),
    createdAt: z.date(),
    revokedAt: z.date().nullable(),
  })
  .strict()

type Props = z.output<typeof propsSchema>

/** AccountへRoleをglobalまたはopaque resource単位で関連付けるSystem binding。 */
export class RoleBindingEntity {
  readonly id: RoleBindingId
  readonly accountId: AccountId
  readonly roleId: IamRoleId
  readonly resource: RoleBindingResource | null
  readonly #createdAtEpochMilliseconds: number
  readonly #revokedAtEpochMilliseconds: number | null

  private constructor(props: Props) {
    this.id = props.id
    this.accountId = props.accountId
    this.roleId = props.roleId

    this.resource =
      props.resource === null
        ? null
        : Object.freeze({ type: props.resource.type, id: props.resource.id })

    this.#createdAtEpochMilliseconds = props.createdAt.getTime()
    this.#revokedAtEpochMilliseconds = props.revokedAt?.getTime() ?? null
    Object.freeze(this)
  }

  static create(input: unknown): RoleBindingEntity | InvalidRoleBindingError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidRoleBindingError("invalid_shape", parsed.error)
    }

    if (
      parsed.data.revokedAt !== null &&
      parsed.data.revokedAt.getTime() < parsed.data.createdAt.getTime()
    ) {
      return new InvalidRoleBindingError("revocation_before_creation")
    }

    return new RoleBindingEntity(parsed.data)
  }

  get createdAt(): Date {
    return new Date(this.#createdAtEpochMilliseconds)
  }

  get revokedAt(): Date | null {
    return this.#revokedAtEpochMilliseconds === null
      ? null
      : new Date(this.#revokedAtEpochMilliseconds)
  }

  isActiveAt(at: Date): boolean {
    const atEpochMilliseconds = at.getTime()

    return (
      Number.isFinite(atEpochMilliseconds) &&
      atEpochMilliseconds >= this.#createdAtEpochMilliseconds &&
      (this.#revokedAtEpochMilliseconds === null ||
        atEpochMilliseconds < this.#revokedAtEpochMilliseconds)
    )
  }

  appliesTo(resource: RoleBindingResource | null): boolean {
    if (this.resource === null) {
      return true
    }

    if (resource === null) {
      return false
    }

    return this.resource.type === resource.type && this.resource.id === resource.id
  }

  revoke(at: Date): RoleBindingEntity | InvalidRoleBindingError {
    if (this.#revokedAtEpochMilliseconds !== null) {
      if (!Number.isFinite(at.getTime())) {
        return new InvalidRoleBindingError("invalid_shape")
      }

      if (at.getTime() < this.#revokedAtEpochMilliseconds) {
        return new InvalidRoleBindingError("transition_before_last_update")
      }

      return this
    }

    return RoleBindingEntity.create({ ...this.toProps(), revokedAt: at })
  }

  private toProps(): Props {
    return {
      id: this.id,
      accountId: this.accountId,
      roleId: this.roleId,
      resource: this.resource === null ? null : { ...this.resource },
      createdAt: this.createdAt,
      revokedAt: this.revokedAt,
    }
  }
}
