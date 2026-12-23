import { sourceFiles, sourceText } from "@tests/sources"
import ts from "typescript"
import { describe, expect, test } from "vitest"

const root = "packages/core/src/contexts/accounting/journal/interface/"
const files = sourceFiles(root + "**/*.ts")
const parse = (file: string) =>
  ts.createSourceFile(file, sourceText(file), ts.ScriptTarget.Latest, true)

describe("仕訳の公開操作", () => {
  test("照会と下書きの操作はファイルごとに一つのクラスで公開する", () => {
    const entries = files.filter((file) => !file.endsWith(".test.ts"))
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
      const required = file.endsWith("/journal-drafts.ts") ? ["prepare"] : ["execute"]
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

  test("照会の間で借りる変換関数を置かず、変換は照会のクラスが持つ", () => {
    expect(files.filter((file) => file.endsWith("/utils.ts"))).toEqual([])
  })
})
