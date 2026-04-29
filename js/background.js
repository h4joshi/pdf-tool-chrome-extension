// Service worker — opens the full workspace tab on a quick keyboard shortcut.
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus?.create({
    id: "open-pixel-forge",
    title: "Open Pixel Forge workspace",
    contexts: ["action"],
  });
});

chrome.contextMenus?.onClicked?.addListener?.((info) => {
  if (info.menuItemId === "open-pixel-forge") {
    chrome.tabs.create({ url: chrome.runtime.getURL("tab.html") });
  }
});
