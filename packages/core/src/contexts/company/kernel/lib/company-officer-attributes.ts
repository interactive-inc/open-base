import { z } from "zod"

export type CompanyOfficerKind = (typeof COMPANY_OFFICER_KINDS)[number]
export type CompanyOfficerEndReason = (typeof COMPANY_OFFICER_END_REASONS)[number]

export type CompanyOfficerAttributes = z.infer<typeof companyOfficerAttributesSchema>

/**
 * 会社法上の役員等の区分。取締役（director）、代表取締役（representative-director）、監査役（auditor）、
 * 会計参与（accounting-advisor）、執行役（executive-officer）、代表執行役（representative-executive-officer）、
 * 会計監査人（accounting-auditor）。代表取締役と代表執行役は、取締役か執行役の任期とは別の任期として記録する。
 */
export const COMPANY_OFFICER_KINDS = [
  "director",
  "representative-director",
  "auditor",
  "accounting-advisor",
  "executive-officer",
  "representative-executive-officer",
  "accounting-auditor",
] as const

/** 社外の旨を記録できる区分。会社法2条15号の社外取締役と16号の社外監査役だけに定めがある。 */
export const COMPANY_OUTSIDE_OFFICER_KINDS: ReadonlyArray<CompanyOfficerKind> = [
  "director",
  "auditor",
]

/** 法人が就ける区分。会計参与は監査法人か税理士法人（333条1項）、会計監査人は監査法人（337条1項）がなれる。 */
export const COMPANY_CORPORATE_OFFICER_KINDS: ReadonlyArray<CompanyOfficerKind> = [
  "accounting-advisor",
  "accounting-auditor",
]

/** 退任の理由。任期満了、辞任、解任、死亡、その他。 */
export const COMPANY_OFFICER_END_REASONS = [
  "term-expired",
  "resigned",
  "dismissed",
  "deceased",
  "other",
] as const

const identifier = z.string().regex(/^\S{1,255}$/)

const date = z.string().date()

/**
 * 役員等の任期の属性。就任した人はCompanyの人物（`personId`）で指し、従業員を兼ねるときだけ `employeeId` を添える。
 * 会計参与と会計監査人は法人も就けるため、その名称と任意の法人番号を受け取ったまま持つ。社外の旨は会社が届け出た
 * 属性として持ち、要件を満たすかは判定しない。決議の識別子は他のcontextを読まない不透明な参照として持つ。
 */
export const companyOfficerAttributesSchema = z
  .object({
    kind: z.enum(COMPANY_OFFICER_KINDS),
    holderType: z.enum(["person", "corporation"]),
    personId: identifier.nullable(),
    employeeId: identifier.nullable(),
    corporateName: z.string().trim().min(1).max(300).nullable(),
    corporateNumber: z
      .string()
      .regex(/^\d{13}$/)
      .nullable(),
    outside: z.boolean(),
    appointedOn: date,
    appointmentResolutionId: identifier.nullable(),
    scheduledEndOn: date.nullable(),
    endedOn: date.nullable(),
    endReason: z.enum(COMPANY_OFFICER_END_REASONS).nullable(),
    endResolutionId: identifier.nullable(),
  })
  .strict()
  .refine((value) =>
    value.holderType === "person"
      ? value.personId !== null && value.corporateName === null && value.corporateNumber === null
      : COMPANY_CORPORATE_OFFICER_KINDS.includes(value.kind) &&
        value.personId === null &&
        value.employeeId === null &&
        value.corporateName !== null,
  )
  .refine((value) => !value.outside || COMPANY_OUTSIDE_OFFICER_KINDS.includes(value.kind))
  .refine((value) => (value.endedOn === null) === (value.endReason === null))
  .refine((value) => value.endedOn !== null || value.endResolutionId === null)
  .refine((value) => value.scheduledEndOn === null || value.appointedOn <= value.scheduledEndOn)
  .refine((value) => value.endedOn === null || value.appointedOn <= value.endedOn)
