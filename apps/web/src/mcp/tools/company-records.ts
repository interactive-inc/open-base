import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { segment } from "@/mcp/lib/segment"
import { companyListQuery } from "@/mcp/lib/company-list-query"
import { withIds } from "@/mcp/lib/with-ids"
import { idempotencyKey } from "@/mcp/lib/idempotency-key"
import { intentNote } from "@/mcp/lib/intent-note"
import { numericText } from "@/mcp/lib/numeric-text"
import { organizationId } from "@/mcp/lib/organization-id"
import { pathId } from "@/mcp/lib/path-id"
import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

const identifier = z.string().regex(/^\S{1,255}$/)

/** Company の資源の種類。 */
const companyResourceType = z.enum(ResourceRevisionValue.types)

/** 版の訂正。前の版を指して、新しい版で置き換える。 */
const companyCorrection = z.strictObject({
  type: companyResourceType,
  id: identifier,
  revision: z.number().int().min(2),
  correctsRevision: z.number().int().min(1),
})

/**
 * Company正本の一版。属性は種類ごとにAPIが厳格に検証するため、ここでは外形だけを絞る。
 * 属性の名前はcamelCaseで、読んだ版をそのまま直して送る。
 */
function companyResource<const Types extends readonly [string, ...string[]]>(types: Types) {
  return z.strictObject({
    organizationId: identifier,
    type: z.enum(types),
    id: identifier,
    revision: z.number().int().min(1),
    state: z.enum(["active", "void"]),
    effectiveFrom: z.iso.date(),
    effectiveTo: z.iso.date().nullable(),
    attributes: z.record(z.string(), z.unknown()),
  })
}

/** API側で正当性を確かめる、出典の参照。 */
const evidenceReference = z.strictObject({
  context: z.string().trim().min(1).max(100),
  kind: z.string().trim().min(1).max(100),
  id: z.string().trim().min(1).max(512),
  version: z.string().trim().min(1).max(255),
})

/** 出典の参照の一覧。 */
const evidenceReferences = z.array(evidenceReference).max(100)

/** Companyの書き込みが前提にする会社版。`if-match` で送る。 */
const expectedRevision = z
  .number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER - 1)
  .describe("Company organization revision you read before writing (sent as if-match)")

const organizationChangeTypes = [
  "legal-entity",
  "site",
  "workplace",
  "person",
  "employee",
  "employment",
  "organization-unit",
  "assignment",
  "reporting-relation",
  "grade",
  "grade-assignment",
  "office-assignment",
  "responsibility-assignment",
  "collective-body-membership",
  "organizational-authority",
] as const
const reason = z.string().trim().min(1).max(2_000)
const commandHeaders = {
  organization_id: organizationId,
  expected_revision: expectedRevision,
  idempotency_key: idempotencyKey,
}
const saveNote = `Each resource is a full revision with camelCase attributes; read the current version first and send the next revision. ${intentNote} Reuse idempotency_key when retrying; after a conflict read again.`

/** 人、従業員、雇用を変えるときに要る権限。断られた理由を利用者へ伝えられるように示す。 */
const workforceNote =
  "Creating, voiding or restoring a voided person, employee or employment requires org:manage and employee:lifecycle:apply; revising one also accepts employee:update alone."

/** Company正本の一覧と、版を前提にした保存を一組で登録する。 */
function registerCompanyResource<const Types extends readonly [string, ...string[]]>(
  server: McpServer,
  props: {
    names: { list: string; save: string }
    path: string
    label: string
    types: Types
    query?: z.ZodRawShape
    attributes: string
    note?: string
    body?: z.ZodRawShape
  },
) {
  registerApiTool(server, {
    name: props.names.list,
    description: `List ${props.label} in one Company organization at a revision or date.`,
    annotations: toolAnnotations.readOnly,
    input: { organization_id: organizationId, ...companyListQuery, ...props.query },
    request: ({ organization_id, id, ...query }) => ({
      path: withIds(props.path, id as string | string[] | undefined),
      query: query as Record<string, string | number | boolean | undefined>,
      organizationId: organization_id,
    }),
  })
  registerApiTool(server, {
    name: props.names.save,
    description: `Create, revise or void ${props.label}. Resource types: ${props.types.join(", ")}. Attributes: ${props.attributes}. ${props.note === undefined ? "" : `${props.note} `}${saveNote}`,
    annotations: toolAnnotations.write,
    input: {
      ...commandHeaders,
      reason,
      resources: z.array(companyResource(props.types)).min(1).max(100),
      ...props.body,
    },
    request: ({ organization_id, expected_revision, idempotency_key, ...body }) => ({
      path: props.path,
      method: "POST",
      json: body,
      organizationId: organization_id,
      ifMatch: String(expected_revision),
      idempotencyKey: idempotency_key,
    }),
  })
}

/** Companyの法人・人・従業員・雇用・定義など、版で管理する正本と変更履歴を扱う。 */
export function registerCompanyRecordTools(server: McpServer) {
  registerCompanyResource(server, {
    names: { list: "list_ledger_employees", save: "save_ledger_employees" },
    path: "/company/employees",
    label: "Company employees",
    types: ["employee"],
    attributes: "personId, employeeCode (nullable, optional)",
    note: workforceNote,
  })
  registerCompanyResource(server, {
    names: { list: "list_ledger_people", save: "save_ledger_people" },
    path: "/company/people",
    label: "Company people",
    types: ["person"],
    attributes: "officialName, email (nullable, optional), phone (nullable, optional)",
    note: workforceNote,
  })
  registerCompanyResource(server, {
    names: {
      list: "list_ledger_person_external_accounts",
      save: "save_ledger_person_external_accounts",
    },
    path: "/company/person-external-accounts",
    label: "external accounts of Company people",
    types: ["person-external-account"],
    attributes:
      "personId, provider (lowercase service name), subject (the identifier the provider issues), workspace (nullable, optional), handle (nullable, optional), displayName (nullable, optional), url (nullable, optional)",
    note: "Requires employee:update. Only one active record may hold the same provider, subject and workspace; void the old one in the same request to replace it.",
  })
  registerCompanyResource(server, {
    names: { list: "list_ledger_employments", save: "save_ledger_employments" },
    path: "/company/employments",
    label: "Company employments",
    types: ["employment"],
    query: {
      employee_id: z
        .string()
        .regex(/^\S{1,255}$/)
        .optional(),
      include_ended: z.boolean().optional(),
    },
    attributes:
      "employeeId, status (ACTIVE|ON_LEAVE|TERMINATED), employmentType (FULL_TIME|CONTRACT|PART_TIME|CONTRACTOR), contractTerm ({kind:FIXED_TERM,startsOn,endsBefore}|{kind:INDEFINITE,startsOn}|null, optional), employerLegalEntityId (nullable, optional), officialName (optional)",
    note: workforceNote,
  })
  registerCompanyResource(server, {
    names: { list: "get_ledger_profile", save: "save_ledger_profile" },
    path: "/company/profile",
    label: "the legal entity and company profile",
    types: ["legal-entity", "company-profile"],
    attributes:
      "legal-entity: officialName, jurisdictionCountryCode, registrationNumber (nullable), defaultCurrencyCode; company-profile: displayName, representativeName (optional), locale, timeZone, fiscalYearStartMonth, address (optional; country, postalCode, region, city, each nullable, and lines; at least one of region, city and lines), phone (optional). Send every attribute in each version: one left out is no longer recorded",
    body: {
      evidenceReferences: evidenceReferences.optional(),
      corrections: z
        .array(companyCorrection.extend({ type: z.enum(["legal-entity", "company-profile"]) }))
        .max(100)
        .optional(),
    },
  })
  registerCompanyResource(server, {
    names: { list: "list_officer_terms", save: "save_officer_terms" },
    path: "/company/officers",
    label:
      "Company officer terms (directors, auditors, accounting advisors, executive officers, accounting auditors)",
    types: ["officer"],
    query: {
      scheduled_end_by: z.iso
        .date()
        .optional()
        .describe("Only terms with an expected end on or before this date and no recorded end."),
      kind: z
        .enum([
          "director",
          "representative-director",
          "auditor",
          "accounting-advisor",
          "executive-officer",
          "representative-executive-officer",
          "accounting-auditor",
        ])
        .optional(),
    },
    attributes:
      "kind, holderType (person|corporation), personId (Company person, nullable for a corporation), employeeId (nullable), corporateName (nullable), corporateNumber (13 digits, nullable), outside (declared, director and auditor only), appointedOn, appointmentResolutionId (nullable), scheduledEndOn (nullable), endedOn (nullable), endReason (term-expired|resigned|dismissed|deceased|other, nullable), endResolutionId (nullable), registryCheckedOn (optional, the day a person checked this term against the official registry; omit it when nobody checked). effectiveFrom is the start, effectiveTo is the day after endedOn",
    body: {
      evidenceReferences: evidenceReferences.optional(),
      corrections: z
        .array(companyCorrection.extend({ type: z.literal("officer") }))
        .max(100)
        .optional(),
    },
  })
  registerCompanyResource(server, {
    names: { list: "list_ledger_definitions", save: "save_ledger_definitions" },
    path: "/company/definitions",
    label:
      "Company definitions (sites, workplaces, jobs, positions, grades, offices, responsibilities, authority scopes, collective bodies)",
    types: [
      "site",
      "workplace",
      "job",
      "position",
      "grade",
      "organizational-office",
      "responsibility",
      "authority-scope",
      "collective-body",
    ],
    query: { type: z.enum(["grade", "position"]).optional() },
    attributes:
      "per type as returned by list_ledger_definitions; for example grade: code, officialName, rank (nullable, optional), description (nullable, optional)",
  })

  registerApiTool(server, {
    name: "get_ledger_organization_snapshot",
    description: "Read the Company organization snapshot at a revision or date.",
    annotations: toolAnnotations.readOnly,
    input: { organization_id: organizationId, ...companyListQuery },
    request: ({ organization_id, id, ...query }) => ({
      path: withIds("/company/organization-snapshots", id),
      query,
      organizationId: organization_id,
    }),
  })
  registerApiTool(server, {
    name: "apply_organization_changes",
    description: `Record one atomic Company organization change across resource types (${organizationChangeTypes.join(", ")}), with optional evidence and revision corrections. ${workforceNote} ${saveNote}`,
    annotations: toolAnnotations.write,
    input: {
      ...commandHeaders,
      reason,
      evidenceReferences: evidenceReferences.optional(),
      corrections: z.array(companyCorrection).max(100).optional(),
      resources: z.array(companyResource(organizationChangeTypes)).min(1).max(100),
    },
    request: ({ organization_id, expected_revision, idempotency_key, ...body }) => ({
      path: "/company/organization-changes",
      method: "POST",
      json: body,
      organizationId: organization_id,
      ifMatch: String(expected_revision),
      idempotencyKey: idempotency_key,
    }),
  })
  registerApiTool(server, {
    name: "list_employment_start_corrections",
    description:
      "List corrections of an employment start date in the default Company organization.",
    annotations: toolAnnotations.readOnly,
    input: {
      organization_id: organizationId,
      employment_id: z.string().regex(/^\S{1,128}$/),
      organization_revision: numericText.optional(),
    },
    request: ({ organization_id, ...query }) => ({
      path: "/company/employment-start-corrections",
      query,
      organizationId: organization_id,
    }),
  })
  registerApiTool(server, {
    name: "correct_employment_start",
    description: `Correct the start date of an employment revision with evidence. Requires employee:update, or org:manage with employee:lifecycle:apply. ${intentNote} Reuse idempotency_key when retrying; after a conflict read again.`,
    annotations: toolAnnotations.write,
    input: {
      ...commandHeaders,
      employmentId: z.string().regex(/^\S{1,128}$/),
      correctsRevision: z.number().int().positive(),
      startsOn: z.iso.date(),
      reason,
      evidenceReferences: evidenceReferences.min(1),
    },
    request: ({ organization_id, expected_revision, idempotency_key, ...body }) => ({
      path: "/company/employment-start-corrections",
      method: "POST",
      json: body,
      organizationId: organization_id,
      ifMatch: String(expected_revision),
      idempotencyKey: idempotency_key,
    }),
  })
  registerApiTool(server, {
    name: "list_ledger_changes",
    description:
      "List Company changes with reasons and evidence, filtered by what you may read. Continue with the returned cursor.",
    annotations: toolAnnotations.readOnly,
    input: {
      organization_id: organizationId,
      cursor: z.string().max(4096).optional(),
      through_revision: z.number().int().nonnegative().optional(),
      limit: z.number().int().min(1).max(100).optional(),
      resource_type: companyResourceType.optional(),
    },
    request: ({ organization_id, ...query }) => ({
      path: "/company/changes",
      query,
      organizationId: organization_id,
    }),
  })
  registerApiTool(server, {
    name: "get_ledger_resource_history",
    description: "Read every revision of one Company resource.",
    annotations: toolAnnotations.readOnly,
    input: {
      organization_id: organizationId,
      type: companyResourceType,
      id: pathId,
      after_revision: numericText.optional(),
      through_revision: numericText.optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    request: ({ organization_id, type, id, ...query }) => ({
      path: `/company/resource-history/${segment(type)}/${segment(id)}`,
      query,
      organizationId: organization_id,
    }),
  })
  registerApiTool(server, {
    name: "get_grade_assignment_history",
    description: "Read every grade assignment revision of an employee at an organization revision.",
    annotations: toolAnnotations.readOnly,
    input: {
      organization_id: organizationId,
      employee_id: z.string().regex(/^\S{1,128}$/),
      organization_revision: numericText,
      offset: numericText.optional(),
      limit: numericText.optional(),
    },
    request: ({ organization_id, ...query }) => ({
      path: "/company/grade-assignment-history",
      query,
      organizationId: organization_id,
    }),
  })
}
