import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { EmployeeTextValue } from "@open-base/core/company/kernel/domain/values/employee-text.value"
import { CompanyLocaleValue } from "@open-base/core/company/kernel/domain/values/company-locale.value"
import { CompanyOfficerAttributesValue } from "@open-base/core/company/kernel/domain/values/company-officer-attributes.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { z } from "zod"

type CompanyJson = null | boolean | number | string | ReadonlyArray<CompanyJson> | CompanyJsonObject
type CompanyJsonObject = { readonly [key: string]: CompanyJson }

type Props = Readonly<{ type: ResourceRevisionValue["type"]; fields: CompanyJsonObject }>

type Candidate = Readonly<{ type: ResourceRevisionValue["type"]; fields: unknown }>

const identifier = z.string().regex(/^\S{1,255}$/)

const text = z.string().trim().min(1).max(2_000)

const code = z.string().trim().min(1).max(255)

const externalAccountName = z.string().regex(/^(?!\s)\P{Cc}{1,200}(?<!\s)$/u)

const placeCode = z.string().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/)

/** 種別ごとに持てる項目。決めた項目のほかは受け付けない。 */
const schemas = {
  "legal-entity": z
    .object({
      officialName: text,
      jurisdictionCountryCode: z.string().regex(/^[A-Z]{2}$/),
      registrationNumber: code.nullable(),
      defaultCurrencyCode: z.string().regex(/^[A-Z]{3}$/),
    })
    .strict(),
  "company-profile": z
    .object({
      displayName: text,
      representativeName: text.optional(),
      locale: z.string().regex(/^[a-z]{2,3}(?:-[A-Z]{2})?$/),
      timeZone: z.string().regex(/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/),
      fiscalYearStartMonth: z.number().int().min(1).max(12),
      address: z
        .strictObject({
          country: z
            .string()
            .regex(/^[A-Z]{2}$/)
            .nullable(),
          /** 海外の郵便番号も入る20文字に限り、番号の欄に住所を入れる誤りを断る。 */
          postalCode: z.string().trim().min(1).max(20).nullable(),
          region: z.string().trim().min(1).nullable(),
          city: z.string().trim().min(1).nullable(),
          lines: z.array(z.string().trim().min(1)),
        })
        .refine(
          (address) => address.region !== null || address.city !== null || address.lines.length > 0,
        )
        .optional(),
      /** 内線の番号までは入る50文字に限り、番号の欄に文章を入れる誤りを断る。 */
      phone: z.string().trim().min(1).max(50).optional(),
    })
    .strict()
    .refine(
      (profile) =>
        new CompanyLocaleValue({ locale: profile.locale, timeZone: profile.timeZone }).isSupported,
    ),
  site: z
    .object({
      code: placeCode,
      officialName: text,
      legalEntityId: identifier,
      kind: z.enum(["physical", "virtual"]),
      timeZone: z.string().regex(/^(?:UTC|[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+)$/),
      countryCode: z.string().regex(/^[A-Z]{2}$/),
    })
    .strict(),
  workplace: z
    .object({
      code: placeCode,
      officialName: text,
      siteId: identifier,
      kind: z.enum(["office", "store", "plant", "warehouse", "remote", "other"]),
      organizationUnitId: identifier.nullable().optional(),
    })
    .strict(),
  person: z
    .object({
      officialName: z
        .string()
        .refine((value) => new EmployeeTextValue({ field: "officialName", value }).isCanonical),
      email: z.email().max(320).nullable().optional(),
      phone: z
        .string()
        .refine((value) => new EmployeeTextValue({ field: "phone", value }).isCanonical)
        .nullable()
        .optional(),
    })
    .strict(),
  employee: z
    .object({
      personId: identifier,
      employeeCode: z
        .string()
        .refine((value) => new EmployeeTextValue({ field: "employeeCode", value }).isCanonical)
        .nullable()
        .optional(),
    })
    .strict(),
  employment: z
    .object({
      employeeId: z.string().regex(/^\S{1,128}$/),
      status: z.enum(["ACTIVE", "ON_LEAVE", "TERMINATED"]),
      employmentType: z.enum(EmploymentTypeValue.types),
      contractTerm: z
        .discriminatedUnion("kind", [
          z
            .object({
              kind: z.literal("FIXED_TERM"),
              startsOn: z.string().date(),
              endsBefore: z.string().date(),
            })
            .strict(),
          z
            .object({
              kind: z.literal("INDEFINITE"),
              startsOn: z.string().date(),
            })
            .strict(),
        ])
        .refine((term) => term.kind !== "FIXED_TERM" || term.startsOn < term.endsBefore)
        .nullable()
        .optional(),
      employerLegalEntityId: z
        .string()
        .regex(/^\S{1,255}$/)
        .nullable()
        .optional(),
      officialName: z.string().trim().min(1).max(200).optional(),
    })
    .strict(),
  "organization-unit": z
    .object({
      organizationUnitId: identifier,
      code: z.string().trim().min(1).max(64),
      officialName: z.string().trim().min(1).max(200),
      kind: z.enum(["COMPANY", "DIVISION", "DEPARTMENT", "TEAM", "OTHER"]),
      parentOrganizationUnitId: identifier.nullable(),
    })
    .strict(),
  assignment: z
    .object({
      employeeId: identifier,
      employmentId: identifier,
      organizationUnitId: identifier,
      assignmentType: z.enum(["PRIMARY", "CONCURRENT"]),
      positionTitle: z.string().trim().min(1).max(200).nullable().optional(),
    })
    .strict(),
  "reporting-relation": z
    .object({
      employeeId: identifier,
      managerEmployeeId: identifier,
      organizationUnitId: identifier,
    })
    .strict(),
  job: z
    .object({
      code: code,
      officialName: text,
    })
    .strict(),
  position: z
    .object({
      code: code,
      officialName: text,
      jobId: identifier.nullable().optional(),
      rank: z.number().int().nullable().optional(),
      description: text.nullable().optional(),
    })
    .strict(),
  grade: z
    .object({
      code: code,
      officialName: text,
      rank: z.number().int().nullable().optional(),
      description: text.nullable().optional(),
    })
    .strict(),
  "grade-assignment": z
    .object({
      employeeId: identifier,
      employmentId: identifier,
      gradeId: identifier,
    })
    .strict(),
  "organizational-office": z
    .object({
      code: code,
      officialName: text,
      organizationUnitId: identifier,
      positionId: identifier,
    })
    .strict(),
  "office-assignment": z
    .object({
      employeeId: identifier,
      employmentId: identifier,
      organizationalOfficeId: identifier,
    })
    .strict(),
  responsibility: z
    .object({
      code: code,
      officialName: text,
    })
    .strict(),
  "authority-scope": z.discriminatedUnion("scopeType", [
    z
      .object({
        scopeType: z.literal("organization-unit"),
        scopeId: identifier,
      })
      .strict(),
    z
      .object({
        scopeType: z.literal("legal-entity"),
        scopeId: identifier,
      })
      .strict(),
    z
      .object({
        scopeType: z.literal("site"),
        scopeId: identifier,
      })
      .strict(),
    z
      .object({
        scopeType: z.literal("workplace"),
        scopeId: identifier,
      })
      .strict(),
    z.object({ scopeType: z.literal("region"), regionCode: code }).strict(),
    z
      .object({
        scopeType: z.literal("amount"),
        currencyCode: z.string().regex(/^[A-Z]{3}$/),
        minimumAmount: z.number().finite().nonnegative().nullable(),
        maximumAmount: z.number().finite().positive().nullable(),
      })
      .strict()
      .refine(
        (scope) =>
          scope.minimumAmount === null ||
          scope.maximumAmount === null ||
          scope.minimumAmount <= scope.maximumAmount,
      ),
  ]),
  "responsibility-assignment": z
    .object({
      responsibilityId: identifier,
      holderType: z.enum(["employee", "organizational-office", "collective-body"]),
      holderId: identifier,
      authorityScopeId: identifier.nullable(),
      delegationAllowed: z.boolean(),
    })
    .strict(),
  "collective-body": z
    .object({
      code: code,
      officialName: text,
      quorumType: z.enum(["count", "percentage"]),
      quorumValue: z.number().int().positive().max(100),
      decisionRule: z.enum(["unanimity", "majority", "qualified-majority"]),
    })
    .strict(),
  "collective-body-membership": z
    .object({
      collectiveBodyId: identifier,
      employeeId: identifier,
      role: z.enum(["chair", "member", "secretary"]),
      voting: z.boolean(),
    })
    .strict(),
  "organizational-authority": z
    .object({
      employeeId: identifier,
      employmentId: identifier,
      scopeType: z.enum(["organization-unit", "authority-scope"]),
      scopeId: identifier,
      authority: code,
    })
    .strict(),
  "account-employee-link": z
    .object({
      accountId: identifier,
      employeeId: identifier,
    })
    .strict(),
  "person-external-account": z
    .object({
      personId: identifier,
      provider: z.string().regex(/^[a-z0-9][a-z0-9._-]{0,63}$/),
      subject: identifier,
      workspace: identifier.nullable().optional(),
      handle: externalAccountName.nullable().optional(),
      displayName: externalAccountName.nullable().optional(),
      url: z
        .url({ protocol: /^https?$/ })
        .max(2_048)
        .nullable()
        .optional(),
    })
    .strict(),
  "personnel-action": z.object({ actionType: code }).strict(),
  officer: z.custom((value) => CompanyOfficerAttributesValue.read(value) !== null),
} satisfies Readonly<Record<ResourceRevisionValue["type"], z.ZodType>>

/** 保存済みの版を読む形。取り込んだ古い記録は決まりの外の雇用形態を持つことがあるので、読むときだけ値を問わない。 */
const storedSchemas = {
  ...schemas,
  employment: schemas.employment.extend({ employmentType: code }),
}

/** 資源の種別ごとに決めた項目だけを持つ、版の属性。保存した後に書き換えられないよう、入れ子まで凍結する。 */
export class CompanyResourceAttributesValue {
  readonly type
  readonly fields

  private constructor(props: Props) {
    this.type = props.type
    this.fields = CompanyResourceAttributesValue.freezeObject(props.fields)
    Object.freeze(this)
  }

  /** これから書く版の属性。決まりの値だけを受け付ける。 */
  static create(props: Candidate): CompanyResourceAttributesValue | CompanyResourceValidationError {
    return CompanyResourceAttributesValue.validate(props, schemas)
  }

  /** 保存済みの版の属性。取り込んだ古い記録の、決まりの外の雇用形態も受け付ける。 */
  static restore(
    props: Candidate,
  ): CompanyResourceAttributesValue | CompanyResourceValidationError {
    return CompanyResourceAttributesValue.validate(props, storedSchemas)
  }

  private static validate(
    props: Candidate,
    accepted: Readonly<Record<ResourceRevisionValue["type"], z.ZodType>>,
  ): CompanyResourceAttributesValue | CompanyResourceValidationError {
    if (
      !CompanyResourceAttributesValue.isJson(props.fields) ||
      !CompanyResourceAttributesValue.isJsonObject(props.fields)
    ) {
      return new CompanyResourceValidationError("invalid_attributes")
    }

    if (!accepted[props.type].safeParse(props.fields).success) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    return new CompanyResourceAttributesValue({ type: props.type, fields: props.fields })
  }

  /** 深さと件数を限った JSON か。後で正規化して署名の元にするので、有限でない数も断る。 */
  private static isJson(value: unknown, depth = 0): value is CompanyJson {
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
        value.every((item) => CompanyResourceAttributesValue.isJson(item, depth + 1))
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
          CompanyResourceAttributesValue.isJson(entry[1], depth + 1),
      )
    )
  }

  private static isJsonObject(value: CompanyJson): value is CompanyJsonObject {
    return value !== null && typeof value === "object" && !Array.isArray(value)
  }

  private static freeze(this: void, value: CompanyJson): CompanyJson {
    if (CompanyResourceAttributesValue.isJsonObject(value)) {
      return CompanyResourceAttributesValue.freezeObject(value)
    }

    if (value !== null && typeof value === "object") {
      return Object.freeze(value.map(CompanyResourceAttributesValue.freeze))
    }

    return value
  }

  private static freezeObject(value: CompanyJsonObject): CompanyJsonObject {
    return Object.freeze(
      Object.fromEntries(
        Object.entries(value).map((entry) => [
          entry[0],
          CompanyResourceAttributesValue.freeze(entry[1]),
        ]),
      ),
    )
  }
}
