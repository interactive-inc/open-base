# 社外の所属

社外の人物（`external/person`）が社外の組織（`external/organization`）に、任意で部署を添えて属することと、所属に付けた相手側の決裁の流れでの役割、所属へのメモを所有する。人物と組織の表は直接読まず、入口が公開の照会（`external/person` と `external/organization` の `interface/queries`）で読んで渡す。期間の検査は `lib/half-open-period` の技術の部品を使う。

## 版と記録

- `affiliation_revisions` に所属の版を追記する。人物、組織、任意の部署、登録していない部署の名前（`department_name`）、任意の役職名、開始日と終了日、終わり方（`ending`）、状態（`active`、`voided`）を持つ。期間は開始日を含み終了日を含まない半開区間で、終了日と終わり方が両方とも `null` なら、続いている所属になる。開始日（`starts_on`）が分からなければ `null` にする。今いることだけが分かる所属に、推測の開始日を入れないためである。後で分かれば、次の版で開始日を入れる。
- 人物、組織、部署は最初の版から変えない。人物と組織の版は所属を足しても増えない。異動と退職は所属の版で確かめ、人物と組織の版とは別に記録する。
- 部署の名前は、部署を指さない所属だけが持つ。省いた版は `AffiliationChangeValue.carriedFrom` が前の版の名前を引き継ぎ、`null` で外す。期間の重なりには使わない。
- 終わり方は退職（`left`）、異動（`transferred`、`next_id`）、不明（`unknown`）。終了日があれば終わり方も要る。もういないことだけが分かり、終わった日が分からなければ、終了日を `null` にして終わり方だけを持つ。終わったかは終了日ではなく終わり方で見分ける。異動には終了日が要る。異動の次の所属は、同じ人物と組織の有効な所属で、この所属の終了日に始まるものに限る。開始日の分からない所属は異動の次に指せない。
- 兼任はできる。同じ人物、組織、部署（部署の無い所属どうしを含む）の有効な所属の期間は重ねない。開始日の分からない所属は、始まりの無い期間として比べ、終わった日の分からない所属は比べない。`HalfOpenPeriod` は開始日を必ず持つ期間なので、重なりは `CheckAffiliationPeriodsService` が自分で比べる。
- 部署を指す所属は、その組織の部署が存在した期間に隙間なく含まれる。含まれるかを確かめるので、部署を指す所属には開始日が要る。終わった日の分からない所属は、始まった日に部署があったことだけを確かめる。部署の期間は組織の公開の照会（`read-department-periods`）で保存の前に読んで確かめる。
- 取り消した（`voided`）所属には版を足さない。

## 決裁の流れでの役割

`affiliation_role_revisions` に、所属に付けた起案（`drafter`）、決裁（`approver`）、影響（`influencer`）、利用者（`user`）の役割の版を追記する。役割は事実ではなく自社が把握した情報として、根拠の種類（名刺、本人の申告、推測、面談、文書、その他）と確かめた日を持ち、記録した人は版を記録したアカウントで残る。確かめた日は記録する日より後にしない。同じ所属で同じ役割を二つ持たず、取り下げ（`retracted`）た役割には版を足さない。

## メモ

`affiliation_note_revisions` に所属へのメモの版を追記する。人物へのメモと同じく個人情報として扱い、`affiliation:note:read` を持つ人だけが読め、書くにはメモを読む権限も要る。所属は最初の版から変えず、取り下げたメモには版を足さない。

## 閲覧と監査

一覧は返す前に閲覧した識別子と版を監査に残し、役職名、部署の名前、メモの本文、検索語は残さない。保存の監査も識別子と版だけを持つ。所属を読むには、所属の参照の権限に加えて人物と組織の参照の権限が要る。

## データベースの保護

版の連番、更新の拒否、人物、組織、部署の固定、取り消した所属への版、同じ人物、組織、部署の期間の重なり、異動の次の所属、役割の所属の固定と取り下げ、記録の無い所属への役割とメモ、同じ所属で同じ役割の重なりは、`0046_external_affiliations_contacts.sql` のtriggerとCHECKでも確かめる。`0078_affiliation_unknown_start.sql` が所属の版の表を作り直し、部署を指さない所属の開始日に `null` を許し、重なりを断るtriggerが始まりの無い期間として比べる。名前が `affiliation_unknown_end` で終わるmigrationがもう一度作り直し、終わり方のある所属の終了日に `null` を許し、その所属を重なりの確かめから外す。部署の期間の包含は保存の前に読んで確かめる。

## 削除

所属、役割、メモは危険度の低い記録として、理由を省いて直せ、全ての版ごと消せる（`application/delete-affiliation`、`delete-affiliation-role`、`delete-affiliation-note`）。`0069_loosen_commerce_external_records.sql`が、役割、メモ、別の所属の異動の次として指す所属の削除をtriggerで拒否する。連絡先からの参照は、入口のroute（`apps/web/src/routes/external.affiliations.$affiliation.ts`）が `external/contact` の `interface/queries/is-owner-referenced-by-contacts` で読み、真偽をユースケースに渡す（`affiliation_referenced`）。人物、組織、部署を消すときは、`interface/queries/is-party-referenced-by-affiliations` が、所属のどれかの版がそれを指しているかを答える。

## 他のcontextへの公開

`interface/queries/read-person-affiliations` は、渡した人物の全ての所属の識別子と、渡した日に続いている所属かを、終わったものと取り消したものも含めて返す。終わった日の分からない所属は、続いていないと答える。組織と役職は返さない。人物の所属が持つ連絡先を引くために `external/contact` が使う。版をすでに読んでいる問い合わせでは、`ReadPersonAffiliations.currentOn` にその版の本文の列と日を渡して同じ条件を使える。

## 検証

命令の形、期間の重なり、異動、部署の期間の包含、版の遷移は `domain` の隣の単体試験、確かめる順序と並べる文は `application` の型付きの偽物で、権限、記録の無い人物と組織と部署、重なりの拒否、分からない開始日、兼任、部署の期間、異動、冪等な再送、役割とメモの監査は `apps/web/src/routes/external.affiliations.d1.test.ts` でローカルD1に対して確かめる。版の表の作り直しで行とtriggerが残ることは `apps/web/src/api/http/external` の `affiliation-unknown-start-migration.d1.test.ts` と `affiliation-unknown-end-migration.d1.test.ts` で確かめる。
