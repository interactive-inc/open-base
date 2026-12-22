import { disclosurePolicyFields } from "@open-base/core/system/record/lib/preservation/preserved-record-disclosure-policy-fields"
import { preservedRecordFields } from "@open-base/core/system/record/lib/preservation/preserved-record-fields"
import { createContext } from "@open-base/core/lib/database/create-context"
import { readSchemaSql } from "@open-base/core/lib/database/schema.test-support"
import { execSql } from "@system/test/local-d1/exec-sql.test-support"
import { DisclosePreservedRecordIndexPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/disclose-preserved-record-index-persistence.adapter"
import { ExecutionAuthorizationEntity } from "@open-base/core/system/workflow/domain/entities/execution-authorization.entity"
import { DisclosePreservedRecordIndex } from "@open-base/core/system/record/interface/queries/disclose-preserved-record-index"
import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/records/record-preservation-proposal.value"
import { FinalizePreservedRecordPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/finalize-preserved-record-persistence.adapter"
import { AttachmentAdapter } from "@open-base/core/system/attachment/infrastructure/adapters/attachments/attachment.adapter"
import { expect, test } from "vitest"
import { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { AttachmentPreservationEntity } from "@open-base/core/system/attachment/domain/entities/attachment-preservation.entity"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"
import { PreservedRecordDisclosurePolicyRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record-disclosure-policy.repository"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { ReadPreservedRecordDisclosureHistoryAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/read-preserved-record-disclosure-history.adapter"
import { BuildPreservedRecordExportPeriodGuardAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/build-preserved-record-export-period-guard.adapter"

const now = new Date(Date.now() - 60000).toISOString()

test("原文出力の最終検査は開始時点を含み終了時点を含めず、読取だけの許可を流用しない", async () => {
  const f = await fixture()
  await f.db.batch([...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements])
  const starts = Math.floor(Date.now() / 1000) * 1000 + 60007
  const ends = starts + 1000
  await publishSearchGrant(f, [
    {
      accountId: "reader",
      actions: ["read", "export"],
      purposes: ["archive"],
      validFrom: new Date(starts).toISOString(),
      validUntil: new Date(ends).toISOString(),
    },
  ])
  const policy = await new PreservedRecordDisclosurePolicyRepository(
    createContext(f.db),
  ).findCurrent(
    {
      assertions: [],
    },
    f.policy.id,
  )
  if (policy === null || policy instanceof Error) {
    throw new Error("policy missing")
  }
  const guard = new BuildPreservedRecordExportPeriodGuardAdapter(createContext(f.db))
  for (const at of [starts, ends - 1]) {
    await f.db.batch([
      guard.build({ policy, accountId: "reader", purpose: "archive", at: new Date(at) }),
    ])
  }
  for (const at of [starts - 1, ends, ends + 1]) {
    expect(
      await f.db
        .batch([guard.build({ policy, accountId: "reader", purpose: "archive", at: new Date(at) })])
        .catch((cause: unknown) => cause),
    ).toBeInstanceOf(Error)
  }
  await publishSearchGrant(
    f,
    [
      {
        accountId: "reader",
        actions: ["read"],
        purposes: ["archive"],
        validFrom: now,
        validUntil: null,
      },
    ],
    3,
  )
  const readOnly = await new PreservedRecordDisclosurePolicyRepository(
    createContext(f.db),
  ).findCurrent(
    {
      assertions: [],
    },
    f.policy.id,
  )
  if (readOnly === null || readOnly instanceof Error) {
    throw new Error("policy missing")
  }
  expect(
    await f.db
      .batch([
        guard.build({
          policy: readOnly,
          accountId: "reader",
          purpose: "archive",
          at: new Date(),
        }),
      ])
      .catch((cause: unknown) => cause),
  ).toBeInstanceOf(Error)
})

test("開示設定の全版を取得し、取得後の追加と移入履歴の欠損を拒否する", async () => {
  const f = await fixture()
  await f.db.batch([...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements])
  const reader = new ReadPreservedRecordDisclosureHistoryAdapter(createContext(f.db))
  const options = {
    assertions: [f.db.prepare("SELECT 1")],
  } as const
  const initial = await reader.read(options, f.record)
  if (initial instanceof Error) {
    throw initial
  }
  expect(initial.policies).toEqual([f.policy])
  await f.db.batch([initial.guard])
  expect(
    await new ReadPreservedRecordDisclosureHistoryAdapter(createContext(f.db)).read(
      {
        assertions: [],
      },
      f.record,
    ),
  ).toBeInstanceOf(Error)
  await publishSearchGrant(f, [], 2)
  const changed = await f.db.batch([initial.guard]).catch((cause: unknown) => cause)
  expect(changed).toBeInstanceOf(Error)
  await publishSearchGrant(f, [], 3)
  const complete = await reader.read(options, f.record)
  if (complete instanceof Error) {
    throw complete
  }
  expect(complete.policies.map((policy) => policy.revision)).toEqual([1, 2, 3])
  expect(new Set(complete.policies.map((policy) => policy.auditEventId)).size).toBe(3)
  await f.db.batch([complete.guard])
  await execSql(f.db, "DROP TRIGGER system_record_disclosure_prevent_delete")
  await f.db
    .prepare("DELETE FROM system_record_disclosure_policies WHERE id = ?1 AND revision = 2")
    .bind(f.policy.id)
    .run()
  expect(await reader.read(options, f.record)).toBeInstanceOf(Error)
  expect(await f.db.batch([complete.guard]).catch((cause: unknown) => cause)).toBeInstanceOf(Error)
})

function audit(
  snapshot: { id: string; auditEventId: string; actorAccountId: string },
  action: string,
  targetType: string,
) {
  const entity = SystemAuditEventEntity.restore({
    eventId: snapshot.auditEventId,
    actorAccountId: snapshot.actorAccountId,
    action,
    targetType,
    targetId: snapshot.id,
    outcome: "succeeded",
    reasonCode: null,
    authorizationJson: null,
    beforeJson: null,
    afterJson: JSON.stringify(snapshot),
    metadataJson: null,
    occurredAtEpochMilliseconds: Date.parse(now),
  })
  if (entity instanceof Error) {
    throw entity
  }
  return entity
}

async function fixture(existing: D1Database | null = null) {
  const db = existing ?? (await createLocalD1Database({ schema: "" }))
  if (existing === null) {
    for (const name of ["system-core", "system-attachment", "system-record-preservation"]) {
      await execSql(db, readSchemaSql(`${name}.sql`))
    }
    await execSql(
      db,
      "CREATE TABLE test_source_revision (revision INTEGER); INSERT INTO test_source_revision VALUES (1)",
    )
  }
  const context = {
    env: { DB: db },
    assertions: [
      db.prepare(
        "SELECT CASE WHEN (SELECT revision FROM test_source_revision) = 1 THEN 1 ELSE json_extract('', '$') END",
      ),
    ],
  }
  const record = PreservedRecordEntity.create({
    id: crypto.randomUUID(),
    attachmentId: crypto.randomUUID(),
    attachmentDigest: "b".repeat(64),
    preservationId: crypto.randomUUID(),
    disclosurePolicyId: crypto.randomUUID(),
    disclosurePolicyRevision: 1,
    source: {
      sourceNamespace: "sample-source",
      ownerContext: "sample-records",
      recordKind: "record",
      recordId: "original-1",
      formatId: "sample-v1",
      formatVersion: 1,
      sourceRevision: null,
      sourceRecordedAt: null,
      capturedAt: now,
      contentDigest: "a".repeat(64),
    },
    sourceAuthorizationRef: {
      context: "sample-records",
      kind: "export-grant",
      id: "grant-1",
      version: "1",
    },
    actorAccountId: "70e2091f-b34d-4e08-abad-533415c4908c",
    finalizedAt: now,
    reason: "Preserve original",
    auditEventId: crypto.randomUUID(),
  })
  if (record instanceof Error) {
    throw record
  }
  const value = preservedRecordFields(record)
  const hold = AttachmentPreservationEntity.create({
    id: value.preservationId,
    attachmentId: value.attachmentId,
    sha256: value.attachmentDigest,
    kind: "hold",
    retainUntil: null,
    reason: value.reason,
    actorAccountId: value.actorAccountId,
    createdAt: now,
    auditEventId: crypto.randomUUID(),
    revision: 1,
    release: null,
  })
  if (hold instanceof Error) {
    throw hold
  }
  const policy = PreservedRecordDisclosurePolicyEntity.create({
    id: value.disclosurePolicyId,
    revision: 1,
    recordId: value.id,
    status: "active",
    publishedAt: now,
    actorAccountId: value.actorAccountId,
    reason: value.reason,
    auditEventId: crypto.randomUUID(),
    grants: [],
  })
  if (policy instanceof Error) {
    throw policy
  }
  await db
    .prepare(`INSERT INTO system_attachments (id, owner_account_id, object_key, status, content_type, byte_size, file_name,
    plaintext_sha256, wrapped_dek, wrapped_dek_iv, content_iv, kek_version, created_at)
    VALUES (?, ?, ?, 'pending', 'application/vnd.record-preservation+json', 10, 'preserved-record.json', ?, 'key', 'iv', 'iv', 1, ?)`)
    .bind(
      value.attachmentId,
      value.actorAccountId,
      `att/${value.attachmentId}`,
      value.attachmentDigest,
      Date.parse(now),
    )
    .run()
  // 内容の検査を終えた添付として扱う。
  await db
    .prepare(
      "UPDATE system_attachment_scans SET state = 'clean', revision = 2 WHERE attachment_id = ?",
    )
    .bind(value.attachmentId)
    .run()
  const repository = new PreservedRecordRepository(createContext(context.env.DB)).withAuthorization(
    context,
  )
  const policyStatements = new PreservedRecordDisclosurePolicyRepository(
    createContext(context.env.DB),
  ).preparePublish(
    context,
    policy,
    audit(policy, "system.record.disclosure_policy.published", "system:record-disclosure-policy"),
  )
  const holdStatements = new AttachmentPreservationRepository(
    createContext(context.env.DB),
  ).prepareWrite(
    context,
    hold,
    audit(hold, "system.attachment.preservation.created", "system:attachment-preservation"),
  )
  const finalizeStatements = repository.prepareFinalize(
    record,
    audit(value, "system.record.preserved", "system:preserved-record"),
    {
      id: value.attachmentId,
      ownerAccountId: value.actorAccountId,
      objectKey: `att/${value.attachmentId}`,
      status: "pending",
      contentType: "application/vnd.record-preservation+json",
      byteSize: 10,
      fileName: "preserved-record.json",
      plaintextSha256: value.attachmentDigest,
      wrappedDek: "key",
      wrappedDekIv: "iv",
      contentIv: "iv",
      kekVersion: 1,
      createdAt: new Date(now),
      linkedAt: null,
      erasedAt: null,
    },
  )
  return {
    db,
    record,
    policy,
    hold,
    repository,
    policyStatements,
    holdStatements,
    finalizeStatements,
  }
}

test("record, attachment link, hold, disclosure and audits commit together or all roll back", async () => {
  const f = await fixture()
  const statements = [...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements]
  expect(
    await f.db
      .batch([...statements, f.db.prepare("SELECT json_extract('', '$')")])
      .catch((cause: unknown) => cause),
  ).toBeInstanceOf(Error)
  for (const table of [
    "system_preserved_records",
    "system_record_disclosure_policies",
    "system_attachment_preservations",
    "system_audit_events",
  ]) {
    expect(
      await f.db.prepare(`SELECT count(*) AS count FROM ${table}`).first<Record<string, unknown>>(),
    ).toEqual({ count: 0 })
  }
  expect(
    await f.db.prepare("SELECT status FROM system_attachments").first<Record<string, unknown>>(),
  ).toEqual({
    status: "pending",
  })
  await f.db.batch(statements)
  const stored = await f.repository.find(f.record.id)
  if (stored instanceof Error || stored === null) {
    throw new Error("record missing")
  }
  expect(preservedRecordFields(stored)).toEqual(preservedRecordFields(f.record))
  expect(
    await f.db
      .prepare("SELECT count(*) AS count FROM system_audit_events")
      .first<Record<string, unknown>>(),
  ).toEqual({
    count: 3,
  })
  await expect(
    execSql(f.db, "UPDATE system_preserved_records SET snapshot_json = '{}' "),
  ).rejects.toThrow()
  await expect(execSql(f.db, "DELETE FROM system_preserved_records")).rejects.toThrow()
  expect(await f.db.batch(statements).catch((cause: unknown) => cause)).toBeInstanceOf(Error)
  expect(
    await f.db
      .prepare("SELECT count(*) AS count FROM system_audit_events")
      .first<Record<string, unknown>>(),
  ).toEqual({
    count: 3,
  })
})

test("missing hold or disclosure cannot leave an attachment linked or a successful audit", async () => {
  for (const missing of ["hold", "policy"]) {
    const f = await fixture()
    const dependencies = missing === "hold" ? f.policyStatements : f.holdStatements
    expect(
      await f.db.batch([...dependencies, ...f.finalizeStatements]).catch((cause: unknown) => cause),
    ).toBeInstanceOf(Error)
    expect(
      await f.db.prepare("SELECT status FROM system_attachments").first<Record<string, unknown>>(),
    ).toEqual({
      status: "pending",
    })
    expect(
      await f.db
        .prepare("SELECT count(*) AS count FROM system_audit_events")
        .first<Record<string, unknown>>(),
    ).toEqual({
      count: 0,
    })
  }
})

test("finalization rejects changed source and another attachment owner after preparation", async () => {
  for (const change of [
    "UPDATE test_source_revision SET revision = 2",
    "UPDATE system_attachments SET owner_account_id = 'other'",
  ]) {
    const f = await fixture()
    await execSql(f.db, change)
    expect(
      await f.db
        .batch([...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements])
        .catch((cause: unknown) => cause),
    ).toBeInstanceOf(Error)
    expect(
      await f.db
        .prepare("SELECT count(*) AS count FROM system_preserved_records")
        .first<Record<string, unknown>>(),
    ).toEqual({ count: 0 })
    expect(
      await f.db
        .prepare("SELECT count(*) AS count FROM system_audit_events")
        .first<Record<string, unknown>>(),
    ).toEqual({
      count: 0,
    })
    expect(
      await f.db.prepare("SELECT status FROM system_attachments").first<Record<string, unknown>>(),
    ).toEqual({
      status: "pending",
    })
  }
})

test("finalization rejects payload metadata changed after verification", async () => {
  for (const change of [
    "UPDATE system_attachments SET object_key = 'att/replaced'",
    "UPDATE system_attachments SET wrapped_dek = 'different-key'",
    "UPDATE system_attachments SET wrapped_dek_iv = 'different-iv'",
    "UPDATE system_attachments SET content_iv = 'different-iv'",
    "UPDATE system_attachments SET kek_version = 2",
    "UPDATE system_attachments SET byte_size = 11",
    "UPDATE system_attachments SET file_name = 'different.json'",
    "UPDATE system_attachments SET created_at = created_at - 1",
  ]) {
    const f = await fixture()
    await execSql(f.db, change)
    expect(
      await f.db
        .batch([...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements])
        .catch((cause: unknown) => cause),
    ).toBeInstanceOf(Error)
    expect(
      await f.db
        .prepare("SELECT count(*) AS count FROM system_preserved_records")
        .first<Record<string, unknown>>(),
    ).toEqual({ count: 0 })
    expect(
      await f.db
        .prepare("SELECT count(*) AS count FROM system_audit_events")
        .first<Record<string, unknown>>(),
    ).toEqual({
      count: 0,
    })
    expect(
      await f.db.prepare("SELECT status FROM system_attachments").first<Record<string, unknown>>(),
    ).toEqual({
      status: "pending",
    })
  }
})

test("approved record execution binds intent and actor and atomically consumes authorization", async () => {
  for (const scenario of [
    "allowed",
    "digest",
    "actor",
    "operation",
    "subject",
    "source",
    "qualification",
    "expired",
    "expired-before-commit",
  ]) {
    const f = await fixture()
    await execSql(f.db, readSchemaSql("system-workflow.sql"))
    await execSql(
      f.db,
      "INSERT INTO system_accounts (id,status,created_at,updated_at) VALUES ('70e2091f-b34d-4e08-abad-533415c4908c','active',0,0)",
    )
    const command = { record: f.record, disclosure: f.policy, preservation: f.hold }
    const proposal = await RecordPreservationProposalValue.create(command)
    if (proposal instanceof Error) {
      throw proposal
    }
    const digest = proposal.digest.toString()
    await f.db
      .prepare(`INSERT INTO system_cases
      (id,subject_context,subject_kind,subject_id,subject_version,proposal_digest,created_by_account_id,status,created_at,updated_at)
      VALUES ('9055d4a0-416c-40c4-814b-0c6df2d0f691','system','record-preservation',?1,'1',?2,'70e2091f-b34d-4e08-abad-533415c4908c','approved',0,0)`)
      .bind(scenario === "subject" ? "other-record" : f.record.id, digest)
      .run()
    const authorization = ExecutionAuthorizationEntity.create({
      id: crypto.randomUUID(),
      caseId: "9055d4a0-416c-40c4-814b-0c6df2d0f691",
      operationKey: scenario === "operation" ? "other-operation" : "system.record.preserve",
      proposalDigest: scenario === "digest" ? "c".repeat(64) : digest,
      grantedToAccountId:
        scenario === "actor"
          ? "258bbdaa-4348-4953-bc9b-523250d0062e"
          : "70e2091f-b34d-4e08-abad-533415c4908c",
      grantedAt: new Date(Date.parse(now) - 1000),
      expiresAt: new Date(
        Date.parse(now) +
          (scenario === "expired" ? 0 : scenario === "expired-before-commit" ? 1000 : 3600000),
      ),
      usedAt: null,
    })
    if (authorization instanceof Error) {
      throw authorization
    }
    const attachment = await new AttachmentAdapter(createContext(f.db)).findById(
      f.record.attachmentId,
    )
    if (attachment === null || attachment instanceof Error) {
      throw new Error("missing attachment")
    }
    const adapter = new FinalizePreservedRecordPersistenceAdapter(
      createContext(f.db),
    ).withAuthorization({
      authorization,
      executionGuards: [
        f.db.prepare(scenario === "qualification" ? "SELECT json_extract('', '$')" : "SELECT 1"),
      ],
      assertions: [
        f.db.prepare(
          "SELECT CASE WHEN (SELECT revision FROM test_source_revision) = 1 THEN 1 ELSE json_extract('', '$') END",
        ),
      ],
    })
    if (scenario === "source") {
      await execSql(f.db, "UPDATE test_source_revision SET revision = 2")
    }
    const input = {
      command,
      authorization,
      attachment,
      recordAudit: audit(
        preservedRecordFields(f.record),
        "system.record.preserved",
        "system:preserved-record",
      ),
      policyAudit: audit(
        f.policy,
        "system.record.disclosure_policy.published",
        "system:record-disclosure-policy",
      ),
      holdAudit: audit(
        f.hold,
        "system.attachment.preservation.created",
        "system:attachment-preservation",
      ),
    }
    const execute = () => adapter.executeAuthorized(input)
    const result = await execute()
    if (scenario === "allowed") {
      expect(result).toBe(true)
      expect(await execute()).toBeInstanceOf(Error)
      expect(await adapter.find(command)).toEqual(f.record)
      const otherAuthorization = ExecutionAuthorizationEntity.create({
        id: crypto.randomUUID(),
        caseId: authorization.caseId,
        operationKey: authorization.operationKey,
        proposalDigest: authorization.proposalDigest,
        grantedToAccountId: authorization.grantedToAccountId,
        grantedAt: authorization.grantedAt,
        expiresAt: authorization.expiresAt,
        usedAt: null,
      })
      if (otherAuthorization instanceof Error) {
        throw otherAuthorization
      }
      const replayWithOtherAuthorization = new FinalizePreservedRecordPersistenceAdapter(
        createContext(f.db),
      ).withAuthorization({
        authorization: otherAuthorization,
        assertions: [f.db.prepare("SELECT 1")],
        executionGuards: [f.db.prepare("SELECT 1")],
      })
      expect(await replayWithOtherAuthorization.find(command)).toBeInstanceOf(Error)
    } else {
      expect(result).toBeInstanceOf(Error)
    }
    const expected = Number(scenario === "allowed")
    for (const table of [
      "system_preserved_records",
      "system_execution_authorizations",
      "system_attachment_preservations",
      "system_record_disclosure_policies",
    ]) {
      expect(
        await f.db
          .prepare(`SELECT count(*) AS count FROM ${table}`)
          .first<Record<string, unknown>>(),
      ).toEqual({
        count: expected,
      })
    }
    expect(
      await f.db.prepare("SELECT status FROM system_cases").first<Record<string, unknown>>(),
    ).toEqual({
      status: expected ? "executed" : "approved",
    })
    expect(
      await f.db.prepare("SELECT status FROM system_attachments").first<Record<string, unknown>>(),
    ).toEqual({
      status: expected ? "linked" : "pending",
    })
    expect(
      await f.db
        .prepare("SELECT count(*) AS count FROM system_audit_events")
        .first<Record<string, unknown>>(),
    ).toEqual({
      count: expected * 3,
    })
  }
})

const searchInput = {
  accountId: "reader",
  action: "read" as const,
  purpose: "company-retention",
  sourceNamespace: null,
  ownerContext: null,
  recordKind: null,
  sourceRecordId: null,
  after: null,
  limit: 1,
}

async function publishSearchGrant(
  f: Awaited<ReturnType<typeof fixture>>,
  grants: PreservedRecordDisclosurePolicyEntity["grants"],
  revision = 2,
) {
  const policy = PreservedRecordDisclosurePolicyEntity.create({
    ...disclosurePolicyFields(f.policy),
    revision,
    auditEventId: crypto.randomUUID(),
    grants,
  })
  if (policy instanceof Error) {
    throw policy
  }
  await f.db.batch([
    ...new PreservedRecordDisclosurePolicyRepository(createContext(f.db)).preparePublish(
      {
        assertions: [],
      },
      policy,
      audit(policy, "system.record.disclosure_policy.published", "system:record-disclosure-policy"),
    ),
  ])
}

function searchService(
  f: Awaited<ReturnType<typeof fixture>>,
  clock = () => new Date(now),
  database: D1Database = f.db,
) {
  const c = createContext(database, clock)
  const persistence = new DisclosePreservedRecordIndexPersistenceAdapter(c).withAuthorization({
    authorizationAssertions: () => [
      f.db.prepare(
        "SELECT CASE WHEN (SELECT revision FROM test_source_revision) = 1 THEN 1 ELSE json_extract('', '$') END",
      ),
    ],
  })
  return new DisclosePreservedRecordIndex(c, persistence)
}

const searchGrant = {
  accountId: "reader",
  actions: ["read" as const],
  purposes: ["company-retention"],
  validFrom: now,
  validUntil: null,
}

test("Systemだけで保全物を探し、未許可の記録をcursorや件数へ混ぜない", async () => {
  const f = await fixture()
  const others = [await fixture(f.db), await fixture(f.db)]
  for (const item of [f, ...others]) {
    await item.db.batch([
      ...item.policyStatements,
      ...item.holdStatements,
      ...item.finalizeStatements,
    ])
  }
  for (const item of others) {
    await publishSearchGrant(item, [searchGrant])
  }
  const service = searchService(f)
  const first = await service.execute(searchInput)
  if (first instanceof Error) {
    throw first
  }
  const ids = others.map((item) => item.record.id).sort()
  expect(first.records.map((record) => record.recordId)).toEqual(ids.slice(0, 1))
  expect(first.nextCursor).toBe(ids[0])
  expect(first.records[0]?.source.sourceRevision).toBeNull()
  expect(first.records[0]?.source.sourceRecordedAt).toBeNull()
  expect(JSON.stringify(first)).not.toContain(f.record.id)
  expect(first).not.toHaveProperty("total")
  const second = await service.execute({ ...searchInput, after: first.nextCursor })
  if (second instanceof Error) {
    throw second
  }
  expect(second.records.map((record) => record.recordId)).toEqual(ids.slice(1))
  expect(second.nextCursor).toBeNull()
  for (const filter of [
    { action: "export" as const },
    { purpose: "other-purpose" },
    { sourceNamespace: "another-source" },
    { ownerContext: "another-context" },
    { recordKind: "another-kind" },
    { sourceRecordId: "another-record" },
  ]) {
    expect(await service.execute({ ...searchInput, ...filter })).toEqual({
      records: [],
      nextCursor: null,
    })
  }
  expect(
    await f.db
      .prepare(
        "SELECT count(*) AS count FROM system_audit_events WHERE action = 'system.record.searched'",
      )
      .first<Record<string, unknown>>(),
  ).toEqual({ count: 8 })
})

test("期限到来・資格変更・監査失敗では保全物の一覧を返さない", async () => {
  for (const failure of ["expiry", "authority", "audit", "policy"]) {
    const f = await fixture()
    await f.db.batch([...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements])
    await publishSearchGrant(f, [
      { ...searchGrant, validUntil: new Date(Date.parse(now) + 1000).toISOString() },
    ])
    const changes: Record<string, string> = {
      authority: "UPDATE test_source_revision SET revision = 2",
      audit:
        "CREATE TRIGGER reject_search_audit BEFORE INSERT ON system_audit_events WHEN NEW.action = 'system.record.searched' BEGIN SELECT RAISE(ABORT, 'audit unavailable'); END",
      policy: `DROP TRIGGER system_record_disclosure_prevent_update;
        UPDATE system_record_disclosure_policies SET snapshot_json = json_set(snapshot_json, '$.status', 'revoked') WHERE revision = 2;`,
    }
    let pendingChange: string | null = null
    // 2回目の時刻取得で変更を予約し、確定のbatchを送る直前に割り込ませる。
    const interleaved = new Proxy(f.db, {
      get(target, property) {
        if (property === "batch") {
          return async (statements: Array<D1PreparedStatement>) => {
            const change = pendingChange
            pendingChange = null
            if (change !== null) {
              await execSql(target, change)
            }
            return target.batch(statements)
          }
        }
        const value: unknown = Reflect.get(target, property, target)
        return typeof value === "function" ? value.bind(target) : value
      },
    })
    const calls: Date[] = []
    const service = searchService(
      f,
      () => {
        calls.push(new Date(now))
        if (calls.length === 2) {
          if (failure === "expiry") {
            return new Date(Date.parse(now) + 1000)
          }
          pendingChange = changes[failure] ?? null
        }
        return new Date(now)
      },
      interleaved,
    )
    expect(await service.execute(searchInput)).toBeInstanceOf(Error)
    expect(
      await f.db
        .prepare(
          "SELECT count(*) AS count FROM system_audit_events WHERE action = 'system.record.searched'",
        )
        .first<Record<string, unknown>>(),
    ).toEqual({ count: 0 })
  }
})

test("期限外の候補が一取得分を超えても許可済み記録まで走査し、元版を推測しない", async () => {
  const f = await fixture()
  const fixtures = [f, ...(await Promise.all(Array.from({ length: 52 }, () => fixture(f.db))))]
  fixtures.sort((left, right) => left.record.id.localeCompare(right.record.id))
  const allowed = fixtures.slice(-2)
  for (const item of fixtures) {
    await item.db.batch([
      ...item.policyStatements,
      ...item.holdStatements,
      ...item.finalizeStatements,
    ])
    const grants = allowed.includes(item)
      ? [searchGrant]
      : [
          {
            ...searchGrant,
            validFrom: new Date(Date.parse(now) - 1000).toISOString(),
            validUntil: now,
          },
        ]
    await publishSearchGrant(item, grants)
  }
  const service = searchService(f)
  const first = await service.execute({ ...searchInput, sourceRecordId: "original-1" })
  if (first instanceof Error) {
    throw first
  }
  expect(first.records.map((record) => record.recordId)).toEqual([allowed[0]?.record.id])
  expect(first.nextCursor).toBe(allowed[0]?.record.id)
  const second = await service.execute({ ...searchInput, after: first.nextCursor })
  if (second instanceof Error) {
    throw second
  }
  expect(second.records.map((record) => record.recordId)).toEqual([allowed[1]?.record.id])
  expect(second.nextCursor).toBeNull()
  expect(second.records[0]?.source.sourceRevision).toBeNull()
  expect(second.records[0]?.source.sourceRecordedAt).toBeNull()
  expect(await service.execute({ ...searchInput, limit: 51 })).toBeInstanceOf(Error)
  const c = createContext(f.db, () => new Date(now))
  const persistence = new DisclosePreservedRecordIndexPersistenceAdapter(c).withAuthorization({
    authorizationAssertions: () => [],
  })
  const unauthorized = new DisclosePreservedRecordIndex(c, persistence)
  expect(await unauthorized.execute(searchInput)).toBeInstanceOf(Error)
})

test("過去のcursorで開示設定の最新版を迂回せず、将来の許可を先取りしない", async () => {
  const f = await fixture()
  const records = [f, await fixture(f.db)].sort((left, right) =>
    left.record.id.localeCompare(right.record.id),
  )
  for (const item of records) {
    await item.db.batch([
      ...item.policyStatements,
      ...item.holdStatements,
      ...item.finalizeStatements,
    ])
    await publishSearchGrant(item, [searchGrant])
  }
  const page = await searchService(f).execute(searchInput)
  if (page instanceof Error) {
    throw page
  }
  const later = records[1]
  if (later === undefined || page.nextCursor === null) {
    throw new Error("second page missing")
  }
  await publishSearchGrant(later, [], 3)
  expect(await searchService(f).execute({ ...searchInput, after: page.nextCursor })).toEqual({
    records: [],
    nextCursor: null,
  })
  await publishSearchGrant(
    later,
    [{ ...searchGrant, validFrom: new Date(Date.parse(now) + 60000).toISOString() }],
    4,
  )
  expect(await searchService(f).execute({ ...searchInput, after: page.nextCursor })).toEqual({
    records: [],
    nextCursor: null,
  })
  const effective = await searchService(f, () => new Date(Date.parse(now) + 60000)).execute({
    ...searchInput,
    after: page.nextCursor,
  })
  if (effective instanceof Error) {
    throw effective
  }
  expect(effective.records.map((record) => record.recordId)).toEqual([later.record.id])
  expect(effective.nextCursor).toBeNull()
})

test.each(["read", "export"] as const)(
  "一覧の%sはアプリ時刻の後で期限切れとなった許可をDB時刻で拒否する",
  async (action) => {
    const f = await fixture()
    await f.db.batch([...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements])
    const appAt = new Date(Date.now() - 5000)
    const end = new Date(appAt.getTime() + 1000).toISOString()
    await publishSearchGrant(f, [{ ...searchGrant, actions: [action], validUntil: end }])
    let clockCalls = 0
    const result = await searchService(f, () => {
      clockCalls++
      return appAt
    }).execute({ ...searchInput, action })
    expect(clockCalls).toBe(2)
    expect(result).toBeInstanceOf(Error)
    expect(
      await f.db
        .prepare(
          "SELECT count(*) AS count FROM system_audit_events WHERE action = 'system.record.searched'",
        )
        .first<Record<string, unknown>>(),
    ).toEqual({ count: 0 })
  },
)

for (const action of ["read", "export"] as const) {
  test.each(["account", "matching"] as const)(
    `一覧の${action}は期限後も有効な同一許可だけを使う（%s）`,
    async (kind) => {
      const f = await fixture()
      await f.db.batch([...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements])
      const appAt = new Date(Date.now() - 5000)
      const expired = {
        ...searchGrant,
        actions: [action],
        validUntil: new Date(appAt.getTime() + 1000).toISOString(),
      }
      const remaining = {
        ...searchGrant,
        actions: [action],
        ...(kind === "account" ? { accountId: "another-reader" } : {}),
      }
      await publishSearchGrant(
        f,
        kind === "matching"
          ? [{ ...expired, accountId: "another-reader" }, remaining]
          : [expired, remaining],
      )
      const result = await searchService(f, () => appAt).execute({ ...searchInput, action })
      if (kind === "matching") {
        if (result instanceof Error) {
          throw result
        }
        expect(result.records.map((record) => record.recordId)).toEqual([f.record.id])
      } else {
        expect(result).toBeInstanceOf(Error)
      }
      expect(
        await f.db
          .prepare(
            "SELECT count(*) AS count FROM system_audit_events WHERE action = 'system.record.searched'",
          )
          .first<Record<string, unknown>>(),
      ).toEqual({ count: kind === "matching" ? 1 : 0 })
    },
  )
}

test.each(["read", "export"] as const)(
  "一覧の%sの最終保存は開始時刻を含み、終了時刻を含めない",
  async (action) => {
    const f = await fixture()
    await f.db.batch([...f.policyStatements, ...f.holdStatements, ...f.finalizeStatements])
    const start = Date.now() + 60000
    const end = start + 1000
    await publishSearchGrant(f, [
      {
        ...searchGrant,
        actions: [action],
        validFrom: new Date(start).toISOString(),
        validUntil: new Date(end).toISOString(),
      },
    ])
    const policy = await new PreservedRecordDisclosurePolicyRepository(
      createContext(f.db),
    ).findCurrent(
      {
        assertions: [],
      },
      f.policy.id,
    )
    if (policy === null || policy instanceof Error) {
      throw new Error("policy missing")
    }
    const writer = new DisclosePreservedRecordIndexPersistenceAdapter(
      createContext(f.db),
    ).withAuthorization({
      authorizationAssertions: () => [f.db.prepare("SELECT 1")],
    })
    for (const at of [start, end - 1]) {
      expect(
        await writer.write({
          policies: [policy],
          accountId: "reader",
          action,
          purpose: searchInput.purpose,
          at: new Date(at),
          audit: audit(
            {
              ...preservedRecordFields(f.record),
              auditEventId: crypto.randomUUID(),
            },
            "system.record.searched",
            "system:preserved-record-search",
          ),
        }),
      ).not.toBeInstanceOf(Error)
    }
    for (const mismatch of [
      { accountId: "another-reader", action, purpose: searchInput.purpose },
      {
        accountId: "reader",
        action: action === "read" ? ("export" as const) : ("read" as const),
        purpose: searchInput.purpose,
      },
      { accountId: "reader", action, purpose: "another-purpose" },
    ]) {
      expect(
        await writer.write({
          policies: [policy],
          ...mismatch,
          at: new Date(start),
          audit: audit(
            {
              ...preservedRecordFields(f.record),
              auditEventId: crypto.randomUUID(),
            },
            "system.record.searched",
            "system:preserved-record-search",
          ),
        }),
      ).toBeInstanceOf(Error)
    }
    for (const at of [start - 1, end, end + 1]) {
      expect(
        await writer.write({
          policies: [policy],
          accountId: "reader",
          action,
          purpose: searchInput.purpose,
          at: new Date(at),
          audit: audit(
            {
              ...preservedRecordFields(f.record),
              auditEventId: crypto.randomUUID(),
            },
            "system.record.searched",
            "system:preserved-record-search",
          ),
        }),
      ).toBeInstanceOf(Error)
    }
    expect(
      await f.db
        .prepare(
          "SELECT count(*) AS count FROM system_audit_events WHERE action = 'system.record.searched'",
        )
        .first<Record<string, unknown>>(),
    ).toEqual({ count: 2 })
  },
)
