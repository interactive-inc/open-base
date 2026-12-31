import { CompanyStructureDefinitionValue } from "@open-base/core/company/revision/domain/values/company-structure-definition.value"
import { CompanyResourceJsonValue } from "@open-base/core/company/revision/domain/values/company-resource-json.value"
import { EmploymentTypeValue } from "@open-base/core/company/kernel/domain/values/employment-type.value"
import { EmployeeTextValue } from "@open-base/core/company/kernel/domain/values/employee-text.value"
import { CompanyLocaleValue } from "@open-base/core/company/kernel/domain/values/company-locale.value"
import { CompanyOfficerAttributesValue } from "@open-base/core/company/kernel/domain/values/company-officer-attributes.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { z } from "zod"

type CompanyJson = null | boolean | number | string | ReadonlyArray<CompanyJson> | CompanyJsonObject
type CompanyJsonObject = { readonly [key: string]: CompanyJson }

type Props = Readonly<{
  type: (typeof CompanyResourceAttributesValue.types)[number]
  fields: CompanyJsonObject
}>

type Candidate = Readonly<{
  type: (typeof CompanyResourceAttributesValue.types)[number]
  fields: unknown
}>

const identifier = z.string().regex(/^\S{1,255}$/)

const text = z.string().trim().min(1).max(2_000)

const code = z.string().trim().min(1).max(255)

const externalAccountName = z.string().regex(/^(?!\s)\P{Cc}{1,200}(?<!\s)$/u)

type OtherType = Exclude<
  (typeof CompanyResourceAttributesValue.types)[number],
  CompanyStructureDefinitionValue["type"]
>

/** 会社の構造以外の記録。個人、雇用、プロフィール等の決まりを確かめる。 */
const schemas = {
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
  officer: z.custom((value) => CompanyOfficerAttributesValue.read(value) !== null),
} satisfies Readonly<Record<OtherType, z.ZodType>>

/** 保存済みの版を読む形。取り込んだ古い記録は決まりの外の雇用形態を持つことがあるので、読むときだけ値を問わない。 */
const storedSchemas = {
  ...schemas,
  employment: schemas.employment.extend({ employmentType: code }),
}

/** 資源の種別ごとに決めた項目だけを持つ、版の属性。保存した後に書き換えられないよう、入れ子まで凍結する。 */
export class CompanyResourceAttributesValue {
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
    "person-external-account",
    "personnel-action",
    "officer",
  ] as const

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
    accepted: Readonly<Record<OtherType, z.ZodType>>,
  ): CompanyResourceAttributesValue | CompanyResourceValidationError {
    if (
      !new CompanyResourceJsonValue({ value: props.fields }).isValid ||
      !CompanyResourceAttributesValue.isJsonObject(props.fields)
    ) {
      return new CompanyResourceValidationError("invalid_attributes")
    }

    const valid = CompanyStructureDefinitionValue.isType(props.type)
      ? CompanyStructureDefinitionValue.forType(props.type).accepts(props.fields)
      : accepted[props.type].safeParse(props.fields).success

    if (!valid) {
      return new CompanyResourceValidationError("invalid_resource")
    }

    return new CompanyResourceAttributesValue({ type: props.type, fields: props.fields })
  }

  private static isJsonObject(value: unknown): value is CompanyJsonObject {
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
