import type { CompanyLedgerVersionValue } from "@open-base/core/company/revision/domain/values/company-ledger-version.value"

type ResourceType = CompanyLedgerVersionValue["type"]

/** 記録が必要とするもの。`employed` はどれかの雇用が続いていること、`assigned` はその部署に所属していること。 */
type Kind = ResourceType | "employed" | "assigned"

/**
 * 必要とするものが、記録の期間のどこまで続けばよいか。
 *
 * - whole: 全ての日
 * - sinceRecorded: 相手の記録が始まった後の全ての日。記録より前からの事実を後から書けるようにする
 * - once: 一日でも続いていればよい
 * - kept: 前から続いていた記録だけ、続いたままにする。最初から無い記録は断らない
 */
type Extent = "whole" | "sinceRecorded" | "once" | "kept"

/** 求めが満たされないときに返す理由。 */
type Refusal = "reference_not_covered" | "employer_not_covered"

type Reference = Readonly<{
  attribute: string
  /** 種別を別の属性が決めるときは、取りうる全てを並べる。 */
  kinds: ReadonlyArray<Kind>
  kindAttribute?: string
  extent?: Extent
  refusal?: Refusal
}>

type Requirement = Readonly<{
  kind: Kind
  key: string
  extent: Extent
  refusal: Refusal
  lookup: Lookup
}>

/** 台帳の探し方。`attribute` が null なら記録の識別子で、`values` が null なら種別の全てを探す。 */
type Lookup = Readonly<{
  type: ResourceType
  attribute: string | null
  values: ReadonlyArray<string> | null
}>

type Props = Readonly<{
  version: CompanyLedgerVersionValue
  /** 決裁範囲が指す部署。責任の割当が部署への所属を必要とするかを、範囲から決める。 */
  scopeUnits: ReadonlyMap<string, string>
}>

const references: Readonly<Partial<Record<ResourceType, ReadonlyArray<Reference>>>> = {
  site: [{ attribute: "legalEntityId", kinds: ["legal-entity"] }],
  workplace: [
    { attribute: "siteId", kinds: ["site"] },
    { attribute: "organizationUnitId", kinds: ["organization-unit"] },
  ],
  employee: [{ attribute: "personId", kinds: ["person"] }],
  "person-external-account": [
    { attribute: "personId", kinds: ["person"], extent: "sinceRecorded" },
  ],
  officer: [
    { attribute: "personId", kinds: ["person"], extent: "sinceRecorded" },
    { attribute: "employeeId", kinds: ["employee"], extent: "sinceRecorded" },
  ],
  employment: [
    { attribute: "employeeId", kinds: ["employee"] },
    {
      attribute: "employerLegalEntityId",
      kinds: ["legal-entity"],
      refusal: "employer_not_covered",
    },
  ],
  "organization-unit": [{ attribute: "parentOrganizationUnitId", kinds: ["organization-unit"] }],
  assignment: [
    { attribute: "employmentId", kinds: ["employment"] },
    { attribute: "organizationUnitId", kinds: ["organization-unit"] },
  ],
  "reporting-relation": [
    { attribute: "employeeId", kinds: ["employed"] },
    { attribute: "managerEmployeeId", kinds: ["employed"] },
    { attribute: "organizationUnitId", kinds: ["organization-unit"] },
    { attribute: "employeeId", kinds: ["assigned"], extent: "kept" },
  ],
  position: [{ attribute: "jobId", kinds: ["job"] }],
  "grade-assignment": [
    { attribute: "employmentId", kinds: ["employment"] },
    { attribute: "gradeId", kinds: ["grade"] },
  ],
  "organizational-office": [
    { attribute: "positionId", kinds: ["position"] },
    { attribute: "organizationUnitId", kinds: ["organization-unit"] },
  ],
  "office-assignment": [
    { attribute: "employmentId", kinds: ["employment"] },
    { attribute: "organizationalOfficeId", kinds: ["organizational-office"] },
  ],
  "authority-scope": [
    {
      attribute: "scopeId",
      kinds: ["organization-unit", "legal-entity", "site", "workplace"],
      kindAttribute: "scopeType",
    },
  ],
  "responsibility-assignment": [
    { attribute: "responsibilityId", kinds: ["responsibility"] },
    { attribute: "authorityScopeId", kinds: ["authority-scope"] },
    {
      attribute: "holderId",
      kinds: ["employed", "organizational-office", "collective-body"],
      kindAttribute: "holderType",
    },
    { attribute: "holderId", kinds: ["assigned"], extent: "kept" },
  ],
  "collective-body-membership": [
    { attribute: "collectiveBodyId", kinds: ["collective-body"] },
    { attribute: "employeeId", kinds: ["employed"] },
  ],
  "organizational-authority": [
    { attribute: "employmentId", kinds: ["employment"] },
    { attribute: "employeeId", kinds: ["assigned"] },
    {
      attribute: "scopeId",
      kinds: ["organization-unit", "authority-scope"],
      kindAttribute: "scopeType",
    },
  ],
  "account-employee-link": [{ attribute: "employeeId", kinds: ["employee"] }],
}

/** 記録の持ち主を決める属性。同じ記録の版の間で変えられない。 */
const owners: Readonly<Partial<Record<ResourceType, ReadonlyArray<string>>>> = {
  employee: ["personId"],
  employment: ["employeeId"],
  assignment: ["employeeId"],
  "reporting-relation": ["employeeId"],
  "organization-unit": ["organizationUnitId"],
  "grade-assignment": ["employeeId", "employmentId"],
  "account-employee-link": ["accountId", "employeeId"],
  officer: ["kind", "holderType", "personId"],
}

/** 取り消していない記録が指す間は取り消せない種別と、それを指す求め。ほかの種別は、期間が足りていればよい。 */
const holders: Readonly<Partial<Record<Kind, ResourceType>>> = {
  person: "person",
  employee: "employee",
  employed: "employee",
  employment: "employment",
}

/**
 * 一つの版が、ほかの記録に何を求め、何を与え、何を占めるか。
 *
 * 会社の台帳の整合は、この求めが与えられた期間に覆われること、占めるものが重ならないこと、上下の関係が輪に
 * ならないことだけで表す。種別を足すときは、ここに一度だけ書く。
 */
export class CompanyResourceClaimsValue {
  private readonly version
  private readonly scopeUnits

  constructor(props: Props) {
    this.version = props.version
    this.scopeUnits = props.scopeUnits
    Object.freeze(this)
  }

  /** この種類のものを必要とする記録の探し方。 */
  static dependentsOf(kind: Kind, id: string): ReadonlyArray<Lookup> {
    return Object.entries(references).flatMap((entry) =>
      entry[1]
        .filter((reference) => reference.kinds.includes(kind))
        .map((reference) => ({
          type: entry[0] as ResourceType,
          attribute: reference.attribute,
          values: [id],
        })),
    )
  }

  /** この記録を取り消すと、置き去りになる記録の探し方。 */
  static holdersOf(type: ResourceType, id: string): ReadonlyArray<Lookup> {
    return Object.entries(holders).flatMap((entry) =>
      entry[1] === type ? CompanyResourceClaimsValue.dependentsOf(entry[0] as Kind, id) : [],
    )
  }

  /** 必要とするものの一覧。 */
  get requirements(): ReadonlyArray<Requirement> {
    return (references[this.version.type] ?? []).flatMap((reference) => {
      const id = this.version.readText(reference.attribute)
      const kind = this.kindOf(reference)
      const key = id === null || kind === null ? null : this.keyOf(kind, id)

      return id === null || kind === null || key === null
        ? []
        : [
            {
              kind,
              key,
              extent: this.extentOf(reference),
              refusal: reference.refusal ?? "reference_not_covered",
              lookup: this.lookupOf(kind, id),
            },
          ]
    })
  }

  /** この記録を取り消すまで、取り消せない記録。期間が終わっていても数える。 */
  get held(): ReadonlyArray<Readonly<{ type: ResourceType; id: string }>> {
    return (references[this.version.type] ?? []).flatMap((reference) => {
      const id = this.version.readText(reference.attribute)
      const kind = this.kindOf(reference)
      const type = kind === null ? undefined : holders[kind]

      return id === null || type === undefined ? [] : [{ type, id }]
    })
  }

  /** 与えるものの一覧。終わった雇用は何も与えない。 */
  get provided(): ReadonlyArray<Readonly<{ kind: Kind; id: string; key: string }>> {
    const employeeId = this.version.readText("employeeId")
    const unitId = this.version.readText("organizationUnitId")

    if (this.version.type === "employment") {
      return this.version.readText("status") === "TERMINATED" || employeeId === null
        ? []
        : [
            this.provide("employment", this.version.id, employeeId),
            this.provide("employed", employeeId),
          ]
    }

    if (this.version.type === "assignment") {
      return employeeId === null
        ? []
        : [
            this.provide("assigned", employeeId, this.version.readText("employmentId"), unitId),
            this.provide("assigned", employeeId, this.version.readText("employmentId"), null),
            this.provide("assigned", employeeId, null, unitId),
          ]
    }

    if (this.version.type === "organization-unit") {
      return unitId === null ? [] : [this.provide("organization-unit", unitId)]
    }

    if (this.version.type === "employee") {
      return [
        this.provide("employee", this.version.id),
        this.provide("employee", this.version.id, this.version.readText("personId")),
      ]
    }

    return [this.provide(this.version.type, this.version.id)]
  }

  /** ほかの記録と同じ日に占められないもの。席、主務、等級、社員番号、部署のコードなど。 */
  get seats(): ReadonlyArray<string> {
    const seat = (name: string, ...attributes: ReadonlyArray<string>) =>
      JSON.stringify([
        this.version.type,
        name,
        ...attributes.map((attribute) => this.version.readText(attribute)),
      ])

    switch (this.version.type) {
      case "employee":
        return this.version.readText("employeeCode") === null ? [] : [seat("code", "employeeCode")]
      case "employment":
        return this.version.readText("status") === "TERMINATED"
          ? []
          : [seat("employee", "employeeId")]
      case "assignment":
        return [
          seat("unit", "employeeId", "organizationUnitId", "assignmentType"),
          ...(this.version.readText("assignmentType") === "PRIMARY"
            ? [seat("primary", "employeeId")]
            : []),
        ]
      case "grade-assignment":
        return [seat("employment", "employmentId")]
      case "office-assignment":
        return [seat("office", "organizationalOfficeId")]
      case "collective-body-membership":
        return [seat("member", "collectiveBodyId", "employeeId")]
      case "responsibility-assignment":
        return [seat("holder", "responsibilityId", "holderType", "holderId", "authorityScopeId")]
      case "organization-unit":
        return [
          seat("unit", "organizationUnitId"),
          seat("code", "code"),
          ...(this.version.readText("kind") === "COMPANY" ? [seat("root")] : []),
        ]
      default:
        return []
    }
  }

  /** 期間に関わらず一つの記録だけが持てるもの。アカウントと従業員は一対一で結び付ける。 */
  get exclusives(): ReadonlyArray<string> {
    return this.version.type === "account-employee-link"
      ? ["accountId", "employeeId"].map((attribute) =>
          JSON.stringify([attribute, this.version.readText(attribute)]),
        )
      : []
  }

  /** 占めるものを争う記録の探し方。部署の木は、部署を変えるときだけ全体を読む。 */
  get rivals(): ReadonlyArray<Lookup> {
    const by = (attribute: string): Lookup => {
      const value = this.version.readText(attribute)

      return { type: this.version.type, attribute, values: value === null ? [] : [value] }
    }

    switch (this.version.type) {
      case "employee":
        return [by("employeeCode")]
      case "employment":
      case "assignment":
        return [by("employeeId")]
      case "grade-assignment":
        return [by("employmentId")]
      case "office-assignment":
        return [by("organizationalOfficeId")]
      case "collective-body-membership":
        return [by("employeeId")]
      case "responsibility-assignment":
        return [by("holderId")]
      case "organization-unit":
        return [{ type: this.version.type, attribute: null, values: null }]
      case "account-employee-link":
        return [by("accountId"), by("employeeId")]
      default:
        return []
    }
  }

  /** 上下の関係。上長と親の部署だけが持つ。 */
  get edge(): Readonly<{ child: string; parent: string }> | null {
    if (this.version.type !== "reporting-relation" && this.version.type !== "organization-unit") {
      return null
    }

    const isReporting = this.version.type === "reporting-relation"
    const child = this.version.readText(isReporting ? "employeeId" : "organizationUnitId")

    const parent = this.version.readText(
      isReporting ? "managerEmployeeId" : "parentOrganizationUnitId",
    )

    return child === null || parent === null
      ? null
      : {
          child: JSON.stringify([this.version.type, child]),
          parent: JSON.stringify([this.version.type, parent]),
        }
  }

  /** 会社の根だけが親を持たない。 */
  get hasValidParent(): boolean {
    return (
      this.version.type !== "organization-unit" ||
      (this.version.readText("kind") === "COMPANY") === (this.edge === null)
    )
  }

  /** 前の版と持ち主が同じか。 */
  hasSameOwnerAs(previous: CompanyLedgerVersionValue): boolean {
    return (owners[this.version.type] ?? []).every(
      (attribute) => this.version.readText(attribute) === previous.readText(attribute),
    )
  }

  private kindOf(reference: Reference): Kind | null {
    if (reference.kindAttribute === undefined) {
      return reference.kinds[0] ?? null
    }

    const named = this.version.readText(reference.kindAttribute)

    return (
      reference.kinds.find((kind) => kind === (named === "employee" ? "employed" : named)) ?? null
    )
  }

  private extentOf(reference: Reference): Extent {
    // 終わった雇用の雇用主と従業員は、後から閉じられてよい。
    return this.version.type === "employment" && this.version.readText("status") === "TERMINATED"
      ? "once"
      : (reference.extent ?? "whole")
  }

  private keyOf(kind: Kind, id: string): string | null {
    if (kind === "employment") {
      return this.provide(kind, id, this.version.readText("employeeId")).key
    }

    if (kind === "employee" && this.version.type === "officer") {
      return this.provide(kind, id, this.version.readText("personId")).key
    }

    if (kind !== "assigned") {
      return this.provide(kind, id).key
    }

    if (this.version.type === "organizational-authority") {
      const unitId =
        this.version.readText("scopeType") === "organization-unit"
          ? this.version.readText("scopeId")
          : null

      return this.provide(kind, id, this.version.readText("employmentId"), unitId).key
    }

    const unitId =
      this.version.type === "responsibility-assignment"
        ? this.version.readText("holderType") === "employee"
          ? this.scopeUnits.get(this.version.readText("authorityScopeId") ?? "")
          : undefined
        : this.version.readText("organizationUnitId")

    return unitId === undefined || unitId === null ? null : this.provide(kind, id, null, unitId).key
  }

  private lookupOf(kind: Kind, id: string): Lookup {
    if (kind === "employed") {
      return { type: "employment", attribute: "employeeId", values: [id] }
    }

    if (kind === "assigned") {
      return { type: "assignment", attribute: "employeeId", values: [id] }
    }

    return {
      type: kind,
      attribute: kind === "organization-unit" ? "organizationUnitId" : null,
      values: [id],
    }
  }

  private provide(kind: Kind, id: string, ...qualifiers: ReadonlyArray<string | null>) {
    return { kind, id, key: JSON.stringify([kind, id, ...qualifiers]) }
  }
}
