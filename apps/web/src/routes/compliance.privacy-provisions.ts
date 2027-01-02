import { toHttpException } from "@/lib/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { privacyProvisionInputSchema } from "@/api/http/compliance/privacy-provision-input"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { AreKnownPeople } from "@open-base/core/external/person/interface/queries/are-known-people"
import { RecordPrivacyProvision } from "@open-base/core/compliance/privacy/application/record-privacy-provision"
import { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"

const uuid = z.uuid().lowercase().optional()
const querySchema = z
  .strictObject({
    id: uuid,
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    person_id: uuid,
    employee_id: z
      .string()
      .regex(/^\S{1,128}$/)
      .optional(),
    organization_id: uuid,
    retention_ended_before: z.iso.date().optional(),
    direction: z.enum(["provided", "received"]).optional(),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と提供の記録の参照権限を検査し、本人、相手、向きで絞り、名前では検索させず、読んだ識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("privacy:provision:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const privacyProvisionRepository = new PrivacyProvisionRepository(context)
    const data = await privacyProvisionRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と提供の記録の参照と変更の権限を検査し、相手と本人を各所有者の公開操作とCompanyの名簿で確かめ、記録の作り方と根拠を法の記録事項に照らし、保存の期限を計算して残す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", privacyProvisionInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor(
      "privacy:provision:write",
      "privacy:provision:read",
    )
    const today = c.var.businessDateOf(actor.now.toISOString())
    const personIds = new Set(
      [command.counterparty, ...command.subjects].flatMap((party) =>
        party.type === "person" ? [party.person_id] : [],
      ),
    )
    if (command.counterparty.type === "organization") {
      requireReadableFeature(c, actor, {
        key: "organization",
        message: "organization_reference_forbidden",
      })
    }
    if (personIds.size > 0) {
      requireReadableFeature(c, actor, { key: "person", message: "person_reference_forbidden" })
    }
    const employees = command.subjects.flatMap((subject) =>
      subject.type === "employee" ? [subject.employee_id] : [],
    )
    const context = withRevisionAccess(c, actor)
    const isCounterpartyOrganizationKnown =
      command.counterparty.type === "organization" &&
      (await new IsKnownOrganization(context).execute({ id: command.counterparty.organization_id }))
    const arePeopleKnown =
      !personIds.size || (await new AreKnownPeople(context).execute({ ids: [...personIds] }))
    const provisionsRepository = new PrivacyProvisionRepository(context)
    const recordPrivacyProvision = new RecordPrivacyProvision(context, {
      provisionsRepository,
    })
    const result = await recordPrivacyProvision.execute({
      ...command,
      key: key.data,
      today,
      isCounterpartyOrganizationKnown,
      arePeopleKnown,
      areSubjectEmployeesKnown:
        !employees.length || (await c.var.employees.allExistOn(employees, today)),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
