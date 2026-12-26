import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { IamRoleIdValue } from "@open-base/core/system/authorization/domain/values/iam-role-id.value"
import { InvalidRoleBindingError } from "@open-base/core/system/authorization/domain/errors"
import { RoleBindingResourceValue } from "@open-base/core/system/authorization/domain/values/role-binding-resource.value"
import { z } from "zod"

const propsSchema = z
  .object({
    id: z.uuid().lowercase(),
    accountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
    roleId: z.custom<IamRoleIdValue["value"]>((value) => IamRoleIdValue.isValid(value)),
    resource: z.record(z.string(), z.unknown()).nullable(),
    createdAt: z.date(),
    revokedAt: z.date().nullable(),
  })
  .strict()

type Props = Omit<z.output<typeof propsSchema>, "resource"> &
  Readonly<{ resource: RoleBindingResourceValue | null }>

/** AccountへRoleをglobalまたはopaque resource単位で関連付けるSystem binding。 */
export class RoleBindingEntity {
  readonly id: Props["id"]
  readonly accountId: AccountIdValue["value"]
  readonly roleId: IamRoleIdValue["value"]
  readonly resource: RoleBindingResourceValue | null
  readonly #createdAtEpochMilliseconds: number
  readonly #revokedAtEpochMilliseconds: number | null

  private constructor(props: Props) {
    this.id = props.id
    this.accountId = props.accountId
    this.roleId = props.roleId
    this.resource = props.resource
    this.#createdAtEpochMilliseconds = props.createdAt.getTime()
    this.#revokedAtEpochMilliseconds = props.revokedAt?.getTime() ?? null
    Object.freeze(this)
  }

  static create(input: unknown): RoleBindingEntity | InvalidRoleBindingError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidRoleBindingError("invalid_shape", parsed.error)
    }

    const resource =
      parsed.data.resource === null ? null : RoleBindingResourceValue.create(parsed.data.resource)

    if (resource instanceof Error) {
      return new InvalidRoleBindingError("invalid_shape", resource)
    }

    if (
      parsed.data.revokedAt !== null &&
      parsed.data.revokedAt.getTime() < parsed.data.createdAt.getTime()
    ) {
      return new InvalidRoleBindingError("revocation_before_creation")
    }

    return new RoleBindingEntity({ ...parsed.data, resource })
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

  appliesTo(resource: Readonly<{ type: string; id: string }> | null): boolean {
    if (this.resource === null) {
      return true
    }

    if (resource === null) {
      return false
    }

    return this.resource.equals(resource)
  }
}
