import { ids } from "@/mcp/tests/cases/ids"
import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const preservation = {
  id: ids.a,
  sha256: ids.digest,
  kind: "hold",
  retainUntil: null,
  reason: "Litigation hold",
}
const release = { operationId: ids.c, expectedRevision: 1, reason: "Hold ended" }
const erasure = {
  request_id: ids.a,
  template_code: "erasure",
  reason: "Requested by the person",
  target: { kind: "employee", employee_code: "E001" },
}

export const attachmentCases: ReadonlyArray<ToolCase> = [
  {
    tool: "download_attachment",
    args: { attachment_id: "attachment-1" },
    method: "GET",
    path: "/system/attachments/attachment-1",
    download: true,
  },
  {
    tool: "purge_unlinked_attachments",
    args: {},
    method: "POST",
    path: "/system/attachments/purge-unlinked",
  },
  {
    tool: "list_attachment_preservations",
    args: { attachment_id: "attachment-1", limit: 10 },
    method: "GET",
    path: "/system/attachments/attachment-1/preservations",
    query: { limit: "10" },
  },
  {
    tool: "create_attachment_preservation",
    args: { attachment_id: "attachment-1", preservation, step_up_token: stepUp },
    method: "POST",
    path: "/system/attachments/attachment-1/preservations",
    headers: { "x-system-step-up": stepUp },
    body: preservation,
  },
  {
    tool: "release_attachment_preservation",
    args: {
      attachment_id: "attachment-1",
      preservation_id: ids.b,
      ...release,
      step_up_token: stepUp,
    },
    method: "POST",
    path: `/system/attachments/attachment-1/preservations/${ids.b}/release`,
    headers: { "x-system-step-up": stepUp },
    body: release,
  },
]

export const recordCases: ReadonlyArray<ToolCase> = [
  {
    tool: "request_personal_data_erasure",
    args: erasure,
    method: "POST",
    path: "/company/personal-data-erasure-requests",
    body: erasure,
  },
  {
    tool: "execute_personal_data_erasure",
    args: { application_id: "12" },
    rejectedArgs: [{ application_id: "1e2" }],
    method: "POST",
    path: "/company/personal-data-erasure-requests/12/execute",
  },
]
