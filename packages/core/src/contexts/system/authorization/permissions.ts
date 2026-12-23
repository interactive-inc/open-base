import { PermissionValue } from "@open-base/core/system/authorization/domain/values/permission.value"

/** すべての実装が持つ、移植可能なSystem IAM最小核の権限。 */
export const SYSTEM_PERMISSION_KEYS = ["system:admin", "iam:read", "iam:write"] as const

/** Company roleから利用できる、System IAM最小核以外の機能権限。 */
export const SYSTEM_FEATURE_PERMISSION_KEYS = [
  "account:manage",
  "audit:read",
  "audit:export",
  "notification:send",
  "batch:view",
  "system:procedure:read",
  "system:procedure:read:all",
  "system:work:read",
  "system:work:create",
  "system:work:perform",
  "system:work:review",
  "system:work:manage",
  "personal_data:erase",
] as const

/** コードから機能権限を指すときの名前。 */
export const SystemFeaturePermission = Object.freeze({
  ACCOUNT_MANAGE: PermissionValue.known("account:manage"),
  AUDIT_READ: PermissionValue.known("audit:read"),
  AUDIT_EXPORT: PermissionValue.known("audit:export"),
  NOTIFICATION_SEND: PermissionValue.known("notification:send"),
  PROCEDURE_READ: PermissionValue.known("system:procedure:read"),
  PROCEDURE_READ_ALL: PermissionValue.known("system:procedure:read:all"),
  WORK_READ: PermissionValue.known("system:work:read"),
  WORK_CREATE: PermissionValue.known("system:work:create"),
  WORK_PERFORM: PermissionValue.known("system:work:perform"),
  WORK_REVIEW: PermissionValue.known("system:work:review"),
  WORK_MANAGE: PermissionValue.known("system:work:manage"),
  BATCH_VIEW: PermissionValue.known("batch:view"),
  PERSONAL_DATA_ERASE: PermissionValue.known("personal_data:erase"),
})

type PermissionEntry = {
  key: (typeof SYSTEM_FEATURE_PERMISSION_KEYS)[number]
  category: string
  featureKey: null
  description: string
}

/**
 * System機能権限の表示メタデータ。
 * System権限は機能ゲートで止められないので featureKey は常に null にする。
 */
export const SYSTEM_FEATURE_PERMISSION_ENTRIES = [
  {
    key: "system:procedure:read",
    category: "procedure",
    featureKey: null,
    description: "自分が申請・判断した提案の履歴を閲覧する",
  },
  {
    key: "system:procedure:read:all",
    category: "procedure",
    featureKey: null,
    description: "提案履歴の閲覧範囲を全件へ広げる",
  },
  {
    key: "account:manage",
    category: "iam",
    featureKey: null,
    description: "アカウントを管理する(作成・停止・失効・identity)",
  },
  {
    key: "audit:export",
    category: "audit",
    featureKey: null,
    description: "監査イベントを CSV 出力する",
  },
  {
    key: "audit:read",
    category: "audit",
    featureKey: null,
    description: "監査イベントを閲覧する",
  },
  {
    key: "batch:view",
    category: "batch",
    featureKey: null,
    description: "バッチジョブを閲覧する",
  },
  {
    key: "notification:send",
    category: "notification",
    featureKey: null,
    description: "通知を送信する",
  },
  {
    key: "system:work:read",
    category: "work",
    featureKey: null,
    description: "参加する作業と成果を閲覧する",
  },
  { key: "system:work:create", category: "work", featureKey: null, description: "作業を依頼する" },
  {
    key: "system:work:perform",
    category: "work",
    featureKey: null,
    description: "作業を受領し成果を提出する",
  },
  {
    key: "system:work:review",
    category: "work",
    featureKey: null,
    description: "人が成果を確認し承認・差戻しする",
  },
  {
    key: "system:work:manage",
    category: "work",
    featureKey: null,
    description: "責任を引き継ぎ作業を中止する",
  },
  {
    key: "personal_data:erase",
    category: "personal_data",
    featureKey: null,
    description:
      "承認済みの消去申請に基づき、個人情報を含む添付の暗号鍵を破棄する。既定ではどのRoleにも付与しない",
  },
] satisfies ReadonlyArray<PermissionEntry>
