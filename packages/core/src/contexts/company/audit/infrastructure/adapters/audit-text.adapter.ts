import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { AuditTextLayoutValue } from "@open-base/core/company/audit/domain/values/audit-text-layout.value"
import { AuditEventSourceAdapter } from "@open-base/core/company/audit/infrastructure/adapters/audit-event-source.adapter"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { type SQL, sql } from "drizzle-orm"
import { z } from "zod"

const UPPER_HEX = /^(?:[0-9A-F]{2})*$/u

const byteCountSchema = z.number().int().safe().nonnegative()

const layoutRowSchema = z.looseObject({
  id: z.number().int().safe(),
  created_at: z
    .number()
    .int()
    .safe()
    .refine((value) => Number.isFinite(new Date(value * 1_000).getTime())),
  actor_account_id: z
    .custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value))
    .nullable(),
  actor_employee_id: z
    .string()
    .regex(/^\S{1,128}$/)
    .transform((value) => WorkforceIdValue.restore("employee", value))
    .nullable(),
  raw_bytes: byteCountSchema,
  wire_bytes: byteCountSchema,
  max_text_bytes: byteCountSchema,
  storage_ok: z.literal(1),
})

const rowSchema = z.record(z.string(), z.unknown())

type LoadProps = Readonly<{
  layouts: ReadonlyArray<AuditTextLayoutValue>
  columns: ReadonlyArray<string>
  ascending: boolean
}>

/** 本文を戻した一件。列名と値の検査は、読む側が自分の行の形で行う。 */
type TextRow = Readonly<Record<string, unknown>>

/**
 * 監査の文字列を、D1の一行の上限を超えないように読む。先に大きさだけを調べ、
 * 収まるものは一度に、収まらないものは断片に分けて16進で読み、元の文字列へ戻す。
 * 列名は呼び出す側の固定の一覧だけを受け取る。
 */
export class AuditTextAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  /** 本文の代わりに、列ごとの型と大きさを選ぶ。 */
  layoutColumns(columns: ReadonlyArray<string>): SQL {
    const byteLengths = columns.map(
      (column) => `CASE WHEN ${column} IS NULL THEN 0 ELSE length(CAST(${column} AS BLOB)) END`,
    )

    const textBytes = byteLengths.join(" +\n  ")

    const storageTypes = [...columns, "actor_account_id", "actor_employee_id"].map(
      (column) => `(typeof(${column}) = 'text' OR typeof(${column}) = 'null')`,
    )

    return sql.raw(
      [
        "id",
        "created_at",
        "actor_account_id",
        "actor_employee_id",
        ...columns.map(
          (column) =>
            `CASE WHEN ${column} IS NULL THEN NULL ` +
            `ELSE length(CAST(${column} AS BLOB)) END AS ${column}_bytes`,
        ),
        ...columns.map((column) => `typeof(${column}) AS ${column}_type`),
        `(${textBytes}) AS raw_bytes`,
        // 16進は元の一バイトが二文字になる。
        `(${this.fixedWireBytes(columns)} + 2 * (${textBytes}) +
          length(CAST(id AS BLOB)) +
          CASE WHEN actor_account_id IS NULL THEN 4
               ELSE length(CAST(actor_account_id AS BLOB)) END +
          CASE WHEN actor_employee_id IS NULL THEN 4
               ELSE length(CAST(actor_employee_id AS BLOB)) END +
          length(CAST(created_at AS BLOB))) AS wire_bytes`,
        `max(${byteLengths.join(", ")}) AS max_text_bytes`,
        `(typeof(id) = 'integer' AND typeof(created_at) = 'integer' AND
          ${storageTypes.join(" AND\n  ")}) AS storage_ok`,
      ].join(", "),
    )
  }

  /** 調べた大きさが互いに矛盾しないことを確かめ、読み方を決める値にする。 */
  toLayout(row: unknown, columns: ReadonlyArray<string>): AuditTextLayoutValue {
    const parsed = layoutRowSchema.parse(row)

    const layout = new AuditTextLayoutValue({
      id: parsed.id,
      createdAt: parsed.created_at,
      actorAccountId: parsed.actor_account_id,
      actorEmployeeId: parsed.actor_employee_id,
      byteLengths: columns.map((column) => {
        const storageType = z.enum(["text", "null"]).parse(parsed[`${column}_type`])

        return storageType === "null"
          ? z.null().parse(parsed[`${column}_bytes`])
          : byteCountSchema.parse(parsed[`${column}_bytes`])
      }),
      wireBytes: parsed.wire_bytes,
    })

    if (layout.textBytes !== parsed.raw_bytes || layout.maxTextBytes !== parsed.max_text_bytes) {
      throw new Error("audit text sizes are inconsistent")
    }

    return layout
  }

  /** 渡した並びのまま本文を返す。大きさを調べた後に行が変わっていれば失敗にする。 */
  async load(props: LoadProps): Promise<ReadonlyArray<TextRow>> {
    const rowsById = new Map<number, TextRow>()

    const layoutsAtOnce = props.layouts.filter((layout) => layout.isReadableAtOnce)

    if (layoutsAtOnce.length > 0) {
      const rows = await this.loadAtOnce({ ...props, layouts: layoutsAtOnce })

      for (const entry of rows.entries()) {
        rowsById.set(layoutsAtOnce[entry[0]]!.id, entry[1])
      }
    }

    for (const layout of props.layouts) {
      if (!layout.isReadableAtOnce) {
        rowsById.set(layout.id, await this.loadInChunks(layout, props.columns))
      }
    }

    return props.layouts.map((layout) => {
      const row = rowsById.get(layout.id)

      if (row === undefined || rowsById.size !== props.layouts.length) {
        throw new Error("audit rows changed during read")
      }

      return row
    })
  }

  /** 16進の断片を、書き込む先の決まった位置へ戻す。 */
  copyHex(hex: unknown, expectedBytes: number, destination: Uint8Array, offset: number): void {
    if (typeof hex !== "string" || hex.length !== expectedBytes * 2 || !UPPER_HEX.test(hex)) {
      throw new Error("audit text hex is invalid")
    }

    for (let index = 0; index < expectedBytes; index += 1) {
      destination[offset + index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16)
    }
  }

  decode(bytes: Uint8Array): string {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes)
  }

  private fixedWireBytes(columns: ReadonlyArray<string>): number {
    const properties = [
      "id",
      "actor_account_id",
      "actor_employee_id",
      "created_at",
      ...columns.flatMap((column) => [`${column}_type`, `${column}_value`]),
    ]

    const objectBytes =
      2 +
      Math.max(0, properties.length - 1) +
      properties.reduce((total, property) => total + property.length + 3, 0)

    // typeofの値は引用符を含めて六バイト、値の無い列は四バイト。64は通信の余裕。
    return objectBytes + columns.length * (6 + 4) + 64
  }

  private async loadAtOnce(props: LoadProps): Promise<ReadonlyArray<TextRow>> {
    const order = props.ascending ? sql`ASC` : sql`DESC`

    const projection = props.columns
      .flatMap((column) => [
        `typeof(${column}) AS ${column}_type`,
        `CASE WHEN ${column} IS NULL THEN NULL ` +
          `ELSE hex(CAST(${column} AS BLOB)) END AS ${column}_value`,
      ])
      .join(", ")

    const loaded = await toD1Statement(
      this.c.env.DB,
      sql`SELECT id, actor_account_id, actor_employee_id, created_at, ${sql.raw(projection)}
       FROM ${new AuditEventSourceAdapter(this.c).table}
       WHERE id IN (SELECT value FROM json_each(${JSON.stringify(props.layouts.map((layout) => layout.id))}))
       ORDER BY created_at ${order}, id ${order}`,
    ).all()

    if (!loaded.success || loaded.results.length !== props.layouts.length) {
      throw new Error("audit text query did not return every row")
    }

    return props.layouts.map((layout, index) => {
      const row = rowSchema.parse(loaded.results[index])

      if (!layout.isSameEvent(row)) {
        throw new Error("audit row changed during read")
      }

      const text: Record<string, string | null> = {}

      for (const entry of props.columns.entries()) {
        const byteLength = layout.byteLengths[entry[0]]
        const value = row[`${entry[1]}_value`]

        if (row[`${entry[1]}_type`] !== (byteLength === null ? "null" : "text")) {
          throw new Error("audit text storage changed during read")
        }

        text[entry[1]] = this.toText(value, byteLength)
      }

      return this.toRow(layout, text)
    })
  }

  /** 一件を断片に分けて読む。監査は更新も削除もできないため、読む間の同じ長さの書き換えは起きない。 */
  private async loadInChunks(
    layout: AuditTextLayoutValue,
    columns: ReadonlyArray<string>,
  ): Promise<TextRow> {
    const buffers = layout.byteLengths.map((byteLength) =>
      byteLength === null ? null : new Uint8Array(byteLength),
    )

    const offsets = layout.byteLengths.map(() => 0)

    while (buffers.some((buffer, index) => buffer !== null && offsets[index]! < buffer.length)) {
      let remainingBytes: number = AuditTextLayoutValue.maxChunkBytes
      const chunks: Array<Readonly<{ index: number; expectedBytes: number }>> = []
      const projections: SQL[] = []

      for (const entry of columns.entries()) {
        const buffer = buffers[entry[0]]
        const offset = offsets[entry[0]]!

        const expectedBytes = Math.min((buffer?.length ?? 0) - offset, remainingBytes)

        if (expectedBytes <= 0) {
          continue
        }

        const name = sql.raw(entry[1])

        projections.push(
          sql`typeof(${name}) AS ${sql.raw(`${entry[1]}_type`)}`,
          sql`CASE WHEN ${name} IS NULL THEN NULL ELSE length(CAST(${name} AS BLOB)) END AS ${sql.raw(`${entry[1]}_bytes`)}`,
          sql`hex(substr(CAST(${name} AS BLOB), ${offset + 1}, ${expectedBytes})) AS ${sql.raw(`${entry[1]}_chunk_hex`)}`,
        )

        chunks.push({ index: entry[0], expectedBytes })
        remainingBytes -= expectedBytes
      }

      const loaded = await toD1Statement(
        this.c.env.DB,
        sql`SELECT id, created_at, actor_account_id, actor_employee_id, ${sql.join(projections, sql`, `)}
         FROM ${new AuditEventSourceAdapter(this.c).table} WHERE id = ${layout.id} LIMIT 1`,
      ).all()

      if (!loaded.success || loaded.results.length !== 1) {
        throw new Error("audit text chunk query did not succeed")
      }

      const row = rowSchema.parse(loaded.results[0])

      if (!layout.isSameEvent(row)) {
        throw new Error("audit row changed during read")
      }

      for (const chunk of chunks) {
        const column = columns[chunk.index]
        const buffer = buffers[chunk.index]

        if (
          buffer === undefined ||
          buffer === null ||
          row[`${column}_type`] !== "text" ||
          row[`${column}_bytes`] !== buffer.length
        ) {
          throw new Error("audit text storage changed during read")
        }

        this.copyHex(row[`${column}_chunk_hex`], chunk.expectedBytes, buffer, offsets[chunk.index]!)

        offsets[chunk.index] = offsets[chunk.index]! + chunk.expectedBytes
      }
    }

    const text: Record<string, string | null> = {}

    for (const entry of columns.entries()) {
      const buffer = buffers[entry[0]]

      text[entry[1]] = buffer === undefined || buffer === null ? null : this.decode(buffer)
    }

    return this.toRow(layout, text)
  }

  /** 一つの列の全体を表す16進を文字列へ戻す。 */
  toText(hex: unknown, byteLength: number | null | undefined): string | null {
    if (byteLength === null || byteLength === undefined) {
      if (hex !== null) {
        throw new Error("audit null text changed during read")
      }

      return null
    }

    const bytes = new Uint8Array(byteLength)

    this.copyHex(hex, byteLength, bytes, 0)

    return this.decode(bytes)
  }

  private toRow(
    layout: AuditTextLayoutValue,
    text: Readonly<Record<string, string | null>>,
  ): TextRow {
    return {
      id: layout.id,
      actor_account_id: layout.actorAccountId,
      actor_employee_id: layout.actorEmployeeId,
      created_at: layout.createdAt,
      ...text,
    }
  }
}
