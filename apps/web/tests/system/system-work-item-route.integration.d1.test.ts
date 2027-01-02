import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { HTTPException } from "hono/http-exception"
import { SystemSignedInSessionChannel } from "@/api/http/auth/system-signed-in-session-channel"
import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { createContext } from "@open-base/core/lib/database/create-context"
import { systemDatabaseMiddleware } from "@tests/system/system-database-middleware.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"
import { expect, onTestFinished, test, vi } from "vitest"
import { createSystemWorkTestFixture } from "@tests/system/create-system-work-test-fixture.test-support"
import { systemFactory } from "@/api/http/system/system-factory"
import { SystemHTTPException } from "@/api/http/system/errors"
import { SystemAccessTokenAdapter } from "@open-base/core/access/identity/infrastructure/adapters/system-access-token.adapter"
import { POST as CREATE, GET as LIST } from "@/routes/work.tasks"
import { GET as DETAIL, DELETE as REMOVE } from "@/routes/work.tasks.$task"
import { GET as HISTORY } from "@/routes/work.tasks.$task.history"
import { GET as EVIDENCE } from "@/routes/work.tasks.$task.evidence.$attachmentId"
import { POST as ACCEPT } from "@/routes/work.tasks.$task.accept"
import { POST as SUBMIT } from "@/routes/work.tasks.$task.results"
import { POST as APPROVE } from "@/routes/work.tasks.$task.approve"
import { POST as RETURN } from "@/routes/work.tasks.$task.return"
import { POST as HANDOVER } from "@/routes/work.tasks.$task.handovers"
import { POST as RECEIVE } from "@/routes/work.tasks.$task.handovers.accept"
import { POST as DECLINE } from "@/routes/work.tasks.$task.handovers.decline"
import { POST as CANCEL } from "@/routes/work.tasks.$task.cancel"
import { POST as UPLOAD } from "@/routes/system.attachments"
import { workCommandResponseSchema } from "@/api/http/work/work-command-response.schema"
import { workItemSchema } from "@/api/http/work/work-item.schema"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"
import { createAttachmentUpload } from "@tests/system/create-attachment-upload.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { wholeEncryptedAttachment } from "@tests/system/whole-encrypted-attachment.test-support"
import { z } from "zod"

/** 作業の一覧の一頁。続きがあれば、最後の作業の番号を nextCursor で返す。 */
const workListResponseSchema = z.strictObject({
  workItems: z.array(workItemSchema).max(50),
  nextCursor: z.uuid().nullable(),
})

/** 一つの作業の版の一頁。 */
const workHistoryResponseSchema = z.strictObject({
  revisions: z.array(workItemSchema).max(50),
  nextRevision: z.number().int().positive().nullable(),
})

async function fixture() {
  const f = await createSystemWorkTestFixture()
  const bucket = new SystemAttachmentTestBucket()
  const secret = "system-work-api-test-secret"
  const app = systemFactory
    .createApp()
    .use("*", systemDatabaseMiddleware)
    .use("*", async (c, next) => {
      c.set("now", () => f.clock.now)
      c.set("auditContext", f.requestAudit)
      await next()
    })
    .onError((error, c) =>
      error instanceof SystemHTTPException
        ? c.json({ error: error.code }, error.status)
        : error instanceof HTTPException
          ? error.getResponse()
          : c.json({ error: "internal" }, 500),
    )
    .post("/work/tasks", ...CREATE)
    .get("/work/tasks", ...LIST)
    .get("/work/tasks/:task", ...DETAIL)
    .delete("/work/tasks/:task", ...REMOVE)
    .get("/work/tasks/:task/history", ...HISTORY)
    .get("/work/tasks/:task/evidence/:attachmentId", ...EVIDENCE)
    .post("/work/tasks/:task/accept", ...ACCEPT)
    .post("/work/tasks/:task/results", ...SUBMIT)
    .post("/work/tasks/:task/approve", ...APPROVE)
    .post("/work/tasks/:task/return", ...RETURN)
    .post("/work/tasks/:task/handovers", ...HANDOVER)
    .post("/work/tasks/:task/handovers/accept", ...RECEIVE)
    .post("/work/tasks/:task/handovers/decline", ...DECLINE)
    .post("/work/tasks/:task/cancel", ...CANCEL)
    .post("/system/attachments", ...UPLOAD)
  const headers = new Map<string, Record<string, string>>()
  for (const account of [
    "45712a13-6a79-4dff-b2b0-d518052d6101",
    "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    "86bb9cb9-9f16-4b64-865d-2e7954cf484d",
    "28689052-c77f-42e5-8f85-1b461d9f5514",
    "282b84eb-787d-4655-a88b-c072960fc970",
  ]) {
    const token = await new SystemAccessTokenAdapter(createContext(f.db)).issue({
      accountId: new AccountIdValue({ value: account }).value,
      tokenVersion: 0,
      ...(account === "caf47224-b967-45fd-85b2-8d67e7bdd8c9"
        ? { machineCredentialId: "087f472e-41a4-42b5-a66f-c625597754b0" }
        : {}),
      secret,
      now: new Date(f.claims(account).issuedAtMs),
    })
    if (token instanceof Error) {
      throw token
    }
    headers.set(account, {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      ...(f.stepUpTokens.has(account)
        ? { "x-system-step-up": f.stepUpTokens.get(account) ?? "" }
        : {}),
    })
  }
  function request(path: string, init: RequestInit = {}, browserAccount?: string) {
    const env = {
      DB: f.db,
      JWT_SECRET: secret,
      ATTACHMENTS: bucket as unknown as R2Bucket,
      ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
      ATTACHMENT_SCAN_NOT_CONFIGURED: "true",
    }
    if (!browserAccount) {
      return app.request(path, init, env)
    }
    const at = f.clock.now
    return app.request(
      path,
      init,
      new SystemSignedInSessionChannel({ env }).attach({
        accountId: browserAccount,
        sessionId: crypto.randomUUID(),
        method: "passkey",
        authenticatedAt: at,
        createdAt: at,
        expiresAt: new Date(at.getTime() + 3600000),
        accountTokenVersion: 0,
      }),
    )
  }
  const command = {
    id: crypto.randomUUID(),
    commandId: crypto.randomUUID(),
    expectedRevision: 0,
    reason: "依頼する",
    title: "資料の確認",
    instructions: "根拠をまとめる",
    acceptanceCriteria: "人が根拠と結論を確認する",
    assigneeAccountId: "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    dueAt: null,
    previousRevisionId: null,
  }
  function post(path: string, body: unknown, account = "45712a13-6a79-4dff-b2b0-d518052d6101") {
    const browser = /\/(approve|return)$/.test(path) && f.stepUpTokens.has(account)
    const selected = new Headers(headers.get(account))
    if (browser) {
      selected.delete("authorization")
      selected.set("sec-fetch-site", "same-origin")
    }
    return request(
      path,
      {
        method: "POST",
        headers: selected,
        body: JSON.stringify(body),
      },
      browser ? account : undefined,
    )
  }
  function operation(expectedRevision: number, extra: Record<string, unknown> = {}) {
    return { commandId: crypto.randomUUID(), expectedRevision, reason: "確認した", ...extra }
  }
  async function create() {
    const response = await post("/work/tasks", command)
    expect(response.status).toBe(201)
    return workCommandResponseSchema.parse(await response.json()).workItem
  }
  async function submit(evidence: ReadonlyArray<{ attachmentId: string; sha256: string }> = []) {
    await create()
    expect(
      (
        await post(
          `/work/tasks/${command.id}/accept`,
          operation(1),
          "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
        )
      ).status,
    ).toBe(201)
    const response = await post(
      `/work/tasks/${command.id}/results`,
      operation(2, { result: { summary: "確認用の成果", evidence } }),
      "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    )
    expect(response.status).toBe(201)
    return workCommandResponseSchema.parse(await response.json()).workItem
  }
  return { ...f, bucket, headers, request, post, operation, create, submit, command }
}

test("同じ命令が照会の間に保存されても、遅れた再送は競合にせず保存済みの版を返す", async () => {
  const f = await fixture()
  const findCurrent = SystemWorkItemRepository.prototype.findCurrent
  /** 遅れた方が今の版を読む直前に、先の要求を保存し終える。 */
  const race = async (send: () => Response | Promise<Response>) => {
    const first: number[] = []
    const spy = vi
      .spyOn(SystemWorkItemRepository.prototype, "findCurrent")
      .mockImplementationOnce(async function (this: SystemWorkItemRepository, ...input) {
        first.push((await send()).status)
        return findCurrent.apply(this, input)
      })
    try {
      const late = await send()
      return [...first, late.status]
    } finally {
      spy.mockRestore()
    }
  }
  expect(await race(() => f.post("/work/tasks", f.command))).toEqual([201, 200])
  const accept = f.operation(1)
  expect(
    await race(() =>
      f.post(`/work/tasks/${f.command.id}/accept`, accept, "caf47224-b967-45fd-85b2-8d67e7bdd8c9"),
    ),
  ).toEqual([201, 200])
})

test("APIは同時再送を一件に集約し、別の内容・別のactor・旧版を拒否する", async () => {
  const f = await fixture()
  const responses = await Promise.all([
    f.post("/work/tasks", f.command),
    f.post("/work/tasks", f.command),
  ])
  expect(responses.map((r) => r.status).toSorted((left, right) => left - right)).toEqual([200, 201])
  expect((await f.post("/work/tasks", { ...f.command, title: "別内容" })).status).toBe(409)
  expect(
    (await f.post("/work/tasks", f.command, "28689052-c77f-42e5-8f85-1b461d9f5514")).status,
  ).toBe(409)
  expect(
    (
      await f.post(
        `/work/tasks/${f.command.id}/accept`,
        f.operation(1),
        "28689052-c77f-42e5-8f85-1b461d9f5514",
      )
    ).status,
  ).toBe(404)
  const competing = await Promise.all([
    f.post(
      `/work/tasks/${f.command.id}/accept`,
      f.operation(1),
      "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    ),
    f.post(
      `/work/tasks/${f.command.id}/accept`,
      f.operation(1),
      "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    ),
  ])
  expect(competing.map((r) => r.status).toSorted((left, right) => left - right)).toEqual([201, 409])
  expect(
    await f.db
      .prepare("SELECT count(*) AS total FROM task_revisions")
      .first<Record<string, unknown>>(),
  ).toEqual({
    total: 2,
  })
})

test("要求の途中で時計が進んでも、版と監査の時刻は同じになる", async () => {
  const f = await fixture()
  const start = f.clock.now.getTime()
  let elapsed = 0
  Object.defineProperty(f.clock, "now", { get: () => new Date(start + elapsed++) })
  await f.submit()
  expect(
    await f.db
      .prepare(
        `SELECT count(*) AS total, sum(audit.occurred_at <> revision.recorded_at) AS drifted
        FROM task_revisions revision JOIN system_audit_events audit ON audit.event_id = revision.audit_event_id`,
      )
      .first<Record<string, unknown>>(),
  ).toEqual({ total: 3, drifted: 0 })
})

test("AI成果を独立した人が再認証して確認し、完了後は変更できない", async () => {
  const f = await fixture()
  const submitted = await f.submit()
  const approval = f.operation(3, {
    resultId: submitted.result?.id,
    resultDigest: submitted.result?.digest,
  })
  expect(
    (
      await f.post(
        `/work/tasks/${f.command.id}/approve`,
        approval,
        "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
      )
    ).status,
  ).toBe(403)
  const account = "45712a13-6a79-4dff-b2b0-d518052d6101"
  for (const action of ["approve", "return"]) {
    const denied = await f.request(`/work/tasks/${f.command.id}/${action}`, {
      method: "POST",
      headers: { ...f.headers.get(account), "sec-fetch-site": "same-origin" },
      body: JSON.stringify(approval),
    })
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({
      code: "decision_requires_browser",
      decision_url: expect.stringContaining("/decisions/tasks/" + f.command.id),
    })
  }
  const plain = new Headers(f.headers.get(account))
  plain.delete("x-system-step-up")
  plain.delete("authorization")
  plain.set("sec-fetch-site", "same-origin")
  expect(
    (
      await f.request(
        `/work/tasks/${f.command.id}/approve`,
        {
          method: "POST",
          headers: plain,
          body: JSON.stringify(approval),
        },
        account,
      )
    ).status,
  ).toBe(403)
  const inbox = async (who: string) => {
    const result = await f.request("/work/tasks?inbox=true", { headers: f.headers.get(who) })
    expect(result.status).toBe(200)
    return workListResponseSchema.parse(await result.json()).workItems
  }
  expect(await inbox(account)).toMatchObject([{ id: f.command.id, state: "review_pending" }])
  expect(await inbox(f.command.assigneeAccountId)).toEqual([])
  const response = await f.post(`/work/tasks/${f.command.id}/approve`, approval)
  expect(await inbox(account)).toEqual([])
  expect(response.status).toBe(201)
  expect(workCommandResponseSchema.parse(await response.json()).workItem.state).toBe("completed")
  expect((await f.post(`/work/tasks/${f.command.id}/approve`, approval)).status).toBe(200)
  expect((await f.post(`/work/tasks/${f.command.id}/cancel`, f.operation(4))).status).toBe(409)
  expect(
    (
      await f.request(`/work/tasks/${f.command.id}`, {
        headers: f.headers.get("28689052-c77f-42e5-8f85-1b461d9f5514"),
      })
    ).status,
  ).toBe(404)
  const history = await f.request(`/work/tasks/${f.command.id}/history?limit=2`, {
    headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"),
  })
  expect(workHistoryResponseSchema.parse(await history.json()).nextRevision).toBe(2)
  const listing = await f.request("/work/tasks", {
    headers: f.headers.get("28689052-c77f-42e5-8f85-1b461d9f5514"),
  })
  expect(workListResponseSchema.parse(await listing.json()).workItems).toEqual([])
})

test("差戻しは前の成果を保持し、新しい成果の確認に古いdigestを使えない", async () => {
  const f = await fixture()
  const submitted = await f.submit()
  const oldResult = { resultId: submitted.result?.id, resultDigest: submitted.result?.digest }
  expect(
    (await f.post(`/work/tasks/${f.command.id}/return`, f.operation(3, oldResult))).status,
  ).toBe(201)
  const response = await f.post(
    `/work/tasks/${f.command.id}/results`,
    f.operation(4, { result: { summary: "修正した成果", evidence: [] } }),
    "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
  )
  expect(response.status).toBe(201)
  const updated = workCommandResponseSchema.parse(await response.json()).workItem
  expect(
    (await f.post(`/work/tasks/${f.command.id}/approve`, f.operation(5, oldResult))).status,
  ).toBe(409)
  expect(
    (
      await f.post(
        `/work/tasks/${f.command.id}/approve`,
        f.operation(5, { resultId: updated.result?.id, resultDigest: updated.result?.digest }),
      )
    ).status,
  ).toBe(201)
})

test("引き継ぎ先は辞退も受領も選べ、責任と閲覧は受領時に切り替わる", async () => {
  const f = await fixture()
  await f.create()
  const request = await f.post(
    `/work/tasks/${f.command.id}/handovers`,
    f.operation(1, { toAccountId: "86bb9cb9-9f16-4b64-865d-2e7954cf484d" }),
  )
  expect(request.status).toBe(201)
  const offered = workCommandResponseSchema.parse(await request.json()).workItem
  expect(
    (
      await f.post(
        `/work/tasks/${f.command.id}/accept`,
        f.operation(2),
        "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
      )
    ).status,
  ).toBe(409)
  expect(
    (
      await f.post(
        `/work/tasks/${f.command.id}/handovers/accept`,
        f.operation(2, { handoverId: offered.handover?.id }),
        "28689052-c77f-42e5-8f85-1b461d9f5514",
      )
    ).status,
  ).toBe(404)
  expect(
    (
      await f.post(
        `/work/tasks/${f.command.id}/handovers/decline`,
        f.operation(2, { handoverId: offered.handover?.id }),
        "86bb9cb9-9f16-4b64-865d-2e7954cf484d",
      )
    ).status,
  ).toBe(201)
  const retry = await f.post(
    `/work/tasks/${f.command.id}/handovers`,
    f.operation(3, { toAccountId: "86bb9cb9-9f16-4b64-865d-2e7954cf484d" }),
  )
  const next = workCommandResponseSchema.parse(await retry.json()).workItem
  expect(
    (
      await f.post(
        `/work/tasks/${f.command.id}/handovers/accept`,
        f.operation(4, { handoverId: next.handover?.id }),
        "86bb9cb9-9f16-4b64-865d-2e7954cf484d",
      )
    ).status,
  ).toBe(201)
  expect(
    (
      await f.request(`/work/tasks/${f.command.id}/history`, {
        headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"),
      })
    ).status,
  ).toBe(404)
  expect(
    (
      await f.post(
        `/work/tasks/${f.command.id}/cancel`,
        f.operation(5),
        "86bb9cb9-9f16-4b64-865d-2e7954cf484d",
      )
    ).status,
  ).toBe(201)
})

test("引き継ぎを辞退した人の再送には、参加者から外れた後も辞退した版を返す", async () => {
  const f = await fixture()
  await f.create()
  const receiver = "86bb9cb9-9f16-4b64-865d-2e7954cf484d"
  const handover = await f.post(
    `/work/tasks/${f.command.id}/handovers`,
    f.operation(1, { toAccountId: receiver }),
  )
  const offered = workCommandResponseSchema.parse(await handover.json()).workItem
  const decline = f.operation(2, { handoverId: offered.handover?.id })
  const send = (account: string) =>
    f.post(`/work/tasks/${f.command.id}/handovers/decline`, decline, account)

  const declined = await send(receiver)
  expect(declined.status).toBe(201)
  const resent = await send(receiver)
  expect(resent.status).toBe(200)
  expect(workCommandResponseSchema.parse(await resent.json()).workItem).toEqual(
    workCommandResponseSchema.parse(await declined.json()).workItem,
  )

  // 辞退した版だけを返し、その後の依頼は見せない。
  expect(
    (await f.request(`/work/tasks/${f.command.id}`, { headers: f.headers.get(receiver) })).status,
  ).toBe(404)
  expect((await send("28689052-c77f-42e5-8f85-1b461d9f5514")).status).toBe(404)
})

test("両当事者が失権した引き継ぎを管理者が復旧し、新しい人の受領まで責任を維持する", async () => {
  const f = await fixture()
  await f.create()
  const path = `/work/tasks/${f.command.id}/handovers`
  const first = await f.post(
    path,
    f.operation(1, { toAccountId: "86bb9cb9-9f16-4b64-865d-2e7954cf484d" }),
  )
  expect(first.status).toBe(201)
  const original = workCommandResponseSchema.parse(await first.json()).workItem
  expect(
    (await f.post(path, f.operation(2, { toAccountId: "28689052-c77f-42e5-8f85-1b461d9f5514" })))
      .status,
  ).toBe(409)
  expect(
    (
      await f.post(
        path,
        f.operation(2, { toAccountId: "28689052-c77f-42e5-8f85-1b461d9f5514", recovery: true }),
      )
    ).status,
  ).toBe(400)
  await execSql(
    f.db,
    "DELETE FROM system_iam_role_permissions WHERE role_id IN (SELECT id FROM system_iam_roles WHERE key IN ('role:owner','role:recipient'))",
  )
  const replacement = await f.post(
    path,
    f.operation(2, { toAccountId: "28689052-c77f-42e5-8f85-1b461d9f5514" }),
    "282b84eb-787d-4655-a88b-c072960fc970",
  )
  expect(replacement.status).toBe(201)
  const pending = workCommandResponseSchema.parse(await replacement.json()).workItem
  expect(String(pending.accountable.accountId)).toBe("45712a13-6a79-4dff-b2b0-d518052d6101")
  expect(pending.recovery).toBe(true)
  expect(pending.handover?.id).not.toBe(original.handover?.id)
  expect(
    (
      await f.post(
        `${path}/accept`,
        f.operation(3, { handoverId: original.handover?.id }),
        "28689052-c77f-42e5-8f85-1b461d9f5514",
      )
    ).status,
  ).toBe(409)
  const received = await f.post(
    `${path}/accept`,
    f.operation(3, { handoverId: pending.handover?.id }),
    "28689052-c77f-42e5-8f85-1b461d9f5514",
  )
  expect(received.status).toBe(201)
  expect(
    String(workCommandResponseSchema.parse(await received.json()).workItem.accountable.accountId),
  ).toBe("28689052-c77f-42e5-8f85-1b461d9f5514")
  const history = await (
    await f.authorized("282b84eb-787d-4655-a88b-c072960fc970")
  ).repository.history({
    id: f.command.id,
    after: 0,
    limit: 50,
  })
  if (history instanceof Error) {
    throw history
  }
  expect(history.map((entry) => entry.handover?.to.accountId.toString() ?? null)).toEqual([
    null,
    "86bb9cb9-9f16-4b64-865d-2e7954cf484d",
    "28689052-c77f-42e5-8f85-1b461d9f5514",
    null,
  ])
})

test("未認証、主体の偽装、machine依頼、入力の余分な項目を公開APIで拒否する", async () => {
  const f = await fixture()
  expect((await f.request("/work/tasks")).status).toBe(401)
  expect(
    (await f.post("/work/tasks", f.command, "caf47224-b967-45fd-85b2-8d67e7bdd8c9")).status,
  ).toBe(403)
  expect(
    (
      await f.post("/work/tasks", {
        ...f.command,
        actor: { accountId: "282b84eb-787d-4655-a88b-c072960fc970" },
      })
    ).status,
  ).toBe(400)
  expect((await f.post("/work/tasks", { ...f.command, assigneeAccountId: "missing" })).status).toBe(
    400,
  )
  expect(
    (await f.post("/work/tasks", { ...f.command, previousRevisionId: crypto.randomUUID() })).status,
  ).toBe(409)
  expect(
    await f.db.prepare("SELECT count(*) AS total FROM tasks").first<Record<string, unknown>>(),
  ).toEqual({
    total: 0,
  })
})

async function evidenceFixture(
  file = { name: "evidence.pdf", type: "application/pdf", content: "%PDF-1.7 確認の根拠" },
) {
  const f = await fixture()
  const upload = await f.request(
    ...createAttachmentUpload("/system/attachments", file, {
      authorization: f.headers.get("caf47224-b967-45fd-85b2-8d67e7bdd8c9")?.authorization ?? "",
    }),
  )
  expect(upload.status).toBe(201)
  const uploaded = await upload.json()
  if (
    typeof uploaded !== "object" ||
    uploaded === null ||
    !("id" in uploaded) ||
    typeof uploaded.id !== "string" ||
    !("sha256" in uploaded) ||
    typeof uploaded.sha256 !== "string"
  ) {
    throw new Error("upload response invalid")
  }
  const submitted = await f.submit([{ attachmentId: uploaded.id, sha256: uploaded.sha256 }])
  const path = `/work/tasks/${f.command.id}/evidence/${uploaded.id}`
  return {
    ...f,
    uploaded: { id: uploaded.id, sha256: uploaded.sha256 },
    submitted,
    plaintext: file.content,
    path,
  }
}

test("証拠の本文を参加者だけに開示し、内容と版を開示監査へ結び付ける", async () => {
  const f = await evidenceFixture()
  expect(
    (await f.request(f.path, { headers: f.headers.get("28689052-c77f-42e5-8f85-1b461d9f5514") }))
      .status,
  ).toBe(404)
  const response = await f.request(f.path, {
    headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"),
  })
  expect(response.status).toBe(200)
  expect(await response.text()).toBe(f.plaintext)
  const row = await f.db
    .prepare(
      "SELECT metadata_json FROM system_audit_events WHERE action='system.work.evidence.read'",
    )
    .first<{ metadata_json: string }>()
  expect(JSON.parse(row?.metadata_json ?? "null")).toEqual({
    attachmentId: f.uploaded.id,
    sha256: f.uploaded.sha256,
    byteSize: new TextEncoder().encode(f.plaintext).byteLength,
    revision: 3,
    request_id: expect.any(String),
  })
})

test("結んだ後の検査で断られた証拠は、参加者にも渡さず開示監査も残さない", async () => {
  const f = await evidenceFixture()
  await execSql(
    f.db,
    `UPDATE system_attachments SET scan_state='pending', scanned_at=NULL;
     UPDATE system_attachments SET scan_state='infected', scanned_at=1;`,
  )
  const response = await f.request(f.path, {
    headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"),
  })
  expect(response.status).toBe(503)
  expect(await response.text()).not.toContain(f.plaintext)
  expect(
    await f.db
      .prepare(
        "SELECT count(*) AS total FROM system_audit_events WHERE action='system.work.evidence.read'",
      )
      .first<Record<string, unknown>>(),
  ).toEqual({ total: 0 })
})

test.each([
  {
    name: "evidence.html",
    type: "text/html",
    content: "<!doctype html><script>document.title = 'ran'</script>",
  },
  {
    name: "evidence.svg",
    type: "image/svg+xml",
    content: `<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>`,
  },
])("証拠の$typeは、画面の中で動かない見出しで返す", async (file) => {
  const f = await evidenceFixture(file)
  const response = await f.request(f.path, {
    headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"),
  })
  expect(response.status).toBe(200)
  expect(Object.fromEntries(response.headers)).toMatchObject({
    "content-type": "application/octet-stream",
    "content-disposition": `attachment; filename*=UTF-8''${file.name}`,
    "content-security-policy": "sandbox",
    "x-content-type-options": "nosniff",
    "cache-control": "private, no-store, no-transform",
    "x-attachment-content-type": file.type,
  })
  expect(await response.text()).toBe(file.content)
})

test("証拠も途中から読め、読んだ範囲を開示監査に残す", async () => {
  const f = await evidenceFixture({
    name: "evidence.txt",
    type: "text/plain",
    content: "0123456789",
  })
  const read = (range: string) =>
    f.request(f.path, {
      headers: { ...f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"), range },
    })
  const part = await read("bytes=-3")
  expect(part.status).toBe(206)
  expect(part.headers.get("content-range")).toBe("bytes 7-9/10")
  expect(await part.text()).toBe("789")
  expect((await read("bytes=10-")).status).toBe(416)
  expect(
    await f.db
      .prepare(
        `SELECT json_extract(metadata_json, '$.range') AS range FROM system_audit_events
         WHERE action = 'system.work.evidence.read'`,
      )
      .all(),
  ).toMatchObject({ results: [{ range: "bytes 7-9/10" }] })
})

test("本体を丸ごと暗号化していた頃に結んだ証拠も読める", async () => {
  const f = await evidenceFixture({
    name: "evidence.txt",
    type: "text/plain",
    content: new TextDecoder().decode(wholeEncryptedAttachment.plaintext),
  })
  expect(f.uploaded.sha256).toBe(wholeEncryptedAttachment.plaintextSha256)
  await f.db
    .prepare(
      `UPDATE system_attachments SET wrapped_dek = ?1, wrapped_dek_iv = ?2, content_iv = ?3, kek_version = ?4
       WHERE id = ?5`,
    )
    .bind(
      wholeEncryptedAttachment.wrappedDek,
      wholeEncryptedAttachment.wrappedDekIv,
      wholeEncryptedAttachment.contentIv,
      wholeEncryptedAttachment.kekVersion,
      f.uploaded.id,
    )
    .run()
  await f.bucket.put(`att/${f.uploaded.id}`, wholeEncryptedAttachment.ciphertext)
  const response = await f.request(f.path, {
    headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"),
  })
  expect(response.status).toBe(200)
  expect(await response.text()).toBe(f.plaintext)
})

test("数百件の証拠を一度に提出でき、差し戻しの後の出し直しと承認まで進む", async () => {
  const f = await fixture()
  const worker = "caf47224-b967-45fd-85b2-8d67e7bdd8c9"
  const attachments = await insertPendingAttachments(f.db, {
    count: 600,
    ownerAccountId: worker,
    at: f.clock.now,
  })
  const evidence = attachments.map((item) => ({
    attachmentId: item.attachment_id,
    sha256: item.sha256,
  }))
  const path = `/work/tasks/${f.command.id}`
  const reviewed = (item: z.infer<typeof workItemSchema>) => ({
    resultId: item.result?.id,
    resultDigest: item.result?.digest,
  })
  const returned = f.operation(3, reviewed(await f.submit(evidence.slice(0, -1))))
  expect((await f.post(`${path}/return`, returned)).status).toBe(201)
  expect((await f.post(`${path}/return`, returned)).status).toBe(200)
  const resubmitted = f.operation(4, { result: { summary: "一件足した成果", evidence } })
  const saved = await f.post(`${path}/results`, resubmitted, worker)
  expect(saved.status).toBe(201)
  const approval = f.operation(
    5,
    reviewed(workCommandResponseSchema.parse(await saved.json()).workItem),
  )
  expect((await f.post(`${path}/approve`, approval)).status).toBe(201)
  const detail = await f.request(path, { headers: f.headers.get(worker) })
  expect(
    z.strictObject({ workItem: workItemSchema }).parse(await detail.json()).workItem.result
      ?.evidence,
  ).toHaveLength(evidence.length)
  expect(
    await f.db
      .prepare(
        `SELECT count(*) AS claimed, sum(attachment.status = 'linked') AS linked
        FROM task_evidence claim JOIN system_attachments attachment ON attachment.id = claim.attachment_id`,
      )
      .first<Record<string, unknown>>(),
  ).toEqual({ claimed: evidence.length, linked: evidence.length })
})

test("監査に残せないほど多い証拠は、何も結ばずに断る", async () => {
  const f = await fixture()
  const worker = "caf47224-b967-45fd-85b2-8d67e7bdd8c9"
  const attachments = await insertPendingAttachments(f.db, {
    count: 2_000,
    ownerAccountId: worker,
    at: f.clock.now,
  })
  const evidence = attachments.map((item) => ({
    attachmentId: item.attachment_id,
    sha256: item.sha256,
  }))
  const path = `/work/tasks/${f.command.id}`
  await f.create()
  expect((await f.post(`${path}/accept`, f.operation(1), worker)).status).toBe(201)
  const result = { summary: "多すぎる成果", evidence }
  const refused = await f.post(`${path}/results`, f.operation(2, { result }), worker)
  expect(refused.status).toBe(413)
  expect(await refused.json()).toEqual({ error: "work_item_too_large" })
  expect(
    await f.db
      .prepare("SELECT count(*) AS linked FROM system_attachments WHERE status = 'linked'")
      .first("linked"),
  ).toBe(0)
})

test("復号中に責任・権限・添付が変わった場合は証拠を返さず開示監査も残さない", async () => {
  const closed = vi.spyOn(ReadableStreamBYOBReader.prototype, "cancel")
  onTestFinished(() => closed.mockRestore())
  for (const changed of ["permission", "work", "attachment"]) {
    const f = await evidenceFixture()
    const get = f.bucket.get.bind(f.bucket)
    f.bucket.get = async (key, options) => {
      const object = await get(key, options)
      if (changed === "permission") {
        await execSql(
          f.db,
          "DELETE FROM system_iam_role_permissions WHERE role_id=(SELECT id FROM system_iam_roles WHERE key='role:owner')",
        )
      }
      if (changed === "attachment") {
        await execSql(f.db, "UPDATE system_attachments SET file_name='changed.pdf'")
      }
      if (changed === "work") {
        expect(
          (
            await f.post(
              `/work/tasks/${f.command.id}/handovers`,
              f.operation(3, { toAccountId: "86bb9cb9-9f16-4b64-865d-2e7954cf484d" }),
            )
          ).status,
        ).toBe(201)
      }
      return object
    }
    closed.mockClear()
    const response = await f.request(f.path, {
      headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"),
    })
    expect(response.status).not.toBe(200)
    expect(await response.text()).not.toContain(f.plaintext)
    await vi.waitFor(() => expect(closed).toHaveBeenCalledOnce())
    expect(
      await f.db
        .prepare(
          "SELECT count(*) AS total FROM system_audit_events WHERE action='system.work.evidence.read'",
        )
        .first<Record<string, unknown>>(),
    ).toEqual({ total: 0 })
  }
})

test("開示監査が保存されない場合と証拠が壊れている場合は本文を渡さない", async () => {
  const f = await evidenceFixture()
  await execSql(
    f.db,
    "CREATE TRIGGER ignore_disclosure BEFORE INSERT ON system_audit_events WHEN NEW.action='system.work.evidence.read' BEGIN SELECT RAISE(IGNORE); END;",
  )
  expect(
    (await f.request(f.path, { headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101") }))
      .status,
  ).toBe(503)
  await execSql(f.db, "DROP TRIGGER ignore_disclosure")
  await f.bucket.put(`att/${f.uploaded.id}`, new Uint8Array([1, 2, 3]))
  expect(
    (await f.request(f.path, { headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101") }))
      .status,
  ).toBe(503)
  expect(
    await f.db
      .prepare(
        "SELECT count(*) AS total FROM system_audit_events WHERE action='system.work.evidence.read'",
      )
      .first<Record<string, unknown>>(),
  ).toEqual({ total: 0 })
})

test("確認を終えていない手続きは、関わる人なら責任者でなくても再認証なしで読んだ版を消せる", async () => {
  const f = await fixture()
  const assignee = "caf47224-b967-45fd-85b2-8d67e7bdd8c9"
  const outsider = "28689052-c77f-42e5-8f85-1b461d9f5514"
  const remove = (revision: number, account: string) => {
    const headers = { ...f.headers.get(account) }
    delete headers["x-system-step-up"]
    return f.request(`/work/tasks/${f.command.id}?expected_revision=${revision}`, {
      method: "DELETE",
      headers,
    })
  }
  await f.submit()
  // 関わりの無い人には無い手続きとして扱う。
  expect([403, 404]).toContain((await remove(3, outsider)).status)
  expect((await remove(2, assignee)).status).toBe(409)
  const removed = await remove(3, assignee)
  expect(removed.status).toBe(200)
  expect(await removed.json()).toEqual({ id: f.command.id, deleted_revisions: 3 })
  expect((await remove(3, assignee)).status).toBe(404)
  expect(
    await f.db.prepare("SELECT count(*) AS total FROM task_revisions").first<number>("total"),
  ).toBe(0)
})

test("確認を終えた手続きは消せず、データベースも版の削除を拒否する", async () => {
  const f = await fixture()
  const submitted = await f.submit()
  const approval = f.operation(3, {
    resultId: submitted.result?.id,
    resultDigest: submitted.result?.digest,
  })
  expect((await f.post(`/work/tasks/${f.command.id}/approve`, approval)).status).toBe(201)
  const refused = await f.request(`/work/tasks/${f.command.id}?expected_revision=4`, {
    method: "DELETE",
    headers: f.headers.get("45712a13-6a79-4dff-b2b0-d518052d6101"),
  })
  expect(refused.status).toBe(409)
  await expect(
    f.db.prepare("DELETE FROM task_revisions WHERE work_item_id = ?").bind(f.command.id).run(),
  ).rejects.toThrow(/work_item_approved/)
  expect(
    await f.db.prepare("SELECT count(*) AS total FROM task_revisions").first<number>("total"),
  ).toBe(4)
})
