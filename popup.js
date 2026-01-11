// Popup JavaScript for Xtract extension

document.getElementById('extract-btn').addEventListener('click', async () => {
  // Get the active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (!tab || !tab.id) {
    alert('No active tab found');
    return;
  }

  // Check if URL is restricted
  if (tab.url && (
    tab.url.startsWith('chrome://') ||
    tab.url.startsWith('chrome-extension://') ||
    tab.url.startsWith('edge://') ||
    tab.url.startsWith('about:')
  )) {
    alert('Cannot extract from browser internal pages');
    return;
  }

  try {
    console.log('Injecting scripts into tab:', tab.id);

    // Inject JSZip
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['lib/jszip.min.js']
    });
    console.log('JSZip injected');

    // Inject dom-to-semantic-markdown
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['lib/dom-to-semantic-markdown.js']
    });
    console.log('dom-to-semantic-markdown injected');

    // Inject content script
    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: ['content.js']
    });
    console.log('content.js injected');

    // Inject CSS
    await chrome.scripting.insertCSS({
      target: { tabId: tab.id },
      files: ['toast.css']
    });
    console.log('toast.css injected');

    // Wait a moment for scripts to initialize
    await new Promise(resolve => setTimeout(resolve, 100));

    // Send message to start extraction
    console.log('Sending extract message');
    await chrome.tabs.sendMessage(tab.id, { action: 'extract' });

    // Close popup
    window.close();
  } catch (error) {
    console.error('Injection error:', error);
    alert(`Error: ${error.message}\n\nCheck console for details.`);
  }
});

document.getElementById('options-btn').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});
