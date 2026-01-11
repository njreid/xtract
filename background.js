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
    console.log('Background: Injecting scripts into tab:', tabId);

    // Inject JSZip
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['lib/jszip.min.js']
    });

    // Inject dom-to-semantic-markdown
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['lib/dom-to-semantic-markdown.js']
    });

    // Inject content script
    await chrome.scripting.executeScript({
      target: { tabId: tabId },
      files: ['content.js']
    });

    // Inject toast CSS
    await chrome.scripting.insertCSS({
      target: { tabId: tabId },
      files: ['toast.css']
    });

    // Wait a moment for scripts to initialize
    await new Promise(resolve => setTimeout(resolve, 100));

    // Send message to start extraction
    console.log('Background: Sending extract message');
    await chrome.tabs.sendMessage(tabId, { action: 'extract' });
  } catch (error) {
    console.error('Background: Error injecting content script:', error);
  }
}
