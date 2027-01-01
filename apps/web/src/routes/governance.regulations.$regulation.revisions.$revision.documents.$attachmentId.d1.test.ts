import { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { employedApiFixture } from "@tests/employed-api"
import { grantPermissions } from "@tests/grant-permissions"
import { prepareReview } from "@tests/prepare-review"
import { expect, test } from "vitest"

const root = "governance/regulations"

test("規程の原本は参照の権限で全ての版、確認の権限だけなら周知した確定の版だけを開ける", async () => {
  const storage = createAttachmentStorage()
  const { call, db, fixture, person } = await employedApiFixture(
    "/",
    "regulation",
    ["regulation:read", "regulation:write"],
    0,
    storage.env,
  )
  const [, , outsider, employee] = fixture.people as [
    typeof person,
    typeof person,
    typeof person,
    typeof person,
  ]
  await grantPermissions(db, employee.accountId, ["regulation:acknowledge"])
  const review = await prepareReview(fixture, call, "regulation_review")
  const today = new ResolveCompanyBusinessDateService().resolve({
    now: fixture.context.env.NOW!,
    timeZone: "Asia/Tokyo",
  }) as string
  const send = async (path: string, body: unknown) => {
    const response = await call(path, body, undefined, undefined, "regulation_review@1")
    expect(response.status, await response.clone().text()).toBe(200)
    return (await response.json()) as { id: string }
  }
  const document = await storage.store(db, {
    ownerAccountId: person.accountId,
    name: "rules.pdf",
    content: "%PDF-1.7 work rules",
    at: fixture.at,
  })
  const draft = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    kind: "work_rules",
    title: "Work rules",
    body: "Working hours are from nine to six.",
    effective_from: today,
    effective_until: null,
    limits: [],
    documents: [document],
    renewal: null,
    amendment_summary: null,
    change: { type: "drafted" } as Record<string, unknown>,
    reason: "Prepare the rules",
  }
  await send(root, draft)
  const listed = await call(`${root}?id=${draft.id}`)
  const { data } = (await listed.json()) as {
    data: { approval_payload: Record<string, unknown> }[]
  }
  const application = await review.submit(data[0]!.approval_payload)
  await review.approve(application, 1)
  await review.approve(application, 2)
  await send(root, {
    ...draft,
    expected_revision: 1,
    change: { type: "established", application_number: application.id },
    reason: "Approved",
  })
  const open = async (
    revision: number,
    as: typeof person,
    attachmentId = document.attachment_id,
  ) => {
    const response = await call(
      `${root}/${draft.id}/revisions/${revision}/documents/${attachmentId}`,
      undefined,
      undefined,
      undefined,
      undefined,
      as,
    )
    return { status: response.status, body: await response.text() }
  }
  const missing = {
    status: 404,
    body: JSON.stringify({ error: "attachment not found", code: "attachment_not_found" }),
  }
  const opened = { status: 200, body: "%PDF-1.7 work rules" }
  for (const revision of [1, 2]) {
    expect(await open(revision, person)).toEqual(opened)
    expect(await open(revision, employee)).toEqual(missing)
  }
  expect(await open(3, person)).toEqual(missing)
  expect((await open(2, outsider)).status).toBe(403)
  const events = `${root}/${draft.id}/events`
  const notice = await send(events, {
    kind: "notified",
    revision: 2,
    occurred_on: today,
    method: "electronic",
    note: null,
  })
  expect(await open(2, employee)).toEqual(opened)
  const receipt = await storage.store(db, {
    ownerAccountId: person.accountId,
    name: "receipt.pdf",
    content: "%PDF-1.7 receipt",
    at: fixture.at,
  })
  await send(events, {
    kind: "filed",
    revision: 2,
    occurred_on: today,
    note: null,
    document: receipt,
  })
  expect(await open(2, employee, receipt.attachment_id)).toEqual(missing)
  expect(await open(1, person, receipt.attachment_id)).toEqual(missing)
  expect(await open(1, employee)).toEqual(missing)
  // 周知を取り消すと、確認を記録できなくなるのと同じ時から開けない。
  await send(events, { kind: "retracted", event_id: notice.id, note: "Notified by mistake" })
  expect(await open(2, employee)).toEqual(missing)
  expect(
    await db
      .prepare(
        "SELECT actor_account_id,target_type,target_id,json_extract(metadata_json,'$.revision') AS revision,json_extract(metadata_json,'$.attachmentId') AS attachment_id FROM system_audit_events WHERE action='regulation.document.read' ORDER BY rowid",
      )
      .all(),
  ).toMatchObject({
    results: [
      [person, 1],
      [person, 2],
      [employee, 2],
    ].map(([reader, revision]) => ({
      actor_account_id: (reader as typeof person).accountId,
      target_type: "regulation",
      target_id: draft.id,
      revision,
      attachment_id: document.attachment_id,
    })),
  })
  expect(await open(2, person, receipt.attachment_id)).toEqual({
    status: 200,
    body: "%PDF-1.7 receipt",
  })
})
