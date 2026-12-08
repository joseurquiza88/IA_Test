chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: "save-selection",
    title: "Guardar selección en My Knowledge Hub",
    contexts: ["selection"]
  });
  chrome.contextMenus.create({
    id: "save-page",
    title: "Guardar esta página en My Knowledge Hub",
    contexts: ["page"]
  });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const item = {
    id: crypto.randomUUID(),
    title: tab?.title || "Contenido guardado",
    url: info.pageUrl || tab?.url || "",
    content: info.selectionText || "",
    category: "Otros",
    priority: "Media",
    status: "Pendiente",
    tags: [],
    notes: "",
    createdAt: new Date().toISOString()
  };
  await chrome.storage.local.set({ pendingItem: item });
  if (tab?.id) {
    chrome.action.openPopup().catch(() => {});
  }
});