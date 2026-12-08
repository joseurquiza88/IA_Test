// Service worker (Manifest V3). Los listeners se registran en el nivel superior para que
// Chrome pueda despertar el worker cuando ocurre cada evento.
importScripts("core.js");

const ALARM_DAILY = "daily-review"; // notificación diaria a la hora elegida
const ALARM_BADGE = "badge-refresh"; // refresca el contador del ícono cada hora (cambia al pasar la medianoche)

async function getState() {
  const { records = [], settings } = await chrome.storage.local.get(["records", "settings"]);
  return { records, settings: { ...KH.DEFAULT_SETTINGS, ...settings } };
}

async function refreshBadge() {
  const { records } = await getState();
  const n = KH.dueQueue(records).length;
  await chrome.action.setBadgeText({ text: n ? String(n) : "" });
  await chrome.action.setBadgeBackgroundColor({ color: "#7856c8" });
}

async function scheduleAlarms() {
  const { settings } = await getState();
  await chrome.alarms.create(ALARM_DAILY, { when: KH.nextAlarmTime(settings.reminderHour).getTime(), periodInMinutes: 24 * 60 });
  await chrome.alarms.create(ALARM_BADGE, { periodInMinutes: 60 });
}

async function migrateStorage() {
  const { records = [] } = await chrome.storage.local.get("records");
  const m = KH.migrateAll(records);
  if (m.changed) await chrome.storage.local.set({ records: m.records });
}

async function notifyDue() {
  const { records, settings } = await getState();
  const n = KH.dueQueue(records).length;
  if (!n || !settings.notifications) return;
  chrome.notifications.create("daily-review", {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "My Knowledge Hub",
    message: n === 1 ? "Tenés 1 contenido para leer hoy." : `Tenés ${n} contenidos para leer hoy.`,
  });
}

async function setup() {
  await migrateStorage();
  await scheduleAlarms();
  await refreshBadge();
}

chrome.runtime.onInstalled.addListener(async () => {
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({ id: "save-selection", title: "Guardar selección en My Knowledge Hub", contexts: ["selection"] });
  chrome.contextMenus.create({ id: "save-page", title: "Guardar esta página en My Knowledge Hub", contexts: ["page"] });
  await setup();
});

chrome.runtime.onStartup.addListener(setup);

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === ALARM_DAILY) await notifyDue();
  await refreshBadge();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes.records) refreshBadge();
  if (changes.settings) scheduleAlarms();
});

chrome.notifications.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL("dashboard.html#hoy") });
});

// El texto seleccionado va a "Notas": ahora es el único campo de texto libre.
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const pendingItem = {
    title: tab?.title || "Contenido guardado",
    url: info.pageUrl || tab?.url || "",
    notes: info.selectionText || "",
  };
  await chrome.storage.local.set({ pendingItem });
  if (tab?.id) chrome.action.openPopup().catch(() => {});
});
