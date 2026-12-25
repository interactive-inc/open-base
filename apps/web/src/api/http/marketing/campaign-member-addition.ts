import { z } from "zod"

const text = z.string().trim().min(1).optional()
const count = z.number().int().min(0).optional()

/** 一覧と同じ条件に当たる全てのリード。送った時に当たるものを足し、後から当たるようになったものは足さない。 */
const leadsSchema = z
  .strictObject({
    search: text,
    organization_id: z.uuid().lowercase().optional(),
    owner_employee_id: text,
    /** 担当が決まっていないリードだけを足す。 */
    unassigned: z.boolean().optional(),
    status: z.enum(["new", "working", "nurturing"]).optional(),
    source: text,
    region: text,
    industry: text,
    min_employee_count: count,
    max_employee_count: count,
    acquired_from: z.iso.date().optional(),
    acquired_until: z.iso.date().optional(),
  })
  .refine((leads) => !leads.unassigned || leads.owner_employee_id === undefined)

/** 名簿にまとめて足す依頼。相手を名指しするか、リードの条件を渡すかのどちらか一つにする。 */
export const campaignMemberAdditionSchema = z
  .strictObject({
    campaign_id: z.uuid().lowercase(),
    /** 足した相手の担当。もう居る相手の担当は変えない。 */
    assignee_employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .nullable(),
    members: z
      .array(z.strictObject({ type: z.enum(["lead", "person"]), id: z.uuid().lowercase() }))
      .min(1)
      .optional(),
    leads: leadsSchema.optional(),
  })
  .refine(
    (addition) => (addition.members === undefined) !== (addition.leads === undefined),
    "send either members or leads",
  )
