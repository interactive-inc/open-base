import { RoleBindingResourceValue } from "@open-base/core/access/authorization/domain/values/role-binding-resource.value"

type Resource = Readonly<{ type: string; id: string }>
type Role = Readonly<{
  id: string
  key: string
  permissionKeys: readonly string[]
  acceptsBindingResource(type: string | null): boolean
}>
type Binding = Readonly<{
  roleId: string
  resource: Resource | null
  isActiveAt(at: Date): boolean
  appliesTo(resource: Resource | null): boolean
}>
type Grants<R extends Role, B extends Binding> = Readonly<{
  roles: readonly R[]
  bindings: readonly B[]
}>
type Grant = Readonly<Record<string, unknown>>
type Authorization = Readonly<{
  permissionKeys: ReadonlySet<string>
  scopedPermissionKeys: ReadonlyMap<string, ReadonlySet<string>>
  roleKeys: readonly string[]
}>

/** 一人分のロールと付与。復元する実体の型と検査は、それぞれの生成元が受け持つ。 */
export class AccountRoleGrantsService {
  /** 一つの付与が権限の数だけ並ぶ。ロールの情報は最初の行、付与の情報は最後の行を使う。 */
  restore<R extends Role, B extends Binding>(
    grants: readonly Grant[] | undefined,
    roleType: { create(input: unknown): R | Error },
    bindingType: { create(input: unknown): B | Error },
  ): Grants<R, B> | null | Error {
    try {
      if (grants === undefined) {
        return new Error("System IAM authorization rows are missing")
      }

      if (grants[0]?.account_status !== "active") {
        return null
      }

      const roleRows = new Map<string, { row: Grant; permissions: Set<string> }>()
      const bindingRows = new Map<string, Grant>()

      for (const row of grants) {
        if (row.binding_id === null || row.role_id === null) {
          continue
        }

        if (typeof row.role_id !== "string" || typeof row.binding_id !== "string") {
          return new Error("System IAM authorization row is invalid")
        }

        let entry = roleRows.get(row.role_id)

        if (entry === undefined) {
          entry = { row, permissions: new Set<string>() }
          roleRows.set(row.role_id, entry)
        }

        if (typeof row.permission_key === "string") {
          entry.permissions.add(row.permission_key)
        }

        bindingRows.set(row.binding_id, row)
      }

      const roles: R[] = []
      const rolesById = new Map<string, R>()

      for (const item of roleRows.values()) {
        const role = roleType.create({
          id: item.row.role_id,
          key: item.row.role_key,
          kind: item.row.role_kind,
          resourceType: item.row.role_resource_type,
          name: item.row.role_name,
          permissionKeys: [...item.permissions].sort(),
          createdAt: this.storedDate(item.row.role_created_at),
          updatedAt: this.storedDate(item.row.role_updated_at),
        })

        if (role instanceof Error) {
          return role
        }

        roles.push(role)
        rolesById.set(role.id, role)
      }

      const bindings: B[] = []

      for (const row of bindingRows.values()) {
        const binding = bindingType.create({
          id: row.binding_id,
          accountId: row.account_id,
          roleId: row.role_id,
          resource:
            row.resource_type === null && row.resource_id === null
              ? null
              : { type: row.resource_type, id: row.resource_id },
          createdAt: this.storedDate(row.binding_created_at),
          revokedAt: row.revoked_at === null ? null : this.storedDate(row.revoked_at),
        })

        if (binding instanceof Error) {
          return binding
        }

        bindings.push(binding)
      }

      // 形の誤りを先に返す。どれか一つでも対象の種類が合わなければ、全体を使わない。
      for (const binding of bindings) {
        if (
          !rolesById.get(binding.roleId)?.acceptsBindingResource(binding.resource?.type ?? null)
        ) {
          return new Error("System IAM role binding resource is invalid")
        }
      }

      return Object.freeze({
        roles: Object.freeze(roles),
        bindings: Object.freeze(bindings),
      })
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to resolve System authorization")
    }
  }

  /** 指定の対象で使える権限と、全対象の個別の権限を、同じ時点の付与から一度に求める。 */
  resolve(
    graph: Grants<Role, Binding> | null | Error,
    command: Readonly<{ resource: Resource | null; at: Date }>,
  ): Authorization | null | Error {
    if (!Number.isSafeInteger(command.at.getTime())) {
      return new Error("System authorization time is invalid")
    }

    if (graph === null || graph instanceof Error) {
      return graph
    }

    const rolesById = new Map<string, Role>()

    for (const role of graph.roles) {
      rolesById.set(role.id, role)
    }

    const included = new Set<string>()
    const roleKeys: string[] = []
    const permissionKeys = new Set<string>()
    const scopedPermissionKeys = new Map<string, Set<string>>()

    for (const binding of graph.bindings) {
      if (!binding.isActiveAt(command.at)) {
        continue
      }

      const role = rolesById.get(binding.roleId)

      if (role === undefined) {
        continue
      }

      if (!included.has(role.id) && binding.appliesTo(command.resource)) {
        included.add(role.id)
        roleKeys.push(role.key)

        for (const key of role.permissionKeys) {
          permissionKeys.add(key)
        }
      }

      if (binding.resource !== null) {
        const scope = RoleBindingResourceValue.scopeKeyFor(binding.resource)
        let permissions = scopedPermissionKeys.get(scope)

        if (permissions === undefined) {
          permissions = new Set<string>()
          scopedPermissionKeys.set(scope, permissions)
        }

        for (const key of role.permissionKeys) {
          permissions.add(key)
        }
      }
    }

    return Object.freeze({
      permissionKeys,
      scopedPermissionKeys,
      roleKeys: Object.freeze(roleKeys.sort()),
    })
  }

  /** 存在しない暦日を翌月へ繰り上げず、元のまま実体の検査へ渡して断る。 */
  private storedDate(value: unknown): unknown {
    if (typeof value === "number") {
      return new Date(value)
    }

    if (typeof value !== "string") {
      return value
    }

    const date = new Date(value)

    if (Number.isNaN(date.getTime())) {
      return value
    }

    return date.toISOString().slice(0, 10) === value.slice(0, 10) ? date : value
  }
}
