import { productionSources, sourceFiles, sourceText } from "@tests/sources"
import { describe, expect, test } from "vitest"
import ts from "typescript"

const productionFiles = productionSources("company")
  .filter((file) => !file.includes("/talent/reviews/") && !file.includes("/routes/talent.reviews."))
  .filter((file) => !file.endsWith(".test.ts") && !file.startsWith("test/"))
  .sort()

function findFlatRouteViolations(routeFiles: string[]): string[] {
  return routeFiles.filter(
    (file) => file.split("/").length !== 5 || /\/(?:route|create-route)(?:\.test)?\.ts$/.test(file),
  )
}

describe("Company file responsibility contract", () => {
  test("全contextのApplicationを一ユースケース一クラスに保つ", () => {
    const files = [...sourceFiles("packages/core/src/contexts/*/*/application/**/*.ts")].filter(
      (file) =>
        !file.endsWith(".test.ts") &&
        !file.endsWith("/errors.ts") &&
        !file.endsWith("/application-error.ts") &&
        !file.includes("/lib/"),
    )
    const violations = files.flatMap((file) => {
      const source = sourceText(file)
      const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
      const declarations = sourceFile.statements.flatMap((statement) => {
        if (
          !ts.isClassDeclaration(statement) ||
          statement.name === undefined ||
          statement.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) !==
            true
        ) {
          return []
        }

        const operations = statement.members.filter(
          (member): member is ts.MethodDeclaration =>
            ts.isMethodDeclaration(member) &&
            member.modifiers?.some(
              (modifier) =>
                modifier.kind === ts.SyntaxKind.PrivateKeyword ||
                modifier.kind === ts.SyntaxKind.ProtectedKeyword ||
                modifier.kind === ts.SyntaxKind.StaticKeyword,
            ) !== true,
        )
        const ambiguous =
          /^(?:Write|Save|Upsert|Manage|Process|Handle|Advance|Decide|Transition)/.test(
            statement.name.text,
          )

        return [
          ...(operations.length > 1
            ? [`${file}: ${statement.name.text} has ${operations.length} public operations`]
            : []),
          ...(ambiguous ? [`${file}: ambiguous class ${statement.name.text}`] : []),
        ]
      })
      const applicationImports = sourceFile.statements.flatMap((statement) => {
        if (
          !ts.isImportDeclaration(statement) ||
          !ts.isStringLiteralLike(statement.moduleSpecifier)
        ) {
          return []
        }
        const imported = statement.moduleSpecifier.text
        return imported.includes("/application/") &&
          !imported.includes("/lib/") &&
          !imported.endsWith("/errors")
          ? [`${file}: Application import ${imported}`]
          : []
      })

      return [...declarations, ...applicationImports]
    })

    expect(violations).toEqual([])
  })

  test("全contextのrouteでユースケース選択に三項演算子を使わない", () => {
    const routeFiles = [...sourceFiles("apps/web/src/routes/**/*.ts")].filter(
      (file) => !file.endsWith(".test.ts"),
    )
    const violations = routeFiles.filter((file) =>
      /\?\s*new\s+(?:Create|Update|Delete|Approve|Reject|Return|Submit|Publish|Activate|Archive|Hire|Open|Close)/.test(
        sourceText(file),
      ),
    )

    expect(violations).toEqual([])
  })

  test("Infrastructureのproduction実装をrepositoriesとadaptersへ分離する", () => {
    const violations = productionFiles.filter(
      (file) =>
        file.includes("/infrastructure/") &&
        !file.endsWith("/errors.ts") &&
        !file.includes("/lib/") &&
        !(file.includes("/infrastructure/repositories/") && file.endsWith(".repository.ts")) &&
        !(file.includes("/infrastructure/adapters/") && file.endsWith(".adapter.ts")),
    )

    expect(violations).toEqual([])
  })

  test("Applicationは操作を明示した一ユースケース一クラスにする", () => {
    const violations = productionFiles
      .filter((file) => file.includes("/application/"))
      .flatMap((file) => {
        const source = sourceText(file)
        return [
          ...(!/(?:^|\/)(?:apply|change|complete|correct|create|delete|end|hire|initialize|rehire|retire|return|start|transfer|update)-/.test(
            file,
          )
            ? [`${file}: concrete operation is not named`]
            : []),
          ...(source.match(/export class /g)?.length === 1
            ? []
            : [`${file}: use case must have exactly one exported class`]),
          ...(/export class (?:Write|Save|Upsert|Manage|Process|Handle|Advance|Decide|Transition)\w*/.test(
            source,
          )
            ? [`${file}: ambiguous use case class name`]
            : []),
          ...(!source.includes("/domain/") ? [`${file}: Domain model is not used`] : []),
        ]
      })

    expect(violations).toEqual([])
  })

  test("Applicationは別のApplicationを呼ばず公開操作を一つだけ持つ", () => {
    const violations = productionFiles
      .filter((file) => file.includes("/application/"))
      .flatMap((file) => {
        const source = sourceText(file)
        const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
        const classes = sourceFile.statements.filter(
          (statement): statement is ts.ClassDeclaration =>
            ts.isClassDeclaration(statement) &&
            statement.modifiers?.some(
              (modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword,
            ) === true,
        )
        const operations = classes.flatMap((classDeclaration) =>
          classDeclaration.members.filter(
            (member): member is ts.MethodDeclaration =>
              ts.isMethodDeclaration(member) &&
              member.modifiers?.some(
                (modifier) =>
                  modifier.kind === ts.SyntaxKind.PrivateKeyword ||
                  modifier.kind === ts.SyntaxKind.ProtectedKeyword ||
                  modifier.kind === ts.SyntaxKind.StaticKeyword,
              ) !== true,
          ),
        )
        const applicationImports = sourceFile.statements.filter(
          (statement): statement is ts.ImportDeclaration =>
            ts.isImportDeclaration(statement) &&
            ts.isStringLiteralLike(statement.moduleSpecifier) &&
            statement.moduleSpecifier.text.includes("/application/") &&
            !statement.moduleSpecifier.text.endsWith("/application/errors"),
        )
        const selectsByKind = operations.some((operation) => {
          let found = false
          const visit = (node: ts.Node): void => {
            if (
              ts.isPropertyAccessExpression(node) &&
              node.name.text === "kind" &&
              node.expression.getText(sourceFile).includes("input")
            ) {
              found = true
            }
            ts.forEachChild(node, visit)
          }
          visit(operation)
          return found
        })

        return [
          ...(operations.length === 1
            ? []
            : [`${file}: public operation count is ${operations.length}`]),
          ...applicationImports.map(
            (statement) =>
              `${file}: Application import ${statement.moduleSpecifier.getText(sourceFile)}`,
          ),
          ...(selectsByKind ? [`${file}: public operation selects behavior by input.kind`] : []),
        ]
      })

    expect(violations).toEqual([])
  })

  test("Company resource routeは作成・更新・削除を別クラスからifで選ぶ", () => {
    const operations = [
      ["account-employee-links", "AccountEmployeeLinks"],
      ["definitions", "CompanyDefinitions"],
      ["employees", "Employees"],
      ["employments", "Employments"],
      ["people", "People"],
      ["profile", "CompanyProfile"],
    ] as const
    const violations = operations.flatMap(([route, subject]) => {
      const file = `apps/web/src/routes/company.${route}.ts`
      const source = sourceText(file)
      return [
        ...(!source.includes(`new Create${subject}`) ? [`${file}: Create${subject}`] : []),
        ...(!source.includes(`new Update${subject}`) ? [`${file}: Update${subject}`] : []),
        ...(!source.includes(`new Delete${subject}`) ? [`${file}: Delete${subject}`] : []),
        ...(!source.includes("if (") ? [`${file}: explicit if is required`] : []),
        ...(source.includes("? new ") ? [`${file}: ternary use case selection`] : []),
      ]
    })

    expect(violations).toEqual([])
  })

  test("route以外のproduction fileは公開実行操作を一つだけ持つ", () => {
    const violations = productionFiles.flatMap((file) => {
      if (file.startsWith("apps/web/src/routes/")) return []

      const source = sourceText(file)
      const operations =
        source.match(
          /^export (?:async )?function \w+|^export class (?!\w*Error\b)\w+|^export const \w+\s*=\s*(?:async\s*)?\(/gm,
        ) ?? []
      return operations.length > 1 ? [`${file}: ${operations.join(", ")}`] : []
    })

    expect(violations).toEqual([])
  })

  test("同一URLのmethodを一ファイルに置きschemaと変換をrouteへ閉じる", () => {
    const manifest = sourceText("apps/web/src/lib/company/route-manifest.ts")
    const pairedRoutes = [
      "account-employee-links",
      "definitions",
      "employees",
      "employments",
      "people",
      "profile",
    ]
    const violations = pairedRoutes.flatMap((route) => {
      const file = `apps/web/src/routes/company.${route}.ts`
      const source = sourceText(file)
      return [
        ...(!source.includes("export const GET") || !source.includes("export const POST")
          ? [`${file}: GET and POST must be colocated`]
          : []),
        ...(source.match(/zValidator\(/g)?.length === 4
          ? []
          : [`${file}: validators must be explicit`]),
        ...(source.includes("Schema") || source.includes("schema")
          ? [`${file}: shared HTTP schema import`]
          : []),
        ...(manifest.split(`module: "@/routes/company.${route}"`).length - 1 === 2
          ? []
          : [`${file}: manifest does not use one module`]),
      ]
    })

    expect(violations).toEqual([])
  })

  test("薄いwrapperと汎用type再判定を再導入しない", () => {
    const forbidden = [
      "allowedTypes",
      "toCompanyResourceChange",
      "toCompanyReadQuery",
      "companyReadHeaderSchema",
      "companyReadQuerySchema",
      "companyWriteHeaderSchema",
      "createCompanyReadHandlers",
      "createCompanyWriteHandlers",
    ]
    const violations = productionFiles.flatMap((file) => {
      const source = sourceText(file)
      return forbidden.flatMap((token) => (source.includes(token) ? [`${file}: ${token}`] : []))
    })

    expect(violations).toEqual([])
  })

  test("Applicationへ永続化contractとgeneric HTTP factoryを再導入しない", () => {
    const violations = productionFiles.flatMap((file) => {
      const source = sourceText(file)
      return [
        ...(source.includes("export interface ") ? [`${file}: export interface`] : []),
        ...(file.includes("/application/") &&
        /(?:^|\/)[^/]*(?:repository|persistence|gateway|port)(?:[.-]|$)/i.test(file)
          ? [`${file}: persistence contract file in Application`]
          : []),
        ...(file.includes("/application/") &&
        /export (?:type|interface|class) \w*(?:Repository|Persistence|Gateway|Port|Reader|Writer)\b/.test(
          source,
        )
          ? [`${file}: persistence contract in Application`]
          : []),
        ...(source.includes("createCompanyReadHandlers") ||
        source.includes("createCompanyWriteHandlers") ||
        file.endsWith("company-resource-http.ts")
          ? [`${file}: generic Company HTTP factory`]
          : []),
      ]
    })

    expect(violations).toEqual([])
  })

  test("HTTP testはHono hc clientから呼び出す", () => {
    const files = [
      "apps/web/src/lib/company/test/company-api.integration.d1.test.ts",
      "apps/web/src/routes/company.capabilities.test.ts",
    ]
    const violations = files.flatMap((file) => {
      const source = sourceText(file)
      return source.includes('from "hono/client"') && !source.includes('request("/company/')
        ? []
        : [file]
    })

    expect(violations).toEqual([])
  })

  test("routeはURLをdotで表すflat fileだけを許可する", () => {
    const routeFiles = [...sourceFiles("apps/web/src/routes/company.*.ts")]
    expect(routeFiles.length).toBeGreaterThan(0)
    expect(findFlatRouteViolations(routeFiles)).toEqual([])
  })

  test("flat routeの判定は入れ子のファイルと汎用route名を検出する", () => {
    const violations = [
      "apps/web/src/routes/company/employees.ts",
      "apps/web/src/routes/company/employees.test.ts",
      "apps/web/src/routes/route.ts",
      "apps/web/src/routes/route.test.ts",
      "apps/web/src/routes/create-route.ts",
      "apps/web/src/routes/create-route.test.ts",
    ]

    expect(
      findFlatRouteViolations([
        "apps/web/src/routes/company.employees.ts",
        "apps/web/src/routes/company.employees.test.ts",
        ...violations,
      ]),
    ).toEqual(violations)
  })

  test("routeの失敗はHTTPException派生errorをthrowしResponseを直接生成しない", () => {
    const allowedThrownErrors = new Set([
      "CompanyHTTPException",
      "UnauthorizedError",
      "ForbiddenError",
      "NotFoundError",
      "ConflictError",
      "BadRequestError",
      "UnprocessableEntityError",
      "InternalError",
    ])
    const violations: string[] = []

    for (const file of productionFiles.filter((path) => path.startsWith("apps/web/src/routes/"))) {
      const sourceFile = ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest, true)
      const lineOf = (node: ts.Node) =>
        sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile)).line + 1
      for (const statement of sourceFile.statements) {
        if (
          !ts.isImportDeclaration(statement) ||
          !ts.isStringLiteralLike(statement.moduleSpecifier) ||
          statement.moduleSpecifier.text !== "@/lib/company/errors" ||
          statement.importClause?.namedBindings === undefined ||
          !ts.isNamedImports(statement.importClause.namedBindings)
        ) {
          continue
        }
        for (const element of statement.importClause.namedBindings.elements) {
          allowedThrownErrors.add(element.name.text)
        }
      }
      const visit = (node: ts.Node): void => {
        if (ts.isThrowStatement(node)) {
          const expression = node.expression
          const constructorName =
            expression !== undefined &&
            ts.isNewExpression(expression) &&
            ts.isIdentifier(expression.expression)
              ? expression.expression.text
              : null
          const translatorName =
            expression !== undefined &&
            ts.isCallExpression(expression) &&
            ts.isIdentifier(expression.expression)
              ? expression.expression.text
              : null

          if (
            !allowedThrownErrors.has(constructorName ?? "") &&
            !["toHttpException", "toCompanyHttpException", "auditEventNotFound"].includes(
              translatorName ?? "",
            )
          ) {
            violations.push(`${file}:${lineOf(node)}: non-HTTP error throw`)
          }
        }

        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          (node.expression.name.text === "json" || node.expression.name.text === "body")
        ) {
          const status = node.arguments[1]
          if (status !== undefined) {
            const numbers: number[] = []
            const collectNumbers = (child: ts.Node): void => {
              if (ts.isNumericLiteral(child)) numbers.push(Number(child.text))
              ts.forEachChild(child, collectNumbers)
            }
            collectNumbers(status)

            if (numbers.length === 0 || numbers.some((value) => value >= 400)) {
              violations.push(`${file}:${lineOf(node)}: direct error response`)
            }
          }
        }

        ts.forEachChild(node, visit)
      }
      visit(sourceFile)
    }

    expect(violations).toEqual([])
  })
})
