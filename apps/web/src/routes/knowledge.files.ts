import { ApplicationError } from "@open-base/core/lib/errors"
import { toHttpException } from "@/lib/to-http-exception"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { zValidator } from "@hono/zod-validator"
import { factory } from "@/api/http/factory"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { hiddenProjectIds } from "@/api/http/knowledge/hidden-project-ids"
import { verifyBearer } from "@/api/http/auth/verify-bearer"
import { areFileLinksKnown } from "@/api/http/knowledge/are-file-links-known"
import { fileInputSchema } from "@/api/http/knowledge/file-input"
import { fileQuerySchema } from "@/api/http/knowledge/file-query"
import { permittedFileLinkTypes } from "@/api/http/knowledge/permitted-file-link-types"
import { readVisibleFileLinkTypes } from "@/api/http/knowledge/read-visible-file-link-types"
import { requireFileLinkAccess } from "@/api/http/knowledge/require-file-link-access"
import { SearchFileContents } from "@open-base/core/knowledge/file/interface/queries/search-file-contents"
import { RecordFile } from "@open-base/core/knowledge/file/application/record-file"
import { FileRepository } from "@open-base/core/knowledge/file/infrastructure/repositories/file.repository"

// @authorization permission - 在籍と、付いた記録のどれか一つを読む権限を検査し、読める種類の付け先だけを返す。読めないファイルは無いファイルと同じに断り、読んだファイルの識別子と版だけを監査に残す
export const GET = factory.createHandlers(
  verifyBearer,
  zValidator("query", fileQuerySchema),
  async (c) => {
    const query = c.req.valid("query")
    const actor = await requireFileLinkAccess(
      c,
      "read",
      "link" in query
        ? [query.link.type]
        : "id" in query
          ? (await readVisibleFileLinkTypes(c, query.id)).visible
          : permittedFileLinkTypes(c, c.var.permissions, "read"),
    )
    const context = withRevisionAccess(c, actor)
    const fileRepository = new FileRepository(context)
    const visibleTypes = permittedFileLinkTypes(c, actor.permissionKeys, "read")
    const term = "content" in query ? query.content : undefined
    const limit = term ? Math.min(query.limit, SearchFileContents.limit) : query.limit
    const candidates = await fileRepository.list({
      history: false,
      ...query,
      visibleTypes,
      hiddenProjectIds,
      limit,
      textBytes: term ? SearchFileContents.bytes : undefined,
    })
    const searchContents = new SearchFileContents(context)
    const matches = term
      ? await searchContents.execute({
          term,
          candidates,
          visibleTypes,
          hiddenProjectIds,
          storage: c,
        })
      : null
    if (matches instanceof ApplicationError) {
      throw toHttpException(matches)
    }
    return c.json({
      data: matches ? candidates.filter((file) => matches.has(file.id)) : candidates,
      next_offset: candidates.length === limit ? query.offset + limit : null,
    })
  },
)

// @authorization permission - 在籍と、作るときは付ける記録の全て、直すときは付いた記録の全てを直す権限を検査する。読めないファイルは無いファイルと同じに断り、本人が預けて、まだどの記録にも紐付いていない添付だけを受け付ける
export const POST = factory.createHandlers(
  verifyBearer,
  zValidator("json", fileInputSchema),
  async (c) => {
    const command = c.req.valid("json")
    const key = z.uuid().lowercase().safeParse(c.req.header("idempotency-key"))
    if (!key.success) {
      throw new HTTPException(400, { message: "UUID Idempotency-Key required" })
    }
    const actor = await requireFileLinkAccess(
      c,
      "write",
      command.expected_revision === 0
        ? command.links.map((link) => link.type)
        : (await readVisibleFileLinkTypes(c, command.id)).all,
    )
    const context = withRevisionAccess(c, actor)
    const fileRepository = new FileRepository(context)
    const recordFile = new RecordFile(context, { fileRepository })
    const result = await recordFile.execute({
      ...command,
      key: key.data,
      hiddenProjectIds,
      writableTypes: permittedFileLinkTypes(c, actor.permissionKeys, "write"),
      areLinkedRecordsKnown: await areFileLinksKnown(context, command.links),
    })
    if (result instanceof ApplicationError) {
      throw toHttpException(result)
    }
    return c.json(result)
  },
)
