import { sourceFiles, sourceText } from "@tests/sources"
import ts from "typescript"
import { describe, expect, test } from "vitest"

const root = "packages/core/src/contexts/accounting/journal/interface/"
const files = sourceFiles(root + "**/*.ts")
const parse = (file: string) =>
  ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest, true)

describe("仕訳の公開操作", () => {
  test("照会と下書きの操作はファイルごとに一つのクラスで公開する", () => {
    const entries = files.filter(
      (file) => !file.endsWith(".test.ts") && !file.endsWith("/utils.ts"),
    )
    expect(entries).toContain(root + "operations/journal-drafts.ts")
    expect(entries).toContain(root + "queries/read-posted-account-totals.ts")
    for (const file of entries) {
      const { statements } = parse(file)
      const classes = statements.filter(ts.isClassDeclaration)
      expect(classes, file).toHaveLength(1)
      const target = classes[0]!
      expect(
        target.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword),
        file,
      ).toBe(true)
      const operations = target.members
        .filter(ts.isMethodDeclaration)
        .filter(
          (m) =>
            !(
              ts.getCombinedModifierFlags(m) &
              (ts.ModifierFlags.Private | ts.ModifierFlags.Protected | ts.ModifierFlags.Static)
            ),
        )
        .map((m) => m.name.getText())
      const required = file.endsWith("/journal-drafts.ts") ? ["prepare", "save"] : ["execute"]
      expect(operations, file).toEqual(expect.arrayContaining(required))
      for (const statement of statements) {
        expect(ts.isFunctionDeclaration(statement), file).toBe(false)
        if (!ts.isVariableStatement(statement)) {
          continue
        }
        for (const { initializer } of statement.declarationList.declarations) {
          if (initializer) {
            expect(
              ts.isArrowFunction(initializer) || ts.isFunctionExpression(initializer),
              file,
            ).toBe(false)
          }
        }
      }
    }
  })

  test("変換関数は同じディレクトリの単体テストから直接呼ぶ", () => {
    const utilities = files.filter((file) => file.endsWith("/utils.ts"))
    expect(utilities).toContain(root + "queries/utils.ts")
    for (const file of utilities) {
      const suite = file.replace(/\.ts$/, ".test.ts")
      expect(files).toContain(suite)
      const calls = new Set<string>()
      function collect(node: ts.Node) {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
          calls.add(node.expression.text)
        }
        ts.forEachChild(node, collect)
      }
      collect(parse(suite))
      const names = parse(file)
        .statements.filter(ts.isFunctionDeclaration)
        .filter((fn) => fn.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword))
        .map((fn) => fn.name?.text)
      if (file.endsWith("/queries/utils.ts")) {
        expect(names).toEqual(expect.arrayContaining(["toYen", "toJournalAccountHead"]))
      }
      for (const name of names) {
        expect(calls, suite).toContain(name)
      }
    }
  })
})
