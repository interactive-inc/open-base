import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import {
  type CompanyResourceType,
  companyResourceTypes,
} from "@open-base/core/company/revision/lib/company-resource-type"
import { isCanonicalCompanyResourceAttributes } from "@open-base/core/company/revision/lib/company-resource-attributes"

type CompanyResourceState = "active" | "void"
type CompanyJson = null | boolean | number | string | ReadonlyArray<CompanyJson> | CompanyJsonObject
export type CompanyJsonObject = { readonly [key: string]: CompanyJson }

export type ResourceRevisionInput = Readonly<{
  organizationId: string
  type: CompanyResourceType
  id: string
  revision: number
  state: CompanyResourceState
  effectiveFrom: CalendarDate
  effectiveTo: CalendarDate | null
  attributes: CompanyJsonObject
}>
type Props = ResourceRevisionInput

export class ResourceRevisionValue {
  static isIdentifier(value: string): boolean {
    return (
      typeof value === "string" &&
      value.length >= 1 &&
      value.length <= 255 &&
      value.trim() === value &&
      !/\s/.test(value)
    )
  }

  private static isCompanyJson(value: unknown, depth = 0): value is CompanyJson {
    if (depth > 20) {
      return false
    }

    if (value === null || typeof value === "boolean" || typeof value === "string") {
      return true
    }

    if (typeof value === "number") {
      return Number.isFinite(value)
    }

    if (Array.isArray(value)) {
      return (
        value.length <= 1_000 &&
        value.every((item) => ResourceRevisionValue.isCompanyJson(item, depth + 1))
      )
    }

    if (typeof value !== "object") {
      return false
    }

    const entries = Object.entries(value)

    return (
      entries.length <= 1_000 &&
      entries.every(
        (entry) =>
          entry[0].length >= 1 &&
          entry[0].length <= 255 &&
          ResourceRevisionValue.isCompanyJson(entry[1], depth + 1),
      )
    )
  }

  private static freezeCompanyJson(this: void, value: CompanyJson): CompanyJson {
    if (ResourceRevisionValue.isCompanyJsonArray(value)) {
      return Object.freeze(value.map(ResourceRevisionValue.freezeCompanyJson))
    }

    if (value !== null && typeof value === "object") {
      return ResourceRevisionValue.freezeCompanyJsonObject(value)
    }

    return value
  }

  private static isCompanyJsonArray(value: CompanyJson): value is ReadonlyArray<CompanyJson> {
    return Array.isArray(value)
  }

  private static freezeCompanyJsonObject(value: CompanyJsonObject): CompanyJsonObject {
    return Object.freeze(
      Object.fromEntries(
        Object.entries(value).map((entry) => [
          entry[0],
          ResourceRevisionValue.freezeCompanyJson(entry[1]),
        ]),
      ),
    )
  }

  readonly organizationId: string
  readonly type: CompanyResourceType
  readonly id: string
  readonly revision: number
  readonly state: CompanyResourceState
  readonly effectiveFrom: CalendarDate
  readonly effectiveTo: CalendarDate | null
  readonly attributes: CompanyJsonObject

  private constructor(props: Props) {
    this.organizationId = props.organizationId
    this.type = props.type
    this.id = props.id
    this.revision = props.revision
    this.state = props.state
    this.effectiveFrom = props.effectiveFrom
    this.effectiveTo = props.effectiveTo
    this.attributes = ResourceRevisionValue.freezeCompanyJsonObject(props.attributes)
    Object.freeze(this)
  }

  static create(
    props: ResourceRevisionInput,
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

    if (
      !props.attributes ||
      Array.isArray(props.attributes) ||
      typeof props.attributes !== "object" ||
      !ResourceRevisionValue.isCompanyJson(props.attributes)
    ) {
      return new CompanyResourceValidationError("invalid_attributes")
    }

    if (!isCanonicalCompanyResourceAttributes(props.type, props.attributes)) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    return new ResourceRevisionValue(props)
  }

  static isType(value: string): value is CompanyResourceType {
    return companyResourceTypes.some((type) => type === value)
  }

  toProps(): ResourceRevisionInput {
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

  contains(date: CalendarDate): boolean {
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
