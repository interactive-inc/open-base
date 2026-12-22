import { type SystemNotificationRecord } from "@open-base/core/system/notification/infrastructure/repositories/notifications/system-notification.repository"

export function toSystemNotificationRecord(raw: unknown): SystemNotificationRecord | Error {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return new Error("System Notification record is invalid")
  }
  const row = raw as Record<string, unknown>
  const strings = [row.id, row.message_id, row.kind, row.title]
  const optionalStrings = [row.body, row.action_url, row.action_type, row.action_id]
  if (
    strings.some((value) => typeof value !== "string" || value.length === 0) ||
    optionalStrings.some((value) => value !== null && typeof value !== "string") ||
    typeof row.delivered_at !== "number" ||
    !Number.isSafeInteger(row.delivered_at) ||
    (row.read_at !== null &&
      (typeof row.read_at !== "number" || !Number.isSafeInteger(row.read_at))) ||
    !["low", "normal", "high", "critical"].includes(row.priority as string) ||
    (row.resource_type === null) !== (row.resource_id === null) ||
    (row.resource_type !== null &&
      (typeof row.resource_type !== "string" || typeof row.resource_id !== "string"))
  ) {
    return new Error("System Notification record is invalid")
  }
  return Object.freeze({
    id: row.id as string,
    messageId: row.message_id as string,
    deliveredAt: row.delivered_at as number,
    readAt: row.read_at as number | null,
    kind: row.kind as string,
    title: row.title as string,
    body: row.body as string | null,
    priority: row.priority as SystemNotificationRecord["priority"],
    actionUrl: row.action_url as string | null,
    actionType: row.action_type as string | null,
    actionId: row.action_id as string | null,
    resourceScope:
      row.resource_type === null
        ? null
        : Object.freeze({ type: row.resource_type as string, id: row.resource_id as string }),
  })
}
