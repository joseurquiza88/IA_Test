/* UI compartida por popup.html y dashboard.html.
   Regla de oro: todo acceso al DOM pasa por helpers que toleran elementos ausentes,
   porque cada pantalla tiene sólo una parte de los elementos. */
const $ = (id) => document.getElementById(id);
const on = (id, evt, fn) => $(id)?.addEventListener(evt, fn);
const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };
const IS_DASHBOARD = document.body.classList.contains("dashboard");

let records = [];
let settings = { ...KH.DEFAULT_SETTINGS };
let editingId = null;
let activeTab = "hoy";

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const fmtDate = (iso) => (iso ? new Date(iso).toLocaleDateString("es-AR", { day: "2-digit", month: "2-digit" }) : "");
const isWebUrl = (u) => /^https?:\/\//i.test(u || "");
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

/* ---------- carga y persistencia ---------- */
async function loadData() {
  const data = await chrome.storage.local.get(["records", "settings"]);
  const migrated = KH.migrateAll(data.records || []);
  records = migrated.records;
  settings = { ...KH.DEFAULT_SETTINGS, ...(data.settings || {}) };
  if (migrated.changed) await chrome.storage.local.set({ records });
  renderSettings();
  render();
}

async function persist() {
  await chrome.storage.local.set({ records });
  render();
}

/* ---------- formulario ---------- */
const FIELDS = ["title", "url", "notes", "category", "priority", "status", "tags"];

function fillSelect(id, values) {
  const el = $(id);
  if (el) values.forEach((v) => el.append(new Option(v, v)));
}

function fillForm(v) {
  FIELDS.forEach((f) => { if (v[f] !== undefined && $(f)) $(f).value = Array.isArray(v[f]) ? v[f].join(", ") : v[f]; });
}

function resetForm() {
  editingId = null;
  ["title", "url", "notes", "tags"].forEach((f) => { if ($(f)) $(f).value = ""; });
  if ($("priority")) $("priority").value = "Media";
  if ($("status")) $("status").value = "Pendiente";
  if ($("save")) $("save").textContent = "Guardar en mi biblioteca";
  if ($("cancelEdit")) $("cancelEdit").hidden = true;
}

function showMessage(text) { setText("message", text); }

async function save() {
  const title = $("title").value.trim();
  if (!title) return showMessage("Agregá un título para guardar.");
  const url = KH.normalizeUrl($("url").value);
  if (url === null) return showMessage("El enlace tiene que ser una dirección web (http o https).");

  const fields = { title, url, notes: $("notes").value, category: $("category").value, priority: $("priority").value, status: $("status").value, tags: $("tags").value };
  const now = new Date();
  const wasEditing = editingId !== null;
  if (wasEditing) records = records.map((r) => (r.id === editingId ? KH.updateRecord(r, fields, now) : r));
  else records.unshift(KH.createRecord(fields, now));

  resetForm();
  await persist();
  showMessage(wasEditing ? "Cambios guardados ✓" : "¡Guardado en tu biblioteca! 💜");
}

function startEdit(id) {
  const r = records.find((x) => x.id === id);
  if (!r) return;
  editingId = id;
  fillForm(r);
  if ($("save")) $("save").textContent = "Guardar cambios";
  if ($("cancelEdit")) $("cancelEdit").hidden = false;
  showMessage("Editando: cambiá lo que quieras y tocá «Guardar cambios».");
  window.scrollTo?.({ top: 0 });
}

/** Sólo en el popup: completa el formulario con la selección pendiente o con la pestaña activa. */
async function prefillFromContext() {
  const { pendingItem } = await chrome.storage.local.get("pendingItem");
  if (pendingItem) {
    fillForm({ title: pendingItem.title, url: KH.normalizeUrl(pendingItem.url) || "", notes: pendingItem.notes });
    await chrome.storage.local.remove("pendingItem");
    return;
  }
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) fillForm({ title: tab.title || "", url: KH.normalizeUrl(tab.url) || "" });
  } catch { /* sin pestaña activa: se deja el formulario vacío */ }
}

/* ---------- render ---------- */
function pills(r) {
  const tags = (r.tags || []).map((t) => `<span class="pill">#${esc(t)}</span>`).join("");
  return `<span class="pill">${esc(r.category)}</span><span class="pill">${esc(r.status)}</span>${tags}`;
}

function priorityPill(r) {
  return `<span class="pill ${r.priority === "Alta" ? "high" : r.priority === "Baja" ? "low" : ""}">${esc(r.priority)}</span>`;
}

function noteHtml(r) {
  if (!r.notes) return "";
  return `<p>${esc(r.notes.length > 280 ? r.notes.slice(0, 280) + "…" : r.notes)}</p>`;
}

function linkHtml(r) {
  return isWebUrl(r.url) ? `<a href="${esc(r.url)}" target="_blank" rel="noreferrer">${esc(KH.domainOf(r.url) || "Abrir página")} ↗</a>` : "";
}

const btn = (action, id, label, cls = "") => `<button class="${cls}" data-action="${action}" data-id="${esc(id)}">${label}</button>`;

function libraryCard(r) {
  const due = r.status !== "Leído" && r.nextReview ? `<span class="pill due">⏰ repasar ${fmtDate(r.nextReview)}</span>` : "";
  return `<article class="item">
    <div class="item-top"><h3>${esc(r.title)}</h3>${priorityPill(r)}</div>
    <div class="meta">${pills(r)}${due}</div>
    ${noteHtml(r)}${linkHtml(r)}
    <div class="actions">${r.status !== "Leído" ? btn("read", r.id, "✓ Leído") : ""}${btn("edit", r.id, "Editar")}${btn("delete", r.id, "Eliminar")}</div>
  </article>`;
}

function queueCard(r) {
  return `<article class="item">
    <div class="item-top"><h3>${esc(r.title)}</h3>${priorityPill(r)}</div>
    <div class="meta">${pills(r)}<span class="pill due">⏰ desde ${fmtDate(r.nextReview)}</span></div>
    ${noteHtml(r)}${linkHtml(r)}
    <div class="actions">${btn("read", r.id, "✓ Leído")}${btn("snooze", r.id, `Posponer ${plural(KH.nextSnoozeDays(r), "día", "días")}`)}${btn("edit", r.id, "Editar")}</div>
  </article>`;
}

function renderLibrary() {
  const root = $("items");
  if (!root) return;
  const q = ($("search")?.value || "").toLowerCase();
  const cat = $("filterCategory")?.value, pri = $("filterPriority")?.value, st = $("filterStatus")?.value;
  const filtered = records
    .filter((r) => (!cat || r.category === cat) && (!pri || r.priority === pri) && (!st || r.status === st))
    .filter((r) => [r.title, r.notes, (r.tags || []).join(" "), KH.domainOf(r.url)].join(" ").toLowerCase().includes(q))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  setText("count", String(records.length));
  root.innerHTML = filtered.length
    ? filtered.map(libraryCard).join("")
    : '<div class="empty">No hay guardados que coincidan.<br>Guardá una página o una selección para empezar ✨</div>';
}

function renderQueue() {
  const due = KH.dueQueue(records);
  setText("dueCount", String(due.length));
  const banner = $("dueBanner");
  if (banner) {
    banner.hidden = due.length === 0;
    setText("dueBannerText", `🔔 ${plural(due.length, "contenido", "contenidos")} para leer hoy`);
  }
  const root = $("queue");
  if (root) {
    root.innerHTML = due.length
      ? due.map(queueCard).join("")
      : '<div class="empty">No tenés nada pendiente para hoy 🎉<br>Lo que guardes como Pendiente va a aparecer acá cuando le toque.</div>';
  }
}

function renderCharts() {
  if (window.KHCharts) window.KHCharts.render(KH.computeStats(records));
}

function render() {
  renderLibrary();
  renderQueue();
  if (IS_DASHBOARD && activeTab === "analisis") renderCharts();
}

/* ---------- pestañas y ajustes (dashboard) ---------- */
function showTab(name) {
  if (!$("pane-" + name)) name = "hoy";
  activeTab = name;
  document.querySelectorAll(".pane").forEach((p) => { p.hidden = p.id !== "pane-" + name; });
  document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  if (location.hash !== "#" + name) history.replaceState(null, "", "#" + name);
  if (name === "analisis") renderCharts();
}

function buildHourSelect() {
  const el = $("reminderHour");
  if (el) for (let h = 0; h < 24; h++) el.append(new Option(`${String(h).padStart(2, "0")}:00`, String(h)));
}

function renderSettings() {
  if ($("reminderHour")) $("reminderHour").value = String(settings.reminderHour);
  if ($("notifications")) $("notifications").checked = !!settings.notifications;
}

async function saveSettings() {
  settings = { reminderHour: Number($("reminderHour").value), notifications: $("notifications").checked };
  await chrome.storage.local.set({ settings });
  setText("settingsMessage", "Recordatorio guardado ✓");
}

/* ---------- exportar ---------- */
function download(name, content, type) {
  const blob = new Blob([content], { type });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  URL.revokeObjectURL(a.href);
}

/* ---------- eventos ---------- */
function bind() {
  on("save", "click", save);
  on("cancelEdit", "click", () => { resetForm(); showMessage(""); });
  ["search", "filterCategory", "filterPriority", "filterStatus"].forEach((id) => on(id, "input", renderLibrary));
  on("exportCsv", "click", () => download("knowledge_hub_export.csv", KH.toCsv(records), "text/csv;charset=utf-8"));
  on("exportJson", "click", () => download("my-knowledge-hub-backup.json", JSON.stringify(records, null, 2), "application/json"));
  on("reminderHour", "change", saveSettings);
  on("notifications", "change", saveSettings);
  const openDash = (hash) => chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html" + hash) });
  on("openDashboard", "click", () => openDash(""));
  on("dueBanner", "click", () => openDash("#hoy"));

  // Una sola escucha para todos los botones de las tarjetas (se vuelven a dibujar en cada render).
  document.addEventListener("click", async (e) => {
    const tab = e.target.closest("[data-tab]");
    if (tab) return showTab(tab.dataset.tab);
    const b = e.target.closest("[data-action]");
    if (!b) return;
    const { action, id } = b.dataset;
    const now = new Date();
    if (action === "edit") return startEdit(id);
    if (action === "delete") {
      if (!window.confirm("¿Eliminar este guardado? No se puede deshacer.")) return;
      records = records.filter((r) => r.id !== id);
      if (editingId === id) resetForm();
    }
    if (action === "read") records = records.map((r) => (r.id === id ? KH.markRead(r, now) : r));
    if (action === "snooze") records = records.map((r) => (r.id === id ? KH.snooze(r, now) : r));
    await persist();
  });

  // Mantiene sincronizados popup, dashboard y service worker sin recargar.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local") return;
    if (changes.records) { records = KH.migrateAll(changes.records.newValue || []).records; render(); }
    if (changes.settings) { settings = { ...KH.DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) }; renderSettings(); }
  });
}

async function init() {
  fillSelect("category", KH.CATEGORIES);
  fillSelect("priority", KH.PRIORITIES);
  fillSelect("status", KH.STATUSES);
  fillSelect("filterCategory", KH.CATEGORIES);
  buildHourSelect();
  resetForm();
  bind();
  await loadData();
  if (IS_DASHBOARD) showTab(location.hash.slice(1) || "hoy");
  else await prefillFromContext();
}

init();
