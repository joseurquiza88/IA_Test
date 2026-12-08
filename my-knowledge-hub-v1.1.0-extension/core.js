/**
 * My Knowledge Hub — lógica pura (sin DOM ni chrome.*).
 * Se carga igual en el popup, el dashboard, el service worker (importScripts) y en los tests (require).
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.KH = factory();
})(typeof self !== "undefined" ? self : globalThis, function () {
  "use strict";

  const CATEGORIES = ["Data Analytics", "SQL", "Power BI", "Python", "Inteligencia Artificial", "Machine Learning", "Búsqueda laboral", "Cursos y capacitaciones", "LinkedIn y networking", "Ideas y proyectos", "Otros"];
  const PRIORITIES = ["Alta", "Media", "Baja"];
  const STATUSES = ["Pendiente", "En revisión", "Leído"];

  // Repaso espaciado: cada vez que posponés un contenido, el próximo recordatorio se espacia más.
  const REVIEW_INTERVALS = [1, 3, 7, 14, 30];
  // Primer recordatorio según prioridad (en días desde que lo guardaste).
  const FIRST_REVIEW_DAYS = { Alta: 1, Media: 3, Baja: 7 };
  const PRIORITY_RANK = { Alta: 0, Media: 1, Baja: 2 };
  const DEFAULT_SETTINGS = { reminderHour: 9, notifications: true };

  // Esquema del CSV: es un contrato con Power BI. Si lo cambiás, subí la versión mayor.
  const CSV_COLUMNS = ["id", "title", "url", "domain", "category", "priority", "status", "tags", "notes", "created_at", "created_date", "week_start", "next_review", "read_date", "review_count"];

  /* ---------- fechas (hora local) ---------- */
  const pad = (n) => String(n).padStart(2, "0");
  const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const addDays = (date, n) => { const d = new Date(date); d.setDate(d.getDate() + n); return d; };
  const endOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
  /** Lunes de la semana de `d`, a las 00:00 locales. */
  const weekStart = (d) => {
    const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
    return x;
  };
  /** Próxima vez que el reloj marca `hour`:00 (hoy si todavía no pasó, si no mañana). */
  function nextAlarmTime(hour, now = new Date()) {
    const t = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, 0, 0, 0);
    return t.getTime() <= now.getTime() ? addDays(t, 1) : t;
  }

  /* ---------- helpers de datos ---------- */
  function makeId() {
    const c = globalThis.crypto;
    return c && c.randomUUID ? c.randomUUID() : "id-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  /** Acepta "a, b" o ["a","b"]; devuelve minúsculas, sin # y sin repetidos. */
  function parseTags(input) {
    const list = Array.isArray(input) ? input : String(input || "").split(",");
    const seen = new Set();
    for (const t of list) {
      const tag = String(t).trim().replace(/^#+/, "").toLowerCase();
      if (tag) seen.add(tag);
    }
    return [...seen];
  }

  /** "" si está vacío, URL normalizada si es http(s), null si es inválida (p. ej. javascript:). */
  function normalizeUrl(raw) {
    const v = String(raw || "").trim();
    if (!v) return "";
    try { const u = new URL(v); if (/^https?:$/.test(u.protocol)) return u.href; } catch { /* sigue */ }
    try { const u = new URL("https://" + v); if (u.hostname.includes(".")) return u.href; } catch { /* sigue */ }
    return null;
  }

  function domainOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
  }

  /* ---------- registros ---------- */
  function createRecord(f, now = new Date(), id = makeId()) {
    const priority = PRIORITIES.includes(f.priority) ? f.priority : "Media";
    const status = STATUSES.includes(f.status) ? f.status : "Pendiente";
    const read = status === "Leído";
    return {
      id,
      title: String(f.title || "").trim(),
      url: f.url || "",
      category: CATEGORIES.includes(f.category) ? f.category : "Otros",
      priority,
      status,
      tags: parseTags(f.tags),
      notes: String(f.notes || "").trim(),
      createdAt: now.toISOString(),
      reviewStep: 0,
      reviewCount: 0,
      nextReview: read ? null : addDays(now, FIRST_REVIEW_DAYS[priority]).toISOString(),
      readAt: read ? now.toISOString() : null,
    };
  }

  /** Cambia el estado y mantiene coherente la agenda de repaso. */
  function withStatus(r, status, now = new Date()) {
    if (status === r.status) return r;
    if (status === "Leído") return { ...r, status, nextReview: null, readAt: now.toISOString() };
    if (r.status === "Leído") {
      // Reabrir un contenido leído: vuelve a la cola desde el primer intervalo.
      return { ...r, status, readAt: null, reviewStep: 0, nextReview: addDays(now, FIRST_REVIEW_DAYS[r.priority] || 3).toISOString() };
    }
    return { ...r, status };
  }

  function updateRecord(old, f, now = new Date()) {
    const merged = {
      ...old,
      title: String(f.title ?? old.title).trim(),
      url: f.url ?? old.url,
      category: CATEGORIES.includes(f.category) ? f.category : old.category,
      priority: PRIORITIES.includes(f.priority) ? f.priority : old.priority,
      tags: f.tags === undefined ? old.tags : parseTags(f.tags),
      notes: String(f.notes ?? old.notes).trim(),
    };
    return withStatus(merged, STATUSES.includes(f.status) ? f.status : old.status, now);
  }

  /**
   * Lleva un registro guardado con la versión 1.0 (con `content`) al modelo actual:
   * "Texto o resumen" se fusiona con "Notas" y se agrega la agenda de repaso. Es idempotente.
   */
  function migrateRecord(r, now = new Date()) {
    const out = { ...r };
    if ("content" in out) {
      const parts = [out.content, out.notes].map((s) => String(s || "").trim()).filter(Boolean);
      out.notes = [...new Set(parts)].join("\n\n");
      delete out.content;
    }
    out.notes = String(out.notes || "");
    out.tags = parseTags(out.tags);
    out.reviewStep ??= 0;
    out.reviewCount ??= 0;
    if (out.status === "Leído") {
      out.nextReview ??= null;
      out.readAt ??= null;
    } else if (!out.nextReview) {
      out.nextReview = addDays(new Date(out.createdAt || now), FIRST_REVIEW_DAYS[out.priority] || 3).toISOString();
    }
    return out;
  }

  function migrateAll(records, now = new Date()) {
    const migrated = (records || []).map((r) => migrateRecord(r, now));
    return { records: migrated, changed: JSON.stringify(migrated) !== JSON.stringify(records || []) };
  }

  /* ---------- cola de repaso ---------- */
  /** Vence hoy (o antes) y todavía no está leído. */
  function isDue(r, now = new Date()) {
    return r.status !== "Leído" && !!r.nextReview && Date.parse(r.nextReview) <= endOfDay(now).getTime();
  }

  /** "Lo que hoy te toca leer": primero prioridad alta, luego lo que más tiempo lleva esperando. */
  function dueQueue(records, now = new Date()) {
    return records
      .filter((r) => isDue(r, now))
      .sort((a, b) => (PRIORITY_RANK[a.priority] ?? 1) - (PRIORITY_RANK[b.priority] ?? 1) || Date.parse(a.nextReview) - Date.parse(b.nextReview));
  }

  /** Días que se va a posponer la próxima vez que se toque "Posponer". */
  function nextSnoozeDays(r) {
    return REVIEW_INTERVALS[Math.min(r.reviewStep || 0, REVIEW_INTERVALS.length - 1)];
  }

  function snooze(r, now = new Date()) {
    return {
      ...r,
      nextReview: addDays(now, nextSnoozeDays(r)).toISOString(),
      reviewStep: Math.min((r.reviewStep || 0) + 1, REVIEW_INTERVALS.length - 1),
      reviewCount: (r.reviewCount || 0) + 1,
    };
  }

  function markRead(r, now = new Date()) {
    return { ...withStatus(r, "Leído", now), reviewCount: (r.reviewCount || 0) + 1 };
  }

  /* ---------- estadísticas para el dashboard ---------- */
  function computeStats(records, now = new Date(), weeks = 8) {
    const tally = (keys) => { const m = new Map(); keys.forEach((k) => m.set(k, (m.get(k) || 0) + 1)); return m; };
    const ranked = (m, limit) => [...m]
      .map(([label, value]) => ({ label, value }))
      .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label, "es"))
      .slice(0, limit);

    const status = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    records.forEach((r) => { if (r.status in status) status[r.status]++; });

    const first = weekStart(now);
    const labels = Array.from({ length: weeks }, (_, i) => ymd(addDays(first, -7 * (weeks - 1 - i))));
    const saved = Object.fromEntries(labels.map((k) => [k, 0]));
    const read = { ...saved };
    records.forEach((r) => {
      const k = ymd(weekStart(new Date(r.createdAt)));
      if (k in saved) saved[k]++;
      if (r.readAt) { const kr = ymd(weekStart(new Date(r.readAt))); if (kr in read) read[kr]++; }
    });

    return {
      total: records.length,
      dueToday: dueQueue(records, now).length,
      status,
      readRatio: records.length ? status["Leído"] / records.length : 0,
      byCategory: ranked(tally(records.map((r) => r.category)), 20),
      topTags: ranked(tally(records.flatMap((r) => r.tags || [])), 10),
      byWeek: { labels, saved: labels.map((k) => saved[k]), read: labels.map((k) => read[k]) },
    };
  }

  /* ---------- exportación ---------- */
  function toCsv(records) {
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = records.map((r) => {
      const created = new Date(r.createdAt);
      const row = {
        id: r.id,
        title: r.title,
        url: r.url || "",
        domain: domainOf(r.url),
        category: r.category,
        priority: r.priority,
        status: r.status,
        tags: (r.tags || []).join("|"),
        notes: r.notes || "",
        created_at: r.createdAt,
        created_date: ymd(created),
        week_start: ymd(weekStart(created)),
        next_review: r.nextReview ? ymd(new Date(r.nextReview)) : "",
        read_date: r.readAt ? ymd(new Date(r.readAt)) : "",
        review_count: r.reviewCount || 0,
      };
      return CSV_COLUMNS.map((c) => q(row[c])).join(",");
    });
    // BOM UTF-8: Excel y Power BI leen bien tildes y ñ.
    return "\uFEFF" + [CSV_COLUMNS.join(","), ...rows].join("\r\n");
  }

  return {
    CATEGORIES, PRIORITIES, STATUSES, REVIEW_INTERVALS, FIRST_REVIEW_DAYS, DEFAULT_SETTINGS, CSV_COLUMNS,
    ymd, addDays, weekStart, endOfDay, nextAlarmTime,
    parseTags, normalizeUrl, domainOf,
    createRecord, updateRecord, withStatus, migrateRecord, migrateAll,
    isDue, dueQueue, nextSnoozeDays, snooze, markRead,
    computeStats, toCsv,
  };
});
