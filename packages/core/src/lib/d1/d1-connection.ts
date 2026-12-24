/** Coreが使うD1の操作。Workerの束縛（`env.DB`）も、`withSession` が返すsessionも渡せる。 */
export type D1Connection = Pick<D1Database, "prepare" | "batch">
