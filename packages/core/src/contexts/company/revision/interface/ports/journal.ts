export type PreparedCompanyResourceJournal = Readonly<{
  fingerprint: string
  statements: ReadonlyArray<D1PreparedStatement>
  commit: D1PreparedStatement
}>
