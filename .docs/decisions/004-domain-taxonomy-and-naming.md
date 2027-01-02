# 004: 分類とcontextを単数の名詞で名付け、会社の価値の流れで並べる

状態は一部を置き換えた。2027年1月2日に、コードのフォルダは分類ではなく[[boundaries/index|境界]]で分けた（[[decisions/054-bounded-contexts|054]]）。分類は、HTTPの経路の先頭と機能文書の見出しとして残る。単数の名詞、表とAPIの複数形、機能のキーと権限の決まりは今も使う。下の経路は当時のもの。

## 状況

分類とcontextの名前に、複数形（`assets`、`operations`、`customers`）、部署の呼び名（`sales`、`people`）、中身と合わない語（`ledger`、`directory`）が混在していた。名前から中身を推測できず、新しい機能をどこに置くかが人によって変わる。会計、契約、購買、採用を加えると、置き場所の迷いがさらに増える。

## 判断

- 分類とcontextの二段だけにする。分類は業務の領域、contextは一緒に確定する単位。
- どちらも単数の名詞で名付ける。分類は領域の名前（`commerce`、`attendance`）、contextは業務で扱う物か行為の名前（`quotation`、`shift`）にする。数えられない名詞も使える。例外として、社外の組織、人物、所属、連絡先、取引先の分類は`external`とする。社内の`company`の外側であることを名前で示すためで、[[decisions/006-party-identity-and-relationship|判断の記録]]による。
- 複数形は物の集まりを表す場所だけで使う。データベースの表とAPIのパスが該当する。
- 業務の分類のcontextの名前は、分類をまたいでも重複させない。業務の表はcontextの名前を接頭辞にするため、重複すると表の所有者が名前から決まらなくなる。SystemとCompanyの表は分類の名前を接頭辞にするので、`system/audit`と`company/audit`のように二つの間では同じ名前を使える。
- 部署ではなく、何を確定するかで分ける。分類は会社の価値の流れの順に並べる。誰が働き、何を、誰に、どう売り、どう届け、どうお金にし、何がそれを支えるか。
- 中身に合う名前が見つからない入れ物は、名前を探す前に中身を持ち主へ分ける。

## 理由

- 複数形にそろえる案。`news`のように単数と区別できない語と、`people`のように不規則な語が残り、規則として守れない。
- 部署の名前を使う案。会社ごとに部署の切り方が違い、同じ業務が会社によって別の分類に入る。
- 単数の名詞にそろえる案を採る。表とAPIの複数形と役割が重ならず、名前だけで置き場所を決められる。

## 結果

- 分類を次の名前に改める。`people`を`talent`、`directory`を`party`、`sales`と`contracts`を`commerce`、`operations`を`work`、`goals`を`goal`、`assets`を`asset`、`apps`を`app`。
- contextを単数形に改める。旧`work`は繰り返す業務を表す`routine`、`library`は`document`、`inventory`は`equipment`、`customers`は`counterparty`にする。
- `company/ledger`は中身ごとに分ける。版、履歴、変更の記録は`company/revision`、会社の全contextで共有する識別子、日付、組織の識別、エラーは`company/kernel`へ移す。従業員の識別子は`workforce`へ移すと版の仕組みと循環し、日付の定義は会社のエラーを返すため`lib`に置けない。
- コード、API、CLI、MCPの名前の変更は利用者から見える。変更ごとにCHANGELOGへ書く。権限のキーとデータベースの表は、付与済みの権限と保存済みの記録を移す手順を用意してから変える。
- 会社の機関の決定と規則を扱う`governance`と、通報、事故、個人情報の請求を扱う`compliance`を予定の分類として加える。法令が記録を求めるのに、置き場所が無かった。
- 機能のキーはcontextの名前にする。分類の名前にすると、標準で有効な評価と選んで有効にする称賛や育成が同じ人材の分類に入り、一つのキーで切り替えられない。contextの名前なら、有効にする単位と権限の接頭辞と表の接頭辞が一致する。記録の作成に別のcontextが欠かせない機能は、前提の機能が無効なら無効にする。
- 権限のキーの接頭辞もcontextの名前にした。付与済みのロールは `0028_context_permission_keys.sql` が書き換え、CLIのコマンド名とMCPの道具の名前も同じ名前へ改めた。このときの旧名は受け付けない。その後のMCPの命名と移行は[[decisions/047-mcp-public-names|公開名の決め方]]に従う。
- 取引の話になる前の相手を見つけて声を掛ける `marketing` を、`commerce` の前に足した（[[decisions/031-leads-before-opportunities|判断の記録]]）。
- 分類の一覧は[[features/index|機能一覧]]に置く。
