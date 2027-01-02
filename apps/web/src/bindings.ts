import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { EmployedActorAuthorization } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { OperationPrincipalValue } from "@open-base/core/system/authorization/domain/values/operation-principal.value"
import type { ResolveCompanyBusinessDateService } from "@open-base/core/company/kernel/domain/services/resolve-company-business-date.service"
import type { ApplicationError, ForbiddenError } from "@open-base/core/lib/errors"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"
import type { RevisionPort } from "@open-base/core/lib/d1/revision-port"
import type { CompanySessionValue } from "@open-base/core/company/workforce/domain/values/company-session.value"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { schema } from "@open-base/core/database/schema"
import type { SystemRequestAudit } from "@open-base/core/system/identity/domain/values/system-request-audit.value"
import type { DrizzleD1Database } from "drizzle-orm/d1"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/domain/values/system-read-authentication.value"

/** Workers のバインディング（wrangler の vars / secrets / D1）。 */
export type Bindings = {
  OPERATION_METRICS?: AnalyticsEngineDataset
  OPERATION_LOGS?: string
  /** DBの大きさがこのバイト数に達したら、定期起動が警告を残す。省くと80億。 */
  DATABASE_SIZE_WARNING_BYTES?: string
  OPERATION_READ_AUDIT_FROM?: string
  RECORD_OPERATION_AUTHORITY?: string
  // 重大な変更の前に、業務の保存先から独立した保管先へ要求ごとに一度だけ書く。
  REQUIRE_OPERATION_INTENT?: string
  OPERATION_INTENT_ARCHIVE?: R2Bucket
  APP_OPERATION_LOGS?: string
  // 障害をSentryへ送る。未設定なら実行ログだけに残す。本文と入力値は送らない。
  SENTRY_DSN?: string
  SENTRY_ENVIRONMENT?: string
  SENTRY_RELEASE?: string
  APP_AUDIT_NOTIFY?: { fetch(request: Request): Promise<Response> }
  APP_AUDIT_ARCHIVE?: { fetch(request: Request): Promise<Response> }
  APP_AUDIT_PUBLIC_KEY?: string
  DB: D1Database
  JWT_SECRET: string
  PEPPER_SECRET?: string
  EMAIL?: Readonly<{
    send(
      message: Readonly<{
        to: string
        from: Readonly<{ name: string; email: string }>
        subject: string
        text: string
        html: string
      }>,
    ): Promise<unknown>
  }>
  NOTIFICATION_EMAIL_FROM?: string
  NOTIFICATION_EMAIL_SINCE?: string
  EMAIL_SENDER_NAME?: string
  INVITE_EMAIL_FROM?: string
  INVITE_EMAIL_SEND_ENABLED?: string
  // 添付本体（暗号文）を保管する R2 バケット。未設定なら添付機能は 503 を返す。
  ATTACHMENTS?: R2Bucket
  // 添付の DEK を包む KEK。`{"1": "<base64 32 bytes>"}` 形式で、最大 version が現行鍵。
  // ローテーション中は旧 version も残す。`wrangler secret put ATTACHMENT_KEKS` で登録する。
  ATTACHMENT_KEKS?: string
  // "true" なら、内容の検査器を構成しない配備として、預かった添付を unscanned にして取り出しと紐付けを許す。
  // 未設定・空・"false" なら検査を求め、検査器が無ければ添付は pending のまま取り出せない。それ以外の値は預かりを拒否する。
  ATTACHMENT_SCAN_NOT_CONFIGURED?: string
  // "true" なら Worker の定期起動で、保持期限を過ぎた未紐付け添付を掃除する。
  // 未設定・空・"false" なら定期起動では掃除しない。それ以外の値は定期起動を失敗させる。
  ATTACHMENT_PURGE_SCHEDULE_ENABLED?: string
  // "true" なら Worker の定期起動で、添付行と本体の実在を照合する。位置と結果は System batch job、
  // 欠損と失敗は System 通知へ記録する。未設定・空・"false" なら照合しない。それ以外の値は失敗させる。
  ATTACHMENT_RECONCILE_SCHEDULE_ENABLED?: string
  // 監査イベントの識別子 HMAC 用。`wrangler secret put AUDIT_HMAC_SECRET` で登録する。
  AUDIT_HMAC_SECRET: string
  // 人事上の会社営業日を求める IANA タイムゾーン。未設定・不正値は認証と人事変更を拒否する。
  COMPANY_TIME_ZONE?: string
  LEAVE_NOTIFICATION_SERVICE_ACCOUNT_ID?: string
  ONBOARDING_SERVICE_ACCOUNT_ID?: string
  ONBOARDING_AUTOMATION_FROM?: string
  // CORS で許可する Origin をカンマ区切りで指定する（例: "https://app.example.com,https://admin.example.com"）。
  // 未設定時はローカル開発用 Origin のみ許可。本番では必ず設定する。
  CORS_ORIGIN?: string
  // "true" なら読み取り専用モード。サインインなどの認証系を除き、読み取り以外の要求を 403 で拒否する。
  // 公開デモ向け。未設定・空・"false" なら通常どおり。それ以外の値は安全側に倒して読み取り専用にする。
  READ_ONLY_MODE?: string
  // テストで現在時刻を固定するための注入点（本番では未設定 = 実時計）。
  NOW?: string
  // 外部業務台帳の停止世代を、同じデータ集合へ束縛する環境固有namespace。
  RECORD_SOURCE_NAMESPACE?: string
  SHIFT_APPROVAL_PROCEDURE?: string
  SCHEDULE_APPROVAL_PROCEDURE?: string
  PROJECT_CUSTOMER_CONNECTOR?: string
  PROJECT_OFFERING_CONNECTOR?: string
  PROJECT_REFERENCE_DIRECTORY?: { fetch(request: Request): Promise<Response> }
  SALES_QUOTATION_PROCEDURE?: string
  // 値引きも単価の引き下げも無い見積を、承認なしで受注してよいか（"true" か "false"）。
  // 未設定なら、すべての受注に承認を求める。
  ORDER_APPROVAL_WAIVED_AT_LIST_PRICE?: string
  // 締結と締結後の変更に承認を求める手続き（<key>@<revision>）。未設定なら承認を求めない。
  CONTRACT_APPROVAL_PROCEDURE?: string
  PURCHASE_REQUEST_PROCEDURE?: string
  // 仕入先との契約で決めた額の中の依頼を、承認なしで発注してよいか（"true" か "false"）。
  // 未設定なら、すべての発注に承認を求める。
  PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT?: string
  RECRUITMENT_OFFER_PROCEDURE?: string
  RECRUITMENT_ERASURE_PROCEDURE?: string
  HEALTH_ERASURE_PROCEDURE?: string
  // 与信の限度額を判断する申請の手続き（`<key>@<revision>`）。未設定なら承認を記録しない。
  CREDIT_LIMIT_APPROVAL_PROCEDURE?: string
  // 仕訳の計上、締め、締めの解除を判断する申請の手続き（`<key>@<revision>`）。未設定なら確定しない。
  JOURNAL_APPROVAL_PROCEDURE?: string
  // 予算の確定を判断する申請の手続き（`<key>@<revision>`）。未設定なら確定しない。
  BUDGET_APPROVAL_PROCEDURE?: string
  // 固定資産の登録、訂正、除却と売却を判断する申請の手続き（`<key>@<revision>`）。未設定なら承認の要る版を記録しない。
  FIXED_ASSET_APPROVAL_PROCEDURE?: string
  // 登録と訂正に承認を求める取得価額の基準（円の整数。例: "1000000"）。未設定なら0円で、すべての登録に承認を求める。
  FIXED_ASSET_APPROVAL_THRESHOLD_YEN?: string
  // 償却と除却から仕訳の下書きを作るときの勘定科目
  // （例: "depreciation=650,accumulated=169,asset=160,proceeds=100,gain=710,loss=750"）。
  // 未設定なら下書きを作らない。`journal` の機能が無効でも作らない。
  FIXED_ASSET_JOURNAL_ACCOUNTS?: string
  // 規程と労使協定の版の確定を判断する申請の手続き（`<key>@<revision>`）。未設定なら確定しない。
  REGULATION_APPROVAL_PROCEDURE?: string
  // 終了した問い合わせの内容を保存する日数（1から36500の整数。例: "1095"）。未設定なら保存期間による消去をしない。
  INQUIRY_RETENTION_DAYS?: string
  // カスタマーハラスメントの事案を引き上げる先のロールのキー（例: "custom:harassment-desk"）。
  // ロールは `inquiry:escalated:read` を持つ必要がある。未設定なら引き上げない。
  INQUIRY_HARASSMENT_ROLE?: string
  // 個人情報の請求に応じない部分を含めて終える案（拒否と一部の対応）を判断する申請の手続き（`<key>@<revision>`）。
  // 未設定なら拒否も一部の対応も記録しない。
  PRIVACY_REQUEST_APPROVAL_PROCEDURE?: string
  // 事故と漏えいの記録で、GDPRの72時間の通知の期限も示すか（"true" か "false"）。未設定なら示さない。
  INCIDENT_GDPR_APPLIES?: string
  /** 確報の期限を後ろへ送る追加の閉庁日。日付をカンマで区切る。 */
  INCIDENT_CLOSED_DATES?: string
  // 通報と相談の窓口の担当者を指定し解除する案を判断する申請の手続き（`<key>@<revision>`）。
  // 未設定なら担当者を指定も解除もできない。
  WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE?: string
  // 通報と相談の窓口の運用の実績の概要で、これより少ない件数を伏せる下限（2から1000の整数。例: "5"）。未設定なら5。
  WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT?: string
  // 通報の終了から保管を見直すまでの暦日数。未設定なら日を示さない。自動で消去しない。
  WHISTLEBLOWING_RETENTION_REVIEW_DAYS?: string
  // 通報の中身、通報者が足した情報、担当者の版の理由、記録の本文、除外の理由を暗号化する鍵。`{"1": "<base64 32 bytes>"}`
  // 形式で、最大の識別子が書き込みの鍵。鍵を替える間は古い識別子も残し、古い鍵で暗号化した値を読む。添付の鍵とも健康の
  // 記録の鍵とも別の値にする。未設定か不正なら通報の受け付けと担当者の読み書きを503で断る。
  // `wrangler secret put WHISTLEBLOWING_CONTENT_KEYS` で登録する。
  WHISTLEBLOWING_CONTENT_KEYS?: string
  // 健康の情報の担当者を指定する案を判断する申請の手続き（`<key>@<revision>`）。未設定なら担当者を指定できない。
  HEALTH_DESIGNATION_APPROVAL_PROCEDURE?: string
  // 健康の記録の理由、異常の所見の有無、医師の意見、就業上の措置を暗号化する鍵。形と鍵の替え方は
  // `WHISTLEBLOWING_CONTENT_KEYS` と同じで、別の値にする。`wrangler secret put HEALTH_RECORD_KEYS` で登録する。
  HEALTH_RECORD_KEYS?: string
  // 株主名簿で、会社が株券発行会社か（"true" か "false"）。未設定なら株券の番号を受け付けない。
  SHAREHOLDER_CERTIFICATES_ISSUED?: string
  // 請求書の交付と取消を判断する申請の手続き（`<key>@<revision>`）。未設定なら交付も取消もしない。
  INVOICE_APPROVAL_PROCEDURE?: string
  // 設定時は入金、消込変更、返金と取消の各版に、本文を指定した別人の承認を求める。
  INVOICE_PAYMENT_APPROVAL_PROCEDURE?: string
  // 請求と入金から仕訳の下書きを作るときの勘定科目（例: "receivable=130,revenue=400,tax=240,cash=100"）。
  // 未設定なら下書きを作らない。`journal` の機能が無効でも作らない。
  INVOICE_JOURNAL_ACCOUNTS?: string
  REVENUE_JOURNAL_ACCOUNTS?: string
  // 経費の承認と、承認した経費の取消を判断する申請の手続き（`<key>@<revision>`）。未設定なら承認も取消もしない。
  EXPENSE_APPROVAL_PROCEDURE?: string
  // 経費から仕訳の下書きを作るときの勘定科目（例: "expense=600,payable=210,cash=100"）。
  // 未設定なら下書きを作らない。`journal` の機能が無効でも作らない。
  EXPENSE_JOURNAL_ACCOUNTS?: string
  // 購買の検収と支払から仕訳の下書きを作るときの勘定科目（例: "expense=600,inventory=150,payable=200,cash=100"）。
  // 未設定なら下書きを作らない。`journal` の機能が無効でも作らない。
  PURCHASE_JOURNAL_ACCOUNTS?: string
  // 登録の無い相手からの仕入の上限を数える年または事業年度の初日の月日（例: "04-01"）。
  // 未設定なら、登録の無い相手からの課税の仕入の経費を下書きにしない。
  EXPENSE_TAX_PERIOD_START?: string
  // 課税期間の月数。通常は12、短縮時は1または3。
  EXPENSE_TAX_PERIOD_MONTHS?: string
  // 支払依頼の承認と、承認した依頼の取り消しを判断する申請の手続き（`<key>@<revision>`）。未設定なら承認も取り消しもしない。
  PAYMENT_REQUEST_APPROVAL_PROCEDURE?: string
  // 有効化する opt-in App 機能。"all" か機能キーのカンマ区切り（例: "thanks,one-on-ones"）。
  // 未設定・空・"none" は全 opt-in App 機能を無効にする。
  ENABLED_OPT_IN_APPS?: string
  // 停止する default App 機能のカンマ区切り（例: "rooms,rentals"）。"all" で全停止。未設定は全て有効。
  DISABLED_DEFAULT_APPS?: string
  // ログイン以外の全エンドポイントの IP 単位グローバルレート制限（Workers Rate Limiting binding）。
  // wrangler.jsonc の ratelimits で設定する。未設定（ローカル開発・テスト）ではスキップする。
  API_RATE_LIMITER?: RateLimit
  // 人のサインインの方式。"password"、"passkey"（未設定時）、"oidc"。それ以外の値ではサインインを受け付けない。
  SIGN_IN_METHOD?: string
  /** 自律エージェントの書き込みを機械資格・操作・対象・期限でさらに制限する。 */
  AUTONOMOUS_WRITE_SCOPES?: string
  DELEGATED_WRITE_SCOPES?: string
  // OIDCでサインインするときのclient ID。発行者はIDENTITY_ISSUER。ID tokenのaudはこの値を含む。
  OIDC_CLIENT_ID?: string
  // OIDCのclient secret。public client（PKCEだけ）なら設定しない。
  OIDC_CLIENT_SECRET?: string
  // ローカル・テスト用の公開JWKS。未設定の本番ではIDENTITY_ISSUERのJWKS endpointを使う。
  IDENTITY_JWKS?: string
  // OIDCのサインインの発行者で、外部 access token の既定の iss（発行者）。IDENTITY_ACCESS_TOKEN_ISSUER が無いときに使う。
  IDENTITY_ISSUER?: string
  // 外部 access token が含んではならない aud。人向けのtokenをAPI Bearerとして受け付けないために使う。
  IDENTITY_AUDIENCE?: string
  // API access tokenの発行者。identityログインと異なるIdPを使う場合に設定する。
  // 未設定なら後方互換としてIDENTITY_ISSUERを使う。
  IDENTITY_ACCESS_TOKEN_ISSUER?: string
  // resource-bound access tokenをAPI Bearerとして直接受理するときだけ設定する。
  // 未設定なら外部access tokenを受理しない。
  IDENTITY_ACCESS_TOKEN_AUDIENCE?: string
  // 同じCloudflare accountのWorkerからService Binding RPCで照会されるときだけ受理するaccess tokenのaud。
  // 発行者と検証鍵はIDENTITY_ACCESS_TOKEN_ISSUERとIDENTITY_JWKSを共有する。HTTP APIはこのaudのtokenを拒否する。
  // OIDCのサインインもこのaudを含むID tokenを拒否する。
  // 未設定、空、IDENTITY_ACCESS_TOKEN_AUDIENCEかIDENTITY_AUDIENCEと同じ値なら、RPC入口は全ての呼び出しを拒否する（fail closed）。
  SERVICE_BINDING_ACCESS_TOKEN_AUDIENCE?: string
  // 初期 ROOT 作成用。`wrangler secret put BOOTSTRAP_TOKEN` で登録し、初期化完了後は削除を推奨。
  // 未設定時は機能無効（POST /system/bootstrap は 404 を返す）。
  BOOTSTRAP_TOKEN?: string
  // この API 自身の外部公開 origin（例: "https://api.example.com"）。Service Binding RPCが組み立てる要求のURLに使う。
  API_ORIGIN?: string
}

type RequestAuditContext = SystemRequestAudit

/** リクエストスコープの変数。database に Drizzle、session に本人（CompanySessionValue。認可判定は session.hasPermission）を載せる。 */
export type Variables = {
  routineAccess: import("@open-base/core/work/routine/infrastructure/repositories/routine-access").RoutineAccess
  businessDateOf: (
    instant: string,
  ) => import("@open-base/core/company/kernel/domain/values/calendar-date-text.value").CalendarDate
  employees: import("@open-base/core/company/workforce/interface/operations/employee-directory").EmployeeDirectory
  requireEmployedActor: (
    permission: string,
    ...requiredPermissions: string[]
  ) => ReturnType<EmployedActorAuthorization["execute"]>
  requireCompanyAccess: (
    authorization?: Readonly<Record<string, unknown>>,
  ) => Promise<RevisionAccess>
  /** 今日在籍する人の本人か。権限は確かめない。`basis` は、変更の監査に残す根拠。 */
  findActiveEmployee: (
    basis: "designee_acknowledgment" | "submission_decider" | "designated_handler",
  ) => Promise<(RevisionAccess & Readonly<{ db: D1Database; employeeId: string }>) | ForbiddenError>
  /** 定型業務の権限を確かめる。 */
  authorizeRoutine: (
    permission: "routine:read" | "routine:manage" | "routine:record",
  ) => Promise<
    | import("@open-base/core/work/routine/infrastructure/repositories/routine-access").RoutineAccess
    | ApplicationError
  >
  resolveOperationPrincipal: () => OperationPrincipalValue["kind"]
  companyBusinessDate: ResolveCompanyBusinessDateService
  bearerReadAuthentication?: SystemReadAuthentication
  /** このリポジトリが発行したaccess tokenで来たときだけ持つ、署名を検証済みのclaim。 */
  systemAccessToken?: Readonly<{
    sub: AccountIdValue["value"]
    ver: number
    issuedAtMs: number
    machineCredentialId?: string
  }>
  companyActor?: CompanyActorValue
  companyClock?: () => Date
  wallTime: () => number
  uuid: () => string
  revisions: RevisionPort
  database: DrizzleD1Database<typeof schema>
  session: CompanySessionValue | null
  auditContext: RequestAuditContext
  now: () => Date
  // 認証middlewareが検証済みAccountIdだけを設定する。利用側で再検証しない。
  userId: AccountIdValue["value"]
  accountTokenVersion: number
  permissions: ReadonlySet<string>
  scopedPermissions?: ReadonlyMap<string, ReadonlySet<string>>
  role: string
  roleKeys?: ReadonlyArray<string>
}

/** Hono の Env。new Hono<HonoEnv>() / createFactory<HonoEnv>() で使う。 */
export type HonoEnv = {
  Bindings: Bindings
  Variables: Variables
}
