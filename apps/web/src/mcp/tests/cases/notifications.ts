import { ids } from "@/mcp/tests/cases/ids"
import type { ToolCase } from "@/mcp/tests/support/tool-cases"

export const notificationCases: ReadonlyArray<ToolCase> = [
  {
    tool: "list_messages",
    args: { unread: true },
    method: "GET",
    path: "/system/notifications/messages",
    query: { unread: "true" },
  },
  {
    tool: "send_message",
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
    tool: "reply_to_message",
    args: { thread_id: ids.c, body: "Answer", idempotency_key: ids.d },
    method: "POST",
    path: "/system/notifications/messages",
    body: { thread_id: ids.c, body: "Answer" },
    headers: { "idempotency-key": ids.d },
  },
  {
    tool: "list_notifications",
    args: { read: false, limit: 10 },
    method: "GET",
    path: "/system/notifications",
    query: { read: "false", limit: "10" },
  },
  {
    tool: "count_unread_notifications",
    args: {},
    method: "GET",
    path: "/system/notifications/unread-count",
  },
  {
    tool: "get_notification",
    args: { id: "delivery-1" },
    method: "GET",
    path: "/system/notifications/delivery-1",
  },
  {
    tool: "mark_notification_read",
    args: { id: "delivery-1" },
    method: "PATCH",
    path: "/system/notifications/delivery-1",
    body: { read: true },
  },
  {
    tool: "mark_all_notifications_read",
    args: {},
    method: "PATCH",
    path: "/system/notifications",
    body: { read: true },
  },
  {
    tool: "dismiss_notification",
    args: { id: "delivery-1" },
    method: "DELETE",
    path: "/system/notifications/delivery-1",
  },
  {
    tool: "publish_employee_notification",
    args: { recipient_employee_code: "E001", kind: "reminder", title: "Reminder" },
    method: "POST",
    path: "/company/notifications",
    body: { recipient_employee_code: "E001", kind: "reminder", title: "Reminder" },
  },
  {
    tool: "publish_account_notification",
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
