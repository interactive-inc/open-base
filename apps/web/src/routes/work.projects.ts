import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { RecordClientProject } from "@open-base/core/delivery/project/application/record-client-project"
import { ReadAddedProjectReferences } from "@open-base/core/delivery/project/interface/queries/read-added-project-references"
import { IsOfferingActive } from "@open-base/core/catalog/offering/interface/queries/is-offering-active"
import { AreKnownOpportunities } from "@open-base/core/sales/opportunity/interface/queries/are-known-opportunities"
import { ReadCancelledOpportunityIds } from "@open-base/core/sales/opportunity/interface/queries/read-cancelled-opportunity-ids"
import { ReadOrderAgreement } from "@open-base/core/sales/order/interface/queries/read-order-agreement"
import { IsPartyActive } from "@open-base/core/party/counterparty/interface/queries/is-party-active"
import { IsObjectiveVisible } from "@open-base/core/goal/objective/interface/queries/is-objective-visible"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { resolveProjectReference } from "@/api/http/work/resolve-project-reference"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { recordIdsSchema } from "@/api/http/record-ids.schema"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { projectInputSchema } from "@/api/http/work/project-input"
import { ClientProjectChangeValue } from "@open-base/core/delivery/project/domain/values/client-project-change.value"
import { ProjectReferenceSourceValue } from "@open-base/core/delivery/project/domain/values/project-reference-source.value"
import { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"

/** 記録の種類。案件か工数。 */
const projectRecordKindSchema = z.enum(["project", "effort"])

/** 案件の状態。 */
const projectStatusSchema = z.enum(["planned", "active", "completed", "cancelled"])

const querySchema = z
  .strictObject({
    kind: projectRecordKindSchema,
    id: z.uuid().lowercase().optional(),
    ids: recordIdsSchema.optional(),
    /** 案件の状態。繰り返すと、そのどれかの案件を返す。 */
    status: z
      .union([projectStatusSchema.transform((value) => [value]), z.array(projectStatusSchema)])
      .optional(),
    project_id: z.uuid().lowercase().optional(),
    customer_id: z.uuid().lowercase().optional(),
    opportunity_id: z.uuid().lowercase().optional(),
    /** 工数を記録した従業員。 */
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    /** 工数の作業日の範囲。両端の日を含む。 */
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    search: z.string().trim().min(1).max(200).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    /** 飛ばす行も読むので、それより先の工数は案件、従業員、作業日で絞って読む。 */
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)
  .refine((query) => query.project_id === undefined || query.kind === "effort")
  .refine((query) => query.employee_id === undefined || query.kind === "effort")
  .refine(
    (query) => (query.from === undefined && query.to === undefined) || query.kind === "effort",
  )
  .refine((query) => query.from === undefined || query.to === undefined || query.from <= query.to)
  .refine((query) => query.status === undefined || query.kind === "project")
  .refine((query) => query.customer_id === undefined || query.kind === "project")
  .refine((query) => query.opportunity_id === undefined || query.kind === "project")
  .refine((query) => query.search === undefined || query.kind !== "effort")

// @authorization permission - 現在の在籍とクライアント案件の参照権限を検査し、限定した案件とその工数は責任者と担当者にだけ返す。工数は、全員を読む権限を持たない人には本人の分だけを返し、ほかの従業員の指定を断る
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("project:read")
    const context = withRevisionAccess(c, actor)
    const repository = new ClientProjectRepository(context)
    const { status, ...query } = c.req.valid("query")
    const readsEveryone = query.kind === "project" || actor.permissionKeys.has("project:read:all")
    if (
      !readsEveryone &&
      query.employee_id !== undefined &&
      query.employee_id !== actor.employeeId
    ) {
      throw new HTTPException(403, { message: "project_effort_reader_required" })
    }
    const data = await repository.list({
      ...query,
      statuses: status,
      employee_id: readsEveryone ? query.employee_id : actor.employeeId,
    })
    return c.json({
      data,
      /** 工数の一覧がだれの分か。本人の分だけを、全員の分と取り違えないように返す。 */
      ...(query.kind === "effort" ? { scope: readsEveryone ? "everyone" : "own" } : {}),
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 現在の在籍と操作権限を検査し、工数の変更は記録本人に限る。新しく指す取引先、商品、商談、目標、受注は、それぞれの参照権限を検査する
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", projectInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const permission = command.kind === "effort" ? "project:record" : "project:write"
    const actor = await c.var.requireEmployedActor(permission)
    const context = withRevisionAccess(c, actor)
    const repository = new ClientProjectRepository(context)
    const readAddedReferences = new ReadAddedProjectReferences(context)
    const added = await readAddedReferences.execute({
      command: new ClientProjectChangeValue(command),
      key: key.data,
    })
    if (added.customerId) {
      requireReadableFeature(c, actor, {
        key: "counterparty",
        message: "project_reference_forbidden",
      })
    }
    if (added.offeringId) {
      requireReadableFeature(c, actor, { key: "offering", message: "project_reference_forbidden" })
    }
    if (added.opportunityId) {
      requireReadableFeature(c, actor, {
        key: "opportunity",
        message: "opportunity_reference_forbidden",
      })
    }
    if (added.objective) {
      requireReadableFeature(c, actor, {
        key: "objective",
        message: "objective_reference_forbidden",
      })
    }
    if (added.allocation) {
      for (const feature of ["order", "opportunity", "quotation"] as const) {
        requireReadableFeature(c, actor, { key: feature, message: "order_reference_forbidden" })
      }
    }
    const local = new ProjectReferenceSourceValue({ external: null })
    const customerSource = added.customerId
      ? await resolveProjectReference(context, actor, {
          connector: c.env.PROJECT_CUSTOMER_CONNECTOR,
          directory: c.env.PROJECT_REFERENCE_DIRECTORY,
          kind: "customer",
          id: added.customerId,
        })
      : local
    const offeringSource = added.offeringId
      ? await resolveProjectReference(context, actor, {
          connector: c.env.PROJECT_OFFERING_CONNECTOR,
          directory: c.env.PROJECT_REFERENCE_DIRECTORY,
          kind: "offering",
          id: added.offeringId,
        })
      : local
    const today = c.var.businessDateOf(actor.now.toISOString())
    const objectiveViewer = await c.var.employees.primaryAssignmentOn(actor.employeeId, today)
    const isCustomerActive =
      added.customerId !== null &&
      customerSource.isLocal &&
      (await new IsPartyActive(context).execute({
        id: added.customerId,
        role: "customer",
        date: today,
      }))
    const isOfferingActive =
      added.offeringId !== null &&
      offeringSource.isLocal &&
      (await new IsOfferingActive(context).execute({ id: added.offeringId, date: today }))
    const opportunityIds = added.opportunityId ? [added.opportunityId] : []
    const cancelledOpportunityIds = await new ReadCancelledOpportunityIds(context).execute({
      ids: opportunityIds,
    })
    const isObjectiveVisible =
      added.objective !== null &&
      (await new IsObjectiveVisible(context).execute({
        reference: added.objective,
        viewer: objectiveViewer,
      }))
    const order = added.allocation
      ? await new ReadOrderAgreement(context).execute({ id: added.allocation.order_id })
      : null
    const line = added.allocation
      ? order?.agreement.lines[added.allocation.line_number - 1]
      : undefined
    const recordClientProject = new RecordClientProject(context, {
      clientProjectRepository: repository,
    })
    const result = await recordClientProject.execute({
      ...command,
      key: key.data,
      today,
      customerSource,
      offeringSource,
      isCustomerActive,
      isOfferingActive,
      isOpportunityKnown: await new AreKnownOpportunities(context).execute({ ids: opportunityIds }),
      isOpportunityCancelled: cancelledOpportunityIds.length > 0,
      isObjectiveVisible,
      areNewMembersActive:
        added.members.length === 0 || (await c.var.employees.allActiveOn(added.members, today)),
      orderLine:
        order && line
          ? {
              customer_id: order.agreement.customer_id,
              offering_id: line.offering_id,
              quantity: line.quantity,
            }
          : null,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
