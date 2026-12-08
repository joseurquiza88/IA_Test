/* Gráficos del dashboard (Chart.js se carga localmente desde vendor/). */
(function () {
  const charts = {};
  const PURPLES = ["#7856c8", "#9676d5", "#b9a3e6", "#5a3e9b", "#d6c9f0", "#3f2a73", "#c2557f"];
  const STATUS_COLORS = { "Pendiente": "#e5a93b", "En revisión": "#9676d5", "Leído": "#4aa37a" };
  const dm = (iso) => { const [, m, d] = iso.split("-"); return `${d}/${m}`; };
  const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };

  if (typeof Chart !== "undefined") {
    Chart.defaults.font.family = "Inter, 'Segoe UI', Arial, sans-serif";
    Chart.defaults.font.size = 11;
    Chart.defaults.color = "#625a70";
  }

  function draw(id, config) {
    const el = document.getElementById(id);
    if (!el || typeof Chart === "undefined") return;
    if (charts[id]) charts[id].destroy();
    charts[id] = new Chart(el, config);
  }

  const horizontal = (labels, data) => ({
    type: "bar",
    data: { labels, datasets: [{ data, backgroundColor: "#7856c8", borderRadius: 4 }] },
    options: { indexAxis: "y", responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { x: { beginAtZero: true, ticks: { precision: 0 } } } },
  });

  function render(stats) {
    set("kpiTotal", String(stats.total));
    set("kpiPending", String(stats.status["Pendiente"] + stats.status["En revisión"]));
    set("kpiRead", `${Math.round(stats.readRatio * 100)}%`);
    set("kpiDue", String(stats.dueToday));
    const empty = stats.total === 0;
    document.getElementById("chartsEmpty").hidden = !empty;
    document.getElementById("chartsGrid").hidden = empty;
    if (empty) return;

    draw("chartCategory", horizontal(stats.byCategory.map((x) => x.label), stats.byCategory.map((x) => x.value)));
    draw("chartTags", horizontal(stats.topTags.map((x) => "#" + x.label), stats.topTags.map((x) => x.value)));

    draw("chartWeek", {
      type: "bar",
      data: {
        labels: stats.byWeek.labels.map(dm),
        datasets: [
          { label: "Guardados", data: stats.byWeek.saved, backgroundColor: "#9676d5", borderRadius: 4 },
          { label: "Leídos", data: stats.byWeek.read, backgroundColor: "#4aa37a", borderRadius: 4 },
        ],
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } },
    });

    const statuses = Object.keys(stats.status);
    draw("chartStatus", {
      type: "doughnut",
      data: { labels: statuses, datasets: [{ data: statuses.map((s) => stats.status[s]), backgroundColor: statuses.map((s) => STATUS_COLORS[s] || PURPLES[0]), borderWidth: 0 }] },
      options: { responsive: true, maintainAspectRatio: false, cutout: "62%", plugins: { legend: { position: "bottom" } } },
    });
  }

  window.KHCharts = { render };
})();
