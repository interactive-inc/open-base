import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CompanyResourceAttributesValue } from "@open-base/core/company/revision/domain/values/company-resource-attributes.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type Props = Omit<CompanyResourceDraft, "attributes"> &
  Readonly<{ attributes: CompanyResourceAttributesValue }>

/** 会社の資源の、番号の付いた一つの版。種別と有効期間と、種別ごとに決めた属性を持つ。 */
export class ResourceRevisionValue {
  /** 台帳に記録できる資源の種別。 */
  static readonly types = [
    "legal-entity",
    "company-profile",
    "site",
    "workplace",
    "person",
    "employee",
    "employment",
    "organization-unit",
    "assignment",
    "reporting-relation",
    "job",
    "position",
    "grade",
    "grade-assignment",
    "organizational-office",
    "office-assignment",
    "responsibility",
    "authority-scope",
    "responsibility-assignment",
    "collective-body",
    "collective-body-membership",
    "organizational-authority",
    "account-employee-link",
    "personnel-action",
    "officer",
  ] as const

  static isIdentifier(value: string): boolean {
    return (
      typeof value === "string" &&
      value.length >= 1 &&
      value.length <= 255 &&
      value.trim() === value &&
      !/\s/.test(value)
    )
  }

  readonly organizationId
  readonly type: (typeof ResourceRevisionValue.types)[number]
  readonly id
  readonly revision
  readonly state
  readonly effectiveFrom
  readonly effectiveTo
  readonly attributes: CompanyResourceDraft["attributes"]

  private constructor(props: Props) {
    this.organizationId = props.organizationId
    this.type = props.type
    this.id = props.id
    this.revision = props.revision
    this.state = props.state
    this.effectiveFrom = props.effectiveFrom
    this.effectiveTo = props.effectiveTo
    this.attributes = props.attributes.fields
    Object.freeze(this)
  }

  static create(
    props: CompanyResourceDraft,
  ): ResourceRevisionValue | CompanyResourceValidationError {
    if (
      !ResourceRevisionValue.isType(props.type) ||
      (props.state !== "active" && props.state !== "void")
    ) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    if (
      !ResourceRevisionValue.isIdentifier(props.organizationId) ||
      !ResourceRevisionValue.isIdentifier(props.id)
    ) {
      return new CompanyResourceValidationError("invalid_identifier")
    }

    if (
      (props.type === "employee" || props.type === "employment") &&
      !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/.test(props.id)
    ) {
      return new CompanyResourceValidationError("invalid_identifier")
    }

    if (!Number.isSafeInteger(props.revision) || props.revision < 1) {
      return new CompanyResourceValidationError("invalid_revision")
    }

    if (
      !CalendarDateValue.isValid(props.effectiveFrom) ||
      (props.effectiveTo !== null &&
        (!CalendarDateValue.isValid(props.effectiveTo) || props.effectiveTo <= props.effectiveFrom))
    ) {
      return new CompanyResourceValidationError("invalid_period")
    }

    const attributes = CompanyResourceAttributesValue.create({
      type: props.type,
      fields: props.attributes,
    })

    if (attributes instanceof CompanyResourceValidationError) {
      return attributes
    }

    return new ResourceRevisionValue({ ...props, attributes })
  }

  static isType(value: string): value is ResourceRevisionValue["type"] {
    return ResourceRevisionValue.types.some((type) => type === value)
  }

  toProps() {
    return Object.freeze({
      organizationId: this.organizationId,
      type: this.type,
      id: this.id,
      revision: this.revision,
      state: this.state,
      effectiveFrom: this.effectiveFrom,
      effectiveTo: this.effectiveTo,
      attributes: this.attributes,
    })
  }

  contains(date: ResourceRevisionValue["effectiveFrom"]): boolean {
    return this.effectiveFrom <= date && (this.effectiveTo === null || date < this.effectiveTo)
  }

  containsPeriod(other: ResourceRevisionValue): boolean {
    return (
      this.effectiveFrom <= other.effectiveFrom &&
      (this.effectiveTo === null ||
        (other.effectiveTo !== null && other.effectiveTo <= this.effectiveTo))
    )
  }

  overlaps(other: ResourceRevisionValue): boolean {
    return (
      (this.effectiveTo === null || other.effectiveFrom < this.effectiveTo) &&
      (other.effectiveTo === null || this.effectiveFrom < other.effectiveTo)
    )
  }

  readText(key: string): string | null {
    const value = this.attributes[key]

    return typeof value === "string" && value.length > 0 && value.trim() === value ? value : null
  }

  readNullableText(key: string): string | null | undefined {
    const value = this.attributes[key]

    if (value === null || value === undefined) {
      return value
    }

    return typeof value === "string" && value.length > 0 && value.trim() === value
      ? value
      : undefined
  }
}
