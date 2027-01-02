import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { expect, test } from "vitest"
import { createContext } from "@open-base/core/lib/database/create-context"
import { AttachmentRangeValue } from "@open-base/core/attachment/attachment/domain/values/attachment-range.value"
import { AttachmentContentAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-content.adapter"
import { AttachmentRepository } from "@open-base/core/attachment/attachment/infrastructure/repositories/attachment.repository"
import { CORE_MIGRATIONS_DIRECTORY } from "@tests/system/core-migrations-directory.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createSystemAttachmentTestKekEnvironment } from "@tests/system/create-system-attachment-test-kek-environment.test-support"
import { execSql } from "@tests/system/exec-sql.test-support"
import { SystemAttachmentTestBucket } from "@tests/system/system-attachment-test-bucket.test-support"
import { testAccountId, testLiteralId } from "@tests/system/system-test-id.test-support"
import { wholeEncryptedAttachment } from "@tests/system/whole-encrypted-attachment.test-support"

const preservationMigration = "0084_attachment_preservation_records.sql"
const scanMigration = "0085_attachment_scan_state.sql"
const chunkMigration = readdirSync(CORE_MIGRATIONS_DIRECTORY).find((file) =>
  file.endsWith("_attachment_chunks.sql"),
)
const read = (name: string) => readFileSync(join(CORE_MIGRATIONS_DIRECTORY, name), "utf8")
const before = (name: string) =>
  readdirSync(CORE_MIGRATIONS_DIRECTORY)
    .filter((file) => file.endsWith(".sql") && file < name)
    .sort()
    .map(read)
    .join("\n")

const actor = testAccountId("actor")
const requester = testAccountId("requester")
const digest = "a".repeat(64)
const attachments = {
  held: "linked",
  retained: "pending",
  released: "pending",
  frozen: "linked",
  thawed: "linked",
  requested: "pending",
  plain: "pending",
} as const
const id = (name: string) => testLiteralId(name)

/** 保全の3つの形、記録の引退の凍結（続いているものと解いたもの）、保全の申請、保全した記録を入れたDB。 */
async function filled() {
  const db = await createLocalD1Database({ schema: before(preservationMigration) })
  const audits = [
    "held",
    "retained",
    "released",
    "released-end",
    "record",
    "policy",
    ...["frozen", "thawed"].flatMap((name) =>
      ["freeze", "plan", "page", "receipt"].map((kind) => `${name}-${kind}`),
    ),
    "thawed-release",
  ]
  const hold = (name: string, kind: string, until: string) =>
    `('${id(`${name}-hold`)}','${id(name)}','${digest}','${kind}',${until},'Review','${actor}',200,'${id(`audit-${name}`)}',1)`

  // 引退の記録の間の約束はこの試験の対象でないので、添付を指す行を足すtriggerだけを残す。
  const guards = await db
    .prepare(
      `SELECT name FROM sqlite_master WHERE type='trigger' AND name <> 'system_record_retirement_receipts_pin_attachments'
         AND (tbl_name LIKE 'system_record_%' OR tbl_name = 'system_preserved_records')`,
    )
    .all<{ name: string }>()
  await execSql(db, guards.results.map((row) => `DROP TRIGGER ${row.name};`).join("\n"))
  await execSql(
    db,
    `INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES
      ('${actor}','active',0,10,10),('${requester}','active',0,10,10);
    INSERT INTO system_attachments
      (id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,wrapped_dek,wrapped_dek_iv,content_iv,kek_version,created_at,linked_at) VALUES
      ${Object.entries(attachments)
        .map(
          ([name, status]) =>
            `('${id(name)}','${actor}','att/${id(name)}','${status}','application/pdf',1,'evidence.pdf','${digest}','key','iv','iv',1,100,${status === "linked" ? 150 : "NULL"})`,
        )
        .join(",")};
    DROP TRIGGER system_attachment_preservations_insert;
    DROP TRIGGER system_attachment_preservations_update;
    INSERT INTO system_audit_events(event_id,action,target_type,outcome,occurred_at) VALUES
      ${audits.map((name) => `('${id(`audit-${name}`)}','test.recorded','test','succeeded',200)`).join(",")};
    INSERT INTO system_attachment_preservations
      (id,attachment_id,plaintext_sha256,kind,retain_until,reason,created_by_account_id,created_at,created_audit_event_id,revision) VALUES
      ${hold("held", "hold", "NULL")},${hold("retained", "retention", "900")},${hold("released", "hold", "NULL")};
    UPDATE system_attachment_preservations SET revision=2,release_operation_id='${id("operation")}',
      released_by_account_id='${actor}',released_at=300,release_reason='Done',release_audit_event_id='${id("audit-released-end")}'
      WHERE id='${id("released-hold")}';`,
  )
  await db.batch([
    db
      .prepare(
        `INSERT INTO system_record_disclosure_policies(revision_id,id,revision,record_id,audit_event_id,snapshot_json)
         SELECT ?1,?2,1,?3,?4,json_object('id',?2,'revision',1,'recordId',?3,'auditEventId',?4,'grants',json_array(),
           'status','active','publishedAt','2026-01-01T00:00:00Z')`,
      )
      .bind(id("policy-revision"), id("policy"), id("record"), id("audit-policy")),
    db
      .prepare(
        `INSERT INTO system_preserved_records
           (id,attachment_id,preservation_id,disclosure_policy_id,disclosure_policy_revision,audit_event_id,snapshot_json)
         SELECT ?1,?2,?3,?4,1,?5,json_object('id',?1,'attachmentId',?2,'preservationId',?3,'disclosurePolicyId',?4,
           'disclosurePolicyRevision',1,'auditEventId',?5,'source',json_object('capturedAt','2026-01-01T00:00:00Z'),
           'sourceAuthorizationRef',json_object(),'finalizedAt','2026-01-02T00:00:00Z')`,
      )
      .bind(id("record"), id("held"), id("held-hold"), id("policy"), id("audit-record")),
    ...["frozen", "thawed"].flatMap((name) => freeze(db, name)),
  ])
  await execSql(
    db,
    `INSERT INTO system_procedure_definitions(id,key,current_revision,status,created_at,updated_at)
      VALUES ('${id("definition")}','record.preserve',1,'active',20,20);
    INSERT INTO system_procedure_definition_revisions
      (id,procedure_key,revision,title,category,input_schema_json,decision_policy_json,created_by_account_id,created_at)
      VALUES ('${id("definition-revision")}','record.preserve',1,'Preserve','operation','{}','{}','${requester}',20);
    INSERT INTO system_proposal_series(id,procedure_key,created_by_account_id,created_at)
      VALUES ('${id("series")}','record.preserve','${requester}',200);
    INSERT INTO system_proposals
      (id,series_id,version,procedure_key,procedure_revision,body_json,digest,created_by_account_id,created_at)
      VALUES ('${id("proposal")}','${id("series")}',1,'record.preserve',1,
        '{"operation":"system.record.preserve","attachmentId":"${id("requested")}"}','${digest}','${requester}',200);`,
  )

  return db
}

/** 一つの添付を凍結した、記録の引退の記録。`thawed` は凍結を解いてある。 */
function freeze(db: D1Database, name: string): ReadonlyArray<D1PreparedStatement> {
  const released = name === "thawed"
  const audit = (kind: string) => id(`audit-${name}-${kind}`)

  return [
    db
      .prepare(
        `INSERT INTO system_record_source_freezes
           (id,source_namespace,owner_context,revision,created_audit_event_id,release_audit_event_id,snapshot_json)
         SELECT ?1,?2,'example',?3,?4,?5,json_object('id',?1,'sourceNamespace',?2,'ownerContext','example','revision',?3,
           'auditEventId',?4,'actorAccountId',?6,'reason','Move','createdAt','2026-01-01T00:00:00Z','release',
           CASE WHEN ?5 IS NULL THEN NULL ELSE json_object('auditEventId',?5,'actorAccountId',?6,'reason','Undo',
             'at','2026-01-02T00:00:00Z') END)`,
      )
      .bind(
        id(`${name}-freeze`),
        name,
        released ? 2 : 1,
        audit("freeze"),
        released ? audit("release") : null,
        actor,
      ),
    db
      .prepare(
        `INSERT INTO system_record_retirement_plans(id,freeze_id,digest,audit_event_id,snapshot_json)
         SELECT ?1,?2,?3,?4,json_object('id',?1,'freezeId',?2,'auditEventId',?4,
           'capability',json_object('recordKinds',json_array('document')),'coverage',json_array('document'))`,
      )
      .bind(id(`${name}-plan`), id(`${name}-freeze`), digest, audit("plan")),
    db
      .prepare(
        `INSERT INTO system_record_coverage_pages(id,freeze_id,record_kind,sequence,digest,audit_event_id,snapshot_json)
         SELECT ?1,?2,'document',1,?3,?4,json_object('id',?1,'freezeId',?2,'recordKind','document','sequence',1,'records',
           json_array(json_object('source',json_object('formatId','system-attachment-record','formatVersion',1,'recordId',?5))))`,
      )
      .bind(id(`${name}-page`), id(`${name}-freeze`), digest, audit("page"), id(name)),
    db
      .prepare(
        `INSERT INTO system_record_retirement_receipts(id,plan_id,ordinal,digest,coverage_page_id,audit_event_id,snapshot_json)
         SELECT ?1,?2,1,?3,?4,?5,json_object('id',?1,'planId',?2,'ordinal',1,'coveragePageId',?4,'auditEventId',?5)`,
      )
      .bind(
        id(`${name}-receipt`),
        id(`${name}-plan`),
        digest,
        id(`${name}-page`),
        audit("receipt"),
      ),
  ]
}

async function preservations(db: D1Database) {
  const { results } = await db
    .prepare("SELECT * FROM system_attachment_preservations ORDER BY rowid")
    .all<Record<string, unknown>>()

  return results
}

test("保全の行を失わずに、凍結と保全の申請が守っていた添付を無期限の保全へ直す", async () => {
  const db = await filled()
  const kept = await preservations(db)
  expect(kept).toHaveLength(3)

  await execSql(db, read(preservationMigration))

  const rows = await preservations(db)
  expect(rows.slice(0, 3)).toEqual(kept)
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])
  expect(
    rows.slice(3).map((row) => [row.attachment_id, row.kind, row.created_by_account_id]),
  ).toEqual(
    expect.arrayContaining([
      [id("frozen"), "hold", actor],
      [id("requested"), "hold", requester],
    ]),
  )
  expect(rows).toHaveLength(5)
  const audits = await db
    .prepare(
      `SELECT count(*) AS count FROM system_attachment_preservations preservation
       JOIN system_audit_events event ON event.event_id = preservation.created_audit_event_id
         AND event.action = 'system.attachment.preservation.created' AND event.target_id = preservation.id
         AND json_extract(event.after_json, '$.attachmentId') = preservation.attachment_id`,
    )
    .first<number>("count")
  expect(audits).toBe(2)

  const erase = (name: string) =>
    db
      .prepare(
        "UPDATE system_attachments SET status='erased',wrapped_dek=NULL,wrapped_dek_iv=NULL,erased_at=400 WHERE id=?",
      )
      .bind(id(name))
      .run()
  for (const name of ["held", "retained", "frozen", "requested"]) {
    await expect(erase(name)).rejects.toThrow("attachment_preserved")
  }
  for (const name of ["released", "thawed", "plain"]) {
    expect((await erase(name)).success).toBe(true)
  }
})

/** 検査の5つの状態の添付を入れたDB。行を足した時に作られる検査の行を、状態に合わせて進める。 */
async function scanned() {
  const db = await createLocalD1Database({ schema: before(scanMigration) })
  await execSql(
    db,
    `INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES ('${actor}','active',0,10,10);
    INSERT INTO system_attachments
      (id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,wrapped_dek,wrapped_dek_iv,content_iv,kek_version,created_at) VALUES
      ${["waiting", "clean", "infected", "failed", "unscanned"]
        .map(
          (name) =>
            `('${id(name)}','${actor}','att/${id(name)}','pending','application/pdf',1,'evidence.pdf','${digest}','key','iv','iv',1,100)`,
        )
        .join(",")};
    UPDATE system_attachment_scans SET state='clean',updated_at=300,revision=revision+1 WHERE attachment_id='${id("clean")}';
    UPDATE system_attachment_scans SET state='infected',reason_code='signature',updated_at=301,revision=revision+1 WHERE attachment_id='${id("infected")}';
    UPDATE system_attachment_scans SET state='failed',reason_code='scanner_unavailable',updated_at=302,revision=revision+1 WHERE attachment_id='${id("failed")}';
    UPDATE system_attachment_scans SET state='unscanned',updated_at=303,revision=revision+1 WHERE attachment_id='${id("unscanned")}';
    UPDATE system_attachments SET status='linked',linked_at=400 WHERE id='${id("clean")}';`,
  )

  return db
}

test("検査の状態と理由と時刻を添付の行へ移し、紐付けと状態の変更の守りを保つ", async () => {
  const db = await scanned()

  await execSql(db, read(scanMigration))

  const { results } = await db
    .prepare(
      "SELECT id, status, scan_state, scan_reason_code, scanned_at, purge_failed_at FROM system_attachments ORDER BY rowid",
    )
    .all()
  expect(results.map((row) => Object.values(row))).toEqual([
    [id("waiting"), "pending", "pending", null, null, null],
    [id("clean"), "linked", "clean", null, 300, null],
    [id("infected"), "pending", "infected", "signature", 301, null],
    [id("failed"), "pending", "failed", "scanner_unavailable", 302, null],
    [id("unscanned"), "pending", "unscanned", null, 303, null],
  ])
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])

  const change = (name: string, set: string) =>
    db.prepare(`UPDATE system_attachments SET ${set} WHERE id=?`).bind(id(name)).run()
  for (const name of ["waiting", "infected", "failed"]) {
    await expect(change(name, "status='linked',linked_at=500")).rejects.toThrow(
      "attachment_scan_not_accepted",
    )
  }
  expect((await change("unscanned", "status='linked',linked_at=500")).success).toBe(true)
  await expect(change("infected", "scan_state='clean',scan_reason_code=NULL")).rejects.toThrow(
    "attachment_scan_transition_invalid",
  )
  await expect(change("failed", "scan_state='clean',scan_reason_code=NULL")).rejects.toThrow(
    "attachment_scan_transition_invalid",
  )
  for (const set of ["scan_reason_code='other'", "scanned_at=600"]) {
    await expect(change("infected", set)).rejects.toThrow("attachment_scan_transition_invalid")
  }
  await change("failed", "scan_state='pending',scan_reason_code=NULL,scanned_at=NULL")
  await change("failed", "scan_state='clean',scanned_at=600")
})

test("検査の行の無い添付があれば、移行全体を止める", async () => {
  const db = await scanned()
  const triggers = await db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='trigger' AND tbl_name='system_attachment_scans'",
    )
    .all<{ name: string }>()
  await execSql(db, triggers.results.map((row) => `DROP TRIGGER ${row.name};`).join("\n"))
  await db
    .prepare("DELETE FROM system_attachment_scans WHERE attachment_id=?")
    .bind(id("waiting"))
    .run()

  await expect(execSql(db, read(scanMigration))).rejects.toThrow("NOT NULL constraint failed")
})

test("本体をかたまりに分ける形に替えても、前に預けた添付は行も内容も失わない", async () => {
  if (chunkMigration === undefined) {
    throw new Error("migration is missing")
  }
  const db = await createLocalD1Database({ schema: before(chunkMigration) })
  const row = (name: string, status: string, columns: string) =>
    `('${id(name)}','${actor}','att/${id(name)}','${status}','application/pdf',${wholeEncryptedAttachment.plaintext.byteLength},
      'evidence.pdf','${wholeEncryptedAttachment.plaintextSha256}',${columns})`
  const key = `'${wholeEncryptedAttachment.wrappedDek}','${wholeEncryptedAttachment.wrappedDekIv}'`
  const iv = `'${wholeEncryptedAttachment.contentIv}',${wholeEncryptedAttachment.kekVersion},100`
  await execSql(
    db,
    `INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES ('${actor}','active',0,10,10);
    INSERT INTO system_attachments
      (id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,wrapped_dek,wrapped_dek_iv,
       content_iv,kek_version,created_at,linked_at,erased_at,scan_state,scan_reason_code,scanned_at,purge_failed_at) VALUES
      ${row("waiting", "uploading", `${key},${iv},NULL,NULL,'pending',NULL,NULL,NULL`)},
      ${row("plain", "pending", `${key},${iv},NULL,NULL,'unscanned',NULL,100,700`)},
      ${row("held", "pending", `${key},${iv},NULL,NULL,'clean',NULL,200,NULL`)},
      ${row("linked", "linked", `${key},${iv},150,NULL,'clean',NULL,200,NULL`)},
      ${row("erased", "erased", `NULL,NULL,${iv},150,300,'infected','signature',200,NULL`)};
    INSERT INTO system_attachment_preservations
      (id,attachment_id,plaintext_sha256,kind,reason,created_by_account_id,created_at,created_audit_event_id,revision) VALUES
      ('${id("held-hold")}','${id("held")}','${wholeEncryptedAttachment.plaintextSha256}','hold','Review','${actor}',200,'${id("audit-held")}',1);`,
  )
  const rows = async () =>
    (await db.prepare("SELECT * FROM system_attachments ORDER BY id").all()).results
  // 列の並びは変わるが、indexとtriggerは中身も変わらない。
  const objects = async () =>
    (
      await db
        .prepare(
          `SELECT type, name, sql FROM sqlite_master WHERE tbl_name = 'system_attachments' AND type <> 'table' ORDER BY name`,
        )
        .all()
    ).results
  const kept = await rows()
  const guards = await objects()
  expect(kept).toHaveLength(5)

  await execSql(db, read(chunkMigration))

  expect(await rows()).toEqual(kept)
  expect(await objects()).toEqual(guards)
  expect((await db.prepare("PRAGMA foreign_key_check").all()).results).toEqual([])

  const context = createContext(db)
  const bucket = new SystemAttachmentTestBucket()
  const storage = {
    env: {
      ATTACHMENTS: bucket as unknown as R2Bucket,
      ATTACHMENT_KEKS: createSystemAttachmentTestKekEnvironment(1),
    },
  }
  for (const name of ["plain", "held", "linked"]) {
    const attachment = await new AttachmentRepository(context).findById(id(name))
    if (attachment === null || attachment instanceof Error) {
      throw new Error("attachment is missing")
    }
    await bucket.put(attachment.objectKey, wholeEncryptedAttachment.ciphertext)
    const content = await new AttachmentContentAdapter(context).read({
      attachment,
      storage,
      range: AttachmentRangeValue.whole(attachment.byteSize),
    })
    if (content instanceof Error) {
      throw content
    }
    expect(await new Response(content).bytes()).toEqual(wholeEncryptedAttachment.plaintext)
  }

  // 新しい形の添付は IV を持たずに足せる。保全した添付の IV は、これまでどおり変えられない。
  await execSql(
    db,
    `INSERT INTO system_attachments
      (id,owner_account_id,object_key,status,content_type,byte_size,file_name,plaintext_sha256,wrapped_dek,wrapped_dek_iv,kek_version,created_at)
      VALUES ('${id("chunked")}','${actor}','att/${id("chunked")}','uploading','application/pdf',1,'evidence.pdf','','key','iv',1,100);`,
  )
  await expect(
    db
      .prepare("UPDATE system_attachments SET content_iv = NULL WHERE id = ?")
      .bind(id("held"))
      .run(),
  ).rejects.toThrow("attachment_preserved_content_immutable")
})
