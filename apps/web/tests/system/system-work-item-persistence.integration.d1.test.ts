import { omitKeys } from "@open-base/core/lib/utils"
import { createContext } from "@open-base/core/lib/database/create-context"
import { readWorkRecipient } from "@/api/http/work/read-work-recipient"
import { SystemWorkItemHttpError } from "@/api/http/work/errors"
import { execSql } from "@tests/system/exec-sql.test-support"
import { expect, test, vi } from "vitest"
import { createSystemWorkTestFixture } from "@tests/system/create-system-work-test-fixture.test-support"
import { ApproveSystemWorkResult } from "@open-base/core/work/task/application/approve-system-work-result"
import { SystemWorkItemRepository } from "@open-base/core/work/task/infrastructure/repositories/system-work-item.repository"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { SystemWorkItemEntity } from "@open-base/core/work/task/domain/entities/system-work-item.entity"
import { TaskMcpEventSource } from "@open-base/core/work/task/interface/queries/task-mcp-event-source"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"

/** 入口が返す応答の状態。バッチの確かめが断った理由は、失敗の `cause` から読む。 */
function httpStatus(result: unknown) {
  return result instanceof SystemWorkItemError ? new SystemWorkItemHttpError(result).status : null
}

async function fixture() {
  const f = await createSystemWorkTestFixture()
  const owner = await f.authorized("45712a13-6a79-4dff-b2b0-d518052d6101", "system:work:create")
  const worker = await f.authorized("caf47224-b967-45fd-85b2-8d67e7bdd8c9", "system:work:perform")
  const command = {
    kind: "create",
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
  const recipient = await readWorkRecipient(
    createContext(f.db),
    "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
  )
  if (recipient instanceof Error) {
    throw recipient
  }
  const entity = await SystemWorkItemEntity.create({
    auditEventId: crypto.randomUUID(),
    command,
    actor: owner.authorization.actor,
    authentication: owner.authorization.authentication,
    now: f.clock.now,
    recipient,
  })
  if (entity instanceof Error) {
    throw entity
  }
  expect(await owner.repository.append(entity, null)).toBeUndefined()
  async function transition(
    previous: SystemWorkItemEntity,
    kind: string,
    account = "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    props: Record<string, unknown> = {},
  ) {
    const current = await f.authorized(
      account,
      kind === "accept" || kind === "submit" ? "system:work:perform" : "system:work:manage",
      kind !== "accept" && kind !== "submit",
    )
    const to =
      kind === "request_handover"
        ? await readWorkRecipient(createContext(f.db), String(props.toAccountId))
        : undefined
    if (to instanceof Error) {
      throw to
    }
    const next = await previous.transition({
      auditEventId: crypto.randomUUID(),
      command: {
        id: command.id,
        commandId: crypto.randomUUID(),
        expectedRevision: previous.revision,
        reason: "確認する",
        kind,
        ...props,
      },
      actor: current.authorization.actor,
      authentication: current.authorization.authentication,
      now: f.clock.now,
      recipient: to,
      recovery: current.authorization.isAdmin,
    })
    if (next instanceof Error) {
      throw next
    }
    return { next, repository: current.repository }
  }
  return { ...f, owner, worker, command, entity, transition }
}

test("依頼、受領、成果、人の承認を監査付きで保存し、参加者だけが読む", async () => {
  const f = await fixture()
  const accepted = await f.transition(f.entity, "accept")
  expect(await accepted.repository.append(accepted.next, f.entity)).toBeUndefined()
  const submitted = await f.transition(
    accepted.next,
    "submit",
    "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    {
      result: { summary: "確認用の成果", evidence: [] },
    },
  )
  expect(await submitted.repository.append(submitted.next, accepted.next)).toBeUndefined()
  const approved = await f.transition(
    submitted.next,
    "approve",
    "45712a13-6a79-4dff-b2b0-d518052d6101",
    {
      resultId: submitted.next.result?.id,
      resultDigest: submitted.next.result?.digest,
    },
  )
  expect(await approved.repository.append(approved.next, submitted.next)).toBeUndefined()
  const current = await f.owner.repository.findCurrent(f.command.id)
  if (current instanceof Error) {
    throw current
  }
  expect(current?.state).toBe("completed")
  expect(
    await (
      await f.authorized("28689052-c77f-42e5-8f85-1b461d9f5514")
    ).repository.findCurrent(f.command.id),
  ).toBeNull()
  expect(
    await (
      await f.authorized("28689052-c77f-42e5-8f85-1b461d9f5514")
    ).repository.findCommand(f.command.commandId),
  ).toBeNull()
  const history = await f.owner.repository.history({ id: f.command.id, after: 0, limit: 100 })
  if (history instanceof Error) {
    throw history
  }
  expect(history.length).toBe(4)
  const eventRows = await f.db
    .prepare("SELECT action,revision FROM task_mcp_events WHERE task_id=? ORDER BY position")
    .bind(f.command.id)
    .all()
  expect(eventRows.results).toEqual([
    { action: "create", revision: 1 },
    { action: "accept", revision: 2 },
    { action: "submit", revision: 3 },
    { action: "approve", revision: 4 },
  ])
  const source = new TaskMcpEventSource(createContext(f.db)).definition({
    action: "create",
    recipient: "assignee",
    description: "New assignment",
  })
  const position = await source.start()
  expect(position).toBeGreaterThan(0)
  expect(
    await source.next(
      f.worker.authorization.actor.accountId,
      f.worker.authorization.actor.principalId,
      {},
      0,
    ),
  ).toMatchObject({ data: { task_id: f.command.id, revision: 1 } })
  expect(
    await source.next(
      f.owner.authorization.actor.accountId,
      f.owner.authorization.actor.principalId,
      {},
      0,
    ),
  ).toBeNull()
  expect(
    await source.next(
      f.worker.authorization.actor.accountId,
      f.worker.authorization.actor.principalId,
      { task_id: crypto.randomUUID() },
      0,
    ),
  ).toBeNull()
  expect(
    await f.db
      .prepare("SELECT count(*) AS total FROM system_audit_events WHERE target_id=?1")
      .bind(f.command.id)
      .first<Record<string, unknown>>(),
  ).toEqual({ total: 4 })
})

test("同じ版への競合、保存途中の失権、監査無視は全変更をrollbackする", async () => {
  const f = await fixture()
  const first = await f.transition(f.entity, "accept")
  const second = await f.transition(f.entity, "accept")
  expect(await first.repository.append(first.next, f.entity)).toBeUndefined()
  expect(await second.repository.append(second.next, f.entity)).toMatchObject({ kind: "conflict" })
  const submitted = await f.transition(
    first.next,
    "submit",
    "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    {
      result: { summary: "結果", evidence: [] },
    },
  )
  await execSql(
    f.db,
    `CREATE TRIGGER revoke_on_work AFTER INSERT ON task_revisions WHEN NEW.action='submit'
    BEGIN UPDATE system_accounts SET token_version=token_version+1 WHERE id='caf47224-b967-45fd-85b2-8d67e7bdd8c9'; END;`,
  )
  expect(httpStatus(await submitted.repository.append(submitted.next, first.next))).toBe(403)
  expect(
    await f.db
      .prepare(
        "SELECT token_version FROM system_accounts WHERE id='caf47224-b967-45fd-85b2-8d67e7bdd8c9'",
      )
      .first<Record<string, unknown>>(),
  ).toEqual({ token_version: 0 })
  await execSql(f.db, "DROP TRIGGER revoke_on_work")
  await execSql(
    f.db,
    "CREATE TRIGGER ignore_work_audit BEFORE INSERT ON system_audit_events BEGIN SELECT RAISE(IGNORE); END;",
  )
  expect(await submitted.repository.append(submitted.next, first.next)).toBeInstanceOf(
    SystemWorkItemError,
  )
  expect(
    await f.db
      .prepare("SELECT count(*) AS total FROM task_revisions")
      .first<Record<string, unknown>>(),
  ).toEqual({
    total: 2,
  })
  expect(await f.db.prepare("SELECT count(*) AS total FROM task_mcp_events").first()).toEqual({
    total: 2,
  })
  expect(
    await f.db
      .prepare("SELECT count(*) AS total FROM system_audit_events WHERE target_id=?1")
      .bind(f.command.id)
      .first<Record<string, unknown>>(),
  ).toEqual({ total: 2 })
})

test("受領で責任者と閲覧資格が切り替わり、管理者も人の受領を省略できない", async () => {
  const f = await fixture()
  const requested = await f.transition(
    f.entity,
    "request_handover",
    "282b84eb-787d-4655-a88b-c072960fc970",
    {
      toAccountId: "86bb9cb9-9f16-4b64-865d-2e7954cf484d",
    },
  )
  expect(await requested.repository.append(requested.next, f.entity)).toBeUndefined()
  expect(String(requested.next.accountable.accountId)).toBe("45712a13-6a79-4dff-b2b0-d518052d6101")
  expect(requested.next.recovery).toBe(true)
  const accepted = await f.transition(
    requested.next,
    "accept_handover",
    "86bb9cb9-9f16-4b64-865d-2e7954cf484d",
    {
      handoverId: requested.next.handover?.id,
    },
  )
  expect(await accepted.repository.append(accepted.next, requested.next)).toBeUndefined()
  expect(await f.owner.repository.findCurrent(f.command.id)).toBeNull()
  const current = await (
    await f.authorized("86bb9cb9-9f16-4b64-865d-2e7954cf484d")
  ).repository.findCurrent(f.command.id)
  if (current instanceof Error) {
    throw current
  }
  expect(String(current?.accountable.accountId)).toBe("86bb9cb9-9f16-4b64-865d-2e7954cf484d")
})

test("証拠のclaimと添付linkが成果と同時に保存され、部分成功を許さない", async () => {
  const f = await fixture()
  const accepted = await f.transition(f.entity, "accept")
  expect(await accepted.repository.append(accepted.next, f.entity)).toBeUndefined()
  await f.db
    .prepare(`INSERT INTO system_attachments (id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,
    wrapped_dek,wrapped_dek_iv,content_iv,kek_version,created_at,scan_state,scanned_at)
    VALUES ('5d0c3a52-6a1e-4f0b-8a37-2f9f6f1b7c01','caf47224-b967-45fd-85b2-8d67e7bdd8c9','att/evidence','pending','text/plain',5,'evidence.txt',?1,'wrapped','iv','iv',1,100,'clean',100)`)
    .bind("b".repeat(64))
    .run()
  const submitted = await f.transition(
    accepted.next,
    "submit",
    "caf47224-b967-45fd-85b2-8d67e7bdd8c9",
    {
      result: {
        summary: "添付を参照",
        evidence: [
          { attachmentId: "5d0c3a52-6a1e-4f0b-8a37-2f9f6f1b7c01", sha256: "b".repeat(64) },
        ],
      },
    },
  )
  await execSql(
    f.db,
    "CREATE TRIGGER ignore_evidence BEFORE INSERT ON task_evidence BEGIN SELECT RAISE(IGNORE); END;",
  )
  expect(await submitted.repository.append(submitted.next, accepted.next)).toMatchObject({
    kind: "invalid",
  })
  expect(
    await f.db.prepare("SELECT status FROM system_attachments").first<Record<string, unknown>>(),
  ).toEqual({
    status: "pending",
  })
  await execSql(f.db, "DROP TRIGGER ignore_evidence")
  expect(await submitted.repository.append(submitted.next, accepted.next)).toBeUndefined()
  expect(
    await f.db.prepare("SELECT status FROM system_attachments").first<Record<string, unknown>>(),
  ).toEqual({
    status: "linked",
  })
  expect(
    await f.db.prepare("SELECT work_item_id FROM task_evidence").first<Record<string, unknown>>(),
  ).toEqual({
    work_item_id: f.command.id,
  })
  await expect(execSql(f.db, "UPDATE task_revisions SET state='completed'")).rejects.toThrow(
    "immutable",
  )
  // 成果を承認していない依頼は消せるが、版が指す依頼の行は版より先に消せない。
  await expect(execSql(f.db, "DELETE FROM tasks")).rejects.toThrow(/FOREIGN KEY/)
  await expect(execSql(f.db, "DELETE FROM task_evidence")).resolves.toBeUndefined()
})

test("現在のpermission、credential、step-upを失った主体を拒否する", async () => {
  const f = await fixture()
  await execSql(
    f.db,
    "DELETE FROM system_iam_role_permissions WHERE role_id=(SELECT id FROM system_iam_roles WHERE key='role:worker') AND permission_key='system:work:perform'",
  )
  expect(
    await f.access("caf47224-b967-45fd-85b2-8d67e7bdd8c9", "system:work:perform"),
  ).toMatchObject({ kind: "forbidden" })
  expect(
    await f.access("45712a13-6a79-4dff-b2b0-d518052d6101", "system:work:review", {
      stepUpToken: "invalid",
    }),
  ).toMatchObject({ status: 403 })
  await f.db
    .prepare(
      "UPDATE system_machine_credentials SET status='revoked',revoked_at=?1,updated_at=?1 WHERE id='087f472e-41a4-42b5-a66f-c625597754b0'",
    )
    .bind(f.clock.now.getTime())
    .run()
  expect(httpStatus(await f.worker.repository.findCurrent(f.command.id))).toBe(403)
})

const owner = "45712a13-6a79-4dff-b2b0-d518052d6101"
const worker = "caf47224-b967-45fd-85b2-8d67e7bdd8c9"
const receiver = "86bb9cb9-9f16-4b64-865d-2e7954cf484d"
const admin = "282b84eb-787d-4655-a88b-c072960fc970"

test.each([
  [
    "停止したアカウント",
    "accept",
    worker,
    `UPDATE system_accounts SET status='suspended',token_version=token_version+1,updated_at=101 WHERE id='${worker}'`,
    403,
  ],
  [
    "無効になったtoken",
    "accept",
    worker,
    `UPDATE system_accounts SET token_version=1,updated_at=101 WHERE id='${worker}'`,
    403,
  ],
  [
    "取り消した機械の資格",
    "accept",
    worker,
    "UPDATE system_machine_credentials SET status='revoked',revoked_at=updated_at,last_used_at=updated_at",
    403,
  ],
  [
    "外した権限",
    "accept",
    worker,
    "DELETE FROM system_iam_role_permissions WHERE permission_key='system:work:perform'",
    403,
  ],
  [
    "外したロール",
    "cancel",
    owner,
    `UPDATE system_role_bindings SET revoked_at=101 WHERE account_id='${owner}'`,
    403,
  ],
  [
    "取り消した再認証",
    "cancel",
    owner,
    "UPDATE system_step_up_grants SET revoked_at=last_used_at",
    403,
  ],
  [
    "管理者から外れた人",
    "request_handover",
    admin,
    "DELETE FROM system_iam_role_permissions WHERE permission_key='system:admin'",
    403,
  ],
  [
    "停止した引き継ぎ先",
    "request_handover",
    owner,
    `UPDATE system_accounts SET status='suspended',token_version=token_version+1,updated_at=101 WHERE id='${receiver}'`,
    400,
  ],
] as const)(
  "入口が確かめてから保存するまでに変わった資格を、保存のバッチが断る: %s",
  async (_reason, kind, account, change, status) => {
    const f = await fixture()
    const changed = await f.transition(
      f.entity,
      kind,
      account,
      kind === "request_handover" ? { toAccountId: receiver } : {},
    )
    await execSql(f.db, change)

    expect(httpStatus(await changed.repository.append(changed.next, f.entity))).toBe(status)
    expect(
      await f.db
        .prepare(
          "SELECT (SELECT count(*) FROM task_revisions) AS revisions, (SELECT count(*) FROM system_audit_events) AS audits",
        )
        .first<Record<string, unknown>>(),
    ).toEqual({ revisions: 1, audits: 1 })
  },
)

test("依頼を保存する直前に停止した担当者には依頼できない", async () => {
  const f = await fixture()
  const entity = await SystemWorkItemEntity.create({
    auditEventId: crypto.randomUUID(),
    command: { ...f.command, id: crypto.randomUUID(), commandId: crypto.randomUUID() },
    actor: f.owner.authorization.actor,
    authentication: f.owner.authorization.authentication,
    now: f.clock.now,
    recipient: f.entity.assignee,
  })
  if (entity instanceof Error) {
    throw entity
  }
  await execSql(
    f.db,
    `UPDATE system_accounts SET status='suspended',token_version=token_version+1,updated_at=101 WHERE id='${worker}'`,
  )
  expect(await f.owner.repository.append(entity, null)).toMatchObject({ kind: "invalid" })
  expect(await f.db.prepare("SELECT count(*) AS total FROM tasks").first("total")).toBe(1)
})

test("監査は版が指すIDで残り、変更の前後と操作した資格を持つ", async () => {
  const f = await fixture()
  const accepted = await f.transition(f.entity, "accept")
  expect(await accepted.repository.append(accepted.next, f.entity)).toBeUndefined()
  const row = await f.db
    .prepare(
      `SELECT audit.* FROM system_audit_events audit JOIN task_revisions revision ON revision.audit_event_id=audit.event_id
      WHERE revision.command_id=?1`,
    )
    .bind(accepted.next.commandId)
    .first<Record<string, string>>()
  expect(row).toMatchObject({
    event_id: accepted.next.auditEventId,
    actor_account_id: worker,
    action: "system.work.accept",
    target_type: "system:work-item",
    target_id: f.command.id,
    outcome: "succeeded",
  })
  expect(JSON.parse(row?.authorization_json ?? "")).toEqual({
    permission: "system:work:perform",
    principal_id: accepted.next.actor.principalId,
    principal_kind: "agent",
    token_version: 0,
    credential_id: "087f472e-41a4-42b5-a66f-c625597754b0",
    step_up_grant_id: null,
  })
  expect(JSON.parse(row?.metadata_json ?? "")).toEqual({ request_id: "work-request", revision: 2 })
  expect(JSON.parse(row?.before_json ?? "")).toMatchObject({ revision: 1, state: "offered" })
  const after = JSON.parse(row?.after_json ?? "")
  expect(after).toMatchObject({ revision: 2, state: "active", title: f.command.title })
  expect(after).not.toHaveProperty("instructions")
  expect(after).not.toHaveProperty("acceptanceCriteria")
})

test("再認証を求めず、監査を別の所に残す入口でも、承認の版を保存して読める", async () => {
  const f = await fixture()
  const accepted = await f.transition(f.entity, "accept")
  expect(await accepted.repository.append(accepted.next, f.entity)).toBeUndefined()
  const submitted = await f.transition(accepted.next, "submit", worker, {
    result: { summary: "確認用の成果", evidence: [] },
  })
  expect(await submitted.repository.append(submitted.next, accepted.next)).toBeUndefined()

  const audited: unknown[] = []
  const context = withRevisionAccess(createContext(f.db), {
    guards: [f.db.prepare("SELECT 1")],
    accountId: owner,
    requestId: "request",
    now: f.clock.now,
    disclose: async () => {},
    audit: (change) => {
      audited.push(change.eventId)
      return []
    },
  })
  const repository = new SystemWorkItemRepository(context)
  const approve = (isReauthenticated: boolean) =>
    new ApproveSystemWorkResult(context, { systemWorkItemRepository: repository }).execute({
      kind: "approve",
      id: f.command.id,
      commandId: crypto.randomUUID(),
      expectedRevision: 3,
      reason: "確認した",
      resultId: submitted.next.result?.id ?? "",
      resultDigest: submitted.next.result?.digest ?? "",
      authorization: {
        ...f.owner.authorization,
        permission: "system:work:review",
        isReauthenticated,
      },
    })

  expect(await approve(false)).toMatchObject({ kind: "forbidden" })
  const approved = await approve(true)
  if (approved instanceof Error) {
    throw approved
  }
  expect(approved.workItem.authentication.stepUpGrantId).toBeNull()
  expect(audited).toEqual([approved.workItem.auditEventId])
  expect(await f.owner.repository.findCurrent(f.command.id)).toMatchObject({
    state: "completed",
    auditEventId: approved.workItem.auditEventId,
  })
})

test("全ての本文が上限の長さの依頼と成果も、監査と一緒に保存する", async () => {
  const f = await fixture()
  const long = "確".repeat(10_000)
  const entity = await SystemWorkItemEntity.create({
    auditEventId: crypto.randomUUID(),
    command: {
      ...f.command,
      id: crypto.randomUUID(),
      commandId: crypto.randomUUID(),
      instructions: long,
      acceptanceCriteria: long,
    },
    actor: f.owner.authorization.actor,
    authentication: f.owner.authorization.authentication,
    now: f.clock.now,
    recipient: f.entity.assignee,
  })
  if (entity instanceof Error) {
    throw entity
  }
  expect(await f.owner.repository.append(entity, null)).toBeUndefined()
  const accepted = await f.transition(entity, "accept", worker, { id: entity.id })
  expect(await accepted.repository.append(accepted.next, entity)).toBeUndefined()
  const submitted = await f.transition(accepted.next, "submit", worker, {
    id: entity.id,
    result: { summary: long, evidence: [] },
  })
  expect(await submitted.repository.append(submitted.next, accepted.next)).toBeUndefined()
})

test("一行に入らない大きさの版は、大きさを理由に断る", async () => {
  const f = await fixture()
  const accepted = await f.transition(f.entity, "accept")
  const refusal = new Error("D1_ERROR: string or blob too big: SQLITE_TOOBIG")
  vi.spyOn(f.db, "batch").mockRejectedValueOnce(refusal)
  expect(httpStatus(await accepted.repository.append(accepted.next, f.entity))).toBe(413)
  expect(await accepted.repository.append(accepted.next, f.entity)).toBeUndefined()
})

test("domainを迂回する直接SQLでも不正な遷移、主体の差替え、欠落した状態を拒否する", async () => {
  const f = await fixture()
  const accepted = await f.transition(f.entity, "accept")
  const value = omitKeys(accepted.next, [])
  const corruptions = [
    { ...value, state: "completed", action: "approve" },
    {
      ...value,
      assignee: {
        accountId: "28689052-c77f-42e5-8f85-1b461d9f5514",
        principalId: "84054a0d-7615-4858-876c-f52bcd25a6c1",
        kind: "human",
      },
      actor: {
        accountId: "28689052-c77f-42e5-8f85-1b461d9f5514",
        principalId: "84054a0d-7615-4858-876c-f52bcd25a6c1",
        kind: "human",
      },
      authentication: { tokenVersion: 0, credentialId: null, stepUpGrantId: null },
    },
    { ...value, revision: 3 },
    { ...value, recordedAt: new Date(Date.parse(value.createdAt) - 1).toISOString() },
    { ...value, result: undefined },
    { ...value, recovery: true },
    {
      ...value,
      authentication: { tokenVersion: 0, credentialId: null, stepUpGrantId: null },
    },
  ]
  for (const corrupted of corruptions) {
    const snapshot = JSON.stringify(corrupted)
    const transaction = f.db
      .prepare(`INSERT INTO task_revisions (work_item_id,revision,command_id,action,state,actor_account_id,actor_principal_id,
        accountable_account_id,accountable_principal_id,assignee_account_id,assignee_principal_id,recorded_at,snapshot_json,audit_event_id)
        SELECT json_extract(?1,'$.id'),json_extract(?1,'$.revision'),json_extract(?1,'$.commandId'),json_extract(?1,'$.action'),json_extract(?1,'$.state'),
          json_extract(?1,'$.actor.accountId'),json_extract(?1,'$.actor.principalId'),json_extract(?1,'$.accountable.accountId'),json_extract(?1,'$.accountable.principalId'),
          json_extract(?1,'$.assignee.accountId'),json_extract(?1,'$.assignee.principalId'),?2,?1,json_extract(?1,'$.auditEventId')`)
      .bind(snapshot, Date.parse(corrupted.recordedAt))
      .run()
    await expect(transaction).rejects.toThrow("work_item_")
  }
  expect(
    await f.db
      .prepare("SELECT count(*) AS total FROM task_revisions")
      .first<Record<string, unknown>>(),
  ).toEqual({
    total: 1,
  })
  expect(
    await f.db
      .prepare("SELECT count(*) AS total FROM system_audit_events")
      .first<Record<string, unknown>>(),
  ).toEqual({
    total: 1,
  })
})

test("外部Identityで準備した作業認可は保存直前のIdentity失効と差替えを拒否する", async () => {
  const f = await createSystemWorkTestFixture()
  await f.db
    .prepare(`INSERT INTO system_identity_bindings
    (id,account_id,provider,subject,created_at,activated_at,revoked_at)
    VALUES ('efcee2ea-dc22-4eb2-8e42-31e4515c717f','45712a13-6a79-4dff-b2b0-d518052d6101','oidc','external-owner',0,0,NULL)`)
    .run()
  const access = () =>
    f.access(owner, "system:work:create", {
      identityBindingId: "efcee2ea-dc22-4eb2-8e42-31e4515c717f",
    })
  const granted = await access()
  if (granted instanceof Error) {
    throw granted
  }
  const guards = [...granted.context.var.revisions.access.guards]
  await f.db.batch(guards)
  await expect(
    f.db
      .prepare(
        "UPDATE system_identity_bindings SET subject='replacement-owner' WHERE id='efcee2ea-dc22-4eb2-8e42-31e4515c717f'",
      )
      .run(),
  ).rejects.toThrow("identity binding identity is immutable")
  await f.db
    .prepare(
      "UPDATE system_identity_bindings SET revoked_at=?1 WHERE id='efcee2ea-dc22-4eb2-8e42-31e4515c717f'",
    )
    .bind(f.clock.now.getTime())
    .run()
  await expect(f.db.batch(guards)).rejects.toThrow()
  expect(await access()).toBeInstanceOf(SystemWorkItemError)
})

test("Sessionから発行したtokenの作業認可は保存直前のfamily失効を拒否する", async () => {
  const f = await createSystemWorkTestFixture()
  await f.db
    .prepare(`INSERT INTO system_sessions
    (id,account_id,family_id,token_hash,token_version,created_at,expires_at)
    VALUES ('7a3e1c5b-2d4f-4e6a-9b8c-0d1e2f3a4b5c','45712a13-6a79-4dff-b2b0-d518052d6101','owner-family',?1,0,100,?2)`)
    .bind("d".repeat(64), f.clock.now.getTime() + 3_600_000)
    .run()
  expect(
    await f.access(owner, "system:work:create", { sessionFamilyId: "missing-family" }),
  ).toBeInstanceOf(SystemWorkItemError)
  const access = () => f.access(owner, "system:work:create", { sessionFamilyId: "owner-family" })
  const granted = await access()
  if (granted instanceof Error) {
    throw granted
  }
  const guards = [...granted.context.var.revisions.access.guards]
  await f.db.batch(guards)
  await f.db
    .prepare("UPDATE system_sessions SET revoked_at=?1 WHERE family_id='owner-family'")
    .bind(f.clock.now.getTime())
    .run()
  await expect(f.db.batch(guards)).rejects.toThrow()
  expect(await access()).toBeInstanceOf(SystemWorkItemError)
})
