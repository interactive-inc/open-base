import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { parseShareholderCertificatesIssued } from "@/api/http/governance/parse-shareholder-certificates-issued"
import { ShareholderMovementValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-movement.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { RecordShareholderMovement } from "@open-base/core/governance/shareholder/application/record-shareholder-movement"
import { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

const querySchema = z.strictObject({
  id: z.uuid().lowercase().optional(),
  shareholder_id: z.uuid().lowercase().optional(),
  class_id: z.uuid().lowercase().optional(),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
  limit: z.coerce.number().int().min(1).max(100).default(50),
})

// @authorization permission - 在籍と株主名簿の参照権限を検査し、異動を株主か種類で絞って、有効日、行、根拠の書類、決めたことの記録とともに返し、読んだ識別子を監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await c.var.requireEmployedActor("shareholder:read")
    c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const query = c.req.valid("query")
    const shareholderMovementRepository = new ShareholderMovementRepository(context)
    const data = await shareholderMovementRepository.list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主名簿の参照と異動の権限を検査し、人の本人だけが異動を根拠の書類とともに有効日の順に記録し、持株が負になる異動と、種類の持株の合計が有効日の発行済みの総数と合わない異動を拒み、読んだ異動の数を保存と同じバッチで確かめ、譲渡の承認や名義書換の可否は判定しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", ShareholderMovementValue.schema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await c.var.requireEmployedActor("shareholder:movement", "shareholder:read")
    const today = c.var.businessDateOf(actor.now.toISOString())

    const context = withRevisionAccess(c, actor)
    const movementsRepository = new ShareholderMovementRepository(context)
    const classesRepository = new ShareClassRepository(context)
    const shareholdersRepository = new ShareholderRepository(context)
    const recordShareholderMovement = new RecordShareholderMovement(context, {
      movementsRepository,
      classesRepository,
      shareholdersRepository,
    })
    const result = await recordShareholderMovement.execute({
      ...command,
      key: key.data,
      today,
      decidedByHuman: c.var.resolveOperationPrincipal() === "human",
      certificatesIssued: parseShareholderCertificatesIssued(c.env.SHAREHOLDER_CERTIFICATES_ISSUED),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
