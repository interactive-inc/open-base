import { ids } from "@/mcp/tests/cases/ids"
import type { ToolCase } from "@/mcp/tests/support/tool-cases"

export const notificationCases: ReadonlyArray<ToolCase> = [
  {
    tool: "messages_list",
    args: { unread: true },
    method: "GET",
    path: "/system/notifications/messages",
    query: { unread: "true" },
  },
  {
    tool: "messages_send",
    args: {
      recipient_account_id: ids.a,
      title: "Question",
      body: "Details",
      idempotency_key: ids.b,
    },
    method: "POST",
    path: "/system/notifications/messages",
    body: { recipient_account_id: ids.a, title: "Question", body: "Details" },
    headers: { "idempotency-key": ids.b },
  },
  {
    tool: "messages_reply",
    args: { thread_id: ids.c, body: "Answer", idempotency_key: ids.d },
    method: "POST",
    path: "/system/notifications/messages",
    body: { thread_id: ids.c, body: "Answer" },
    headers: { "idempotency-key": ids.d },
  },
  {
    tool: "notifications_list",
    args: { read: false, limit: 10 },
    method: "GET",
    path: "/system/notifications",
    query: { read: "false", limit: "10" },
  },
  {
    tool: "notifications_unread_count",
    args: {},
    method: "GET",
    path: "/system/notifications/unread-count",
  },
  {
    tool: "notifications_show",
    args: { id: "delivery-1" },
    method: "GET",
    path: "/system/notifications/delivery-1",
  },
  {
    tool: "notifications_mark_read",
    args: { id: "delivery-1" },
    method: "PATCH",
    path: "/system/notifications/delivery-1",
    body: { read: true },
  },
  {
    tool: "notifications_mark_all_read",
    args: {},
    method: "PATCH",
    path: "/system/notifications",
    body: { read: true },
  },
  {
    tool: "notifications_delete",
    args: { id: "delivery-1" },
    method: "DELETE",
    path: "/system/notifications/delivery-1",
  },
  {
    tool: "company_notifications_send",
    args: { recipient_employee_code: "E001", kind: "reminder", title: "Reminder" },
    method: "POST",
    path: "/company/notifications",
    body: { recipient_employee_code: "E001", kind: "reminder", title: "Reminder" },
  },
  {
    tool: "system_notifications_send",
    args: {
      recipient_account_ids: [ids.a],
      kind: "example:reminder",
      title: "Reminder",
      source: { type: "example:task", id: "task-1" },
    },
    method: "POST",
    path: "/system/notifications",
    body: {
      recipient_account_ids: [ids.a],
      kind: "example:reminder",
      title: "Reminder",
      source: { type: "example:task", id: "task-1" },
    },
  },
]
