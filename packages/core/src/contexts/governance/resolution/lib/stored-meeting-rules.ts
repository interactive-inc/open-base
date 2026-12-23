import { z } from "zod"
import { resolutionFieldsRules } from "@open-base/core/governance/resolution/lib/resolution-fields-rules"
import { meetingContentRules } from "@open-base/core/governance/resolution/lib/meeting-content-rules"
import { frozenReferencesRules } from "@open-base/core/governance/resolution/lib/frozen-references-rules"

export type StoredMeetingCommand = z.infer<typeof schema>

const methodSchema = z.enum(["in_person", "online", "phone", "proxy", "other"])

const attendeeSchema = z
  .discriminatedUnion("kind", [
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("director"),
      officer_id: resolutionFieldsRules.companyId,
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("auditor"),
      officer_id: resolutionFieldsRules.companyId,
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("accounting_advisor"),
      officer_id: resolutionFieldsRules.companyId,
      member_name: resolutionFieldsRules.asGiven(300).nullable(),
      method: methodSchema,
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("shareholder"),
      shareholder_id: resolutionFieldsRules.id,
      method: methodSchema,
      proxy_name: resolutionFieldsRules.asGiven(300).nullable(),
    }),
    z.strictObject({
      id: resolutionFieldsRules.id,
      kind: z.literal("other"),
      name: resolutionFieldsRules.asGiven(300),
      capacity: resolutionFieldsRules.text(200),
      method: methodSchema,
    }),
  ])
  .refine(
    (attendee) =>
      attendee.kind === "shareholder"
        ? (attendee.method === "proxy") === (attendee.proxy_name !== null)
        : attendee.method !== "proxy",
    "only a shareholder attends by proxy and a proxy has a name",
  )

const agendaItemSchema = z.strictObject({
  id: resolutionFieldsRules.id,
  number: z.number().int().min(1).max(999),
  title: resolutionFieldsRules.text(300),
  kind: z.enum(["resolution", "report"]),
  proposer: resolutionFieldsRules.text(200).nullable(),
})

/** 保存した会議の版。受け取った内容に、固定した版を足したもの。保存済みの行を読むための約束。 */
const schema = z
  .strictObject({
    id: resolutionFieldsRules.id,
    expected_revision: resolutionFieldsRules.revision,
    body: z.enum(["shareholders", "board", "audit_board"]),
    title: resolutionFieldsRules.text(200),
    held_on: resolutionFieldsRules.date,
    opened_at: resolutionFieldsRules.time,
    closed_at: resolutionFieldsRules.time.nullable(),
    place: resolutionFieldsRules.text(300).nullable(),
    online_method: resolutionFieldsRules.text(300).nullable(),
    chair_attendee_id: resolutionFieldsRules.id.nullable(),
    attendees: z.array(attendeeSchema).max(200),
    agenda: z.array(agendaItemSchema).min(1).max(100),
    status: z.enum(["scheduled", "held", "cancelled"]),
    reason: resolutionFieldsRules.text(1000),
    frozen: frozenReferencesRules.schema,
  })
  .superRefine(meetingContentRules.check)
export const storedMeetingRules = Object.freeze({ schema })
