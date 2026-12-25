import { productionSources, sourceText } from "@tests/sources"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { describe, expect, test } from "vitest"

const catalogPath =
  "packages/core/src/contexts/system/audit/domain/values/system-audit-action.value.ts"

/** 認証・IAMの成功境界に監査を必須とするSystem table。 */
const securityTables = Object.freeze({
  system_accounts: "systemAccounts",
  system_bootstrap_state: "systemBootstrapState",
  system_browser_login_codes: "systemBrowserLoginCodes",
  system_group_role_bindings: "systemGroupRoleBindings",
  system_iam_role_permissions: "systemIamRolePermissions",
  system_iam_roles: "systemIamRoles",
  system_identity_bindings: "systemIdentityBindings",
  system_machine_credentials: "systemMachineCredentials",
  system_password_credentials: "systemPasswordCredentials",
  system_password_reset_challenges: "systemPasswordResetChallenges",
  system_role_bindings: "systemRoleBindings",
  system_sessions: "systemSessions",
})

/** 文を実行せず返すだけの公開builder。呼び出し側が同じbatchへ監査を加える。 */
const callerAuditedStatementBuilders = Object.freeze([
  "packages/core/src/database/statements/system/identity.ts",
  // 再設定リンクの失効文。パスワードの変更・再発行・管理者の再設定が、監査の行と同じ batch に入れる。
  "packages/core/src/contexts/system/identity/infrastructure/adapters/invalidate-system-password-reset-challenges.adapter.ts",
])

function securitySources(): ReadonlyArray<Readonly<{ path: string; source: string }>> {
  return productionSources("system")
    .filter(
      (path) =>
        !path.endsWith(".test.ts") &&
        !path.endsWith(".test-support.ts") &&
        !path.startsWith("test/"),
    )
    .sort()
    .map((path) => ({ path, source: sourceText(path) }))
}

function writtenSecurityTables(source: string): ReadonlyArray<string> {
  return Object.entries(securityTables)
    .filter(
      ([table, identifier]) =>
        new RegExp(
          `\\b(?:INSERT(?:\\s+OR\\s+\\w+)?\\s+INTO|UPDATE|DELETE\\s+FROM)\\s+${table}\\b`,
          "i",
        ).test(source) ||
        new RegExp(`\\.(?:insert|update|delete)\\(\\s*${identifier}\\s*\\)`).test(source),
    )
    .map(([table]) => table)
}

/** 語彙はcatalogの外へ公開しないので、宣言から読み取る。 */
function catalogActions(): ReadonlyArray<string> {
  return [...sourceText(catalogPath).matchAll(/^ {2}\w+:\s*"([^"]+)",$/gmu)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  )
}

describe("System audit action catalog", () => {
  test("actionは一意で監査語彙の形式に従う", () => {
    const actions = catalogActions()

    expect(actions).toContain(new SystemAuditActionValue({ name: "systemAuditList" }).value)
    expect(actions.length).toBeGreaterThan(40)
    expect(new Set(actions).size).toBe(actions.length)
    for (const action of actions) {
      expect(action).toMatch(/^[a-z][a-z0-9_-]*(?:\.[a-z][a-z0-9_-]*)+$/u)
    }
  })

  test("System本体はaction文字列を直接書かずcatalogだけを参照する", () => {
    const actions = new Set<string>(catalogActions())
    const violations = securitySources()
      .filter(({ path }) => path !== catalogPath)
      .flatMap(({ path, source }) =>
        source.split("\n").flatMap((line, index) => {
          const literals = [...line.matchAll(/["'`]([a-z][a-z0-9_.-]*)["'`]/gu)].map(
            (match) => match[1],
          )
          return literals.some((literal) => literal !== undefined && actions.has(literal)) ||
            /\baction:\s*`[^`]*\$\{/u.test(line) ||
            /\baction:\s*["'][a-z][a-z0-9_-]*\./u.test(line)
            ? [`${path}:${index + 1}`]
            : []
        }),
      )

    expect(violations).toEqual([])
  })
})

describe("System security table writes", () => {
  test("security tableへの書込は監査文と同じbatchで確定する", () => {
    const writers = securitySources().filter(
      ({ source }) =>
        writtenSecurityTables(source).length > 0 ||
        /(?:@|@open-base\/core)\/database\/statements\/system\/identity\/account-changes\b/u.test(
          source,
        ),
    )
    expect(writers.length).toBeGreaterThan(0)

    const violations = writers.flatMap(({ path, source }) => {
      if (callerAuditedStatementBuilders.includes(path)) {
        return /\.(?:batch|run|exec|execute)\(|\bawait\b/u.test(source)
          ? [`${path}: statement builder must not execute writes`]
          : []
      }
      const audited = /\.prepareAppend\(|\bauditStatements\b|\.access\.audit\(/u.test(source)
      const executesOutsideBatch = /\.(?:run|exec)\(/u.test(source)
      return [
        ...(audited ? [] : [`${path}: security write has no audit statement`]),
        ...(executesOutsideBatch ? [`${path}: security write executes outside a batch`] : []),
      ]
    })

    expect(violations).toEqual([])
  })

  test("caller監査のbuilderはsecurity tableを書く実在fileだけを列挙する", () => {
    const sources = new Map(securitySources().map(({ path, source }) => [path, source]))

    for (const path of callerAuditedStatementBuilders) {
      expect(writtenSecurityTables(sources.get(path) ?? "").length).toBeGreaterThan(0)
    }
  })
})
