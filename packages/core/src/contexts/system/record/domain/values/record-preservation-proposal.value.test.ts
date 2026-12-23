import { RecordPreservationProposalValue } from "@open-base/core/system/record/domain/values/record-preservation-proposal.value"
import { PreservedRecordDisclosurePolicyEntity } from "@open-base/core/system/record/domain/entities/preserved-record-disclosure-policy.entity"
import { PreservedRecordEntity } from "@open-base/core/system/record/domain/entities/preserved-record.entity"
import { AttachmentPreservationEntity } from "@open-base/core/system/attachment/domain/entities/attachment-preservation.entity"
import { expect, test } from "vitest"

const input = {
  id: crypto.randomUUID(),
  source: {
    sourceNamespace: "source-tenant-1",
    ownerContext: "sample-records",
    recordKind: "record",
    recordId: "original-1",
    formatId: "sample-record",
    formatVersion: 1,
    sourceRevision: null,
    sourceRecordedAt: null,
    capturedAt: "2026-09-13T00:00:00.000Z",
    contentDigest: "a".repeat(64),
  },
  attachmentId: crypto.randomUUID(),
  attachmentDigest: "b".repeat(64),
  preservationId: crypto.randomUUID(),
  disclosurePolicyId: crypto.randomUUID(),
  disclosurePolicyRevision: 1,
  sourceAuthorizationRef: {
    context: "sample-records",
    kind: "export-grant",
    id: "grant-1",
    version: "1",
  },
  actorAccountId: "a3e16d2a-d110-49b0-9ecb-e7b88a1c35ce",
  finalizedAt: "2026-09-13T00:00:01.000Z",
  reason: "Preserve confirmed source",
  auditEventId: crypto.randomUUID(),
}
const hold = {
  id: input.preservationId,
  attachmentId: input.attachmentId,
  sha256: input.attachmentDigest,
  kind: "hold",
  retainUntil: null,
  reason: input.reason,
  actorAccountId: input.actorAccountId,
  createdAt: input.finalizedAt,
  auditEventId: crypto.randomUUID(),
  revision: 1,
  release: null,
}

async function proposal(
  options: {
    record?: unknown
    hold?: unknown
    grants?: unknown
    policyAuditId?: string
    publishedAt?: string
  } = {},
) {
  const record = PreservedRecordEntity.create(options.record ?? input)
  const preservation = AttachmentPreservationEntity.create(options.hold ?? hold)
  const disclosure = PreservedRecordDisclosurePolicyEntity.create({
    id: input.disclosurePolicyId,
    recordId: input.id,
    revision: 1,
    status: "active",
    actorAccountId: input.actorAccountId,
    publishedAt: options.publishedAt ?? input.finalizedAt,
    reason: "Authorized disclosure",
    auditEventId: options.policyAuditId ?? crypto.randomUUID(),
    grants: options.grants ?? [],
  })
  if (record instanceof Error || preservation instanceof Error || disclosure instanceof Error) {
    throw new Error("invalid proposal fixture")
  }
  return RecordPreservationProposalValue.create({ record, preservation, disclosure })
}

test("approval digest binds source, preservation and disclosure intent", async () => {
  const original = await proposal()
  if (original instanceof Error) {
    throw original
  }
  for (const changed of [
    { record: { ...input, source: { ...input.source, sourceNamespace: "other-source" } } },
    { record: { ...input, source: { ...input.source, contentDigest: "c".repeat(64) } } },
    {
      record: {
        ...input,
        sourceAuthorizationRef: { ...input.sourceAuthorizationRef, version: "2" },
      },
    },
    { hold: { ...hold, kind: "retention", retainUntil: "2027-01-01T00:00:00.000Z" } },
    {
      grants: [
        {
          accountId: "eb2aaac2-352f-4196-8e01-adea61c54466",
          actions: ["read"],
          purposes: ["review"],
          validFrom: input.finalizedAt,
          validUntil: null,
        },
      ],
    },
  ]) {
    const different = await proposal(changed)
    if (different instanceof Error) {
      throw different
    }
    expect(different.digest.toString()).not.toBe(original.digest.toString())
  }
})

test("execution-generated audit IDs and finalization time do not change approval intent", async () => {
  const original = await proposal()
  const later = "2026-09-13T00:00:02.000Z"
  const executed = await proposal({
    record: { ...input, finalizedAt: later, auditEventId: crypto.randomUUID() },
    hold: { ...hold, createdAt: later, auditEventId: crypto.randomUUID() },
  })
  if (original instanceof Error || executed instanceof Error) {
    throw new Error("missing proposal")
  }
  expect(executed.digest.toString()).toBe(original.digest.toString())
  expect(JSON.parse(original.canonical.toString()).source.sourceRevision).toBeNull()
})

test("proposal rejects disclosure that is not published by finalization", async () => {
  expect(await proposal({ publishedAt: "2026-09-13T00:00:02.000Z" })).toBeInstanceOf(Error)
})

test("approved intent restores without fabricated execution metadata and rejects unexpected authority fields", async () => {
  const original = await proposal()
  if (original instanceof Error) {
    throw original
  }
  const body = JSON.parse(original.canonical.toString())
  const restored = await RecordPreservationProposalValue.restore(body)
  if (restored instanceof Error) {
    throw restored
  }
  expect(restored.digest.toString()).toBe(original.digest.toString())
  for (const invalid of [
    { ...body, auditEventId: crypto.randomUUID() },
    { ...body, finalizedAt: input.finalizedAt },
    { ...body, approved: true },
    { ...body, version: 2 },
    { ...body, disclosure: { ...body.disclosure, revision: 2 } },
    {
      ...body,
      preservation: { ...body.preservation, kind: "hold", retainUntil: "2027-01-01T00:00:00.000Z" },
    },
    { ...body, preservation: { ...body.preservation, kind: "retention", retainUntil: null } },
    { ...body, source: { ...body.source, sourceRevision: undefined } },
    {
      ...body,
      disclosure: {
        ...body.disclosure,
        grants: [
          {
            accountId: "eb2aaac2-352f-4196-8e01-adea61c54466",
            actions: ["read"],
            purposes: ["review"],
            validFrom: input.finalizedAt,
            validUntil: input.finalizedAt,
          },
        ],
      },
    },
  ]) {
    expect(await RecordPreservationProposalValue.restore(invalid)).toBeInstanceOf(Error)
  }
})
