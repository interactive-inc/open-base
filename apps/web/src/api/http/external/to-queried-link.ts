import { ExternalLinkValue } from "@open-base/core/lib/validation/external-link.value"

type Query = Readonly<{ link_kind?: string | undefined; link_id?: string | undefined }>

/** 一覧の問い合わせで組にして渡す `link_kind` と `link_id` を、照合する外部リンクにする。渡されなければ undefined。 */
export function toQueriedLink(query: Query) {
  return query.link_kind === undefined || query.link_id === undefined
    ? undefined
    : new ExternalLinkValue({ kind: query.link_kind, id: query.link_id })
}
