/** 既存の台帳で異なる文字列と順位の制限。標準では安全な整数だけを順位に使う。 */
type Limits = Readonly<{
  unitIdLength?: number
  rejectLeadingNul?: boolean
  rank?: "integer" | "safe-integer"
}>

type Check = (value: unknown, limits?: Limits) => boolean
type Field = Readonly<{ check: Check; optional: boolean }>
type Attributes = Readonly<Record<string, unknown>>

const IDENTIFIER_PATTERN = /^\S{1,255}$/
const PLACE_CODE_PATTERN = /^[A-Z0-9][A-Z0-9._-]{0,63}$/
const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/
const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/
const TIME_ZONE_PATTERN = /^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/

const required = (check: Check): Field => ({ check, optional: false })
const optional = (check: Check): Field => ({ check, optional: true })
const matches =
  (pattern: RegExp): Check =>
  (value) =>
    typeof value === "string" && pattern.test(value)
const oneOf =
  (values: readonly string[]): Check =>
  (value) =>
    typeof value === "string" && values.includes(value)
const nullable =
  (check: Check): Check =>
  (value, limits) =>
    value === null || check(value, limits)
const trimmed =
  (max: number): Check =>
  (value, limits) => {
    if (typeof value !== "string" || (limits?.rejectLeadingNul && value.startsWith("\0"))) {
      return false
    }

    const size = value.trim().length

    return size >= 1 && size <= max
  }

const identifier = matches(IDENTIFIER_PATTERN)
const unitId: Check = (value, limits) =>
  typeof value === "string" &&
  value.length <= (limits?.unitIdLength ?? 255) &&
  IDENTIFIER_PATTERN.test(value)
const text = trimmed(2_000)
const code = trimmed(255)
const rank: Check = (value, limits) =>
  limits?.rank === "integer" ? Number.isInteger(value) : Number.isSafeInteger(value)
const isBoolean: Check = (value) => typeof value === "boolean"

/** 勤務先、所属、責任と権限の組み合わせ。省略できる項目も明示した名前だけ受け取る。 */
const definitions = {
  "legal-entity": {
    officialName: required(text),
    jurisdictionCountryCode: required(matches(COUNTRY_CODE_PATTERN)),
    registrationNumber: required(nullable(code)),
    defaultCurrencyCode: required(matches(CURRENCY_CODE_PATTERN)),
  },
  site: {
    code: required(matches(PLACE_CODE_PATTERN)),
    officialName: required(text),
    legalEntityId: required(identifier),
    kind: required(oneOf(["physical", "virtual"])),
    timeZone: required(matches(TIME_ZONE_PATTERN)),
    countryCode: required(matches(COUNTRY_CODE_PATTERN)),
  },
  workplace: {
    code: required(matches(PLACE_CODE_PATTERN)),
    officialName: required(text),
    siteId: required(identifier),
    kind: required(oneOf(["office", "store", "plant", "warehouse", "remote", "other"])),
    organizationUnitId: optional(nullable(identifier)),
  },
  "organization-unit": {
    organizationUnitId: required(unitId),
    code: required(trimmed(64)),
    officialName: required(trimmed(200)),
    kind: required(oneOf(["COMPANY", "DIVISION", "DEPARTMENT", "TEAM", "OTHER"])),
    parentOrganizationUnitId: required(nullable(identifier)),
  },
  assignment: {
    employeeId: required(identifier),
    employmentId: required(identifier),
    organizationUnitId: required(identifier),
    assignmentType: required(oneOf(["PRIMARY", "CONCURRENT"])),
    positionTitle: optional(nullable(trimmed(200))),
  },
  "reporting-relation": {
    employeeId: required(identifier),
    managerEmployeeId: required(identifier),
    organizationUnitId: required(identifier),
  },
  job: { code: required(code), officialName: required(text) },
  position: {
    code: required(code),
    officialName: required(text),
    jobId: optional(nullable(identifier)),
    rank: optional(nullable(rank)),
    description: optional(nullable(text)),
  },
  grade: {
    code: required(code),
    officialName: required(text),
    rank: optional(nullable(rank)),
    description: optional(nullable(text)),
  },
  "grade-assignment": {
    employeeId: required(identifier),
    employmentId: required(identifier),
    gradeId: required(identifier),
  },
  "organizational-office": {
    code: required(code),
    officialName: required(text),
    organizationUnitId: required(identifier),
    positionId: required(identifier),
  },
  "office-assignment": {
    employeeId: required(identifier),
    employmentId: required(identifier),
    organizationalOfficeId: required(identifier),
  },
  responsibility: { code: required(code), officialName: required(text) },
  "responsibility-assignment": {
    responsibilityId: required(identifier),
    holderType: required(oneOf(["employee", "organizational-office", "collective-body"])),
    holderId: required(identifier),
    authorityScopeId: required(nullable(identifier)),
    delegationAllowed: required(isBoolean),
  },
  "collective-body": {
    code: required(code),
    officialName: required(text),
    quorumType: required(oneOf(["count", "percentage"])),
    quorumValue: required(
      (value) => typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 100,
    ),
    decisionRule: required(oneOf(["unanimity", "majority", "qualified-majority"])),
  },
  "collective-body-membership": {
    collectiveBodyId: required(identifier),
    employeeId: required(identifier),
    role: required(oneOf(["chair", "member", "secretary"])),
    voting: required(isBoolean),
  },
  "organizational-authority": {
    employeeId: required(identifier),
    employmentId: required(identifier),
    scopeType: required(oneOf(["organization-unit", "authority-scope"])),
    scopeId: required(identifier),
    authority: required(code),
  },
  "account-employee-link": { accountId: required(identifier), employeeId: required(identifier) },
  "personnel-action": { actionType: required(code) },
  "authority-scope": {},
}

type Props = Readonly<{ type: keyof typeof definitions }>

/** 定義ごとに一度だけ項目を選び、台帳を読むときは記録を複製せずに判定する。 */
export class CompanyStructureDefinitionValue {
  readonly type
  readonly fields

  readonly #entries: ReadonlyArray<Readonly<{ name: string; rule: Field }>>

  private constructor(props: Props) {
    this.type = props.type

    this.#entries = Object.entries(definitions[props.type]).map((entry) => ({
      name: entry[0],
      rule: entry[1],
    }))

    this.fields = Object.freeze(
      this.#entries.map((entry) =>
        Object.freeze({ name: entry.name, optional: entry.rule.optional }),
      ),
    )

    Object.freeze(this)
  }

  static readonly #catalog = new Map(
    (Object.keys(definitions) as (keyof typeof definitions)[]).map((type) => [
      type,
      new CompanyStructureDefinitionValue({ type }),
    ]),
  )

  static isType(type: unknown): type is keyof typeof definitions {
    return typeof type === "string" && Object.hasOwn(definitions, type)
  }

  static forType(type: keyof typeof definitions): CompanyStructureDefinitionValue {
    return CompanyStructureDefinitionValue.#catalog.get(type)!
  }

  /** 属性の形を調べる。元の値、判断資格と役割の割り当ては変えない。 */
  accepts(attributes: unknown, limits?: Limits): boolean {
    if (typeof attributes !== "object" || attributes === null || Array.isArray(attributes)) {
      return false
    }

    const record = attributes as Attributes

    if (this.type === "authority-scope") {
      return this.acceptsScope(record, limits)
    }

    for (const key in record) {
      if (Object.hasOwn(record, key) && !Object.hasOwn(definitions[this.type], key)) {
        return false
      }
    }

    for (const entry of this.#entries) {
      const value = Object.hasOwn(record, entry.name) ? record[entry.name] : undefined

      if (!(entry.rule.optional && value === undefined) && !entry.rule.check(value, limits)) {
        return false
      }
    }

    return true
  }

  /** 階層の対象、地域、金額の条件を混在させない。上下限は片方だけでも指定できる。 */
  private acceptsScope(scope: Attributes, limits?: Limits): boolean {
    const keys = Object.keys(scope)

    switch (scope.scopeType) {
      case "organization-unit":
      case "legal-entity":
      case "site":
      case "workplace":
        return (
          keys.length === 2 &&
          keys.includes("scopeType") &&
          keys.includes("scopeId") &&
          identifier(scope.scopeId)
        )
      case "region":
        return (
          keys.length === 2 &&
          keys.includes("scopeType") &&
          keys.includes("regionCode") &&
          code(scope.regionCode, limits)
        )
      case "amount": {
        const min = scope.minimumAmount
        const max = scope.maximumAmount

        return (
          keys.length === 4 &&
          keys.includes("scopeType") &&
          keys.includes("currencyCode") &&
          keys.includes("minimumAmount") &&
          keys.includes("maximumAmount") &&
          typeof scope.currencyCode === "string" &&
          CURRENCY_CODE_PATTERN.test(scope.currencyCode) &&
          (min === null || (typeof min === "number" && Number.isFinite(min) && min >= 0)) &&
          (max === null || (typeof max === "number" && Number.isFinite(max) && max > 0)) &&
          (min === null || max === null || min <= max)
        )
      }
      default:
        return false
    }
  }
}
