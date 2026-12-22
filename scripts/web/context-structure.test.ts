import { globSync, readFileSync } from "node:fs"
import { resolve } from "node:path"
import ts from "typescript"
import { expect, test } from "vitest"
import { contextsRoot } from "./ownership"

const files = globSync("*/*/**/*.ts", { cwd: contextsRoot })
const parse = (file: string) =>
  ts.createSourceFile(
    file,
    readFileSync(resolve(contextsRoot, file), "utf8"),
    ts.ScriptTarget.Latest,
    true,
  )

test("全業務のドメインをエンティティ、値、サービスと所有者のエラー定義に限定する", () => {
  const domain = files.filter((file) => file.includes("/domain/"))
  expect(domain.length).toBeGreaterThan(0)
  expect(
    domain.filter(
      (file) =>
        !/\/domain\/(?:entities\/|values\/|services\/|errors\.ts$)/.test(file) ||
        /\.(?:definition|schema|policy|catalog)(?:\.test)?\.ts$/.test(file),
    ),
  ).toEqual([])
})

test("公開操作と照会はクラスで実装し、補助関数を混在させない", () => {
  const entries = files.filter(
    (file) =>
      /\/interface\/(?:queries|operations)\//.test(file) &&
      !/\/(?:utils|.*\.test(?:-support)?)\.ts$/.test(file),
  )
  expect(entries.length).toBeGreaterThan(0)
  for (const file of entries) {
    const source = parse(file)
    // 公開ポートのためだけに内側の実装のメソッドを転送するクラスを作らない。
    expect(source.text, file).not.toMatch(/this\.(\w+)\s*=\s*\w+\.\1(?:\.bind\(|\s*$)/m)
    const statements = source.statements
    for (const statement of statements) {
      expect(ts.isFunctionDeclaration(statement), file).toBe(false)
      if (!ts.isVariableStatement(statement)) continue
      for (const { initializer } of statement.declarationList.declarations) {
        if (initializer)
          expect(
            ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer),
            file,
          ).toBe(false)
      }
    }
  }
})

test("各業務のutilsの公開関数は隣のテストで直接呼ぶ", () => {
  const suites = new Set(files)
  const helpers = files.filter((f) => f.endsWith("/utils.ts"))
  expect(helpers.length).toBeGreaterThan(0)
  for (const file of helpers) {
    const suite = file.replace(/\.ts$/, ".test.ts")
    expect(suites.has(suite), file).toBe(true)
    const calls = new Set<string>()
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression))
        calls.add(node.expression.text)
      ts.forEachChild(node, visit)
    }
    visit(parse(suite))
    for (const statement of parse(file).statements) {
      if (
        !ts.canHaveModifiers(statement) ||
        !ts.getModifiers(statement)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)
      )
        continue
      if (ts.isFunctionDeclaration(statement) && statement.name)
        expect(calls, suite).toContain(statement.name.text)
      if (ts.isVariableStatement(statement))
        for (const { name, initializer } of statement.declarationList.declarations) {
          if (
            initializer &&
            (ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer))
          )
            expect(calls, suite).toContain(name.getText())
        }
    }
  }
})

test("テスト専用の補助ファイルは各contextのtestにまとめる", () => {
  const support = files.filter((file) => file.endsWith(".test-support.ts"))
  expect(support.length).toBeGreaterThan(0)
  expect(support.filter((file) => file.split("/")[2] !== "test")).toEqual([])
})

test("Entity は命令や保存用レコードを丸ごと保持しない", () => {
  const entities = files.filter((file) => file.endsWith(".entity.ts"))
  expect(entities.length).toBeGreaterThan(0)
  for (const file of entities) {
    const source = parse(file)
    for (const declaration of source.statements) {
      if (!ts.isClassDeclaration(declaration) || !declaration.name?.text.endsWith("Entity"))
        continue
      const constructor = declaration.members.find(ts.isConstructorDeclaration)
      expect(
        constructor?.parameters.map((parameter) => parameter.getText()),
        file,
      ).toEqual([expect.stringMatching(/^props: Props(?:<[^>]+>)?$/)])
      expect(
        source.statements.some(
          (node) => ts.isTypeAliasDeclaration(node) && node.name.text === "Props",
        ),
        file,
      ).toBe(true)
      for (const member of declaration.members) {
        const fields = ts.isConstructorDeclaration(member)
          ? member.parameters.filter((parameter) =>
              ts.isParameterPropertyDeclaration(parameter, member),
            )
          : ts.isPropertyDeclaration(member) || ts.isGetAccessorDeclaration(member)
            ? [member]
            : []
        for (const field of fields) {
          expect(field.name.getText(), file).not.toMatch(/^#?(snapshot|command|props|data|input)$/)
          expect(field.type?.getText() ?? "", file).not.toMatch(/\b\w*Command\b/)
        }
        if (ts.isConstructorDeclaration(member)) {
          for (const parameter of member.parameters)
            expect(parameter.type?.getText() ?? "", file).not.toMatch(/\b\w*Command\b/)
        }
      }
    }
  }
})

test("値とサービスの実装はファイルごとに一つのクラスを公開し、他のサービスを読み込まない", () => {
  const modules = files.filter(
    (file) => /\/domain\/(?:values|services)\//.test(file) && !file.endsWith(".test.ts"),
  )
  expect(modules.length).toBeGreaterThan(0)
  for (const file of modules) {
    const source = parse(file)
    const implementations = source.statements.filter(
      (statement) =>
        ts.canHaveModifiers(statement) &&
        ts
          .getModifiers(statement)
          ?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword) &&
        !ts.isTypeAliasDeclaration(statement) &&
        !ts.isInterfaceDeclaration(statement),
    )
    const service = file.includes("/domain/services/")
    if (service || file.endsWith("-change.value.ts") || implementations.length) {
      expect(implementations, file).toHaveLength(1)
      const implementation = implementations[0]
      if (!implementation || !ts.isClassDeclaration(implementation))
        throw new Error(file + " ではクラスだけを公開してください")
      if (!service) {
        const ctor = implementation.members.find(ts.isConstructorDeclaration)
        expect(
          ctor?.parameters.map((parameter) => parameter.getText()),
          file,
        ).toEqual(["props: Props"])
        const fields = implementation.members.filter(
          (member) =>
            ts.isPropertyDeclaration(member) &&
            member.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ReadonlyKeyword) &&
            !member.modifiers.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword),
        )
        expect(fields.length, file).toBeGreaterThan(0)
        expect(ctor?.body?.getText(), file).toContain("Object.freeze(this)")
      }
      if (service) {
        const hasInstanceMethod = implementation.members.some(
          (member) =>
            ts.isMethodDeclaration(member) &&
            !member.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.StaticKeyword),
        )
        expect(hasInstanceMethod, file).toBe(true)
      }
    }
    for (const statement of source.statements) {
      if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier))
        expect(statement.moduleSpecifier.text, file).not.toMatch(/\/services\/|\.service$/)
    }
  }
})

test("ユースケースの入力はProps直下で受け取り、そのまま参照する", () => {
  for (const file of files.filter(
    (file) => file.includes("/application/") && !file.endsWith(".test.ts"),
  )) {
    const source = parse(file)
    if (file.endsWith("/errors.ts")) continue
    const classes = source.statements.filter(ts.isClassDeclaration)
    expect(classes, file).toHaveLength(1)
    const execute = classes[0]?.members.find(
      (member) => ts.isMethodDeclaration(member) && member.name.getText() === "execute",
    )
    if (!execute || !ts.isMethodDeclaration(execute))
      throw new Error(file + " に execute がありません")
    expect(
      execute.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword),
      file,
    ).toBe(true)
    expect(
      execute.parameters.map((p) => p.getText()),
      file,
    ).toEqual(["props: Props"])
    expect(
      source.statements.some((n) => ts.isTypeAliasDeclaration(n) && n.name.text === "Props"),
      file,
    ).toBe(true)
    for (const statement of source.statements) {
      if (!ts.isTypeAliasDeclaration(statement) || statement.name.text !== "Props") continue
      expect(statement.type.getText(), file).not.toMatch(/(?:^|[;{,\s])input\??\s*:/)
    }
    expect(source.text, file).not.toMatch(
      /\b\w+Preparation\b|\bthis\.deps\.(?:preparation|prepare)\b/,
    )
    expect(source.text, file).not.toMatch(/\bconst \w+ = props(?:\.input)?\s*$/m)
  }
})

test("全層で実行環境を再定義せず、同じContextを受け取る", () => {
  for (const file of files) {
    const source = parse(file)
    for (const node of source.statements) {
      if (
        ts.isTypeAliasDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isClassDeclaration(node)
      ) {
        expect(node.name?.text, file).not.toBe("Context")
      }
      if (!ts.isClassDeclaration(node)) continue
      const ctor = node.members.find(ts.isConstructorDeclaration)
      const context = ctor?.parameters.find((parameter) => parameter.name.getText() === "c")
      if (!context) continue
      expect(context.type?.getText(), file).toBe("Context")
      const imported = source.statements.some((statement) => {
        if (
          !ts.isImportDeclaration(statement) ||
          !ts.isStringLiteral(statement.moduleSpecifier) ||
          statement.moduleSpecifier.text !== "@open-base/core/lib/database/execution-context"
        )
          return false
        const names = statement.importClause?.namedBindings
        return (
          names &&
          ts.isNamedImports(names) &&
          names.elements.some((binding) => binding.name.text === "Context" && !binding.propertyName)
        )
      })
      expect(imported, file).toBe(true)
    }
  }
})

test("Application は書き込みに限定し、照会と認可判定を置かない", () => {
  const queries = files.filter(
    (file) =>
      file.includes("/application/") &&
      /\/(?:read|list|find|get|search|inspect|authorize|disclose)-[^/]+\.ts$/.test(file),
  )
  expect(queries).toEqual([])
})
