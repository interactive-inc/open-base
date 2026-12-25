import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment-preservation.repository"
import { createContext } from "@open-base/core/lib/database/create-context"
import { execSql } from "@tests/system/exec-sql.test-support"
import { testAccountId, testDerivedId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"
import { drizzle } from "drizzle-orm/d1"
import { storeTestAttachment } from "@tests/system/store-test-attachment.test-support"
import { openSystemAccess } from "@tests/system/open-system-access.test-support"
import { CreateAttachmentPreservation } from "@open-base/core/system/attachment/application/create-attachment-preservation"
import { ApplicationError } from "@open-base/core/lib/errors"
import { openAttachmentErasureAccess } from "@/api/http/application-requests/open-attachment-erasure-access"
import { AttachmentErasureError } from "@open-base/core/system/attachment/application/errors"
import { AttachmentKekRegistryValue } from "@open-base/core/system/attachment/domain/values/attachment-kek-registry.value"
import { AttachmentRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachment.repository"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"
import * as attachmentTables from "@open-base/core/database/schema/system/attachment"
import * as coreTables from "@open-base/core/database/schema/system/identity/system-core"
import { ExecuteAttachmentErasureAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/execute-attachment-erasure.adapter"
import { AttachmentErasureDecisionAuditAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-erasure-decision-audit.adapter"
import { AttachmentErasureRequestAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachment-erasure-request.adapter"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"
import { insertPendingAttachments } from "@tests/system/insert-pending-attachments.test-support"
import { createWorkflowDriver } from "@tests/system/create-workflow-driver.test-support"

// 読取資格は実時刻でも有効期間を確かめるため、実時刻を使う。
const now = new Date(Math.floor(Date.now() / 1_000) * 1_000)
const subjectAccountId = testAccountId("acc_subject")
const officerAccountId = testAccountId("acc_privacy_officer")
const rootAccountId = testAccountId("acc_root")
const memberAccountId = testAccountId("acc_member")
const reviewerAccountId = testAccountId("acc_reviewer")

function authentication(accountId: string) {
  return {
    accountId: new AccountIdValue({ value: accountId }).value,
    tokenVersion: 0,
    issuedAtMs: now.getTime(),
    expiresAtMs: now.getTime() + 3_600_000,
    machineCredentialId: null,
    identityBindingId: null,
    sessionFamilyId: null,
  }
}

async function createFixture() {
  const bucket = new SystemAttachmentTestBucket()
  const db = await createLocalD1Database()
  const context = {
    var: {
      ...createContext(db).var,
      attachmentScanner: undefined,
      database: drizzle(db, { schema: { ...coreTables, ...attachmentTables } }),
    },
    env: {
      DB: db,
      ATTACHMENTS: bucket as unknown as R2Bucket,
      ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
    },
  }
  for (const accountId of [
    subjectAccountId,
    officerAccountId,
    rootAccountId,
    memberAccountId,
    reviewerAccountId,
  ]) {
    await db
      .prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?1,'active',0,0,0)",
      )
      .bind(accountId)
      .run()
    await db
      .prepare(
        "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES (?1,?2,'human',?2,1,0,0)",
      )
      .bind(testDerivedId("principal", accountId), accountId)
      .run()
  }
  await execSql(
    db,
    `
    INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES
      ('00a29165-13b2-4723-8bb5-8aaeb1096d2d','test:privacy_officer','custom','Privacy officer',0,0),
      ('af285551-000d-4320-8ea0-bbfbc6c96a81','test:root','custom','Root',0,0),
      ('6df06337-edc8-475b-81f5-9e32869ed52f','test:member','custom','Member',0,0);
    INSERT INTO system_iam_role_permissions (role_id, permission_key) VALUES
      ('00a29165-13b2-4723-8bb5-8aaeb1096d2d','personal_data:erase'),
      ('af285551-000d-4320-8ea0-bbfbc6c96a81','system:admin'),
      ('6df06337-edc8-475b-81f5-9e32869ed52f','audit:read');
    INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES
      ('085ed3fb-b610-4ab9-8c00-8e5966aa81b3','${officerAccountId}','00a29165-13b2-4723-8bb5-8aaeb1096d2d',0),
      ('f16b950f-c6db-4760-8994-95cc8065169d','${rootAccountId}','af285551-000d-4320-8ea0-bbfbc6c96a81',0),
      ('fb62108d-f4b6-4fdb-8b11-43ab1ca26adb','${memberAccountId}','6df06337-edc8-475b-81f5-9e32869ed52f',0);
    INSERT INTO system_procedure_definitions(key,current_revision,status,created_at,updated_at)
      VALUES ('personal-data-erasure',1,'active',0,0);
    INSERT INTO system_procedure_numbers(procedure_key) VALUES ('personal-data-erasure');
    INSERT INTO system_procedure_definition_revisions
      (procedure_key,revision,title,category,input_schema_json,decision_policy_json,
       completion_operation_key,created_by_account_id,created_at)
      VALUES ('personal-data-erasure',1,'Erase personal data','operation','{}','{}',
       'system.attachment.erase','${rootAccountId}',0);
  `,
  )

  const store = async (fileName: string) => {
    const stored = await storeTestAttachment(context, {
      storage: context,
      ownerAccountId: subjectAccountId,
      fileName,
      contentType: "application/pdf",
      content: new TextEncoder().encode(`%PDF-1.7 ${fileName}`),
      now,
    })
    if (stored instanceof Error) {
      throw stored
    }
    return stored.id
  }
  /** 入口が消去の権限を確かめて開く実行環境。権限が無ければ入口の誤りを返す。 */
  const open = (accountId: string) =>
    openAttachmentErasureAccess(
      { ...context, var: { ...context.var, bearerReadAuthentication: authentication(accountId) } },
      now,
    )
  const request = async (accountId: string, scope: unknown) => {
    const access = await open(accountId)
    return access instanceof ApplicationError
      ? access
      : await new AttachmentErasureRequestAdapter(access).build({
          requestId: crypto.randomUUID(),
          scope,
          reason: "本人からの消去請求",
        })
  }
  const driver = createWorkflowDriver(context)
  const start = async (accountId: string, scope: unknown) => {
    const prepared = await request(accountId, scope)
    if (prepared instanceof Error) {
      throw prepared
    }
    const started = await driver.start({
      guards: prepared.startGuards,
      seriesId: prepared.body.requestId,
      procedureKey: "personal-data-erasure",
      procedureRevision: 1,
      body: prepared.body,
      createdByAccountId: new AccountIdValue({ value: accountId }).value,
      createdAt: now,
      subject: {
        context: "system",
        kind: "proposal",
        id: prepared.body.requestId,
        version: "1",
      },
      firstTask: {
        key: "review",
        requiredApprovals: 1,
        openedAt: now,
        dueAt: null,
        excludedAccountIds: [new AccountIdValue({ value: accountId }).value],
        candidates: [
          {
            accountId: new AccountIdValue({ value: reviewerAccountId }).value,
            source: "primary",
            evidenceContext: "sample-source",
            evidenceKind: "qualification",
            evidenceId: "erasure-reviewer",
            evidenceVersion: "1",
            eligibilityDigest: new ProposalDigestValue({ value: "a".repeat(64) }).value,
            eligibleFrom: null,
            resolvedAt: now,
          },
        ],
      },
    })
    if (started instanceof Error) {
      throw started
    }
    return { prepared, started }
  }
  const proposal = async (number: number) => {
    const found = await new SystemProposals(context).findByNumber({}, number)
    if (found instanceof Error || found === null) {
      throw new Error("proposal missing")
    }
    return found
  }
  const decide = async (number: number, action: "approve" | "reject") => {
    const current = await proposal(number)
    const audit = new AttachmentErasureDecisionAuditAdapter(
      openSystemAccess(context, reviewerAccountId, now),
    ).build({ proposal: current, action, taskKey: "review", round: 1 })
    if (audit instanceof Error) {
      throw audit
    }
    const decided = await driver.decide({
      caseId: current.caseId,
      taskKey: "review",
      round: 1,
      actorAccountId: reviewerAccountId,
      representedAccountId: reviewerAccountId,
      delegationId: null,
      action,
      comment: null,
      decidedAt: now,
      nextTask: null,
      after: audit,
    })
    if (decided instanceof Error) {
      throw decided
    }
  }
  const execute = async (
    accountId: string,
    number: number,
    changed: Partial<Awaited<ReturnType<typeof proposal>>> = {},
  ) => {
    const access = await open(accountId)
    return access instanceof ApplicationError
      ? access
      : await new ExecuteAttachmentErasureAdapter(access).execute({
          proposal: { ...(await proposal(number)), ...changed },
        })
  }
  const row = async (id: string) => {
    const found = await new AttachmentRepository(context).findById(id)
    if (found instanceof Error || found === null) {
      throw new Error("attachment missing")
    }
    return found
  }
  const audits = async () =>
    (
      await db
        .prepare(
          `SELECT action, actor_account_id, reason_code FROM system_audit_events
           WHERE target_type = 'system:attachment-erasure' ORDER BY rowid`,
        )
        .all<{ action: string; actor_account_id: string; reason_code: string | null }>()
    ).results
  const preserve = async (attachmentId: string) => {
    const current = await row(attachmentId)
    const access = openSystemAccess(context, rootAccountId, now)
    const created = await new CreateAttachmentPreservation(access, {
      preservations: new AttachmentPreservationRepository(access),
    }).execute({
      id: crypto.randomUUID(),
      attachmentId,
      sha256: current.plaintextSha256,
      kind: "hold",
      retainUntil: null,
      reason: "訴訟対応のため保全",
      actorAccountId: rootAccountId,
      now,
    })
    if (created instanceof Error) {
      throw new Error("preservation failed")
    }
  }
  return { context, bucket, store, request, start, decide, execute, row, audits, preserve }
}

function erasureCode(result: unknown) {
  return result instanceof AttachmentErasureError || result instanceof ApplicationError
    ? result.code
    : result
}

describe("添付DEKの破棄", () => {
  test("既定のRoleでは申請できず、personal_data:erase か system:admin を持つ人だけが申請できる", async () => {
    const c = await createFixture()
    const attachmentId = await c.store("receipt.pdf")
    const scope = { kind: "attachment", attachmentId }

    expect(erasureCode(await c.request(memberAccountId, scope))).toBe("forbidden")
    const machine = { ...authentication(rootAccountId), machineCredentialId: crypto.randomUUID() }
    expect(
      await openAttachmentErasureAccess(
        { ...c.context, var: { ...c.context.var, bearerReadAuthentication: machine } },
        now,
      ),
    ).toMatchObject({ code: "forbidden" })
    expect(await c.request(officerAccountId, scope)).toMatchObject({
      body: { operation: "system.attachment.erase", targetAttachmentIds: [attachmentId] },
    })
    expect(await c.request(rootAccountId, scope)).toMatchObject({
      body: { requestedByAccountId: rootAccountId },
    })
  })

  test("承認前と否決後は破棄できず、鍵も案件も変わらない", async () => {
    const c = await createFixture()
    const attachmentId = await c.store("receipt.pdf")
    const { started } = await c.start(officerAccountId, { kind: "attachment", attachmentId })

    expect(erasureCode(await c.execute(officerAccountId, started.number))).toBe("not_approved")
    await c.decide(started.number, "reject")
    expect(erasureCode(await c.execute(officerAccountId, started.number))).toBe("not_approved")
    expect((await c.row(attachmentId)).wrappedDek).not.toBeNull()
    expect((await c.row(attachmentId)).status).toBe("pending")
  })

  test("本文が消去の申請でも、ほかの操作のための承認では破棄しない", async () => {
    const c = await createFixture()
    const attachmentId = await c.store("receipt.pdf")
    const { started } = await c.start(officerAccountId, { kind: "attachment", attachmentId })
    await c.decide(started.number, "approve")

    for (const completionOperationKey of [null, "example.other.apply"]) {
      const executed = await c.execute(officerAccountId, started.number, { completionOperationKey })
      expect(erasureCode(executed)).toBe("not_approved")
    }
    expect((await c.row(attachmentId)).wrappedDek).not.toBeNull()
  })

  test("承認後に権限の無い人は実行できない", async () => {
    const c = await createFixture()
    const attachmentId = await c.store("receipt.pdf")
    const { started } = await c.start(officerAccountId, { kind: "attachment", attachmentId })
    await c.decide(started.number, "approve")

    expect(erasureCode(await c.execute(memberAccountId, started.number))).toBe("forbidden")
    expect((await c.row(attachmentId)).wrappedDek).not.toBeNull()
  })

  test("承認確定後の実行でDEKを破棄し、原本と複製の暗号文を復号不能にして申請・判断・実行を監査に残す", async () => {
    const c = await createFixture()
    const attachmentId = await c.store("receipt.pdf")
    const before = await c.row(attachmentId)
    const replica = c.bucket.storedBytes(`att/${attachmentId}`)
    if (replica === null || before.wrappedDek === null || before.wrappedDekIv === null) {
      throw new Error("stored attachment is incomplete")
    }
    const { started } = await c.start(officerAccountId, { kind: "attachment", attachmentId })
    await c.decide(started.number, "approve")

    expect(await c.execute(officerAccountId, started.number)).toEqual({
      kind: "destroyed",
      attachmentIds: [attachmentId],
    })
    const after = await c.row(attachmentId)
    expect(after).toMatchObject({ status: "erased", wrappedDek: null, wrappedDekIv: null })
    expect(after.erasedAt).toEqual(now)
    expect(c.bucket.storedBytes(`att/${attachmentId}`)).toEqual(replica)
    expect(await c.audits()).toEqual([
      {
        action: "system.attachment.erasure.requested",
        actor_account_id: officerAccountId,
        reason_code: null,
      },
      {
        action: "system.attachment.erasure.decided",
        actor_account_id: reviewerAccountId,
        reason_code: "approve",
      },
      {
        action: "system.attachment.key.destroyed",
        actor_account_id: officerAccountId,
        reason_code: null,
      },
    ])
    // 復元の後に破棄をやり直す台帳は、この監査の `after` を読む。
    const destroyed = await c.context.env.DB.prepare(
      "SELECT target_id, after_json FROM system_audit_events WHERE action = 'system.attachment.key.destroyed'",
    ).first<{ target_id: string; after_json: string }>()
    expect(JSON.parse(destroyed?.after_json ?? "null")).toEqual({
      requestId: destroyed?.target_id,
      scope: { kind: "attachment", attachmentId },
      attachmentIds: [attachmentId],
      erasedAt: now.toISOString(),
    })
    expect(
      await c.context.env.DB.prepare("SELECT status FROM system_cases WHERE id = ?1")
        .bind(started.workflowCase.id)
        .first<string>("status"),
    ).toBe("executed")
  })

  test("破棄後の読み出しは、保存済みの暗号文が残っていても失敗する", async () => {
    const c = await createFixture()
    const attachmentId = await c.store("receipt.pdf")
    const { started } = await c.start(officerAccountId, { kind: "attachment", attachmentId })
    await c.decide(started.number, "approve")
    await c.execute(officerAccountId, started.number)

    const erased = await c.row(attachmentId)
    const stored = c.bucket.storedBytes(`att/${attachmentId}`)
    const ciphertext = stored === null ? null : new Uint8Array(stored)
    const registry = AttachmentKekRegistryValue.fromEnv(c.context.env.ATTACHMENT_KEKS)
    if (ciphertext === null || registry instanceof Error) {
      throw new Error("fixture is incomplete")
    }
    const kek = registry.resolve(erased.kekVersion)
    if (kek instanceof Error) {
      throw kek
    }
    expect(erased.wrappedDek).toBeNull()
    expect(
      await kek.decrypt(ciphertext, {
        wrappedDek: erased.wrappedDek ?? "",
        wrappedDekIv: erased.wrappedDekIv ?? "",
        contentIv: erased.contentIv,
        plaintextSha256: erased.plaintextSha256,
        byteSize: erased.byteSize,
      }),
    ).toBeInstanceOf(Error)
  })

  test("同じ添付への重複申請と、破棄済みの添付への申請を拒否する", async () => {
    const c = await createFixture()
    const attachmentId = await c.store("receipt.pdf")
    const scope = { kind: "attachment", attachmentId }
    const { started } = await c.start(officerAccountId, scope)

    expect(erasureCode(await c.request(rootAccountId, scope))).toBe("duplicate")
    expect(
      erasureCode(await c.request(rootAccountId, { kind: "account", accountId: subjectAccountId })),
    ).toBe("duplicate")

    await c.decide(started.number, "approve")
    await c.execute(officerAccountId, started.number)
    expect(erasureCode(await c.request(rootAccountId, scope))).toBe("already_erased")
  })

  test("実行の再送は破棄済みとして応答し、二度目の破棄や監査を作らない", async () => {
    const c = await createFixture()
    const attachmentId = await c.store("receipt.pdf")
    const { started } = await c.start(officerAccountId, { kind: "attachment", attachmentId })
    await c.decide(started.number, "approve")

    const [first, second] = await Promise.all([
      c.execute(officerAccountId, started.number),
      c.execute(officerAccountId, started.number),
    ])
    expect([first, second].filter((result) => !(result instanceof Error))).toHaveLength(1)
    expect(await c.execute(officerAccountId, started.number)).toMatchObject({ kind: "replayed" })
    expect(
      (await c.audits()).filter((audit) => audit.action === "system.attachment.key.destroyed"),
    ).toHaveLength(1)
  })

  test("Account単位の申請は所有する添付を固定し、保全中の添付を除いて破棄する", async () => {
    const c = await createFixture()
    const first = await c.store("a.pdf")
    const second = await c.store("b.pdf")
    const held = await c.store("held.pdf")
    await c.preserve(held)
    const { prepared, started } = await c.start(officerAccountId, {
      kind: "account",
      accountId: subjectAccountId,
    })
    expect(prepared.body.targetAttachmentIds).toEqual([first, second].sort())
    expect(prepared.body.preservedAttachmentIds).toEqual([held])
    await c.decide(started.number, "approve")

    expect(await c.execute(officerAccountId, started.number)).toMatchObject({ kind: "destroyed" })
    expect((await c.row(first)).status).toBe("erased")
    expect((await c.row(second)).status).toBe("erased")
    expect((await c.row(held)).wrappedDek).not.toBeNull()
  })

  test("1,000件を超える添付も一つの案件で消し、再送しても監査は一つだけ残す", async () => {
    const c = await createFixture()
    const owned = await insertPendingAttachments(c.context.env.DB, {
      count: 2_000,
      ownerAccountId: subjectAccountId,
      at: now,
    })
    const { prepared, started } = await c.start(officerAccountId, {
      kind: "account",
      accountId: subjectAccountId,
    })
    expect(prepared.body.targetAttachmentIds).toEqual(owned.map((item) => item.attachment_id))
    await c.decide(started.number, "approve")

    expect(await c.execute(officerAccountId, started.number)).toMatchObject({ kind: "destroyed" })
    expect(await c.execute(officerAccountId, started.number)).toMatchObject({ kind: "replayed" })
    expect(
      await c.context.env.DB.prepare(
        "SELECT count(*) AS erased FROM system_attachments WHERE status = 'erased' AND wrapped_dek IS NULL",
      ).first("erased"),
    ).toBe(owned.length)
    expect(
      (await c.audits()).filter((audit) => audit.action === "system.attachment.key.destroyed"),
    ).toHaveLength(1)
  })

  test("監査に残せないほど多い添付の申請は、大きさを理由に断り、何も残さない", async () => {
    const c = await createFixture()
    await insertPendingAttachments(c.context.env.DB, {
      count: 7_000,
      ownerAccountId: subjectAccountId,
      at: now,
    })
    expect(
      await c
        .request(officerAccountId, { kind: "account", accountId: subjectAccountId })
        .catch((cause: unknown) => cause),
    ).toMatchObject({ code: "audit_too_large" })
    expect(await c.audits()).toEqual([])
  })

  test("保全中の添付だけを指す申請と、承認後に保全された添付の破棄を拒否する", async () => {
    const c = await createFixture()
    const held = await c.store("held.pdf")
    await c.preserve(held)
    expect(
      erasureCode(await c.request(officerAccountId, { kind: "attachment", attachmentId: held })),
    ).toBe("preserved")

    const later = await c.store("later.pdf")
    const { started } = await c.start(officerAccountId, { kind: "attachment", attachmentId: later })
    await c.decide(started.number, "approve")
    await c.preserve(later)
    expect(erasureCode(await c.execute(officerAccountId, started.number))).toBe("preserved")
    expect((await c.row(later)).wrappedDek).not.toBeNull()
  })

  test("Account単位の申請は、所有する添付がすべて保全中なら申請を作らずに拒否する", async () => {
    const c = await createFixture()
    const held = await c.store("held.pdf")
    const kept = await c.store("kept.pdf")
    await c.preserve(held)
    await c.preserve(kept)
    expect(
      erasureCode(
        await c.request(officerAccountId, { kind: "account", accountId: subjectAccountId }),
      ),
    ).toBe("preserved")
    expect((await c.row(held)).wrappedDek).not.toBeNull()
    expect((await c.row(kept)).wrappedDek).not.toBeNull()
    expect(await c.audits()).toEqual([])
  })

  test("存在しない添付と不正な範囲を拒否する", async () => {
    const c = await createFixture()
    expect(
      erasureCode(await c.request(officerAccountId, { kind: "attachment", attachmentId: "none" })),
    ).toBe("not_found")
    expect(erasureCode(await c.request(officerAccountId, { kind: "everything" }))).toBe("invalid")
  })
})
