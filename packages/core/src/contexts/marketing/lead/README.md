# リード

まだ取引の話になっていない相手を所有する。会社名か氏名しか分からないことがあり、確かめた相手は社外の組織と人物に入る。商談は最初の段階でも一件の売り込みで、相手を表すリードとは別に持つ。分類 `marketing` は相手を見つけて声を掛ける仕事を置く所で、売る仕事の `commerce` の前に並ぶ（`.docs/decisions/031-leads-before-opportunities.md`）。

## 版と記録

- `lead_revisions` にリードの版を追記し、`lead_heads` に記録ごとの最新の版を一行で持つ（`.docs/decisions/014-catalog-heads.md`）。登録、訂正、状態の変更、重複の印を、どれも次の版で表す。
- 状態は `new`、`working`、`nurturing`、`excluded`、`converted` で、どの向きにも直せる。ただし、取引を始めた状態（`converted`）にするのは `application/convert-lead` だけで、`application/record-lead` は `lead_conversion_required` で断る。もう始めたリードは、この状態のまま訂正できる。取引を始めた日（`converted_on`）は利用者が送らず、後の版が引き継ぎ、状態を戻すと消える。対象外の理由は `excluded` のときだけ、残した方（`duplicate_of_id`）は理由が `duplicate` のときだけ持つ。理由が `refused` なら、電話かFAXか宣伝のメールを断られた記録を必ず持つ。
- 重複の印の付いた版は、残した方の最新の版が重複でないこと、このリードの断られた記録を残した方も持つこと、このリードを残した方として指すリードの最新の版が無いことを、保存の前に確かめる。同時の二つの印が互いを指すことまでは防がない。一覧で見つけて直せば済む（`.docs/decisions/016-check-with-if-before-save.md`）。
- 電話とFAXを断られた記録と、宣伝のメールの同意と拒否は、社外の連絡先と同じ形で持ち、消さず、日を前に戻さない。
- 会社名の読みとメールが届かなかった日は、省いた版に `LeadChangeValue.carriedFrom` が前の版から引き継ぐ。会社名かアドレスを変えた版には引き継がない。引き継いだ値で上限を超えないように、一件の長さには数えない。この二つとFAXを断られた記録を持たない前の版は、`null` として読む。
- 担当者、組織、人物は、前の版と違う相手を指すときだけ確かめる。入口が、Companyの名簿と `external/organization`、`external/person` の公開の照会で読み、真偽を渡す。人物（`person_id`）を持たない前からある版は、`null` として読む。
- 状態の値と項目どうしの決まりは `domain/values/lead-change.value` だけが持つ。表のCHECKとtriggerは、版の形、連番、更新の拒否だけを守る。

## 一覧と索引

一覧は記録の識別子の順に返し、続きは最後の識別子（`after`）から読む。`RevisionStore.read` の検索語は台帳の名前（`$.name`）を全件読むので渡さず、Repositoryが条件を組む。

- 担当者、組織、人物、残した方、メールアドレス、電話番号、携帯電話の番号、FAXの番号は、完全一致の索引で引く。担当者の索引は最後に記録の識別子を持ち、並べ直さずに続きを読む。残した方の索引は、重複の印を付けるときと消すときの確かめにも使う。
- 担当の無いこと、状態、経路、都道府県、業種、会社名とその読みと氏名の一部、従業員数と得た日の幅は、識別子の順に読みながら、版の本文を読まない索引 `lead_search` だけで確かめる。当たりが多ければ頁の大きさで止まり、少なければこの索引を最後まで読む。
- `lead_search` で確かめる項目に専用の索引を足さない。条件を重ねたときに、完全一致の索引でなく当たりの多い方の索引が選ばれ、ほとんどの版の本文を読む。
- 索引の式と条件の式は同じ形で書く。項目の場所を束縛した値で渡すと、索引が使われない。

## 取引開始

`application/convert-lead` は、リードを取引を始めた状態にする。相手の組織、人物、所属、連絡先、取引先、商談は、ほかの業務の記録なので、入口の合成（`apps/web/src/api/http/marketing/convert-lead-to-customer.ts` と `lead-conversion-plan.ts`）がそれぞれのユースケースで順に作り、最後にこれを呼ぶ（`.docs/decisions/041-convert-a-lead-in-resumable-steps.md`）。リードの側は次の五つだけを持つ。

- 始めてよいか。`LeadEntity.refuseConversion` が、もう始めたリードを `lead_converted`、古い版を `lead_revision_conflict`、対象外のリードを `lead_excluded` で断る。入口は、ほかの記録を作る前にも同じものを呼ぶ。
- 連絡の手段の並べ方。`LeadChangeValue.contacts` が、電話を断られた記録を電話番号の全てに、FAXを断られた記録をFAXの番号に、宣伝のメールの同意と拒否と届かなかった日をメールアドレスに付けて並べる。連絡の手段の項目を足すときは、ここに足す。
- 別のリードの拒否。`LeadRepository.latestCallRefusal`、`latestFaxRefusal`、`latestEmailRefusal` が、同じ番号かアドレスを持つリードのどれかが最後に断った記録を、`latestUndeliverableOn` が、最後にメールが届かなかった日を返す。断られたとみなす決まりは、名簿に足せるかを決める `refusals` と同じにする。違うと、取引を始めたとたんに声を掛けてよい相手になる。
- 再送の見分け。`LeadEntity.isConversionOf` は、日付が変わった後の再送も見分けるために、取引を始めた日を比べない。
- 続きと始め直しの見分け。`interface/queries/read-last-converted-revision` が、前に取引を始めていた最後の版を返す。入口は、商談の識別子の元に入れる。

## 閲覧と監査

リードは個人情報として扱う。一覧は返す前に閲覧した識別子と版を監査に残し、氏名、番号、アドレス、検索語は残さない。保存と削除の監査も識別子と版だけを持つ。

## 削除

誤って入れたリードは、理由を求めずに全ての版ごと消せる（`application/delete-lead`）。断られた記録か宣伝のメールの同意を持つリードは `lead_consent_retained`、ほかのリードの最新の版が残した方として指すリードは `lead_referenced` で断る。ほかの業務の記録が指しているかと、ファイルが付いているかは、入口が公開の照会で読んで真偽を渡し、どちらかなら同じ `lead_referenced` で断る。

## 他のcontextへの公開

`interface/queries/is-party-referenced-by-leads` は、社外の組織か人物を、どれかのリードの最新の版が指しているかを答える。組織と人物を消す入口が使う。断られた記録を持つリードは消せないので、前の版は数えず、指し直すか外せば相手を消せるようにする。

`interface/queries/open-lead-organization-ids-sql` は、最新の版が対象外でも取引を始めたでもないリードが指す組織の識別子を選ぶ副問い合わせを返す。進行中のリードが無い組織に絞るときに、組織の一覧の入口が使う。状態を足すときは、進行中に数えるかをここで決める。

`interface/queries/are-known-leads` は、渡したリードが全て記録されているかを答える。リードを指す活動、問い合わせ、商談の入口が使う。

`interface/queries/read-lead-refusals` は、一覧と同じ条件に当たる全てのリードについて、もう当たらないか（`is_excluded`）、電話を断ったか、FAXを断ったか、宣伝のメールを受け取れないか（断ったか、届かなかったか）だけを返す。取引を始めたリードも、もう当たらないと答える。その後の拒否は社外の連絡先に残り、リードだけを見ると見落とす。名簿を入れ直すと、断った相手が新しいリードとして入るので、同じ番号かアドレスを持つほかのリードの最新の版が断っていても、断られたとみなす。番号とアドレスは `lead_phone`、`lead_mobile_phone`、`lead_fax`、`lead_email` で引く。氏名、連絡先、断られた理由は返さないので、閲覧の監査は残さない。どの印で相手から外すかは、手段を知っている使う側が決める。`marketing/campaign` の名簿の入口が使う。

## 検証

命令の形と版の遷移は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物、絞り込みと索引の使い方は `infrastructure/repositories` の隣のローカルD1の試験で確かめる。権限、監査、再送、同時の訂正、重複、削除は `apps/web/src/routes/marketing.leads.d1.test.ts`、取引開始は、写す項目、途中で止めた後の再送、同時の要求、取り消した後のやり直しを `apps/web/src/routes/marketing.leads.$lead.conversion.d1.test.ts`、行のあるDBへの移行は `apps/web/src/api/http/marketing` の `lead-migration.d1.test.ts`、`lead-person-migration.d1.test.ts`、`lead-kana-migration.d1.test.ts` で確かめる。
