import type { Bindings } from "@/bindings"
import { app } from "@/api/app"
import { SystemSignedInSessionChannel } from "@/api/http/auth/system-signed-in-session-channel"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { withOrganizationSubject } from "@tests/external-subject"

export async function employedApiFixture(
  prefix: string,
  features: string,
  permissions: string[],
  personIndex = 1,
  directory: Pick<
    Bindings,
    | "ATTACHMENTS"
    | "ATTACHMENT_KEKS"
    | "PROJECT_REFERENCE_DIRECTORY"
    | "PROJECT_CUSTOMER_CONNECTOR"
    | "PROJECT_OFFERING_CONNECTOR"
    | "ORDER_APPROVAL_WAIVED_AT_LIST_PRICE"
    | "PURCHASE_APPROVAL_WAIVED_UNDER_CONTRACT"
    | "INVOICE_JOURNAL_ACCOUNTS"
    | "REVENUE_JOURNAL_ACCOUNTS"
    | "EXPENSE_JOURNAL_ACCOUNTS"
    | "PURCHASE_JOURNAL_ACCOUNTS"
    | "EXPENSE_TAX_PERIOD_START"
    | "EXPENSE_TAX_PERIOD_MONTHS"
    | "FIXED_ASSET_APPROVAL_THRESHOLD_YEN"
    | "FIXED_ASSET_JOURNAL_ACCOUNTS"
    | "INQUIRY_RETENTION_DAYS"
    | "INQUIRY_HARASSMENT_ROLE"
    | "INCIDENT_GDPR_APPLIES"
    | "INCIDENT_CLOSED_DATES"
    | "SHAREHOLDER_CERTIFICATES_ISSUED"
    | "WHISTLEBLOWING_SUMMARY_MINIMUM_COUNT"
    | "WHISTLEBLOWING_RETENTION_REVIEW_DAYS"
    | "WHISTLEBLOWING_CONTENT_KEYS"
    | "HEALTH_RECORD_KEYS"
  > & { DB?: D1Database } = {},
  /** Companyの組み立て。組織の履歴を確かめた組織に役職を置く試験は、配属の試験の組み立てを渡す。 */
  company: (
    database: D1Database,
  ) => ReturnType<typeof createGovernanceTaskTestContext> = createGovernanceTaskTestContext,
) {
  const db = directory.DB ?? (await createLocalD1Database())
  const fixture = await company(db)
  const person = fixture.people[personIndex]!
  const role = crypto.randomUUID()
  const grant = (key: string) =>
    db
      .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
      .bind(role, key)
  await db.batch([
    db
      .prepare(
        "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:example','custom','Example',0,0)",
      )
      .bind(role),
    db
      .prepare("INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)")
      .bind(crypto.randomUUID(), person.accountId, role),
    ...permissions.map(grant),
  ])
  const call = async (
    path: string,
    record?: unknown,
    key = crypto.randomUUID(),
    enabled = features,
    procedure?: string,
    asPerson = person,
    now = fixture.context.env.NOW,
    headers: Readonly<Record<string, string>> = {},
    /** 省くと本文があれば POST、無ければ GET にする。 */
    method?: "DELETE" | "PATCH" | "PUT",
  ) => {
    const env = new SystemSignedInSessionChannel({
      env: {
        ...fixture.context.env,
        ...directory,
        NOW: now,
        SALES_QUOTATION_PROCEDURE: procedure,
        CONTRACT_APPROVAL_PROCEDURE: procedure,
        PURCHASE_REQUEST_PROCEDURE: procedure,
        CREDIT_LIMIT_APPROVAL_PROCEDURE: procedure,
        RECRUITMENT_OFFER_PROCEDURE: procedure,
        RECRUITMENT_ERASURE_PROCEDURE: procedure,
        HEALTH_ERASURE_PROCEDURE: procedure,
        JOURNAL_APPROVAL_PROCEDURE: procedure,
        BUDGET_APPROVAL_PROCEDURE: procedure,
        FIXED_ASSET_APPROVAL_PROCEDURE: procedure,
        REGULATION_APPROVAL_PROCEDURE: procedure,
        INVOICE_APPROVAL_PROCEDURE: procedure,
        EXPENSE_APPROVAL_PROCEDURE: procedure,
        PAYMENT_REQUEST_APPROVAL_PROCEDURE: procedure,
        SHIFT_APPROVAL_PROCEDURE: procedure,
        SCHEDULE_APPROVAL_PROCEDURE: procedure,
        PRIVACY_REQUEST_APPROVAL_PROCEDURE: procedure,
        WHISTLEBLOWING_DESIGNATION_APPROVAL_PROCEDURE: procedure,
        HEALTH_DESIGNATION_APPROVAL_PROCEDURE: procedure,
        ENABLED_OPT_IN_APPS: enabled,
        JWT_SECRET: "local-test-signing-secret-value",
        AUDIT_HMAC_SECRET: "local-test-audit-secret-value",
        SIGN_IN_METHOD: "oidc",
        IDENTITY_ISSUER: "https://identity.example.com",
        OIDC_CLIENT_ID: "example",
      },
    }).attach({
      accountId: asPerson.accountId,
      sessionId: crypto.randomUUID(),
      authenticatedAt: fixture.at,
      createdAt: fixture.at,
      // 試験の時刻を先へ進めても、その時刻から1日は有効なセッションにする。
      expiresAt: new Date(Math.max(Date.now(), Date.parse(now ?? "") || 0) + 86400000),
      method: "oidc",
      accountTokenVersion: 0,
    })
    return app.request(
      prefix + path,
      {
        method: method ?? (record ? "POST" : "GET"),
        headers: {
          "sec-fetch-site": "same-origin",
          "content-type": "application/json",
          "idempotency-key": key,
          ...headers,
        },
        body: record ? JSON.stringify(record) : undefined,
      },
      env,
    )
  }
  /** 取引先の登録に、同じIDの社外の組織を主体として付ける。 */
  const subjectOf = <T extends { id: string }>(party: T) =>
    withOrganizationSubject(db, person.accountId, party)
  return { fixture, db, person, role, grant, call, subjectOf }
}
