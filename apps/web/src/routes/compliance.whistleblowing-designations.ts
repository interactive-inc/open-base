import { zValidator } from "@hono/zod-validator"
import { createFactory } from "hono/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { verifyBearer } from "@/api/http/verify-bearer"
import {
  prepareWhistleblowingManager,
  whistleblowingFailure,
} from "@/api/http/prepare-whistleblowing-actor"
import {
  WHISTLEBLOWING_DESIGNATION_STATUSES,
  whistleblowingDesignationSchema,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing-command"
import { saveWhistleblowingDesignation } from "@open-base/core/compliance/whistleblowing/application/save-whistleblowing-designation"
import { WhistleblowingDesignationRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-designation.repository"

const factory = createFactory<HonoEnv>()
const querySchema = z
  .strictObject({
    id: z.uuid().lowercase().optional(),
    status: z.enum(WHISTLEBLOWING_DESIGNATION_STATUSES).optional(),
    history: z
      .enum(["true", "false"])
      .default("false")
      .transform((value) => value === "true"),
    offset: z.coerce.number().int().min(0).max(100000).default(0),
    limit: z.coerce.number().int().min(1).max(100).default(50),
  })
  .refine((query) => !query.history || query.id !== undefined)

// @authorization permission - 在籍と指定の参照権限を検査し、指定の版を記録した人と時刻とともに返し、案の版には申請に回す本文を添え、通報の中身は含めない
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", querySchema),
  async (c) => {
    const actor = await prepareWhistleblowingManager(c, "whistleblowing:designation:read")
    const query = c.req.valid("query")
    const data = await new WhistleblowingDesignationRepository(actor).list(query)
    return c.json({
      data,
      next_offset: data.length === query.limit ? query.offset + query.limit : null,
    })
  },
)

// @authorization permission - 在籍と指定の変更の権限を検査して人の本人だけが案と解除の案を書き、指定と解除はSystemの申請で案を書いた人とも代理とも異なる人の承認を同じバッチで照合し、受諾は権限ではなく指定された本人であることで許す
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", whistleblowingDesignationSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().safeParse(c.req.header("idempotency-key"))
    if (!key.success) throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    const actor = await prepareWhistleblowingManager(
      c,
      command.change.type === "acknowledged" ? "acknowledge" : "whistleblowing:designation:write",
    )
    const result = await saveWhistleblowingDesignation(
      { designations: new WhistleblowingDesignationRepository(actor) },
      command,
      key.data,
      actor.designation,
    )
    if (typeof result === "string") whistleblowingFailure(result)
    return c.json(result)
  },
)
