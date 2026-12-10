const $ = (id) => document.getElementById(id);
const TAGS = { idea: "💡 Idea", cita: "❝ Cita", dato: "📊 Dato", pregunta: "❓ Pregunta", accion: "✅ Acción" };
let state = { sessions: [], currentId: null, settings: { apiKey: "", model: "claude-sonnet-5-5" } };
let currentTag = "idea";

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const current = () => state.sessions.find((s) => s.id === state.currentId);
const save = () => chrome.storage.local.set({ talkNotes: state });
const fmtTime = (ts) => new Date(ts).toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" });
const fmtDate = (ts) => new Date(ts).toLocaleDateString("es-AR");

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 1800);
}

async function load() {
  const { talkNotes } = await chrome.storage.local.get("talkNotes");
  if (talkNotes) state = { ...state, ...talkNotes, settings: { ...state.settings, ...talkNotes.settings } };
  if (!state.sessions.length) newSession();
  render();
}

function newSession() {
  const s = { id: uid(), title: "Charla sin título", speaker: "", createdAt: Date.now(), notes: [] };
  state.sessions.unshift(s);
  state.currentId = s.id;
  save(); render();
  $("meta-title").focus(); $("meta-title").select();
}

function render() {
  const sel = $("session-select");
  sel.innerHTML = "";
  state.sessions.forEach((s) => {
    const o = document.createElement("option");
    o.value = s.id; o.textContent = `${s.title} · ${fmtDate(s.createdAt)}`;
    sel.appendChild(o);
  });
  if (!current()) state.currentId = state.sessions[0]?.id;
  sel.value = state.currentId;
  const s = current();
  $("session-meta").classList.toggle("hidden", !s);
  if (!s) return;
  $("meta-title").value = s.title;
  $("meta-speaker").value = s.speaker;
  renderNotes();
}

function renderNotes() {
  const s = current(); const ul = $("notes"); ul.innerHTML = "";
  $("note-count").textContent = s.notes.length;
  $("empty").classList.toggle("hidden", s.notes.length > 0);
  s.notes.forEach((n) => {
    const li = document.createElement("li");
    const top = document.createElement("div"); top.className = "top";
    const label = document.createElement("span"); label.textContent = `${TAGS[n.tag] || n.tag} · ${fmtTime(n.ts)}`;
    const del = document.createElement("button"); del.className = "del"; del.textContent = "✕"; del.title = "Borrar nota";
    del.onclick = () => { s.notes = s.notes.filter((x) => x.id !== n.id); save(); renderNotes(); };
    top.append(label, del);
    const text = document.createElement("div"); text.className = "text"; text.contentEditable = "true"; text.textContent = n.text;
    text.onblur = () => { const v = text.textContent.trim(); if (v && v !== n.text) { n.text = v; save(); } };
    li.append(top, text); ul.appendChild(li);
  });
}

function addNote() {
  const v = $("note-input").value.trim(); if (!v) return;
  current().notes.push({ id: uid(), ts: Date.now(), text: v, tag: currentTag });
  $("note-input").value = ""; save(); renderNotes();
}

function buildPrompt() {
  const s = current(); const fmt = $("gen-format").value; const tone = $("gen-tone").value; const angle = $("gen-angle").value.trim();
  const notes = s.notes.map((n) => `- [${n.tag}] ${n.text}`).join("\n");
  const tasks = {
    post: "Escribí un post de LinkedIn.",
    summary: "Escribí un resumen estructurado de la charla (ideas principales, datos y citas relevantes, acciones a seguir).",
    both: "Escribí primero un resumen estructurado de la charla y después un post de LinkedIn.",
  }[fmt];
  return `Te paso mis notas crudas de una charla. ${tasks}

Charla: ${s.title}${s.speaker ? `\nOrador/evento: ${s.speaker}` : ""}
Fecha: ${fmtDate(s.createdAt)}
Tono: ${tone}${angle ? `\nÁngulo del post: ${angle}` : ""}

Notas (con etiqueta de tipo):
${notes}

Reglas para el post de LinkedIn:
- En español, en primera persona, con una apertura que enganche en la primera línea.
- Máximo ~1300 caracteres, párrafos cortos, sin relleno ni frases hechas.
- 3 a 4 aprendizajes concretos, una reflexión personal y una pregunta final para generar conversación.
- Máximo 4 hashtags al final.
- No inventes datos ni citas que no estén en mis notas; si algo no está claro, omitilo.`;
}

async function generate() {
  const { apiKey, model } = state.settings;
  if (!apiKey) { $("settings").showModal(); return; }
  if (!current().notes.length) return toast("Agregá notas primero");
  $("output").value = "Generando…"; $("btn-generate").disabled = true;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "content-type": "application/json", "x-api-key": apiKey,
        "anthropic-version": "2023-06-01", "anthropic-dangerous-direct-browser-access": "true",
      },
      body: JSON.stringify({ model: model || "claude-sonnet-5-5", max_tokens: 1500, messages: [{ role: "user", content: buildPrompt() }] }),
    });
    const data = await r.json();
    if (!r.ok) throw new Error(data.error?.message || r.statusText);
    $("output").value = data.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  } catch (e) {
    $("output").value = `Error: ${e.message}\n\nPodés usar «Copiar prompt» y pegarlo en Claude.`;
  } finally { $("btn-generate").disabled = false; }
}

function exportMd() {
  const s = current();
  const md = `# ${s.title}\n${s.speaker ? `**${s.speaker}** · ` : ""}${fmtDate(s.createdAt)}\n\n` +
    s.notes.map((n) => `- **${TAGS[n.tag] || n.tag}** (${fmtTime(n.ts)}): ${n.text}`).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([md], { type: "text/markdown" }));
  a.download = `${s.title.replace(/[^\w\-]+/g, "_")}.md`; a.click();
}

const copy = async (text, msg) => { await navigator.clipboard.writeText(text); toast(msg); };

$("session-select").onchange = (e) => { state.currentId = e.target.value; save(); render(); };
$("btn-new").onclick = newSession;
$("meta-title").oninput = (e) => { current().title = e.target.value || "Charla sin título"; save(); };
$("meta-title").onchange = render;
$("meta-speaker").oninput = (e) => { current().speaker = e.target.value; save(); };
$("btn-delete-session").onclick = () => {
  if (!confirm("¿Eliminar esta charla y todas sus notas?")) return;
  state.sessions = state.sessions.filter((s) => s.id !== state.currentId);
  state.currentId = null; if (!state.sessions.length) return newSession(); save(); render();
};
$("tag-picker").onclick = (e) => {
  const b = e.target.closest(".chip"); if (!b) return;
  currentTag = b.dataset.tag;
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === b));
};
$("btn-add").onclick = addNote;
$("note-input").onkeydown = (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); addNote(); } };
$("btn-export").onclick = exportMd;
$("btn-copy-prompt").onclick = () => current().notes.length ? copy(buildPrompt(), "Prompt copiado") : toast("Agregá notas primero");
$("btn-generate").onclick = generate;
$("btn-copy-output").onclick = () => $("output").value && copy($("output").value, "Resultado copiado");
$("btn-tab").onclick = () => chrome.tabs.create({ url: chrome.runtime.getURL("panel.html") });
$("btn-settings").onclick = () => { $("set-key").value = state.settings.apiKey; $("set-model").value = state.settings.model; $("settings").showModal(); };
$("set-cancel").onclick = () => $("settings").close();
$("set-save").onclick = () => {
  state.settings.apiKey = $("set-key").value.trim();
  state.settings.model = $("set-model").value.trim() || "claude-sonnet-5-5";
  save(); $("settings").close(); toast("Ajustes guardados");
};
load();
