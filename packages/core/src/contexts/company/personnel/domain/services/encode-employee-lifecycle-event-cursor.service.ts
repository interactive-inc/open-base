import type { EmployeeLifecycleEventCursor } from "@open-base/core/company/personnel/lib/decode-employee-lifecycle-event-cursor"

export class EncodeEmployeeLifecycleEventCursorService {
  encode(cursor: EmployeeLifecycleEventCursor): string {
    return btoa(JSON.stringify(cursor))
      .replaceAll("+", "-")
      .replaceAll("/", "_")
      .replace(/=+$/u, "")
  }
}
