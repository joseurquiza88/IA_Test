const $ = id => document.getElementById(id);
let records = [];

async function init() {
  const tab = (await chrome.tabs.query({active:true,currentWindow:true}))[0];
  const pending = await chrome.storage.local.get("pendingItem");
  if (pending.pendingItem) {
    const p = pending.pendingItem;
    $("title").value = p.title || "";
    $("content").value = p.content || "";
    $("url").value = p.url || tab?.url || "";
    await chrome.storage.local.remove("pendingItem");
  } else if (tab) {
    $("title").value = tab.title || "";
    $("url").value = tab.url || "";
  }
  const cats = [...$("category").options].map(o=>o.value);
  cats.forEach(c=>{const o=document.createElement("option");o.value=c;o.textContent=c;$("filterCategory").append(o)});
  await load();
}
async function load() {
  const data = await chrome.storage.local.get("records");
  records = data.records || [];
  render();
}
function render() {
  const q = $("search").value.toLowerCase();
  const cat = $("filterCategory").value, pri=$("filterPriority").value, st=$("filterStatus").value;
  const filtered=records.filter(r=>(!cat||r.category===cat)&&(!pri||r.priority===pri)&&(!st||r.status===st)&&[r.title,r.content,r.notes,(r.tags||[]).join(" ")].join(" ").toLowerCase().includes(q));
  $("count").textContent=records.length;
  const root=$("items");root.innerHTML="";
  if(!filtered.length){root.innerHTML='<div class="empty">Todavía no hay elementos que coincidan.<br>Guardá una página o una selección para empezar ✨</div>';return}
  filtered.sort((a,b)=>new Date(b.createdAt)-new Date(a.createdAt)).forEach(r=>{
    const el=document.createElement("article");el.className="item";
    const safe=(v)=>String(v||"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
    el.innerHTML=`<div class="item-top"><h3>${safe(r.title)}</h3><span class="pill ${r.priority==="Alta"?"high":r.priority==="Baja"?"low":""}">${safe(r.priority)}</span></div>
      <div class="meta"><span class="pill">${safe(r.category)}</span><span class="pill">${safe(r.status)}</span>${(r.tags||[]).map(t=>`<span class="pill">#${safe(t)}</span>`).join("")}</div>
      ${r.content?`<p>${safe(r.content.slice(0,280))}${r.content.length>280?"…":""}</p>`:""}
      ${r.notes?`<p><b>Nota:</b> ${safe(r.notes)}</p>`:""}
      ${r.url?`<a href="${safe(r.url)}" target="_blank" rel="noreferrer">Abrir página ↗</a>`:""}
      <div class="actions"><button data-edit="${r.id}">Editar</button><button data-delete="${r.id}">Eliminar</button></div>`;
    root.append(el);
  });
  root.querySelectorAll("[data-delete]").forEach(b=>b.onclick=async()=>{records=records.filter(r=>r.id!==b.dataset.delete);await persist()});
  root.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>edit(b.dataset.edit));
}
async function persist(){await chrome.storage.local.set({records});render()}
$("save").onclick=async()=>{
  const title=$("title").value.trim();
  if(!title){$("message").textContent="Agregá un título para guardar.";return}
  const item={id:crypto.randomUUID(),title,content:$("content").value.trim(),url:$("url").value.trim(),category:$("category").value,priority:$("priority").value,status:$("status").value,tags:$("tags").value.split(",").map(x=>x.trim()).filter(Boolean),notes:$("notes").value.trim(),createdAt:new Date().toISOString()};
  records.unshift(item);await persist();
  $("message").textContent="¡Guardado en tu biblioteca! 💜";
  $("content").value="";$("notes").value="";$("tags").value="";
};
function edit(id){
  const r=records.find(x=>x.id===id);if(!r)return;
  $("title").value=r.title;$("content").value=r.content;$("url").value=r.url;$("category").value=r.category;$("priority").value=r.priority;$("status").value=r.status;$("tags").value=(r.tags||[]).join(", ");$("notes").value=r.notes;
  records=records.filter(x=>x.id!==id);persist();$("message").textContent="Editá los campos y volvé a guardar.";
}
["search","filterCategory","filterPriority","filterStatus"].forEach(id=>$(id).addEventListener("input",render));
// $("openDashboard").onclick=()=>chrome.tabs.create({url:chrome.runtime.getURL("dashboard.html")});
$("openDashboard")?.addEventListener("click", () => chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html") }));
function download(name,content,type){const blob=new Blob([content],{type});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=name;a.click();URL.revokeObjectURL(a.href)}
$("exportJson").onclick=()=>download("my-knowledge-hub-backup.json",JSON.stringify(records,null,2),"application/json");
$("exportCsv").onclick=()=>{const cols=["title","content","url","category","priority","status","tags","notes","createdAt"];const esc=v=>'"'+String(Array.isArray(v)?v.join(", "):v??"").replace(/"/g,'""')+'"';const csv=[cols.join(","),...records.map(r=>cols.map(c=>esc(r[c])).join(","))].join("\n");download("my-knowledge-hub.csv","\uFEFF"+csv,"text/csv;charset=utf-8")};
init();