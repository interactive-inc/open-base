import { AuditCsvValue } from "@open-base/core/company/audit/domain/values/audit-csv.value"
import { AuditEventDetailValue } from "@open-base/core/company/audit/domain/values/audit-event-detail.value"
import { expect, test } from "vitest"

const event = {
  eventId: "event",
  requestId: "request",
  actorAccountId: null,
  actorEmployeeId: null,
  action: "監査",
  targetType: "item",
  targetId: "a,b",
  outcome: "succeeded",
  reasonCode: null,
  authorizationJson: null,
  beforeJson: null,
  afterJson: null,
  metadataJson: '{"a":"b"}',
  clientIp: null,
  clientName: "web",
  createdAt: 0,
} as const
const row = new AuditEventDetailValue(event)

test("見出しを含む全文と、順序が異なる列で組み立てた行が同じになる", () => {
  const expected =
    'event,request,,,監査,item,"a,b",succeeded,,,,,"{""a"":""b""}",,web,1970-01-01T00:00:00.000Z\r\n'
  const record = AuditCsvValue.encodeRow({
    action: row.action,
    request_id: row.requestId,
    target_id: row.targetId,
    event_id: row.eventId,
    actor_account_id: null,
    actor_employee_id: null,
    target_type: row.targetType,
    outcome: row.outcome,
    reason_code: null,
    authorization_json: null,
    before_json: null,
    after_json: null,
    metadata_json: row.metadataJson,
    client_ip: null,
    client_name: row.clientName,
    created_at: "1970-01-01T00:00:00.000Z",
  })

  expect(record).toBe(expected)
  expect(new AuditCsvValue({ rows: [row] }).toString()).toBe(AuditCsvValue.header + expected)
  expect(
    AuditCsvValue.maxRecordBytes + new TextEncoder().encode(AuditCsvValue.header).byteLength,
  ).toBe(16 * 1024 * 1024)
})

test("数式と解釈される欄を保護し、改行を含む欄を引用する", () => {
  for (const prefix of ["=", "+", "-", "@"]) {
    const text = ` \t${prefix}123`
    const output = new AuditCsvValue({
      rows: [new AuditEventDetailValue({ ...event, targetId: text, action: "上\r\n下" })],
    }).toString()
    expect(output).toContain(`,"上\r\n下",item,'${text},succeeded,`)
  }
})
