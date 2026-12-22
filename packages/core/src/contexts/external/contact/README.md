# 社外の連絡先

社外の人物、所属、組織、部署が持つ連絡の手段を所有する。一つの記録はメールアドレス、電話番号、住所のどれか一つで、用途（`general`、`work`、`billing`、`shipping`）、有効期間、宣伝のメールの同意と拒否を持つ。持ち主のcontextを直接読まず、公開操作の結果を合成側から受け取る。

## 版と記録

- `contact_revisions` に連絡先の版を追記する。持ち主（`owner`）は人物（`person_id`）、所属（`affiliation_id`）、組織（`organization_id`）、部署（`organization_id` と `department_id`）のどれか一つで、手段（`channel`）の種類とともに最初の版から変えない。アドレスや番号の訂正は同じ種類のまま版を足す。
- 最初の版では、持ち主が記録されていることを持ち主の公開操作で読み、同じ条件の文を保存と同じバッチに並べる。
- 有効期間（`valid_from`、`valid_until`）は半開区間で、どちらも省ける。
- 名前やメールアドレスの一致で記録をまとめない。同じアドレスでも持ち主ごとに別の記録にする。
- 取り消した（`voided`）連絡先には版を足さない。

## 宣伝のメールの同意と拒否

メールアドレスの連絡先だけが、宣伝のメールの同意（`consent`）と拒否（`refusal`）を、日付と根拠（申込みの画面、書面、メール、口頭、名刺、その他と、任意の参照）とともに持つ。法令の記録の置き場なので、一度記録した同意と拒否は消さず、日を前に戻さない。`domain/services/may-send-marketing-email.service` は、ある日に送ってよい記録があるかを返し、同意の後や同じ日の拒否を優先する。送るかどうかの判断と、送信する側の表示の義務はこのcontextの外にある。

## 他のcontextへの公開

`interface/queries/read-person-contact` は、連絡先がある人物の連絡先であるかを読む `IsPersonContact` と、同じ条件を保存と同じバッチで確かめる文を返す `RequirePersonContact` を持つ。持ち主は最初の版から変えないので、最初の版の持ち主で判断する。問い合わせの相手に人物の連絡先を添えるときに合成側が使う。

`interface/queries/read-subject-contact` は、連絡先が社外の人物か組織の使える連絡先かを読む `IsSubjectContact` と、同じ条件を保存と同じバッチで確かめる文を返す `RequireSubjectContact` を持つ。人物は人物の連絡先、組織は組織とその部署の連絡先に限り、所属の連絡先は含めない。指す版が最新で、取り消されておらず、指定の日に有効期間に入ることも確かめる。請求書が送る相手の連絡先を指すときに合成側が使う。

## 閲覧と監査

連絡先は個人情報として扱う。一覧は返す前に閲覧した識別子と版を監査に残し、アドレス、番号、住所、検索語は残さない。保存の監査も識別子と版だけを持つ。連絡先を読むには、連絡先の参照の権限に加えて人物、組織、所属の参照の権限が要る。

## 旧い社外担当者

旧い社外担当者の表（`contact_catalog_revisions`）は `0046_external_affiliations_contacts.sql` が人物、所属、連絡先へ写したうえで、新しい版を足せないようにした。読む処理はもう無く、写す前の記録を確かめるために表だけを残す。

## データベースの保護

版の連番、更新の拒否、持ち主と手段の種類の固定、取り消した連絡先への版、宣伝のメールの同意と拒否の削除と日の後退、旧い表への追記は、`0046_external_affiliations_contacts.sql` のtriggerとCHECKでも確かめる。

## 削除

連絡先の中身は、理由を省いて直せ、全ての版ごと消せる（`application/delete-contact`）。宣伝のメールの同意か拒否をどれかの版に持つ連絡先は、同意を証する記録として消さず（`contact_consent_retained`）、`0069_loosen_commerce_external_records.sql`のtriggerも削除を拒否する。同意と拒否は後の版でも外せないので、そうした連絡先は取消で残す。請求書と問い合わせからの参照は、合成側（`apps/web/src/api/http/contact-references.ts`）が `accounting/invoice` と `support/inquiry` の `interface/queries` の文を削除と同じバッチに並べて確かめる（`contact_referenced`）。旧い社外担当者の表と、承認の申請の本文に写した連絡先は参照として数えない。人物、所属、組織、部署を消すときは、`interface/queries/require-owner-unreferenced-by-contacts` が、連絡先のどの版もそれを持ち主にしていないことを確かめる文を返す。

## 検証

命令の形、版の遷移、宣伝のメールを送ってよいかは `domain` の隣の単体試験、確かめる順序は `application` の型付きの偽物で、権限、記録の無い持ち主、持ち主の固定、冪等な再送、宣伝のメールの記録の保持、監査は `apps/web/src/routes/external.contacts.d1.test.ts`、旧い社外担当者の写しは `apps/web/src/api/http/external-affiliations-contacts-migration.d1.test.ts` でローカルD1に対して確かめる。
