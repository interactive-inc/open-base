import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"

/** 担当者の読み書きを、資格と指定を確かめる文と監査の一行と同じバッチに並べる。 */
export function toWhistleblowingRevisionAccess(
  access: Pick<RevisionAccess, "guards" | "accountId" | "requestId" | "now">,
  audit: ReturnType<RevisionAccess["audit"]>,
): RevisionAccess {
  return {
    guards: access.guards,
    accountId: access.accountId,
    requestId: access.requestId,
    now: access.now,
    disclose: async () => {},
    audit: () => audit,
  }
}
