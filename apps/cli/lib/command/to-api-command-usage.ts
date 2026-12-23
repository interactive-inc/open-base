import type { ApiCommand } from "@/lib/command/types"

/** 一つのコマンドの位置引数とフラグを、helpに載せる一行の書式にする。 */
export function toApiCommandUsage(props: { group: string; name: string; command: ApiCommand }) {
  const parts = [`base ${props.group} ${props.name}`]

  for (const match of props.command.path.matchAll(/:([A-Za-z]+)/g)) {
    parts.push(`<${(match[1] ?? "").replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`)}>`)
  }

  if (props.command.organization === "flag") {
    parts.push("--organization-id <id>")
  }

  for (const flag of Object.keys(props.command.query ?? {})) {
    parts.push(`[--${flag} <${flag}>]`)
  }

  if (props.command.data === "required") {
    parts.push("--data <file.json>")
  }
  if (props.command.secret !== undefined) {
    parts.push(
      props.command.secret.required
        ? `--${props.command.secret.flag}`
        : `[--${props.command.secret.flag}]`,
    )
  }
  if (props.command.idempotencyKey) {
    parts.push("--idempotency-key <key>")
  }
  if (props.command.stepUp) {
    parts.push("--step-up <token>")
  }

  return parts.join(" ")
}
