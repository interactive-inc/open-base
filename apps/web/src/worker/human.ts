import type { SignInMethod } from "@/api/http/auth/sign-in-method"

export function humanPage(method: SignInMethod | null) {
  if (!method) {
    return new Response(null, { status: 503 })
  }
  const nonce = crypto.randomUUID()
  return new Response(
    `<!doctype html><html lang="ja"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>本人確認 | Open Base</title><style nonce="${nonce}">body{font:16px/1.6 system-ui;max-width:48rem;margin:5vh auto;padding:1rem}button,input,textarea{font:inherit;padding:.6rem;margin:.5rem 0;display:block}textarea,pre{width:100%;white-space:pre-wrap;overflow-wrap:anywhere}button{cursor:pointer}.lines{overflow:auto}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:.4rem;text-align:left}th{white-space:nowrap}td{overflow-wrap:anywhere}td.amount{text-align:right;white-space:nowrap}output{color:#942b23}</style>
<main></main><output role="status"></output><script nonce="${nonce}" type="module">const method="${method}";${script}</script></html>`,
    {
      headers: {
        "content-type": "text/html;charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
        "content-security-policy": `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'`,
      },
    },
  )
}

const script = String.raw`
const main=document.querySelector("main"),out=document.querySelector("output")
const path=location.pathname,query=new URLSearchParams(location.search)
function add(tag,text=""){const el=document.createElement(tag);el.textContent=text;main.append(el);return el}
function input(label,type="text"){const field=add("label",label).appendChild(document.createElement("input"));field.type=type;return field}
function button(label,fn){const btn=add("button",label);btn.onclick=async()=>{
 btn.disabled=true;out.textContent=""
 try{await fn()}catch{out.textContent="処理できませんでした。入力内容とサインイン状態を確認してください。"}finally{btn.disabled=false}
}}
async function api(url,body,headers={}){
 const init=body===undefined?{}:{method:"POST",headers:{"Content-Type":"application/json",...headers},body:JSON.stringify(body)}
 const r=await fetch("/api"+url,{...init,redirect:"error"})
 if(!r.ok)throw Error()
 return r.status===204?null:r.json()
}
function done(text){main.replaceChildren();add("h1",text)}
function login(next){
 if(method==="oidc"){button("サインイン",()=>location.assign("/api/auth/oidc/sign-in?prompt=login&callbackURL="+encodeURIComponent(next)));return}
 const email=method==="password"&&input("メールアドレス","email"),password=email&&input("パスワード","password")
 button("サインイン",async()=>{
 if(email)await api("/auth/sign-in/email",{email:email.value,password:password.value})
 else{
 const opts=await api("/auth/passkey/generate-authenticate-options")
 const response=await navigator.credentials.get({publicKey:PublicKeyCredential.parseRequestOptionsFromJSON(opts)})
 await api("/auth/passkey/verify-authentication",{response:response.toJSON()})
 }
 location.replace(next)
 })
}
async function start(){
 if(path==="/sign-in"){
 add("h1","サインイン")
 const next=query.get("next")||"/"
 login(/^\/(?!\/)/.test(next)&&new URL(next,location.origin).origin===location.origin?next:"/")
 }else if(path==="/enroll"){
 add("h1","パスキー登録")
 const token=query.get("token")
 history.replaceState(null,"",path)
 if(!token||method!=="passkey")throw Error()
 button("登録する",async()=>{
 const opts=await api("/auth/passkey/generate-register-options?context="+encodeURIComponent(token))
 const response=await navigator.credentials.create({publicKey:PublicKeyCredential.parseCreationOptionsFromJSON(opts)})
 await api("/auth/passkey/verify-registration",{response:response.toJSON(),createSession:true})
 done("登録しました")
 })
 }else if(path==="/device"){
 add("h1","デバイス認証")
 add("p","自分でログインを開始した端末のコードだけを承認してください。")
 const code=input("確認コード");code.value=query.get("user_code")||""
 button("再認証する",()=>location.assign("/sign-in?next="+encodeURIComponent("/device?user_code="+encodeURIComponent(code.value.trim().toUpperCase()))))
 for(const action of ["approve","deny"])button(action==="approve"?"承認":"拒否",async()=>{
 const userCode=code.value.trim().toUpperCase()
 await api("/auth/device?user_code="+encodeURIComponent(userCode))
 await api("/auth/device/"+action,{userCode})
 done(action==="approve"?"承認しました":"拒否しました")
 })
 }else if(path.startsWith("/decisions/tasks/")){
 const id=path.split("/").pop()
 if(!/^[0-9a-f-]{36}$/i.test(id))throw Error()
 const url="/work/tasks/"+id
 add("h1","作業成果の確認")
 button("再サインイン",()=>location.assign("/sign-in?next="+encodeURIComponent(path)))
 const {workItem:item}=await api(url)
 add("h2",item.title+"（第"+item.revision+"版）")
 add("p",item.instructions)
 add("h3","完了条件")
 add("p",item.acceptanceCriteria)
 if(item.state!=="review_pending"||!item.result){add("p","判断待ちの成果はありません。");return}
 const result=item.result
 add("h3","提出された成果")
 add("p",result.summary)
 add("p","提出日時　"+result.submittedAt)
 add("p","提出者　"+result.submittedBy.accountId)
 for(const evidence of result.evidence){
 const link=add("a","添付資料を確認　"+evidence.attachmentId)
 link.href="/api"+url+"/evidence/"+encodeURIComponent(evidence.attachmentId)
 link.download=""
 add("p","SHA-256　"+evidence.sha256)
 }
 const reason=input("判断理由")
 const keys=new Map()
 let saving=false
 for(const [action,label] of [["approve","承認"],["return","差し戻し"]]){
 button(label,async()=>{
 if(saving)return
 const text=reason.value.trim()
 if(!text||text.length>1000){out.textContent="判断理由を1〜1000文字で記入してください。";return}
 if(!confirm("第"+item.revision+"版の成果を"+label+"しますか？"))return
 const key=JSON.stringify([action,text])
 if(!keys.has(key))keys.set(key,crypto.randomUUID())
 const body={commandId:keys.get(key),expectedRevision:item.revision,reason:text,resultId:result.id,resultDigest:result.digest}
 saving=true
 try{
 const grant=await api("/system/step-up-grants",{method:"session"})
 await api(url+"/"+action,body,{"x-system-step-up":grant.step_up_token})
 done(label+"を記録しました")
 }catch{out.textContent="記録を確認できません。再サインインして最新の成果と判断状況を確認してください。"}
 finally{saving=false}
 })
 }
 }else{
 const review=path.startsWith("/decisions/reviews/")
 const id=path.split("/").pop()
 if(!/^[a-zA-Z0-9-]+$/.test(id))throw Error()
 const url=(review?"/talent/reviews/sheets/":"/company/application-requests/")+id
 add("h1",review?"評価の確認":"申請の確認")
 button("再サインイン",()=>location.assign("/sign-in?next="+encodeURIComponent(path)))
 const item=await api(url)
 add("pre",JSON.stringify(item,null,2))
 if(!item.decision_target||(!review&&!item.can_decide))return
 if(!review&&item.payload){
 const p=item.payload
 const invoice=p.invoice_action==="issue"||p.invoice_action==="void"
 const record=invoice?p.invoice_record_id:p.journal_action==="post"?p.journal_record_id:null
 const revision=invoice?p.invoice_record_revision:p.journal_record_revision
 if(typeof record==="string"&&/^[0-9a-f-]{36}$/i.test(record)&&Number.isSafeInteger(revision)&&revision>0){
 const ledger=invoice?"/accounting/invoices/":"/accounting/journals/entries/"
 button(invoice?"請求書の明細を確認":"仕訳の明細を確認",async()=>{
 details.replaceChildren()
 const result=await api(ledger+record+"/revisions/"+revision+"/approval-lines?application_number="+id)
 const table=document.createElement("table")
 const header=table.createTHead().insertRow()
 for(const label of invoice?["内容","数量","単価（円）","値引き（円）","金額（円）","税区分"]:["貸借","科目","補助科目","金額（円）","摘要"]){
 const th=document.createElement("th");th.scope="col";th.textContent=label;header.append(th)
 }
 const body=table.createTBody()
 for(const line of result.lines){
 const row=body.insertRow()
 const values=invoice?[line.description,line.quantity,line.unit_minor,line.discount_minor,line.amount_minor,line.tax.category]:[line.side==="debit"?"借方":"貸方",line.account_code,line.sub_account_code,line.amount_minor,line.memo]
 for(const value of values){
 const cell=row.insertCell()
 if(typeof value==="number"){cell.className="amount";cell.textContent=value.toLocaleString("ja-JP")}
 else{cell.textContent=value??"—"}
 }
 }
 details.append(table)
 })
 const details=add("div")
 details.className="lines"
 }
 }
 const reason=input("判断理由")
 const scores=review&&item.status==="evaluation_pending"?item.goals.map(g=>({goal_id:g.id,score:input(g.title+" の得点","number"),comment:input("評価コメント")})):[]
 const keys=new Map()
 for(const [action,label] of [["approve","承認"],["reject","却下"],...(review?[["return","差し戻し"]]:[])]){
 button(label,async()=>{
 const text=reason.value.trim()
 if(!text&&action!=="approve")throw Error()
 const body=review?{operation:"decide",action,reason:text||"承認",target:item.decision_target,expected_revision:item.revision}:{decision_target:item.decision_target,comment:text||null}
 if(scores.length&&action==="approve")body.assessments=scores.map(s=>{if(!s.score.value)throw Error();return {goal_id:s.goal_id,score:Number(s.score.value),comment:s.comment.value.trim()}})
 if(!confirm(label+"を記録しますか？"))return
 const key=JSON.stringify(body)
 if(!keys.has(key))keys.set(key,crypto.randomUUID())
 await api(url+"/"+(review?"commands":action),body,{"Idempotency-Key":keys.get(key)})
 done(label+"を記録しました")
 })
 }
 }
}
start().catch(()=>out.textContent="対象を開けません。認証状態と権限を確認してください。")
`
