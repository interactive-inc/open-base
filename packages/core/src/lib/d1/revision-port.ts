import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { RevisionStore } from "@open-base/core/lib/d1/revision-store"

/** 要求ごとに `c.var.revisions` へ用意する台帳の操作。D1 の接続を持つ実体は見せない。 */
export interface RevisionPort extends Pick<
  RevisionStore,
  | "employeeId"
  | "today"
  | "access"
  | "load"
  | "read"
  | "save"
  | "delete"
  | "loadEmployee"
  | "snapshot"
> {
  forActor(access: RevisionAccess): RevisionPort
}
