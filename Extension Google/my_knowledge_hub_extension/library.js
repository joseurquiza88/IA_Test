
const $ = id => document.getElementById(id);

let records = [];

async function load() {
  const data = await chrome.storage.local.get("records");
  records = data.records || [];

  const categories = [...new Set(records.map(r => r.category).filter(Boolean))];

  categories.forEach(category => {
    const option = document.createElement("option");
    option.value = category;
    option.textContent = category;
    $("filterCategory").append(option);
  });

  render();
}

function safe(value) {
  return String(value || "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

function render() {
  const q = $("search").value.toLowerCase();
  const cat = $("filterCategory").value;
  const pri = $("filterPriority").value;
  const st = $("filterStatus").value;

  const filtered = records.filter(r =>
    (!cat || r.category === cat) &&
    (!pri || r.priority === pri) &&
    (!st || r.status === st) &&
    [r.title, r.content, r.notes, (r.tags || []).join(" ")]
      .join(" ")
      .toLowerCase()
      .includes(q)
  );

  $("count").textContent = records.length;

  const root = $("items");
  root.innerHTML = "";

  if (!filtered.length) {
    root.innerHTML = `
      <div class="empty">
        Todavía no hay elementos que coincidan.
        <br>Guardá una página para empezar ✨
      </div>`;
    return;
  }

  filtered.sort((a, b) =>
    new Date(b.createdAt) - new Date(a.createdAt)
  ).forEach(r => {
    const el = document.createElement("article");
    el.className = "item";

    el.innerHTML = `
      <div class="item-top">
        <h3>${safe(r.title)}</h3>
        <span class="pill ${r.priority === "Alta" ? "high" : r.priority === "Baja" ? "low" : ""}">
          ${safe(r.priority || "Sin prioridad")}
        </span>
      </div>

      <div class="meta">
        <span class="pill">${safe(r.category)}</span>
        <span class="pill">${safe(r.status)}</span>
        ${(r.tags || []).map(t => `<span class="pill">#${safe(t)}</span>`).join("")}
      </div>

      ${r.content ? `<p>${safe(r.content.slice(0, 280))}${r.content.length > 280 ? "…" : ""}</p>` : ""}
      ${r.notes ? `<p><b>Nota:</b> ${safe(r.notes)}</p>` : ""}
      ${r.url ? `<a href="${safe(r.url)}" target="_blank" rel="noreferrer">Abrir página ↗</a>` : ""}

      <div class="actions">
        <button data-edit="${safe(r.id)}">Editar</button>
        <button data-delete="${safe(r.id)}">Eliminar</button>
      </div>
    `;

    root.append(el);
  });

  root.querySelectorAll("[data-delete]").forEach(button => {
    button.onclick = async () => {
      if (!confirm("¿Querés eliminar este recurso?")) return;

      records = records.filter(r => r.id !== button.dataset.delete);
      await persist();
    };
  });

  root.querySelectorAll("[data-edit]").forEach(button => {
    button.onclick = () => {
      chrome.tabs.create({
        url: chrome.runtime.getURL("popup.html")
      });
    };
  });
}

async function persist() {
  await chrome.storage.local.set({ records });
  render();
}

["search", "filterCategory", "filterPriority", "filterStatus"]
  .forEach(id => $(id).addEventListener("input", render));

$("backDashboard").addEventListener("click", () => {
  chrome.tabs.create({
    url: chrome.runtime.getURL("dashboard.html")
  });
});

function download(name, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = name;
  a.click();

  URL.revokeObjectURL(url);
}

$("exportJson").onclick = () => {
  download(
    "my-knowledge-hub-backup.json",
    JSON.stringify(records, null, 2),
    "application/json"
  );
};

$("exportCsv").onclick = () => {
  const cols = [
    "title", "content", "url", "category",
    "priority", "status", "tags", "notes", "createdAt"
  ];

  const esc = value =>
    '"' + String(Array.isArray(value) ? value.join(", ") : value ?? "")
      .replace(/"/g, '""') + '"';

  const csv = [
    cols.join(","),
    ...records.map(r => cols.map(c => esc(r[c])).join(","))
  ].join("\n");

  download(
    "my-knowledge-hub.csv",
    "\uFEFF" + csv,
    "text/csv;charset=utf-8"
  );
};

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === "local" && changes.records) {
    records = changes.records.newValue || [];
    render();
  }
});

load();
