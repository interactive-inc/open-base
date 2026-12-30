# 社外の連絡先

社外の人物、所属、組織、部署が持つ連絡の手段を所有する。一つの記録はメールアドレス、電話番号、FAXの番号、住所のどれか一つで、用途（`general`、`work`、`billing`、`shipping`）、有効期間、宣伝のメールの同意と拒否、電話とFAXを断られた記録、メールが届かなかった日を持つ。持ち主の表は直接読まず、入口が公開の照会（`external/person`、`external/organization`、`external/affiliation` の `interface/queries`）で読んで渡す。

## 版と記録

- `contact_revisions` に連絡先の版を追記する。持ち主（`owner`）は人物（`person_id`）、所属（`affiliation_id`）、組織（`organization_id`）、部署（`organization_id` と `department_id`）のどれか一つで、手段（`channel`）の種類とともに最初の版から変えない。アドレスや番号の訂正は同じ種類のまま版を足す。
- 最初の版では、持ち主が記録されていることを入口が持ち主の公開の照会で読み、無ければ `contact_owner_not_found` で断る。
- 有効期間（`valid_from`、`valid_until`）は半開区間で、どちらも省ける。
- 電話とFAXの番号は、`ContactChangeValue.plainNumber` で書き方をそろえて保存する。全角の数字と記号を半角に、ダッシュや罫線をハイフンにし、見えない文字を除く。完全一致で探す値にも同じものを使う。
- 住所は `region`（都道府県か州）、`city`（市区町村）、`lines`（その先）に分ける。どれかを必ず持ち、分けていない住所は全体を `lines` に入れる。`region` と `city` を持たない前の版は、どちらも `null` として読む。
- 名前やメールアドレスの一致で記録をまとめない。同じアドレスでも持ち主ごとに別の記録にする。
- 取り消した（`voided`）連絡先には版を足さない。

## 宣伝のメールの同意と拒否

メールアドレスの連絡先だけが、宣伝のメールの同意（`consent`）と拒否（`refusal`）を、日付と根拠（申込みの画面、書面、メール、口頭、名刺、その他と、任意の参照）とともに持つ。法令の記録の置き場なので、一度記録した同意と拒否は消さず、日を前に戻さない。ある日に送ってよいかを答える操作は持たない。記録から送るかどうかを決めることと、送信する側の表示の義務はこのcontextの外にある。

## 電話とFAXを断られた記録

電話番号の連絡先だけが、電話を断られた日（`on`）と理由（`note`）を `call_refusal` に持つ。断った人にまた掛けないための記録なので、宣伝のメールの同意と拒否と同じく、消さず、日を前に戻さない。省いた版は `null` として扱い、前の版に記録があれば断る。この番号に掛けてよいかを答える操作は持たない。FAXの番号の連絡先は、同じ形と決まりの記録を `fax_refusal` に持つ。前の版に項目が無ければ `null` として読む。

## メールが届かなかった日

メールアドレスの連絡先だけが、送ったメールが届かなかった日（`undeliverable_on`）を持つ。相手の意思ではなく、直せば済む事実なので、`null` で外せ、triggerでも守らない。省いた版は `ContactChangeValue.carriedFrom` が前の版の日を引き継ぎ、宛先が変わった版には引き継がない。今日より後の日は、入口が渡す会社の暦の今日と比べてEntityが断る。

## 宛先での登録

`application/register-contact` は、持ち主の連絡先を手段と宛先で探し、無ければ作る。リードの取引開始が使い、HTTPとMCPの入口には出さない。

- 宛先が同じかは `ContactChangeValue.destinationOf` が決める。アドレスの大文字と小文字、番号の区切りの記号は無視し、住所は全ての項目が同じものだけを同じとみなす。番号から除く記号は、完全一致で探す `value` と同じにする。
- 見つけた連絡先には、`ContactEntity.absorb` が、持っているものより日の新しい同意と拒否と、電話とFAXを断られた記録と、メールが届かなかった日だけを足した次の版を作る。用途と有効期間は変えず、足すものが無ければ版を足さない。
- 取り消した連絡先は使わず、同じ宛先でも新しく作る。
- 新しい連絡先の識別子は、持ち主と宛先から計算する（`lib/crypto/to-derived-uuid`）。同じ登録が同時に二つ届いても、連絡先は一つになる。読んでから書くまでに別の要求が書けば、3回まで読み直す。

## 一覧の索引

- 持ち主は `contact_owner_person`、`contact_owner_affiliation`、`contact_owner_organization`、`contact_owner_department` で引く。一つの持ち主の全ての連絡先を読む `readOfOwner` も同じ。
- 値の完全一致（`value`）は `contact_value` で引く。索引の式は、小文字にしたアドレスか、記号を除いた番号。`ContactRepository` の条件と一字でも違うと使われないので、除く記号を変えるときは索引も作り直す。
- `ContactRepository.usableOn` は版の本文の列と日を受け、取消と有効期間を確認する SQL の条件を返す。所属、連絡の拒否、届かなかった記録は別に確かめる。
- JSON の項目の場所は文に直に書く。束縛した値で渡すと索引が使われない。`infrastructure/repositories/contact.repository.d1.test.ts` が、どの絞り方も索引を使うことを確かめる。

## 他のcontextへの公開

`interface/queries/are-known-contacts` は、連絡先と版の組が全て記録されているかを読む。取り消しと有効期間は見ない。署名の宛先が連絡先の版を指すときに `commerce/signature` の入口が使う。

`interface/queries/is-person-contact` は連絡先がある人物の連絡先であるかを読む。持ち主は最初の版から変えないので、最初の版の持ち主で判断する。問い合わせの相手に人物の連絡先を添えるときに `support/inquiry` が使う。

`interface/queries/is-subject-contact` は連絡先が社外の人物か組織の使える連絡先かを読む。人物は人物の連絡先、組織は組織とその部署の連絡先に限り、所属の連絡先は含めない。指す版が最新で、取り消されておらず、指定の日に有効期間に入ることも確かめる。請求書が送る相手の連絡先を指すときに `accounting/invoice` が使う。

`interface/queries/read-person-refusals` は、渡した人物のうち、電話かFAXを断ったか、宣伝のメールを受け取れない人物だけを返す。人物とその所属が持つ番号とアドレスを見て、断られたものがあり、断られていない使えるものが残っていなければ、断ったとみなす。断られたかは番号とアドレスごとに決める。同じ番号かアドレスを `contact_value` で引き、持ち主が違う連絡先と取り消した連絡先が持つ断られた記録も数える。電話とFAXは、同じ番号でも手段の種類ごとに見る。メールが届かなかったアドレスは断られたアドレスと同じに数え、断られた記録と違い、取り消した連絡先が持つ日は数えない。使えるのは、取り消しておらず、その日に有効で、所属のものなら所属が続いている連絡先に限る。終わったことだけが分かる所属は、続いていないとみなす。所属は `external/affiliation` の公開の照会で読む。多くの相手をまとめて選ぶときに使い、番号とアドレスは返さない。断った人物をどう扱うかは使う側が決める。`marketing/campaign` の名簿の入口が使う。

## 閲覧と監査

連絡先は個人情報として扱う。一覧は返す前に閲覧した識別子と版を監査に残し、アドレス、番号、住所、検索語、完全一致で探した値は残さない。保存の監査も識別子と版だけを持つ。連絡先を読むには、連絡先の参照の権限に加えて人物、組織、所属の参照の権限が要る。

## 旧い社外担当者

旧い社外担当者の表（`contact_catalog_revisions`）は `0046_external_affiliations_contacts.sql` が人物、所属、連絡先へ写したうえで、新しい版を足せないようにした。読む処理はもう無く、写す前の記録を確かめるために表だけを残す。

## データベースの保護

版の連番、更新の拒否、持ち主と手段の種類の固定、取り消した連絡先への版、宣伝のメールの同意と拒否の削除と日の後退、旧い表への追記は、`0046_external_affiliations_contacts.sql` のtriggerとCHECKでも確かめる。手段の種類と、電話を断られた記録の形も表のCHECKが、その記録の削除と日の後退は `contact_call_refusal_retained` のtriggerが確かめる。FAXを断られた記録は、`contact_fax_refusal_retained` のtriggerが同じように守る。

## 削除

連絡先の中身は、理由を省いて直せ、全ての版ごと消せる（`application/delete-contact`）。宣伝のメールの同意か拒否、電話かFAXを断られた記録をどれかの版に持つ連絡先は、同意を証し、断った人にまた声を掛けないための記録として消さず（`contact_consent_retained`）、`contact_revision_no_delete` のtriggerも削除を拒否する。どれも後の版でも外せないので、そうした連絡先は取消で残す。請求書、問い合わせ、署名の記録からの参照は、入口のroute（`apps/web/src/routes/external.contacts.$contact.ts`）が `accounting/invoice`、`support/inquiry`、`commerce/signature` の `interface/queries` で読み、真偽をユースケースに渡す（`contact_referenced`）。旧い社外担当者の表と、承認の申請の本文に写した連絡先は参照として数えない。人物、所属、組織、部署を消すときは、`interface/queries/is-owner-referenced-by-contacts` が、連絡先のどれかの版がそれを持ち主にしているかを答える。

## 検証

命令の形と版の遷移は `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、権限、記録の無い持ち主、持ち主の固定、冪等な再送、宣伝のメールの記録と電話とFAXを断られた記録の保持、メールが届かなかった日、値の完全一致、監査は `apps/web/src/routes/external.contacts.d1.test.ts`、索引を使うことは `infrastructure/repositories/contact.repository.d1.test.ts`、断った人物の選び方は `interface/queries/read-person-refusals.d1.test.ts`、版の表の作り直しで行とtriggerが残ることは `apps/web/src/api/http/external/contact-channels-migration.d1.test.ts`、FAXを断られた記録を守るtriggerを足しても前の版が残ることは `contact-fax-refusal-migration.d1.test.ts`、旧い社外担当者の写しは `apps/web/src/api/http/external/external-affiliations-contacts-migration.d1.test.ts` でローカルD1に対して確かめる。
