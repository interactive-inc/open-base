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

function hasModifier(node: ts.Node, kind: ts.SyntaxKind) {
  return (
    ts.canHaveModifiers(node) && ts.getModifiers(node)?.some((modifier) => modifier.kind === kind)
  )
}

function hasDestructuring(node: ts.Node): boolean {
  if (ts.isObjectBindingPattern(node) || ts.isArrayBindingPattern(node)) {
    return true
  }
  const target =
    ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken
      ? node.left
      : ts.isForOfStatement(node) || ts.isForInStatement(node)
        ? node.initializer
        : undefined
  if (target && (ts.isObjectLiteralExpression(target) || ts.isArrayLiteralExpression(target))) {
    return true
  }
  return ts.forEachChild(node, hasDestructuring) === true
}

/** Props 内で使う同一ファイルの型別名もたどり、検証用スキーマからの入力型の推論を検出する。 */
function derivesPropsFromSchema(source: ts.SourceFile, props: ts.TypeAliasDeclaration) {
  const aliases = new Map(
    source.statements
      .filter(ts.isTypeAliasDeclaration)
      .map((alias) => [alias.name.text, alias.type] as const),
  )
  const visited = new Set<ts.Node>()
  function visit(node: ts.Node): boolean {
    if (visited.has(node)) {
      return false
    }
    visited.add(node)
    if (ts.isTypeQueryNode(node) && /schema\b/i.test(node.exprName.getText())) {
      return true
    }
    if (ts.isTypeReferenceNode(node)) {
      const name = node.typeName.getText()
      if (/(?:^|\.)(?:input|output|infer)$/.test(name)) {
        return true
      }
      const alias = aliases.get(name)
      if (alias && visit(alias)) {
        return true
      }
    }
    return ts.forEachChild(node, visit) === true
  }
  return visit(props.type)
}

/** input の型そのものがドメインの型になっていないか、別名や名前空間を含めて調べる。 */
function usesDomainInput(source: ts.SourceFile, props: ts.TypeAliasDeclaration) {
  const domainImports = new Set<string>()
  const aliases = new Map<string, ts.TypeNode>()
  for (const statement of source.statements) {
    if (ts.isTypeAliasDeclaration(statement)) {
      aliases.set(statement.name.text, statement.type)
    }
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !statement.moduleSpecifier.text.includes("/domain/")
    ) {
      continue
    }
    const clause = statement.importClause
    if (clause?.name) {
      domainImports.add(clause.name.text)
    }
    const bindings = clause?.namedBindings
    if (!bindings) {
      continue
    }
    if (ts.isNamespaceImport(bindings)) {
      domainImports.add(bindings.name.text)
    } else {
      for (const element of bindings.elements) {
        domainImports.add(element.name.text)
      }
    }
  }
  const seen = new Set<ts.Node>()
  function visit(node: ts.Node, input: boolean): boolean {
    if (ts.isPropertySignature(node)) {
      if (input || !node.type) {
        return false
      }
      return visit(node.type, node.name.getText().replace(/["']/g, "") === "input")
    }
    if (ts.isTypeReferenceNode(node)) {
      const name = node.typeName.getText()
      if (input && domainImports.has(name.split(".")[0] ?? "")) {
        return true
      }
      const alias = aliases.get(name)
      if (alias && !seen.has(alias)) {
        seen.add(alias)
        if (visit(alias, input)) {
          return true
        }
        seen.delete(alias)
      }
    }
    if (input && ts.isImportTypeNode(node) && node.argument.getText().includes("/domain/")) {
      return true
    }
    return ts.forEachChild(node, (child) => visit(child, input)) === true
  }
  return visit(props.type, false)
}

const contextModule = "@open-base/core/lib/database/execution-context"

function hasParameterProperty(
  parameter: ts.ParameterDeclaration | undefined,
  name: string,
  type: string,
) {
  return (
    parameter !== undefined &&
    parameter.name.getText() === name &&
    parameter.type !== undefined &&
    ts.isTypeReferenceNode(parameter.type) &&
    parameter.type.typeName.getText() === type &&
    (type === "Deps" || !parameter.type.typeArguments) &&
    !parameter.questionToken &&
    !parameter.initializer &&
    !parameter.dotDotDotToken &&
    hasModifier(parameter, ts.SyntaxKind.PrivateKeyword) &&
    hasModifier(parameter, ts.SyntaxKind.ReadonlyKeyword)
  )
}

function isContextClassFile(file: string): boolean {
  return (
    !/\/(?:lib|utils|tests?|__tests__)\//.test(file) &&
    !/\.(?:test(?:-support)?|spec)\.ts$/.test(file) &&
    !/\/(?:errors|application-error|utils)\.ts$/.test(file)
  )
}

function checkContext(file: string, source: ts.SourceFile): string[] {
  const violations: string[] = []
  let shared = false
  let hasDeps = false
  for (const statement of source.statements) {
    if (
      ts.isTypeAliasDeclaration(statement) ||
      ts.isInterfaceDeclaration(statement) ||
      ts.isClassDeclaration(statement)
    ) {
      if (statement.name?.text === "Context") {
        violations.push(file + " で Context を再定義できません")
      }
      if (statement.name?.text === "Deps") {
        hasDeps = true
        function checkDependency(node: ts.Node) {
          if (ts.isTypeReferenceNode(node) && node.typeName.getText(source) === "Pick") {
            violations.push(file + " の Deps には依存先の型を直接指定してください")
          }
          if (
            ts.isPropertySignature(node) &&
            node.name.getText(source).endsWith("Repository") &&
            (!node.type || !ts.isTypeReferenceNode(node.type) || node.type.typeArguments)
          ) {
            violations.push(file + " の Repository は実体の型を指定してください")
          }
          ts.forEachChild(node, checkDependency)
        }
        if (ts.isTypeAliasDeclaration(statement)) {
          checkDependency(statement.type)
        }
        if (
          file.includes("/infrastructure/") ||
          !ts.isTypeAliasDeclaration(statement) ||
          hasModifier(statement, ts.SyntaxKind.ExportKeyword)
        ) {
          violations.push(file + " の Deps は Application ファイル内だけの非公開の型にしてください")
        }
      }
    }
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) {
      continue
    }
    const bindings = statement.importClause?.namedBindings
    if (!bindings || !ts.isNamedImports(bindings)) {
      continue
    }
    for (const binding of bindings.elements) {
      if (binding.name.text === "Deps") {
        violations.push(file + " の Deps は外部から読み込めません")
      }
      if (
        binding.name.text === "Context" &&
        !binding.propertyName &&
        statement.moduleSpecifier.text === contextModule
      ) {
        shared = true
      }
    }
  }

  for (const declaration of source.statements.filter(ts.isClassDeclaration)) {
    if (!hasModifier(declaration, ts.SyntaxKind.ExportKeyword)) {
      continue
    }
    if (!shared) {
      violations.push(file + " は " + contextModule + " から Context を import してください")
    }
    const constructors = declaration.members.filter(ts.isConstructorDeclaration)
    const parameters = constructors[0]?.parameters
    if (
      constructors.length !== 1 ||
      parameters?.length !== (hasDeps ? 2 : 1) ||
      !hasParameterProperty(parameters[0], "c", "Context") ||
      (hasDeps && !hasParameterProperty(parameters[1], "deps", "Deps"))
    ) {
      violations.push(
        file +
          " の constructor には private readonly c: Context と必要な場合だけ private readonly deps: Deps を指定してください",
      )
    }
  }
  return violations
}

/** Repository と Adapter は組み立て側で用意し、ユースケースは必要な操作だけを受け取る。 */
function constructsInfrastructure(source: ts.SourceFile): boolean {
  const imports = new Set<string>()
  for (const statement of source.statements) {
    if (
      !ts.isImportDeclaration(statement) ||
      !ts.isStringLiteral(statement.moduleSpecifier) ||
      !/\/infrastructure\/(?:repositories|adapters)\//.test(statement.moduleSpecifier.text)
    ) {
      continue
    }
    const clause = statement.importClause
    if (clause?.name) {
      imports.add(clause.name.text)
    }
    const bindings = clause?.namedBindings
    if (!bindings) {
      continue
    }
    if (ts.isNamespaceImport(bindings)) {
      imports.add(bindings.name.text)
    } else {
      for (const binding of bindings.elements) {
        imports.add(binding.name.text)
      }
    }
  }
  if (!imports.size) {
    return false
  }
  function visit(node: ts.Node): boolean {
    if (ts.isNewExpression(node)) {
      let expression = node.expression
      while (ts.isPropertyAccessExpression(expression)) {
        expression = expression.expression
      }
      if (ts.isIdentifier(expression) && imports.has(expression.text)) {
        return true
      }
    }
    return ts.forEachChild(node, visit) === true
  }
  return visit(source)
}

function checkApplication(file: string, source: ts.SourceFile): string[] {
  const violations: string[] = []
  const classes = source.statements.filter(ts.isClassDeclaration)
  for (const statement of source.statements) {
    if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
      violations.push(file + " の公開する型やクラスはその定義で export してください")
    }
    if (!hasModifier(statement, ts.SyntaxKind.ExportKeyword)) {
      continue
    }
    if (ts.isFunctionDeclaration(statement)) {
      violations.push(file + " は関数を直接公開できません")
    }
    if (!ts.isVariableStatement(statement)) {
      continue
    }
    for (const declaration of statement.declarationList.declarations) {
      const value = declaration.initializer
      if (value && (ts.isArrowFunction(value) || ts.isFunctionExpression(value))) {
        violations.push(file + " は関数を直接公開できません")
      }
    }
  }

  violations.push(...checkContext(file, source))
  if (/\/application\/(?:ports|commands|queries)\//.test(file)) {
    violations.push(file + " の実行入力と依存はユースケース内に定義してください")
  }
  const imported = new Set<string>()
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) {
      continue
    }
    const bindings = statement.importClause?.namedBindings
    if (bindings && ts.isNamedImports(bindings)) {
      for (const binding of bindings.elements) {
        imported.add(binding.name.text)
      }
    }
    if (bindings && ts.isNamespaceImport(bindings)) {
      imported.add(bindings.name.text)
    }
    if (statement.importClause?.name) {
      imported.add(statement.importClause.name.text)
    }
  }
  function checkInput(node: ts.Node) {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      /^(?:safeParse|parse)(?:Async)?$/.test(node.expression.name.text)
    ) {
      const receiver = node.expression.expression.getText(source)
      const root = receiver.match(/^\w+/)?.[0]
      if (
        root &&
        imported.has(root) &&
        node.arguments.some((arg) => ["props", "props.input"].includes(arg.getText(source)))
      ) {
        violations.push(file + " の入力全体を外部スキーマで再検証しないでください")
      }
    }
    ts.forEachChild(node, checkInput)
  }
  checkInput(source)

  const props = source.statements
    .filter(ts.isTypeAliasDeclaration)
    .filter((t) => t.name.text === "Props")
  if (props.length !== 1 || !props[0]) {
    violations.push(file + " に type Props を定義してください")
  } else if (derivesPropsFromSchema(source, props[0])) {
    violations.push(file + " の Props は検証用スキーマから推論せず、入力を明示してください")
  } else if (/(?:^|[;{,\s])input\??\s*:/.test(props[0].type.getText())) {
    violations.push(file + " の入力項目は Props 直下に定義してください")
  } else if (usesDomainInput(source, props[0])) {
    violations.push(file + " の Props.input はドメイン型を直接指定せず入力の項目を定義してください")
  }

  const useCase = classes[0]
  if (
    classes.length !== 1 ||
    !useCase?.name ||
    !hasModifier(useCase, ts.SyntaxKind.ExportKeyword)
  ) {
    return [...violations, file + " は名前のあるクラスを一つだけ公開してください"]
  }
  if (
    /^(?:Write|Save|Upsert|Manage|Process|Handle|Advance|Decide|Transition)/.test(useCase.name.text)
  ) {
    violations.push(file + " のユースケース名が曖昧です")
  }

  const operations = useCase.members.filter(
    (member) =>
      !ts.isConstructorDeclaration(member) &&
      !hasModifier(member, ts.SyntaxKind.PrivateKeyword) &&
      !hasModifier(member, ts.SyntaxKind.ProtectedKeyword) &&
      !(member.name && ts.isPrivateIdentifier(member.name)) &&
      !(
        ts.isPropertyDeclaration(member) &&
        hasModifier(member, ts.SyntaxKind.StaticKeyword) &&
        hasModifier(member, ts.SyntaxKind.ReadonlyKeyword) &&
        member.name.getText() === "featureId"
      ),
  )
  const operation = operations[0]
  if (
    operations.length !== 1 ||
    !operation ||
    !ts.isMethodDeclaration(operation) ||
    operation.name.getText() !== "execute" ||
    !operation.body ||
    hasModifier(operation, ts.SyntaxKind.StaticKeyword)
  ) {
    violations.push(file + " の公開操作は execute だけにしてください")
  } else {
    const argument = operation.parameters[0]
    if (
      !hasModifier(operation, ts.SyntaxKind.AsyncKeyword) ||
      operation.asteriskToken ||
      operation.parameters.length !== 1 ||
      !argument ||
      argument.name.getText() !== "props" ||
      argument.type?.getText() !== "Props" ||
      argument.dotDotDotToken ||
      argument.questionToken ||
      argument.initializer
    ) {
      violations.push(file + " は async execute(props: Props) を使ってください")
    }
  }
  return violations
}

describe("Company file responsibility contract", () => {
  const importContext = 'import type { Context } from "' + contextModule + '"\n'

  test("共通の Context と追加の依存を別々の引数で受け取る", () => {
    const check = (types: string, parameters: string, file = "example.ts") => {
      const code = types + "\nexport class Example { constructor(" + parameters + ") {} }"
      return checkContext(
        file,
        ts.createSourceFile("example.ts", code, ts.ScriptTarget.Latest, true),
      )
    }
    const c = "private readonly c: Context"
    const deps = importContext + "type Deps = Readonly<{ clock: () => Date }>"
    expect(check(importContext, c)).toEqual([])
    expect(check(deps, c + ", private readonly deps: Deps")).toEqual([])
    expect(check("type Context = {}", c)).not.toEqual([])
    expect(check('import type { Context } from "./other"', c)).not.toEqual([])
    expect(check(importContext, "private readonly db: Database")).not.toEqual([])
    expect(check(importContext, c + ", private readonly deps: Deps")).not.toEqual([])
    expect(check(deps, c)).not.toEqual([])
    expect(
      check(deps, c + ", private readonly deps: Deps", "example/infrastructure/example.ts"),
    ).not.toEqual([])
    expect(
      check(
        importContext + 'import type { Other as Deps } from "./other"',
        c + ", private readonly deps: Deps",
      ),
    ).not.toEqual([])
    expect(
      check(importContext + "export type Deps = {id: string}", c + ", private readonly deps: Deps"),
    ).not.toEqual([])
    expect(check(deps, c + ", private readonly deps?: Deps")).not.toEqual([])
    expect(check(deps, c + ", private readonly repository: Repository")).not.toEqual([])
  })

  test("全contextのApplicationはDB実装、実時計、乱数生成器を直接使わない", () => {
    const violations = sourceFiles("packages/core/src/contexts/*/*/application/**/*.ts")
      .filter((file) => !file.endsWith(".test.ts") && !file.endsWith(".test-support.ts"))
      .filter((file) =>
        /\/infrastructure\/|\/lib\/d1\/|\/database\/schema\/|\bD1(?:Database|PreparedStatement|Result)\b|drizzle-orm|\bcrypto\.randomUUID\(|\bDate\.now\(|new Date\(\)|\.env\.NOW\b/.test(
          sourceText(file).replace(
            /^import type \{[^}]+\} from "[^"]+\/infrastructure\/(?:repositories|adapters|lib)\/[^"]+"$/gm,
            "",
          ),
        ),
      )
    expect(violations).toEqual([])
  })

  test("Repository や Adapter を Application で生成しない", () => {
    const files = sourceFiles("packages/core/src/contexts/*/*/application/**/*.ts").filter(
      (file) => !file.endsWith(".test.ts") && !file.endsWith(".test-support.ts"),
    )
    const violations = files.filter((file) =>
      constructsInfrastructure(
        ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest, true),
      ),
    )
    expect(violations).toEqual([])
  })

  test("別名で読み込んだ Repository の直接生成を検出する", () => {
    const source = ts.createSourceFile(
      "example.ts",
      'import { EntryRepository as Entries } from "../infrastructure/repositories/entry.repository"\nnew Entries(c)',
      ts.ScriptTarget.Latest,
      true,
    )
    expect(constructsInfrastructure(source)).toBe(true)
  })

  test("全contextのInfrastructureが共有 Context を使う", () => {
    const files = sourceFiles("packages/core/src/contexts/*/*/infrastructure/**/*.ts").filter(
      isContextClassFile,
    )
    expect(files.length).toBeGreaterThan(0)
    const violations = files.flatMap((file) =>
      checkContext(file, ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest, true)),
    )
    expect(violations).toEqual([])
  })

  test.each([
    ["関数だけ", "export function record() {}"],
    ["公開操作なし", "export class RecordItem { constructor(private readonly c: Context) {} }"],
    [
      "依存を直接注入",
      "export class RecordItem { constructor(db: DB) {} async execute(props: Props) {} }",
    ],
    [
      "公開操作が複数",
      "export class RecordItem { constructor(private readonly c: Context) {} async execute(props: Props) {} read() {} }",
    ],
    [
      "入力の転送だけ",
      "export function parseItem(input: unknown) { return itemSchema.parse(input) }",
    ],
  ] as const)("%s の違反を見逃さない", (_, code) => {
    const source = ts.createSourceFile(
      "example.ts",
      importContext + "type Props = { id: string }\n" + code,
      ts.ScriptTarget.Latest,
      true,
    )
    expect(checkApplication("example.ts", source)).not.toEqual([])
  })

  test("実行入力をローカルで定義し、プロパティの参照元を明示する", () => {
    const check = (types: string, method: string) => {
      const code =
        importContext +
        types +
        "\nexport class RecordItem { constructor(private readonly c: Context) {} " +
        method +
        " }"
      return checkApplication(
        "example.ts",
        ts.createSourceFile("example.ts", code, ts.ScriptTarget.Latest, true),
      )
    }
    const props = "type Props = Readonly<{ id: string }>"
    const operation = "async execute(props: Props) { return props.id }"
    const imported = 'import type { Change as Payload } from "../domain/values/change.value"\n'
    expect(check(imported + "type Props = { input: Payload }", operation)).not.toEqual([])
    expect(
      check(imported + "type Body = Payload; type Props = Readonly<{ input: Body }>", operation),
    ).not.toEqual([])
    expect(check(imported + "type Props = { id: string; prior: Payload }", operation)).toEqual([])
    expect(check(props, operation)).toEqual([])
    expect(
      check(
        'import { entryCommandSchema as entry } from "../domain/values/entry"\ntype Props = { id: string }',
        "async execute(props: Props) { return entry.parse(props) }",
      ),
    ).not.toEqual([])
    expect(check('import type { Props } from "./other"', operation)).not.toEqual([])
    expect(check("type Props = z.input<typeof itemSchema>", operation)).not.toEqual([])
    expect(
      check("type Input = z.infer<typeof itemSchema>; type Props = { input: Input }", operation),
    ).not.toEqual([])
    for (const invalid of [
      "execute(props: Props) {}",
      "async execute(input: Props) {}",
      "async execute(props: Props, key: string) {}",
      "async execute(props?: Props) {}",
      "async execute({ id }: Props) {}",
    ]) {
      expect(check(props, invalid)).not.toEqual([])
    }
  })

  test("全contextの本番コードで分割代入を使わない", () => {
    const files = sourceFiles("packages/core/src/contexts/**/*.ts").filter(
      (file) =>
        !/\/(?:tests?|__tests__)\//.test(file) && !/\.(?:test(?:-support)?|spec)\.ts$/.test(file),
    )
    expect(files.length).toBeGreaterThan(0)
    const violations = files.filter((file) =>
      hasDestructuring(ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest)),
    )
    expect(violations).toEqual([])
  })

  test.each([
    "const { id } = props",
    "const [first] = items",
    "function read({ id }: Props) {}",
    "items.map(([id]) => id)",
    "let id; [id] = [props.id]",
    "let id; ({ id } = props)",
    "for (const [id, value] of rows) {}",
    "for ({ id } of rows) {}",
  ])("分割代入を検出する %s", (code) => {
    expect(hasDestructuring(ts.createSourceFile("example.ts", code, ts.ScriptTarget.Latest))).toBe(
      true,
    )
  })

  test("全contextのApplicationを一ユースケース一クラスに保つ", () => {
    const files = [...sourceFiles("packages/core/src/contexts/*/*/application/**/*.ts")].filter(
      isContextClassFile,
    )
    const violations = files.flatMap((file) => {
      const source = sourceText(file)
      const sourceFile = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true)
      const declarations = checkApplication(file, sourceFile)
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

  test("Webの業務認可をprepare関数へ戻さない", () => {
    const files = sourceFiles("apps/web/src/**/*.ts").filter(
      (file) => !file.endsWith(".test.ts") && !file.endsWith(".test-support.ts"),
    )
    expect(files.filter((file) => /\/prepare-[^/]+\.ts$/.test(file))).toEqual([])
    expect(
      files.filter((file) => /\bprepare[A-Z]\w*(?:Actor|Access)\s*\(/.test(sourceText(file))),
    ).toEqual([])
  })

  test("全contextのrouteは共通factoryを使い、Repository生成とユースケース実行を分ける", () => {
    const violations: string[] = []
    for (const file of sourceFiles("apps/web/src/routes/**/*.ts")) {
      if (file.endsWith(".test.ts")) {
        continue
      }
      const source = ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest, true)
      function visit(node: ts.Node) {
        if (
          ts.isImportDeclaration(node) &&
          ts.isStringLiteral(node.moduleSpecifier) &&
          node.moduleSpecifier.text === "hono/factory"
        ) {
          violations.push(file + ": factory")
        }
        if (
          ts.isNewExpression(node) &&
          ts.isIdentifier(node.expression) &&
          node.expression.text.endsWith("Repository") &&
          !ts.isVariableDeclaration(node.parent)
        ) {
          violations.push(file + ": " + node.expression.text)
        }
        if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
          const method = node.expression.name.text
          const target = node.expression.expression
          // 渡すPropsの答えを読む照会は一行で呼ぶ。ユースケースは変数に置いてから実行する。
          const isCheck =
            ts.isNewExpression(target) &&
            /^(?:Is|Are|Has|Read)[A-Z]/.test(target.expression.getText())
          if (method === "execute" && !ts.isIdentifier(target) && !isCheck) {
            violations.push(file + ": execute")
          }
          if (method === "json" && node.arguments.some(ts.isAwaitExpression)) {
            violations.push(file + ": json")
          }
        }
        ts.forEachChild(node, visit)
      }
      visit(source)
    }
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
          ...(!/(?:^|\/)(?:apply|authorize|change|complete|correct|create|delete|end|hire|initialize|prepare|record|rehire|resubmit|retire|return|start|submit|transfer|update|withdraw)-/.test(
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
      if (file.startsWith("apps/web/src/routes/")) {
        return []
      }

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
    const composition = sourceText("apps/web/src/api/app.ts")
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
        ...(composition.split(`from "@/routes/company.${route}"`).length - 1 === 1 &&
        composition.includes(`.get("/company/${route}",`) &&
        composition.includes(`.post("/company/${route}",`)
          ? []
          : [`${file}: composition does not use one module`]),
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

  test("Applicationに共有の永続化契約や汎用HTTP factoryを持ち込まない", () => {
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
      "apps/web/tests/company/company-api.integration.d1.test.ts",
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
          statement.moduleSpecifier.text !== "@/api/http/company/errors" ||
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
              if (ts.isNumericLiteral(child)) {
                numbers.push(Number(child.text))
              }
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
