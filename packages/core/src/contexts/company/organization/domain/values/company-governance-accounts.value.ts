type Link = Readonly<{ type: string; readText: (key: string) => string | null }>
type Props = Readonly<{ ids: ReadonlySet<string> }>

/** 同じ会社版で従業員と結び付いたアカウントだけを有効性の照会に使う。 */
export class CompanyGovernanceAccountsValue {
  static readonly resourceTypes = Object.freeze([
    "legal-entity",
    "site",
    "workplace",
    "employee",
    "employment",
    "organization-unit",
    "organizational-office",
    "office-assignment",
    "responsibility",
    "authority-scope",
    "responsibility-assignment",
    "collective-body",
    "collective-body-membership",
    "account-employee-link",
  ] as const)

  readonly ids: ReadonlyArray<string>
  readonly #requested: ReadonlySet<string>

  private constructor(props: Props) {
    this.#requested = props.ids
    this.ids = Object.freeze([...props.ids].sort())
    Object.freeze(this)
  }

  static create(resources: ReadonlyArray<Link>): CompanyGovernanceAccountsValue | null {
    const ids = new Set<string>()

    for (const resource of resources) {
      if (resource.type !== "account-employee-link") {
        continue
      }

      const id = resource.readText("accountId")

      if (id === null) {
        return null
      }

      ids.add(id)
    }

    return new CompanyGovernanceAccountsValue({ ids })
  }

  includesAll(activeIds: ReadonlySet<string>): boolean {
    for (const id of activeIds) {
      if (!this.#requested.has(id)) {
        return false
      }
    }

    return true
  }
}
