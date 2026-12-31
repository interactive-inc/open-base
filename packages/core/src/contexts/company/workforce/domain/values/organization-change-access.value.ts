const permissions = Object.freeze({
  "legal-entity": ["org:write"],
  "company-profile": ["org:write"],
  site: ["org:write"],
  workplace: ["org:write"],
  "organization-unit": ["org:write"],
  assignment: ["org:write"],
  "reporting-relation": ["org:write"],
  job: ["org:write"],
  "organizational-office": ["org:write"],
  "office-assignment": ["org:write"],
  responsibility: ["org:write"],
  "authority-scope": ["org:write"],
  "responsibility-assignment": ["org:write"],
  "collective-body": ["org:write"],
  "collective-body-membership": ["org:write"],
  "organizational-authority": ["org:write"],
  person: ["employee:write"],
  employee: ["employee:write"],
  employment: ["employee:write"],
  grade: ["master:grade:write"],
  position: ["master:position:write"],
  "grade-assignment": ["employee:write", "employee:write:attributes"],
} as const)

type Resource = keyof typeof permissions

type Actor = Readonly<{
  hasCapability(capability: "company:write"): boolean
  hasPermission(permission: (typeof permissions)[Resource][number]): boolean
}>

type Props = Readonly<{ actor: Actor }>

/** 組織変更に含むすべての資源で、少なくとも一つの個別権限を必要とする。 */
export class OrganizationChangeAccessValue {
  private readonly actor: Actor

  constructor(props: Props) {
    this.actor = props.actor
    Object.freeze(this)
  }

  allows(resourceTypes: readonly string[]): boolean {
    if (!this.actor.hasCapability("company:write") || resourceTypes.length === 0) {
      return false
    }

    return resourceTypes.every((type) => {
      if (!Object.hasOwn(permissions, type)) {
        return false
      }

      return permissions[type as Resource].some((permission) =>
        this.actor.hasPermission(permission),
      )
    })
  }
}
