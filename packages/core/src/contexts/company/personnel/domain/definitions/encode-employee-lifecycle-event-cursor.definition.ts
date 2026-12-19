import type { EmployeeLifecycleEventCursor } from "@open-base/core/company/personnel/domain/definitions/decode-employee-lifecycle-event-cursor.definition"

export function encodeEmployeeLifecycleEventCursor(cursor: EmployeeLifecycleEventCursor): string {
  return btoa(JSON.stringify(cursor)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/u, "")
}
