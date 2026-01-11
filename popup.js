// Popup JavaScript for Xtract extension

document.getElementById('extract-btn').addEventListener('click', async () => {
  // Get the active tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  if (tab.id) {
    // Inject scripts and trigger extraction
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['lib/jszip.min.js']
      });

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['lib/dom-to-semantic-markdown.js']
      });

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        files: ['content.js']
      });

      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ['toast.css']
      });

      // Send message to start extraction
      await chrome.tabs.sendMessage(tab.id, { action: 'extract' });

      // Close popup
      window.close();
    } catch (error) {
      console.error('Error:', error);
      alert('Error extracting page. Make sure you have permission to access this page.');
    }
  }
});

document.getElementById('options-btn').addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
  window.close();
});
