/** 一行の宣言どうし、一行の式どうしは続けて書ける。それ以外の文の間は一行空ける。 */
function canStayTogether(previous, next) {
  const oneLine = (node) => node.loc.start.line === node.loc.end.line

  return (
    previous.type === next.type &&
    (next.type === "VariableDeclaration" || next.type === "ExpressionStatement") &&
    oneLine(previous) &&
    oneLine(next)
  )
}

const blankLineBetweenStatements = {
  meta: {
    type: "layout",
    fixable: "whitespace",
    schema: [],
    messages: { missing: "クラスのメソッドの中では、処理のまとまりの間を一行空けてください。" },
  },
  create(context) {
    const sourceCode = context.sourceCode
    let depth = 0

    const check = (statements) => {
      if (depth === 0) {
        return
      }

      for (let index = 1; index < statements.length; index++) {
        const previous = statements[index - 1]
        const next = statements[index]
        if (canStayTogether(previous, next)) {
          continue
        }

        // 次の文に付くコメントは文と一緒に扱い、前の文と同じ行のコメントは前の文に残す。
        const comments = sourceCode
          .getCommentsBefore(next)
          .filter((comment) => comment.range[0] >= previous.range[1])
        const leading = comments.find((comment) => comment.loc.start.line > previous.loc.end.line)
        const trailing = comments.filter(
          (comment) => comment.loc.start.line === previous.loc.end.line,
        )
        const end = trailing.at(-1) ?? previous
        const start = leading ?? next
        if (start.loc.start.line - end.loc.end.line >= 2) {
          continue
        }

        context.report({
          node: next,
          messageId: "missing",
          fix: (fixer) => fixer.insertTextAfterRange(end.range, "\n"),
        })
      }
    }

    return {
      MethodDefinition() {
        depth++
      },
      "MethodDefinition:exit"() {
        depth--
      },
      BlockStatement(node) {
        check(node.body)
      },
      SwitchCase(node) {
        check(node.consequent)
      },
    }
  },
}

export default {
  meta: { name: "statement-layout" },
  rules: { "blank-line-between-statements": blankLineBetweenStatements },
}
