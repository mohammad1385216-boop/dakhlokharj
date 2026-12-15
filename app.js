const PROFILE_ID = "local-profile-v1";
const DEFAULT_CATEGORIES = [
  {id:"salary",name:"حقوق و درآمد",type:"income",icon:"↗"},{id:"gift",name:"هدیه",type:"income",icon:"◇"},
  {id:"food",name:"خوراک",type:"expense",icon:"◉"},{id:"transport",name:"حمل‌ونقل",type:"expense",icon:"↗"},
  {id:"education",name:"آموزش",type:"expense",icon:"▤"},{id:"health",name:"سلامت",type:"expense",icon:"＋"},
  {id:"shopping",name:"خرید",type:"expense",icon:"□"},{id:"other",name:"سایر",type:"both",icon:"•••"}
];
let displayUnit=localStorage.getItem("dkh-unit")||"toman", accounts=[], transactions=[], transfers=[], categories=[], budgets=[];
const $=id=>document.getElementById(id);
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`};
const uid=prefix=>`${prefix}_${crypto.randomUUID()}`;
function showNotice(message){$("noticeText").textContent=message;$("noticeDialog").showModal()}
function escapeHtml(v){return String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}
function faDate(iso){if(!iso)return "";const [y,m,d]=iso.split("-").map(Number);return new Intl.DateTimeFormat("fa-IR-u-ca-persian",{year:"numeric",month:"short",day:"numeric"}).format(new Date(y,m-1,d))}
function currentMonth(date){return date?.slice(0,7)===today().slice(0,7)}
function updateUnitButton(){$("currencyToggle").textContent=displayUnit==="toman"?"تومان":"ریال"}

async function init(){
  try{
    const storedCats=(await DB.all("categories")).filter(c=>c.profileId===PROFILE_ID);
    if(!storedCats.length){for(const c of DEFAULT_CATEGORIES)await DB.put("categories",{...c,profileId:PROFILE_ID});}
    categories=(await DB.all("categories")).filter(c=>c.profileId===PROFILE_ID);
    accounts=(await DB.all("accounts")).filter(a=>a.profileId===PROFILE_ID);
    transactions=(await DB.all("transactions")).filter(t=>t.profileId===PROFILE_ID);
    transfers=(await DB.all("transfers")).filter(t=>t.profileId===PROFILE_ID);
    budgets=(await DB.all("budgets")).filter(b=>b.profileId===PROFILE_ID);
    if(!accounts.length){const a={id:uid("account"),profileId:PROFILE_ID,name:"کیف پول نقدی",type:"cash",openingBalanceRial:0,active:true,createdAt:new Date().toISOString()};await DB.put("accounts",a);accounts.push(a)}
    updateUnitButton();render();
    const wa=window.Eitaa?.WebApp;if(wa){wa.ready?.();wa.expand?.();}
  }catch(e){console.error(e);showNotice("ذخیره‌سازی در این مرورگر در دسترس نیست. از مرورگر به‌روز استفاده کن.")}
}
function balanceFor(account){
  const txEffect=transactions.filter(t=>t.accountId===account.id).reduce((s,t)=>s+(t.type==="income"?t.amountRial:-t.amountRial),0);
  const transferEffect=transfers.reduce((s,t)=>s+(t.fromAccountId===account.id?-t.amountRial:t.toAccountId===account.id?t.amountRial:0),0);
  return (account.openingBalanceRial||0)+txEffect+transferEffect;
}
function totals(){const month=transactions.filter(t=>currentMonth(t.date));return{
  balance:accounts.filter(a=>a.active!==false).reduce((s,a)=>s+balanceFor(a),0),
  income:month.filter(t=>t.type==="income").reduce((s,t)=>s+t.amountRial,0),
  expense:month.filter(t=>t.type==="expense").reduce((s,t)=>s+t.amountRial,0)
}}
function render(){
  const t=totals();$("totalBalance").textContent=Money.format(t.balance,displayUnit);$("monthIncome").textContent=Money.format(t.income,displayUnit);$("monthExpense").textContent=Money.format(t.expense,displayUnit);
  const active=accounts.filter(a=>a.active!==false);
  $("accountList").innerHTML=accounts.map(a=>`<article class="account-card ${a.active===false?"archived":""}"><div class="account-card-top"><div class="account-icon">${a.type==="bank"?"▣":a.type==="wallet"?"◇":a.type==="cash"?"◉":"▤"}</div><button class="mini-action" data-account-edit="${a.id}" type="button">ویرایش</button></div><div class="account-name">${escapeHtml(a.name)}${a.active===false?" · بایگانی‌شده":""}</div><div class="account-balance">${Money.format(balanceFor(a),displayUnit)}</div><button class="archive-btn" data-account-toggle="${a.id}" type="button">${a.active===false?"فعال‌سازی":"بایگانی حساب"}</button></article>`).join("");
  const accountOptions=active.map(a=>`<option value="${a.id}">${escapeHtml(a.name)}</option>`).join("");
  $("accountFilter").innerHTML=`<option value="all">همه حساب‌ها</option>${accountOptions}`;
  $("transactionAccount").innerHTML=accountOptions;
  $("transferFrom").innerHTML=accountOptions;$("transferTo").innerHTML=accountOptions;
  renderCategories();renderTransactions();renderReports();
}
function renderCategories(){
  $("categoryChips").innerHTML=categories.map(c=>`<span class="category-chip">${escapeHtml(c.name)} <small>${c.type==="income"?"درآمد":c.type==="expense"?"هزینه":"عمومی"}</small></span>`).join("");
}
function renderTransactions(){
  const query=$("searchTransactions").value.trim().toLocaleLowerCase("fa");const type=$("typeFilter").value;const accountId=$("accountFilter").value;
  const events=[...transactions.map(x=>({...x,eventKind:"transaction"})),...transfers.map(x=>({...x,eventKind:"transfer",type:"transfer",title:x.note||"انتقال بین حساب‌ها"}))]
    .filter(x=>(type==="all"||(x.eventKind==="transaction"&&x.type===type))&&(accountId==="all"||(x.eventKind==="transaction"?x.accountId===accountId:x.fromAccountId===accountId||x.toAccountId===accountId))&&(!query||`${x.title} ${x.note||""}`.toLocaleLowerCase("fa").includes(query)))
    .sort((a,b)=>(b.createdAt||b.date).localeCompare(a.createdAt||a.date));
  $("transactionCount").textContent=`${events.length.toLocaleString("fa-IR")} مورد`;
  $("transactionList").innerHTML=events.length?events.map(x=>{
    if(x.eventKind==="transfer"){
      const from=accounts.find(a=>a.id===x.fromAccountId)?.name||"حساب";const to=accounts.find(a=>a.id===x.toAccountId)?.name||"حساب";
      return `<article class="transaction-row"><div class="tx-icon">⇄</div><div class="tx-info"><div class="tx-title">${escapeHtml(x.title)}</div><div class="tx-meta">${escapeHtml(from)} ← ${escapeHtml(to)} · ${faDate(x.date)}</div></div><div class="tx-amount">${Money.format(x.amountRial,displayUnit)}</div><button class="row-delete" data-transfer-delete="${x.id}" type="button" aria-label="حذف انتقال">×</button></article>`;
    }
    const cat=categories.find(c=>c.id===x.categoryId);return `<article class="transaction-row"><div class="tx-icon">${x.type==="income"?"↙":"↗"}</div><div class="tx-info"><div class="tx-title">${escapeHtml(x.title)}</div><div class="tx-meta">${escapeHtml(cat?.name||"سایر")} · ${faDate(x.date)}</div></div><div class="tx-amount ${x.type==="income"?"positive":"negative"}">${x.type==="income"?"+":"−"}${Money.format(x.amountRial,displayUnit)}</div><button class="row-edit" data-tx-edit="${x.id}" type="button" aria-label="ویرایش">✎</button><button class="row-delete" data-tx-delete="${x.id}" type="button" aria-label="حذف">×</button></article>`;
  }).join(""):`<div class="empty-state">موردی مطابق جست‌وجو پیدا نشد.</div>`;
}
function selectedReportMonth(){return $("reportMonth").value||today().slice(0,7)}
function renderReports(){
  const month=selectedReportMonth();const monthTx=transactions.filter(t=>t.date?.slice(0,7)===month);
  const income=monthTx.filter(t=>t.type==="income").reduce((s,t)=>s+t.amountRial,0);
  const expense=monthTx.filter(t=>t.type==="expense").reduce((s,t)=>s+t.amountRial,0);
  $("reportIncome").textContent=Money.format(income,displayUnit);$("reportExpense").textContent=Money.format(expense,displayUnit);$("reportNet").textContent=Money.format(income-expense,displayUnit);
  const max=Math.max(income,expense,1);$("monthlyBars").innerHTML=`<div class="bar-row"><span>درآمد</span><div class="bar-track"><i class="bar-income" style="width:${income/max*100}%"></i></div><b>${Money.format(income,displayUnit)}</b></div><div class="bar-row"><span>هزینه</span><div class="bar-track"><i class="bar-expense" style="width:${expense/max*100}%"></i></div><b>${Money.format(expense,displayUnit)}</b></div>`;
  const grouped={};for(const tx of monthTx.filter(t=>t.type==="expense")){grouped[tx.categoryId]=(grouped[tx.categoryId]||0)+tx.amountRial}
  const entries=Object.entries(grouped).sort((a,b)=>b[1]-a[1]);const total=entries.reduce((s,x)=>s+x[1],0);
  $("categoryReport").innerHTML=entries.length?entries.map(([id,value])=>{const c=categories.find(x=>x.id===id);const pct=total?value/total*100:0;return `<div class="category-report-row"><div><span>${escapeHtml(c?.name||"دسته حذف‌شده")}</span><b>${Money.format(value,displayUnit)}</b></div><div class="bar-track"><i class="bar-category" style="width:${pct}%"></i></div><small>${pct.toLocaleString("fa-IR",{maximumFractionDigits:1})}٪ از هزینه‌ها</small></div>`}).join(""):`<div class="empty-state">برای این ماه هزینه‌ای ثبت نشده است.</div>`;
  const monthBudgets=budgets.filter(b=>b.month===month);
  $("budgetList").innerHTML=monthBudgets.length?monthBudgets.map(b=>{const spent=monthTx.filter(t=>t.type==="expense"&&t.categoryId===b.categoryId).reduce((s,t)=>s+t.amountRial,0);const pct=b.limitRial?spent/b.limitRial*100:0;const cat=categories.find(c=>c.id===b.categoryId);return `<article class="budget-card"><div class="budget-card-top"><strong>${escapeHtml(cat?.name||"دسته نامشخص")}</strong><button class="row-delete" data-budget-delete="${b.id}" type="button" aria-label="حذف بودجه">×</button></div><div class="budget-values"><span>مصرف: ${Money.format(spent,displayUnit)}</span><span>سقف: ${Money.format(b.limitRial,displayUnit)}</span></div><div class="bar-track"><i class="${pct>=100?"bar-expense":"bar-income"}" style="width:${Math.min(pct,100)}%"></i></div><small class="${pct>=100?"negative":"muted"}">${pct>=100?"از سقف بودجه عبور کرده‌ای":`٪${pct.toLocaleString("fa-IR",{maximumFractionDigits:1})} از بودجه مصرف شده`}</small></article>`}).join(""):`<div class="empty-state">برای این ماه هنوز بودجه‌ای تعریف نشده است.</div>`;
}
function openBudget(){const expenseCats=categories.filter(c=>c.type==="expense"||c.type==="both");if(!expenseCats.length)return showNotice("ابتدا یک دسته هزینه ایجاد کن.");$("budgetForm").reset();$("budgetMonth").value=selectedReportMonth();$("budgetUnit").value=displayUnit;$("budgetCategory").innerHTML=expenseCats.map(c=>`<option value="${c.id}">${escapeHtml(c.name)}</option>`).join("");$("budgetDialog").showModal()}
$("budgetForm").addEventListener("submit",async e=>{e.preventDefault();try{const month=$("budgetMonth").value,categoryId=$("budgetCategory").value,unit=$("budgetUnit").value,limitRial=Money.toRial($("budgetAmount").value,unit);if(!month)throw new Error("ماه بودجه را مشخص کن.");const existing=budgets.find(b=>b.month===month&&b.categoryId===categoryId);const budget={id:existing?.id||uid("budget"),profileId:PROFILE_ID,month,categoryId,limitRial,enteredUnit:unit,updatedAt:new Date().toISOString()};await DB.put("budgets",budget);budgets=budgets.filter(b=>b.id!==budget.id).concat(budget);$("budgetDialog").close();$("reportMonth").value=month;renderReports()}catch(err){showNotice(err.message||"ذخیره بودجه انجام نشد.")}});
$("budgetList").addEventListener("click",async e=>{const btn=e.target.closest("[data-budget-delete]");if(!btn)return;const b=budgets.find(x=>x.id===btn.dataset.budgetDelete);if(b&&confirm("این بودجه حذف شود؟")){await DB.remove("budgets",b.id);budgets=budgets.filter(x=>x.id!==b.id);renderReports()}});
$("reportMonth").value=today().slice(0,7);$("reportMonth").addEventListener("change",renderReports);$("addBudgetBtn").addEventListener("click",openBudget);

function fillCategorySelect(type,selected){$("transactionCategory").innerHTML=categories.filter(c=>c.type==="both"||c.type===type).map(c=>`<option value="${c.id}" ${c.id===selected?"selected":""}>${escapeHtml(c.name)}</option>`).join("")}
function openTransaction(type,tx=null){
  const active=accounts.filter(a=>a.active!==false);if(!active.length)return showNotice("ابتدا یک حساب فعال بساز.");
  $("transactionForm").reset();$("transactionType").value=type;$("editingTransactionId").value=tx?.id||"";
  $("transactionTitle").textContent=tx?"ویرایش تراکنش":type==="income"?"ثبت درآمد":"ثبت هزینه";
  $("transactionName").value=tx?.title||"";$("transactionAmount").value=tx?Money.fromRial(tx.amountRial,tx.enteredUnit||displayUnit):"";
  $("transactionUnit").value=tx?.enteredUnit||displayUnit;$("transactionDate").value=tx?.date||today();$("transactionNote").value=tx?.note||"";
  fillCategorySelect(type,tx?.categoryId);$("transactionAccount").innerHTML=active.map(a=>`<option value="${a.id}" ${a.id===tx?.accountId?"selected":""}>${escapeHtml(a.name)}</option>`).join("");
  $("transactionDialog").showModal();
}
$("transactionForm").addEventListener("submit",async e=>{
  e.preventDefault();try{
    const editId=$("editingTransactionId").value;const old=editId?transactions.find(t=>t.id===editId):null;const unit=$("transactionUnit").value;
    const tx={id:editId||uid("tx"),profileId:PROFILE_ID,type:$("transactionType").value,title:$("transactionName").value.trim(),amountRial:Money.toRial($("transactionAmount").value,unit),enteredUnit:unit,categoryId:$("transactionCategory").value,accountId:$("transactionAccount").value,date:$("transactionDate").value,note:$("transactionNote").value.trim(),createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
    if(!tx.title||!tx.date||!tx.accountId)throw new Error("فیلدهای ضروری را تکمیل کن.");
    await DB.put("transactions",tx);transactions=transactions.filter(t=>t.id!==tx.id).concat(tx);$("transactionDialog").close();render();
  }catch(err){showNotice(err.message||"ذخیره تراکنش انجام نشد.")}
});
function openAccount(account=null){$("accountForm").reset();$("editingAccountId").value=account?.id||"";$("accountDialogTitle").textContent=account?"ویرایش حساب":"افزودن حساب";$("accountName").value=account?.name||"";$("accountType").value=account?.type||"bank";$("accountOpening").value=account?Money.fromRial(account.openingBalanceRial||0,account.openingUnit||"toman"):0;$("accountUnit").value=account?.openingUnit||"toman";$("accountDialog").showModal()}
$("accountForm").addEventListener("submit",async e=>{e.preventDefault();try{
  const id=$("editingAccountId").value;const old=id?accounts.find(a=>a.id===id):null;const unit=$("accountUnit").value;
  const a={id:id||uid("account"),profileId:PROFILE_ID,name:$("accountName").value.trim(),type:$("accountType").value,openingBalanceRial:Money.toRial($("accountOpening").value||0,unit),openingUnit:unit,active:old?.active??true,createdAt:old?.createdAt||new Date().toISOString(),updatedAt:new Date().toISOString()};
  if(!a.name)throw new Error("نام حساب را وارد کن.");await DB.put("accounts",a);accounts=accounts.filter(x=>x.id!==a.id).concat(a);$("accountDialog").close();render();
}catch(err){showNotice(err.message||"ذخیره حساب انجام نشد.")}});
function openTransfer(){const active=accounts.filter(a=>a.active!==false);if(active.length<2)return showNotice("برای انتقال وجه، حداقل دو حساب فعال لازم است.");$("transferForm").reset();const opts=active.map(a=>`<option value="${a.id}">${escapeHtml(a.name)}</option>`).join("");$("transferFrom").innerHTML=opts;$("transferTo").innerHTML=opts;$("transferTo").selectedIndex=1;$("transferDate").value=today();$("transferDialog").showModal()}
$("transferForm").addEventListener("submit",async e=>{e.preventDefault();try{
  const from=$("transferFrom").value,to=$("transferTo").value;if(from===to)throw new Error("مبدأ و مقصد انتقال باید متفاوت باشند.");
  const unit=$("transferUnit").value,amountRial=Money.toRial($("transferAmount").value,unit);const source=accounts.find(a=>a.id===from);
  if(balanceFor(source)<amountRial)throw new Error("موجودی حساب مبدأ برای این انتقال کافی نیست.");
  const transfer={id:uid("transfer"),profileId:PROFILE_ID,fromAccountId:from,toAccountId:to,amountRial,enteredUnit:unit,date:$("transferDate").value,note:$("transferNote").value.trim(),createdAt:new Date().toISOString()};
  if(!transfer.date)throw new Error("تاریخ انتقال را وارد کن.");await DB.put("transfers",transfer);transfers.push(transfer);$("transferDialog").close();render();
}catch(err){showNotice(err.message||"ثبت انتقال انجام نشد.")}});
$("categoryForm").addEventListener("submit",async e=>{e.preventDefault();const name=$("categoryName").value.trim();if(!name)return;const c={id:uid("category"),profileId:PROFILE_ID,name,type:$("categoryType").value,icon:"•"};try{await DB.put("categories",c);categories.push(c);$("categoryDialog").close();renderCategories()}catch{showNotice("افزودن دسته‌بندی انجام نشد.")}});

$("accountList").addEventListener("click",async e=>{const edit=e.target.closest("[data-account-edit]");const toggle=e.target.closest("[data-account-toggle]");if(edit){const a=accounts.find(x=>x.id===edit.dataset.accountEdit);if(a)openAccount(a)}if(toggle){const a=accounts.find(x=>x.id===toggle.dataset.accountToggle);if(!a)return;if(a.active!==false&&balanceFor(a)!==0)return showNotice("برای بایگانی این حساب، ابتدا موجودی آن را به حساب دیگری منتقل کن.");a.active=a.active===false;await DB.put("accounts",a);render()}});
$("transactionList").addEventListener("click",async e=>{
  const edit=e.target.closest("[data-tx-edit]"),del=e.target.closest("[data-tx-delete]"),tdel=e.target.closest("[data-transfer-delete]");
  if(edit){const tx=transactions.find(t=>t.id===edit.dataset.txEdit);if(tx)openTransaction(tx.type,tx)}
  if(del){const tx=transactions.find(t=>t.id===del.dataset.txDelete);if(tx&&confirm("این تراکنش حذف شود؟")){await DB.remove("transactions",tx.id);transactions=transactions.filter(t=>t.id!==tx.id);render()}}
  if(tdel){const tr=transfers.find(t=>t.id===tdel.dataset.transferDelete);if(tr&&confirm("این انتقال حذف شود و موجودی حساب‌ها به حالت قبل برگردد؟")){await DB.remove("transfers",tr.id);transfers=transfers.filter(t=>t.id!==tr.id);render()}}
});
["searchTransactions","typeFilter","accountFilter"].forEach(id=>$(id).addEventListener(id==="searchTransactions"?"input":"change",renderTransactions));
$("addAccountBtn").addEventListener("click",()=>openAccount());$("addIncomeBtn").addEventListener("click",()=>openTransaction("income"));$("addExpenseBtn").addEventListener("click",()=>openTransaction("expense"));$("navAdd").addEventListener("click",()=>openTransaction("expense"));$("addTransferBtn").addEventListener("click",openTransfer);$("addCategoryBtn").addEventListener("click",()=>{$("categoryForm").reset();$("categoryDialog").showModal()});
$("currencyToggle").addEventListener("click",()=>{displayUnit=displayUnit==="toman"?"rial":"toman";localStorage.setItem("dkh-unit",displayUnit);updateUnitButton();render()});
document.querySelectorAll("[data-close]").forEach(b=>b.addEventListener("click",()=>$(b.dataset.close).close()));
$("navTransactions").addEventListener("click",()=>{$("searchTransactions").focus();document.querySelector(".filters").scrollIntoView({behavior:"smooth",block:"center"})});
$("navReports").addEventListener("click",()=>$("reportsSection").scrollIntoView({behavior:"smooth",block:"start"}));$("navSettings").addEventListener("click",()=>$("securityDialog").showModal());
init();
