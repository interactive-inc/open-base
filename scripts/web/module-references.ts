import ts from "typescript"

type ModuleReference = Readonly<{ specifier: string; typeOnly: boolean }>
type ModuleReferences = Readonly<{
  references: ReadonlyArray<ModuleReference>
  /** 参照先が文字列で書かれておらず、静的に確かめられない箇所の理由。 */
  unresolved: ReadonlyArray<string>
}>

/** ソースが参照するmoduleを、import、export、型import、動的import、requireから集める。 */
export function readModuleReferences(file: string, text: string): ModuleReferences {
  const references: ModuleReference[] = []
  const unresolved: string[] = []

  function add(node: ts.Node | undefined, reason: string, typeOnly = false) {
    if (node !== undefined && ts.isStringLiteralLike(node)) {
      references.push({ specifier: node.text, typeOnly })
    } else {
      unresolved.push(reason)
    }
  }

  function visit(node: ts.Node): void {
    if (ts.isImportDeclaration(node)) {
      add(
        node.moduleSpecifier,
        "import 先を静的に確認できません",
        node.importClause?.isTypeOnly === true,
      )
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier !== undefined) {
      add(node.moduleSpecifier, "export 元を静的に確認できません", node.isTypeOnly)
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      add(node.moduleReference.expression, "import 先を静的に確認できません", node.isTypeOnly)
    } else if (ts.isImportTypeNode(node)) {
      add(
        ts.isLiteralTypeNode(node.argument) ? node.argument.literal : undefined,
        "型 import 先を静的に確認できません",
        true,
      )
    } else if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) && node.expression.text === "require"))
    ) {
      add(node.arguments[0], "動的依存先を静的に確認できません")
    }

    ts.forEachChild(node, visit)
  }

  visit(
    ts.createSourceFile(
      file,
      text,
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    ),
  )
  return { references, unresolved }
}
