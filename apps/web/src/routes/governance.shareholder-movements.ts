import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import { prepareShareholderActor, shareholderFailure } from "@/api/http/prepare-shareholder-actor"
import { shareholderMovementCommandSchema } from "@open-base/core/governance/shareholder/domain/shareholder-command"
import { recordShareholderMovement } from "@open-base/core/governance/shareholder/application/record-shareholder-movement"
import { ShareClassRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/share-class.repository"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"

const factory = createFactory<HonoEnv>()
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
    const actor = await prepareShareholderActor(c, "shareholder:read")
    const query = c.req.valid("query")
    const data = await new ShareholderMovementRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と株主名簿の参照と異動の権限を検査し、人の本人だけが異動を根拠の書類とともに有効日の順に記録し、持株が負になる異動と、種類の持株の合計が有効日の発行済みの総数と合わない異動を拒み、読んだ異動の数を保存と同じバッチで確かめ、譲渡の承認や名義書換の可否は判定しない
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", shareholderMovementCommandSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareShareholderActor(c, "shareholder:movement")
    const result = await recordShareholderMovement(
      {
        movements: new ShareholderMovementRepository(actor),
        classes: new ShareClassRepository(actor),
        shareholders: new ShareholderRepository(actor),
      },
      command,
      key.data,
      {
        today: actor.today,
        decidedByHuman: actor.human,
        certificatesIssued: actor.certificatesIssued(),
      },
    )
    if (typeof result === "string") shareholderFailure(result)
    return c.json(result)
  },
)
