import { ApplicationError } from "@open-base/core/lib/errors"
import { AuthorizeEquipmentReference } from "@open-base/core/asset/equipment/interface/queries/authorize-equipment-reference"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import { parseFixedAssetApprovalThreshold } from "@/api/http/accounting/parse-fixed-asset-approval-threshold"
import { readFixedAssetJournal } from "@/api/http/accounting/read-fixed-asset-journal"
import { ReadJournalDateClosure } from "@open-base/core/accounting/journal/interface/queries/read-journal-date-closure"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { catalogQuerySchema } from "@/api/http/catalog-query.schema"
import { fixedAssetInputSchema } from "@/api/http/accounting/fixed-asset-input"
import { RecordFixedAsset } from "@open-base/core/accounting/fixed-asset/application/record-fixed-asset"
import { FixedAssetRepository } from "@open-base/core/accounting/fixed-asset/infrastructure/repositories/fixed-asset.repository"

const querySchema = catalogQuerySchema.safeExtend({
  status: z.enum(["pending", "in_service", "disposed", "sold", "withdrawn"]).optional(),
  method: z
    .enum(["straight_line", "declining_balance", "lump_sum", "immediate", "immediate_sme"])
    .optional(),
  organization_unit_id: z.uuid().lowercase().optional(),
  equipment_id: z.uuid().lowercase().optional(),
  municipality: z.string().trim().min(1).max(100).optional(),
})

// @authorization permission - 在籍と固定資産の参照権限を検査し、読んだ版を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("fixed_asset:read")
    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const fixedAssetRepository = new FixedAssetRepository(context)
    const equipmentVisible = isFeatureReadable(c, actor, "equipment")
    if (query.equipment_id && !equipmentVisible) {
      throw new HTTPException(403, { message: "equipment_reference_forbidden" })
    }
    const data = await fixedAssetRepository.list(query)
    return c.json({
      data: equipmentVisible
        ? data
        : data.map((row) =>
            row.equipment || row.correction?.equipment
              ? {
                  ...row,
                  equipment: undefined,
                  correction: row.correction ? { ...row.correction, equipment: undefined } : null,
                  approval_payload: null,
                }
              : row,
          ),
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と固定資産の変更権限を検査し、除却と売却は除却の権限と仕訳の参照権限を求め、基準以上の登録、償却の計算に依る訂正、除却と売却は申請の版を記録した人以外のSystemの承認を求め、組織の単位を保存の前に、締めた期間を同じバッチで確かめる
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", fixedAssetInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const { type } = command.change
    const disposal = type === "disposal_requested" || type === "disposed"
    const actor = await c.var.requireEmployedActor(
      disposal ? "fixed_asset:dispose" : "fixed_asset:write",
      "fixed_asset:read",
    )
    if (type === "disposed") {
      requireReadableFeature(c, actor, {
        key: "journal",
        message: "journal_reference_forbidden",
      })
    }
    const unit = (type === "correction_requested" ? (command.correction ?? command) : command)
      .organization_unit_id
    const context = withRevisionAccess(c, actor)
    const equipment = (type === "correction_requested" ? (command.correction ?? command) : command)
      .equipment
    if (command.equipment || equipment) {
      requireReadableFeature(c, actor, {
        key: "equipment",
        message: "equipment_reference_forbidden",
      })
    }
    const authorizeEquipmentReference = new AuthorizeEquipmentReference(context)
    const closure =
      type === "disposed" && command.disposal
        ? await new ReadJournalDateClosure(context).execute({ date: command.disposal.on })
        : null
    const fixedAssetRepository = new FixedAssetRepository(context)
    const recordFixedAsset = new RecordFixedAsset(context, {
      fixedAssetRepository,
    })
    const result = await recordFixedAsset.execute({
      ...command,
      key: key.data,
      accountId: actor.accountId,
      procedure: c.env.FIXED_ASSET_APPROVAL_PROCEDURE,
      submission: await readRequestSubmission(c, {
        number: "application_number" in command.change ? command.change.application_number : null,
        procedure: c.env.FIXED_ASSET_APPROVAL_PROCEDURE,
      }),
      thresholdYen: parseFixedAssetApprovalThreshold(c.env.FIXED_ASSET_APPROVAL_THRESHOLD_YEN),
      equipmentProof: equipment ? await authorizeEquipmentReference.execute(equipment) : null,
      isOrganizationUnitActive:
        unit !== null &&
        (await new ReadOrganizationUnits(c).isActiveOn(
          unit,
          c.var.businessDateOf(actor.now.toISOString()),
        )),
      isDisposalPeriodClosed: closure !== null && closure.closed_periods.length > 0,
      journal: type === "disposed" ? readFixedAssetJournal(c) : null,
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
