// ==========================================
// MY KNOWLEDGE HUB
// Dashboard de conocimiento
// ==========================================

const $ = (id) => document.getElementById(id);

let records = [];

const COLORS = {
  purple: "#7856c8",
  purpleLight: "#b6a0df",
  green: "#53a68a",
  orange: "#e7a65b",
  pink: "#d77d9b",
  gray: "#b8b1c3",
  grid: "#eee9f6",
  text: "#716a7d"
};

// ==========================================
// INICIALIZACIÓN
// ==========================================

async function initDashboard() {
  try {
    const data = await chrome.storage.local.get("records");

    records = Array.isArray(data.records) ? data.records : [];

    populateCategoryFilter();
    renderDashboard();

    // Actualizar automáticamente si cambian los registros
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && changes.records) {
        records = Array.isArray(changes.records.newValue)
          ? changes.records.newValue
          : [];

        populateCategoryFilter();
        renderDashboard();
      }
    });

  } catch (error) {
    console.error("Error al cargar el dashboard:", error);

    $("summaryText").textContent =
      "No se pudieron cargar los datos de tu biblioteca.";
  }
}

// ==========================================
// FILTROS
// ==========================================

function populateCategoryFilter() {
  const select = $("categoryFilter");
  const selected = select.value;

  const categories = [
    ...new Set(
      records
        .map(r => r.category)
        .filter(Boolean)
    )
  ].sort((a, b) => a.localeCompare(b, "es"));

  select.innerHTML = '<option value="all">Todas las categorías</option>';

  categories.forEach(category => {
    const option = document.createElement("option");

    option.value = category;
    option.textContent = category;

    select.appendChild(option);
  });

  if (categories.includes(selected)) {
    select.value = selected;
  }
}

function getFilteredRecords() {
  const period = $("periodFilter").value;
  const category = $("categoryFilter").value;

  let filtered = [...records];

  if (category !== "all") {
    filtered = filtered.filter(r => r.category === category);
  }

  if (period !== "all") {
    const days = Number(period);

    const cutoff = new Date();

    cutoff.setDate(cutoff.getDate() - days);

    filtered = filtered.filter(r => {
      const date = getDate(r.createdAt);

      return date && date >= cutoff;
    });
  }

  return filtered;
}

// ==========================================
// UTILIDADES
// ==========================================

function getDate(value) {
  if (!value) return null;

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDate(date) {
  return date.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  });
}

function countBy(records, field, value) {
  return records.filter(r => r[field] === value).length;
}

function safeNumber(value) {
  return Number.isFinite(value) ? value : 0;
}

// ==========================================
// RENDER PRINCIPAL
// ==========================================

function renderDashboard() {
  const filtered = getFilteredRecords();

  renderMetrics(filtered);
  renderCategoryChart(filtered);
  renderEvolutionChart(filtered);
  renderStatusBreakdown(filtered);
  renderPriorityBreakdown(filtered);
  renderAgingBreakdown(filtered);
  renderSummary(filtered);

  $("lastUpdated").textContent =
    "Última actualización: " +
    new Date().toLocaleString("es-AR");
}

// ==========================================
// INDICADORES
// ==========================================

function renderMetrics(data) {
  $("totalMetric").textContent = data.length;

  $("pendingMetric").textContent =
    countBy(data, "status", "Pendiente");

  $("reviewMetric").textContent =
    countBy(data, "status", "En revisión");

  $("readMetric").textContent =
    countBy(data, "status", "Leído");
}

// ==========================================
// GRÁFICO: RECURSOS POR CATEGORÍA
// ==========================================

function renderCategoryChart(data) {
  const grouped = {};

  data.forEach(r => {
    const category = r.category || "Sin categoría";

    grouped[category] = (grouped[category] || 0) + 1;
  });

  const values = Object.entries(grouped)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8);

  drawHorizontalBars(
    "categoryChart",
    values
  );
}

// ==========================================
// GRÁFICO: EVOLUCIÓN MENSUAL
// ==========================================

function renderEvolutionChart(data) {
  const period = $("periodFilter").value;

  const grouped = {};

  const now = new Date();

  if (period === "30") {

    // Últimos 30 días
    for (let i = 29; i >= 0; i--) {
      const date = new Date(now);

      date.setDate(now.getDate() - i);

      const key = date.toISOString().slice(0, 10);

      grouped[key] = 0;
    }

    data.forEach(r => {
      const date = getDate(r.createdAt);

      if (!date) return;

      const key = date.toISOString().slice(0, 10);

      if (key in grouped) {
        grouped[key]++;
      }
    });

  } else {

    // Últimos 12 meses
    for (let i = 11; i >= 0; i--) {
      const date = new Date(
        now.getFullYear(),
        now.getMonth() - i,
        1
      );

      const key =
        date.getFullYear() + "-" +
        String(date.getMonth() + 1).padStart(2, "0");

      grouped[key] = 0;
    }

    data.forEach(r => {
      const date = getDate(r.createdAt);

      if (!date) return;

      const key =
        date.getFullYear() + "-" +
        String(date.getMonth() + 1).padStart(2, "0");

      if (key in grouped) {
        grouped[key]++;
      }
    });
  }

  const values = Object.entries(grouped).map(([key, total]) => {
    let label;

    if (period === "30") {
      const [year, month, day] = key.split("-");

      label = `${day}/${month}`;
    } else {
      const [year, month] = key.split("-");

      label = new Date(
        Number(year),
        Number(month) - 1,
        1
      ).toLocaleDateString("es-AR", {
        month: "short"
      });
    }

    return {
      label,
      value: total
    };
  });

  drawLineChart("evolutionChart", values);
}

// ==========================================
// GRÁFICO DE BARRAS HORIZONTALES
// ==========================================

function drawHorizontalBars(canvasId, values) {
  const canvas = $(canvasId);

  if (!canvas) return;

  const ctx = prepareCanvas(canvas);

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  ctx.clearRect(0, 0, width, height);

  if (!values.length) {
    drawEmpty(ctx, width, height);
    return;
  }

  const left = 115;
  const right = 35;
  const top = 12;
  const bottom = 12;

  const chartWidth = width - left - right;
  const rowHeight =
    (height - top - bottom) / values.length;

  const maxValue = Math.max(
    1,
    ...values.map(v => v[1])
  );

  values.forEach(([label, value], index) => {
    const y = top + index * rowHeight;

    ctx.font = "11px Arial";
    ctx.fillStyle = COLORS.text;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";

    let displayLabel = label;

    if (displayLabel.length > 17) {
      displayLabel = displayLabel.slice(0, 16) + "…";
    }

    ctx.fillText(
      displayLabel,
      left - 10,
      y + rowHeight / 2
    );

    const barWidth =
      (value / maxValue) * chartWidth;

    ctx.fillStyle = "#f0edf5";

    ctx.fillRect(
      left,
      y + rowHeight * 0.25,
      chartWidth,
      rowHeight * 0.5
    );

    ctx.fillStyle = COLORS.purple;

    ctx.beginPath();

    ctx.roundRect(
      left,
      y + rowHeight * 0.25,
      barWidth,
      rowHeight * 0.5,
      5
    );

    ctx.fill();

    ctx.fillStyle = COLORS.text;
    ctx.textAlign = "left";

    ctx.fillText(
      value,
      left + barWidth + 7,
      y + rowHeight / 2
    );
  });
}

// ==========================================
// GRÁFICO DE LÍNEA
// ==========================================

function drawLineChart(canvasId, values) {
  const canvas = $(canvasId);

  if (!canvas) return;

  const ctx = prepareCanvas(canvas);

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  ctx.clearRect(0, 0, width, height);

  if (!values.length) {
    drawEmpty(ctx, width, height);
    return;
  }

  const left = 35;
  const right = 15;
  const top = 20;
  const bottom = 38;

  const chartWidth = width - left - right;
  const chartHeight = height - top - bottom;

  const maxValue = Math.max(
    1,
    ...values.map(v => v.value)
  );

  // Líneas de referencia
  ctx.strokeStyle = COLORS.grid;
  ctx.lineWidth = 1;

  for (let i = 0; i <= 4; i++) {
    const y = top + (chartHeight / 4) * i;

    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(width - right, y);
    ctx.stroke();
  }

  const points = values.map((item, index) => {
    const x = values.length === 1
      ? left + chartWidth / 2
      : left + (chartWidth / (values.length - 1)) * index;

    const y =
      top + chartHeight -
      (item.value / maxValue) * chartHeight;

    return {
      x,
      y,
      value: item.value,
      label: item.label
    };
  });

  // Línea principal
  ctx.beginPath();

  points.forEach((point, index) => {
    if (index === 0) {
      ctx.moveTo(point.x, point.y);
    } else {
      ctx.lineTo(point.x, point.y);
    }
  });

  ctx.strokeStyle = COLORS.purple;
  ctx.lineWidth = 3;
  ctx.stroke();

  // Puntos y etiquetas
  points.forEach((point, index) => {
    ctx.beginPath();

    ctx.arc(point.x, point.y, 4, 0, Math.PI * 2);

    ctx.fillStyle = COLORS.purple;
    ctx.fill();

    ctx.fillStyle = COLORS.text;
    ctx.font = "10px Arial";
    ctx.textAlign = "center";

    ctx.fillText(
      point.value,
      point.x,
      point.y - 10
    );

    // Mostrar etiquetas espaciadas
    if (
      index === 0 ||
      index === points.length - 1 ||
      index % Math.ceil(points.length / 6) === 0
    ) {
      ctx.fillStyle = COLORS.text;

      ctx.fillText(
        point.label,
        point.x,
        height - 12
      );
    }
  });
}

// ==========================================
// PREPARAR CANVAS
// ==========================================

function prepareCanvas(canvas) {
  const ctx = canvas.getContext("2d");

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  const ratio = window.devicePixelRatio || 1;

  canvas.width = width * ratio;
  canvas.height = height * ratio;

  ctx.setTransform(
    ratio,
    0,
    0,
    ratio,
    0,
    0
  );

  return ctx;
}

function drawEmpty(ctx, width, height) {
  ctx.fillStyle = COLORS.text;
  ctx.font = "12px Arial";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  ctx.fillText(
    "Todavía no hay datos para mostrar",
    width / 2,
    height / 2
  );
}

// ==========================================
// DISTRIBUCIONES
// ==========================================

function renderBreakdown(elementId, items, colors) {
  const root = $(elementId);

  root.innerHTML = "";

  const total = items.reduce(
    (sum, item) => sum + item.value,
    0
  );

  if (total === 0) {
    root.innerHTML =
      '<div class="empty-state">No hay recursos para mostrar.</div>';

    return;
  }

  items.forEach((item, index) => {
    const percentage =
      (item.value / total) * 100;

    const row = document.createElement("div");

    row.className = "breakdown-row";

    row.innerHTML = `
      <div class="breakdown-info">
        <span>${escapeHTML(item.label)}</span>
        <strong>${item.value} (${percentage.toFixed(1)}%)</strong>
      </div>

      <div class="progress-track">
        <div
          class="progress-fill"
          style="
            width: ${percentage}%;
            background: ${colors[index]};
          "
        ></div>
      </div>
    `;

    root.appendChild(row);
  });
}

function renderStatusBreakdown(data) {
  const items = [
    {
      label: "Pendiente",
      value: countBy(data, "status", "Pendiente")
    },
    {
      label: "En revisión",
      value: countBy(data, "status", "En revisión")
    },
    {
      label: "Leído",
      value: countBy(data, "status", "Leído")
    }
  ];

  renderBreakdown(
  "priorityBreakdown",
  items,
  [
    COLORS.pink,
    COLORS.orange,
    COLORS.gray,
    COLORS.purpleLight
  ]
);
}

function renderPriorityBreakdown(data) {
  const items = [
    {
      label: "Alta",
      value: countBy(data, "priority", "Alta")
    },
    {
      label: "Media",
      value: countBy(data, "priority", "Media")
    },
    {
      label: "Baja",
      value: countBy(data, "priority", "Baja")
    },
    {
      label: "Sin prioridad",
      value: countBy(data, "priority", "Sin prioridad")
    },
  ];

  renderBreakdown(
    "priorityBreakdown",
    items,
    [COLORS.pink, COLORS.orange, COLORS.gray]
  );
}

// ==========================================
// ANTIGÜEDAD DE RECURSOS PENDIENTES
// ==========================================

function renderAgingBreakdown(data) {
  const now = new Date();

  const pending = data.filter(
    r => r.status === "Pendiente"
  );

  const buckets = [
    { label: "Hasta 7 días", value: 0 },
    { label: "8 a 30 días", value: 0 },
    { label: "31 a 60 días", value: 0 },
    { label: "Más de 60 días", value: 0 },
    { label: "Sin fecha válida", value: 0 }
  ];

  pending.forEach(r => {
    const date = getDate(r.createdAt);

    if (!date) {
      buckets[4].value++;
      return;
    }

    const days = Math.max(
      0,
      Math.floor(
        (now - date) / (1000 * 60 * 60 * 24)
      )
    );

    if (days <= 7) {
      buckets[0].value++;
    } else if (days <= 30) {
      buckets[1].value++;
    } else if (days <= 60) {
      buckets[2].value++;
    } else {
      buckets[3].value++;
    }
  });

  renderBreakdown(
    "agingBreakdown",
    buckets,
    [
      COLORS.green,
      COLORS.purpleLight,
      COLORS.orange,
      COLORS.pink,
      COLORS.gray
    ]
  );
}

// ==========================================
// RESUMEN AUTOMÁTICO
// ==========================================

function renderSummary(data) {
  if (!data.length) {
    $("summaryText").textContent =
      "Todavía no hay recursos para analizar. Guardá algunos contenidos y empezá a construir tu biblioteca.";

    return;
  }

  const categories = {};

  data.forEach(r => {
    const category = r.category || "Sin categoría";

    categories[category] =
      (categories[category] || 0) + 1;
  });

  const topCategory = Object.entries(categories)
    .sort((a, b) => b[1] - a[1])[0];

  const read = countBy(data, "status", "Leído");
  const pending = countBy(data, "status", "Pendiente");

  const readPercentage =
    data.length > 0
      ? ((read / data.length) * 100).toFixed(1)
      : 0;

  $("summaryText").textContent =
    `Tu categoría más utilizada es ${topCategory[0]}, ` +
    `con ${topCategory[1]} recursos. ` +
    `Tenés ${pending} recursos pendientes y ` +
    `${read} leídos. El ${readPercentage}% de los recursos ` +
    `de este período ya fue revisado.`;
}

// ==========================================
// SEGURIDAD: TEXTO HTML
// ==========================================

function escapeHTML(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    char => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]
  );
}

// ==========================================
// EVENTOS
// ==========================================

$("periodFilter").addEventListener(
  "change",
  renderDashboard
);

$("categoryFilter").addEventListener(
  "change",
  renderDashboard
);

$("refreshBtn").addEventListener(
  "click",
  async () => {
    const data = await chrome.storage.local.get("records");

    records = Array.isArray(data.records)
      ? data.records
      : [];

    populateCategoryFilter();
    renderDashboard();
  }
);

$("libraryBtn").addEventListener(
  "click",
  () => {
    chrome.tabs.create({
      url: chrome.runtime.getURL("library.html")
    });
  }
);

// Redibujar gráficos cuando cambia el tamaño de la ventana
window.addEventListener("resize", () => {
  renderDashboard();
});

// Iniciar
initDashboard();