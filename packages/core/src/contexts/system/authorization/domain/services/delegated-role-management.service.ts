import { z } from "zod"

const identifier = z.string().regex(/^\S+$/u)
const permissionKeys = z.array(identifier).min(1).readonly()
const propsSchema = z.object({
  delegation: z.object({
    id: identifier,
    managerAccountId: identifier,
    groupId: identifier,
    roleId: identifier,
    permissionKeys,
    startsAt: z.date(),
    endsAt: z.date(),
    revokedAt: z.date().nullable(),
  }),
  actor: z.object({
    accountId: identifier,
    active: z.boolean(),
    managedGroupIds: z.array(identifier).readonly(),
  }),
  target: z.object({
    accountId: identifier,
    active: z.boolean(),
    groupIds: z.array(identifier).readonly(),
  }),
  role: z.object({
    id: identifier,
    permissionKeys,
    sensitive: z.boolean(),
    privileged: z.boolean(),
  }),
  change: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("grant") }),
    z.strictObject({
      kind: z.literal("revoke"),
      binding: z.object({
        delegationId: identifier,
        accountId: identifier,
        groupId: identifier,
        roleId: identifier,
      }),
    }),
  ]),
  at: z.date(),
})

type Props = z.output<typeof propsSchema>

/** 管理者・グループ・ロールの組を委任ごとに照合する。本人確認と現在の資格は呼出元が確かめる。 */
export class DelegatedRoleManagementService {
  allows(props: Props): boolean {
    const parsed = propsSchema.safeParse(props)

    return (
      parsed.success &&
      this.isCurrent(parsed.data.delegation, parsed.data.at) &&
      this.coversAccounts(parsed.data) &&
      this.coversRole(parsed.data.delegation, parsed.data.role) &&
      this.coversChange(parsed.data)
    )
  }

  private isCurrent(delegation: Props["delegation"], at: Date): boolean {
    return (
      delegation.startsAt <= at &&
      at < delegation.endsAt &&
      (delegation.revokedAt === null || at < delegation.revokedAt)
    )
  }

  private coversAccounts(props: Props): boolean {
    return (
      props.actor.active &&
      props.target.active &&
      props.actor.accountId === props.delegation.managerAccountId &&
      props.actor.accountId !== props.target.accountId &&
      props.actor.managedGroupIds.includes(props.delegation.groupId) &&
      props.target.groupIds.includes(props.delegation.groupId)
    )
  }

  /** 許可したロールの中身が変われば、減ったときも新しい委任を要する。 */
  private coversRole(delegation: Props["delegation"], role: Props["role"]): boolean {
    if (role.id !== delegation.roleId || role.sensitive || role.privileged) {
      return false
    }

    const approved = new Set(delegation.permissionKeys)
    const actual = new Set(role.permissionKeys)

    return (
      approved.size === delegation.permissionKeys.length &&
      actual.size === role.permissionKeys.length &&
      actual.size === approved.size &&
      role.permissionKeys.every(
        (key) =>
          approved.has(key) &&
          !key.startsWith("iam:") &&
          key !== "system:admin" &&
          key !== "account:manage" &&
          key !== "personal_data:erase",
      )
    )
  }

  private coversChange(props: Props): boolean {
    return (
      props.change.kind === "grant" ||
      (props.change.binding.delegationId === props.delegation.id &&
        props.change.binding.groupId === props.delegation.groupId &&
        props.change.binding.accountId === props.target.accountId &&
        props.change.binding.roleId === props.role.id)
    )
  }
}
