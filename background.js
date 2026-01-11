// Background service worker for Xtract extension

// Note: Toolbar icon click is handled by popup.html
// This service worker only handles the keyboard shortcut

// Handle keyboard shortcut
chrome.commands.onCommand.addListener(async (command) => {
  if (command === 'extract-page') {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab.id) {
      await extractPage(tab.id);
    }
  }
});

// Function to inject content script and trigger extraction
async function extractPage(tabId) {
  try {
    // Inject the content script if not already injected
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['lib/jszip.min.js']
    });

    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['lib/dom-to-semantic-markdown.js']
    });

    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['content.js']
    });

    // Inject toast CSS
    await chrome.scripting.insertCSS({
      target: { tabId: tabId },
      files: ['toast.css']
    });

    // Send message to start extraction
    await chrome.tabs.sendMessage(tabId, { action: 'extract' });
  } catch (error) {
    console.error('Error injecting content script:', error);
  }
}
