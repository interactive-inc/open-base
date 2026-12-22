import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingBodyRules } from "@open-base/core/governance/resolution/lib/meeting-body-rules"
import { MeetingChangeValue } from "@open-base/core/governance/resolution/domain/values/meeting-change.value"

export type FrozenOfficer = z.infer<typeof frozenOfficerSchema>

export type FrozenShareholder = z.infer<typeof frozenShareholderSchema>

export type FrozenReferences = z.infer<typeof schema>

/**
 * 出席者か対象者ごとに固定した、会議の日か提案した日のCompanyの役員等の任期の版。区分と社外の旨も固定する。就任した人が
 * 従業員を兼ねるときだけ従業員の識別子を持つ。取締役は、同じ人がその日に代表取締役の任期も持つときにその版を持つ。
 */
const frozenOfficerSchema = z
  .strictObject({
    attendee_id: resolutionFieldsRules.id,
    officer_id: resolutionFieldsRules.companyId,
    officer_revision: z.number().int().min(1),
    kind: z.enum(meetingBodyRules.OFFICER_KINDS),
    holder_type: z.enum(["person", "corporation"]),
    person_id: resolutionFieldsRules.companyId.nullable(),
    employee_id: resolutionFieldsRules.companyId.nullable(),
    outside: z.boolean(),
    /** 任期の始まりと、退任の日。退任の日もその任期に含む。 */
    starts_on: resolutionFieldsRules.date,
    ended_on: resolutionFieldsRules.date.nullable(),
    representative: z
      .strictObject({
        officer_id: resolutionFieldsRules.companyId,
        officer_revision: z.number().int().min(1),
      })
      .nullable(),
    /** 読んだCompanyの会社の版。 */
    organization_revision: z.number().int().min(0),
  })
  .refine(
    (officer) => (officer.holder_type === "person") === (officer.person_id !== null),
    "a person term has a person and a corporation term has none",
  )
  .refine(
    (officer) => officer.employee_id === null || officer.holder_type === "person",
    "only a person is an employee",
  )
  .refine(
    (officer) => !officer.outside || officer.kind !== "accounting_advisor",
    "only a director or an auditor is outside",
  )
  .refine(
    (officer) => officer.representative === null || officer.kind === "director",
    "only a director is a representative",
  )

/**
 * 固定した任期のうち、同じ人を二度指すもの。再任の日には前の任期と後の任期が同じ日に並ぶので、任期が違っても同じ人物は
 * 一人として数える。法人の任期は任期の識別子で数える。`except` に渡した識別子は数えない。
 */
function duplicateOfficerHolders(
  officers: ReadonlyArray<Pick<FrozenOfficer, "attendee_id" | "officer_id" | "person_id">>,
  except: ReadonlyArray<string> = [],
) {
  const seen = new Set<string>()
  const duplicates: string[] = []
  for (const officer of officers) {
    if (except.includes(officer.attendee_id)) {
      continue
    }
    const holder =
      officer.person_id === null ? `officer:${officer.officer_id}` : `person:${officer.person_id}`
    if (seen.has(holder)) {
      duplicates.push(officer.attendee_id)
    }
    seen.add(holder)
  }
  return duplicates
}

/** 出席者ごとに固定した、会議の日の株主名簿の記載の版。 */
const frozenShareholderSchema = z.strictObject({
  attendee_id: resolutionFieldsRules.id,
  shareholder_id: resolutionFieldsRules.id,
  shareholder_revision: z.number().int().min(1),
})

const schema = z.strictObject({
  officers: z.array(frozenOfficerSchema).max(MeetingChangeValue.MAX_MEETING_OFFICERS),
  shareholders: z.array(frozenShareholderSchema).max(1000),
})
export const frozenReferencesRules = Object.freeze({
  frozenOfficerSchema,
  duplicateOfficerHolders,
  frozenShareholderSchema,
  schema,
})
