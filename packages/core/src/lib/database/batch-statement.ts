import type { BatchItem } from "drizzle-orm/batch"

/**
 * Drizzle の組み立てのまま渡す文。Drizzle の `batch` にも、`toD1Statement` で変えて D1 の `batch` にも並べられる。
 * 受け取る側がどちらのバッチで保存しても、ほかの業務の書き込みと一緒に確定するか、一緒に取り消す。
 */
export type BatchStatement = BatchItem<"sqlite"> &
  Readonly<{ toSQL(): { sql: string; params: unknown[] } }>
