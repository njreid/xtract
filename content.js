// Content script for Xtract - extracts page to markdown with media

// Prevent multiple injections
if (window.xtractLoaded) {
  console.log('Xtract content script already loaded');
} else {
  window.xtractLoaded = true;
  console.log('Xtract content script loading...');
}

// Toast UI functions
let toastElement = null;

function showToast(message, isError = false) {
  if (!toastElement) {
    toastElement = document.createElement('div');
    toastElement.className = 'xtract-toast';
    document.body.appendChild(toastElement);
  }

  toastElement.textContent = message;
  toastElement.className = isError ? 'xtract-toast xtract-toast-error' : 'xtract-toast';
  toastElement.style.display = 'block';
}

function hideToast(delay = 2000) {
  setTimeout(() => {
    if (toastElement) {
      toastElement.style.display = 'none';
    }
  }, delay);
}

// Load configuration for current domain
async function loadConfig() {
  const hostname = window.location.hostname;

  try {
    const result = await chrome.storage.sync.get(['domains', 'defaults']);
    const domains = result.domains || {};
    const defaults = result.defaults || {
      rootSelector: '#chat-history',
      codeBlockSelector: '.code-block',
      excludeSelectors: []
    };

    // Check if there's a config for this domain
    if (domains[hostname]) {
      return { ...defaults, ...domains[hostname] };
    }

    return defaults;
  } catch (error) {
    console.error('Error loading config:', error);
    return {
      rootSelector: '#chat-history',
      codeBlockSelector: '.code-block',
      excludeSelectors: []
    };
  }
}

// Find root element with fallback strategy
function findRootElement(config) {
  const selectors = [
    config.rootSelector,
    '#chat-history',
    'main',
    'article',
    '[role="main"]',
    '.content'
  ];

  for (const selector of selectors) {
    try {
      const element = document.querySelector(selector);
      if (element) {
        console.log(`Found root element using selector: ${selector}`);
        return element;
      }
    } catch (e) {
      // Invalid selector, continue
    }
  }

  console.log('Using document.body as fallback');
  return document.body;
}

// Remove excluded elements
function removeExcludedElements(root, excludeSelectors) {
  if (!excludeSelectors || excludeSelectors.length === 0) {
    return;
  }

  excludeSelectors.forEach(selector => {
    try {
      const elements = root.querySelectorAll(selector);
      elements.forEach(el => el.remove());
    } catch (e) {
      console.warn(`Invalid exclude selector: ${selector}`);
    }
  });
}

// Store code blocks for later replacement
const codeBlockMap = new Map();
let codeBlockCounter = 0;

// Preprocess DOM for markdown conversion
function preprocessDOM(root, codeBlockSelector) {
  // Clone to avoid modifying original DOM
  const clone = root.cloneNode(true);

  // Clear code block map for this extraction
  codeBlockMap.clear();
  codeBlockCounter = 0;

  // Mark code blocks for proper conversion
  const codeBlocks = clone.querySelectorAll(codeBlockSelector);
  codeBlocks.forEach(block => {
    // Extract language from .code-block-decoration > span
    let language = '';
    const decorationDiv = block.querySelector('.code-block-decoration');
    if (decorationDiv) {
      const languageSpan = decorationDiv.querySelector('span');
      if (languageSpan) {
        language = languageSpan.textContent.trim().toLowerCase();
      }
      // Remove the decoration div from the block before extracting code
      decorationDiv.remove();
    }

    // Get the actual code content (after removing decoration)
    const codeContent = block.textContent.trim();

    // Create a unique placeholder
    const placeholder = `___XTRACT_CODE_BLOCK_${codeBlockCounter}___`;
    codeBlockCounter++;

    // Store the code block info
    codeBlockMap.set(placeholder, {
      language: language,
      code: codeContent
    });

    // Replace the block with a paragraph containing the placeholder
    const placeholderP = document.createElement('p');
    placeholderP.textContent = placeholder;
    block.replaceWith(placeholderP);
  });

  return clone;
}

// Post-process markdown to replace placeholders with properly formatted code blocks
function postprocessMarkdown(markdown) {
  let result = markdown;

  // Replace each placeholder with a properly formatted code block
  codeBlockMap.forEach((blockInfo, placeholder) => {
    const { language, code } = blockInfo;

    // Format: ```language\ncode\n```
    // No space between ``` and language
    const formattedBlock = language
      ? `\`\`\`${language}\n${code}\n\`\`\``
      : `\`\`\`\n${code}\n\`\`\``;

    // Replace the placeholder (it will be in markdown as plain text)
    result = result.replace(placeholder, formattedBlock);
  });

  return result;
}

// Convert DOM to markdown using dom-to-semantic-markdown
function convertToMarkdown(element, config = {}) {
  try {
    // Check if the library is loaded
    if (typeof htmlToSMD === 'undefined' || typeof htmlToSMD.convertElementToMarkdown === 'undefined') {
      throw new Error('dom-to-semantic-markdown library not loaded');
    }

    const options = {};

    // Blockquote selector support
    if (config.blockQuoteSelector) {
      options.overrideElementProcessing = (childElement, opts) => {
        try {
          // Check if element matches the selector
          // Note: Text nodes don't have matches()
          if (childElement.nodeType === 1 && childElement.matches && childElement.matches(config.blockQuoteSelector)) {
            console.log(`Matched blockquote selector: ${config.blockQuoteSelector}`);
            return [{
              type: 'blockquote',
              content: htmlToSMD.htmlToMarkdownAST(childElement, opts)
            }];
          }
        } catch (e) {
           console.warn(`Invalid blockquote selector: ${config.blockQuoteSelector}`, e);
        }
        return undefined; // Continue default processing
      };
    }

    const markdown = htmlToSMD.convertElementToMarkdown(element, options);

    // Post-process to replace placeholders with proper code block formatting
    const processed = postprocessMarkdown(markdown);

    return processed;
  } catch (error) {
    console.error('Error converting to markdown:', error);
    // Fallback to simple text extraction
    return element.textContent || '';
  }
}

// Extract media URLs from element
function extractMediaUrls(element) {
  const mediaUrls = new Set();

  // Images
  const images = element.querySelectorAll('img');
  images.forEach(img => {
    if (img.src && !img.src.startsWith('data:')) {
      mediaUrls.add(img.src);
    }
    // Handle srcset
    if (img.srcset) {
      const srcsetUrls = img.srcset.split(',').map(s => s.trim().split(' ')[0]);
      srcsetUrls.forEach(url => {
        if (url && !url.startsWith('data:')) {
          mediaUrls.add(url);
        }
      });
    }
  });

  // Videos
  const videos = element.querySelectorAll('video, video source');
  videos.forEach(video => {
    if (video.src && !video.src.startsWith('data:')) {
      mediaUrls.add(video.src);
    }
  });

  // Audio
  const audios = element.querySelectorAll('audio, audio source');
  audios.forEach(audio => {
    if (audio.src && !audio.src.startsWith('data:')) {
      mediaUrls.add(audio.src);
    }
  });

  return Array.from(mediaUrls);
}

// Simplify filename according to pattern: <idx>_<lowercase_original_filename>.<fileext>
function simplifyFilename(url, index) {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;
    const filename = pathname.split('/').pop() || 'file';

    // Remove query params and get extension
    const parts = filename.split('.');
    const ext = parts.length > 1 ? parts.pop() : 'bin';
    const name = parts.join('.') || 'file';

    // Lowercase and sanitize
    const sanitized = name.toLowerCase().replace(/[^a-z0-9_-]/g, '_');

    return `${index}_${sanitized}.${ext.toLowerCase()}`;
  } catch (error) {
    return `${index}_file.bin`;
  }
}

// Download media file as blob
async function downloadMedia(url) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const blob = await response.blob();
    return blob;
  } catch (error) {
    console.error(`Error downloading ${url}:`, error);
    return null;
  }
}

// Collect all media files
async function collectMedia(element, markdown) {
  const mediaUrls = extractMediaUrls(element);
  const mediaFiles = [];
  const urlToFilename = new Map();

  showToast(`Processing media (0/${mediaUrls.length})...`);

  for (let i = 0; i < mediaUrls.length; i++) {
    const url = mediaUrls[i];
    const filename = simplifyFilename(url, i);

    showToast(`Processing media (${i + 1}/${mediaUrls.length})...`);

    const blob = await downloadMedia(url);
    if (blob) {
      mediaFiles.push({ filename, blob });
      urlToFilename.set(url, filename);
    }
  }

  // Update markdown to use new filenames
  let updatedMarkdown = markdown;
  urlToFilename.forEach((filename, url) => {
    updatedMarkdown = updatedMarkdown.replace(new RegExp(url.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), filename);
  });

  return { mediaFiles, markdown: updatedMarkdown };
}

// Sanitize page title for filename
function sanitizeTitle(title) {
  return title
    .replace(/[/\\:*?"<>|]/g, '_')
    .replace(/\s+/g, '_')
    .substring(0, 100) || 'extracted';
}

// Generate and download zip file
async function generateZip(markdown, mediaFiles, pageTitle) {
  try {
    showToast('Creating zip file...');

    const zip = new JSZip();

    // Add markdown file
    const sanitizedTitle = sanitizeTitle(pageTitle);
    zip.file(`${sanitizedTitle}.md`, markdown);

    // Add media files
    mediaFiles.forEach(({ filename, blob }) => {
      zip.file(filename, blob);
    });

    // Generate zip blob
    const zipBlob = await zip.generateAsync({ type: 'blob' });
    const filename = `${sanitizedTitle}.zip`;

    // Try to upload to localhost:9809 via background script
    try {
      showToast('Uploading to localhost:9809...');

      // Convert blob to base64 for message passing
      const base64Data = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',')[1]);
        reader.onerror = reject;
        reader.readAsDataURL(zipBlob);
      });

      const response = await chrome.runtime.sendMessage({
        action: 'upload_zip',
        filename: filename,
        data: base64Data
      });

      if (response && response.success) {
        showToast('Uploaded to localhost:9809 successfully!');
        hideToast();
        return;
      } else {
        console.warn('Upload failed:', response ? response.error : 'Unknown error');
        showToast('Upload failed, falling back to download...');
      }
    } catch (uploadError) {
      console.warn('Upload to localhost:9809 failed:', uploadError);
      showToast('Upload failed, falling back to download...');
    }

    // Trigger download
    const downloadUrl = URL.createObjectURL(zipBlob);
    const a = document.createElement('a');
    a.href = downloadUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(downloadUrl);

    showToast('Extraction complete!');
    hideToast();
  } catch (error) {
    console.error('Error generating zip:', error);
    showToast('Error creating zip file', true);
    hideToast(4000);
  }
}

// Main extraction function
async function extractPage() {
  try {
    console.log('Xtract: Starting extraction...');
    showToast('Extracting DOM...');

    // Load configuration
    console.log('Xtract: Loading config...');
    const config = await loadConfig();
    console.log('Xtract: Config loaded:', config);

    // Find root element
    const root = findRootElement(config);
    if (!root) {
      showToast('Could not find content to extract', true);
      hideToast(4000);
      return;
    }

    // Clone and preprocess
    const processed = preprocessDOM(root, config.codeBlockSelector);

    // Remove excluded elements
    removeExcludedElements(processed, config.excludeSelectors);

    showToast('Converting to markdown...');

    // Convert to markdown
    let markdown = convertToMarkdown(processed, config);

    // Collect media
    const { mediaFiles, markdown: updatedMarkdown } = await collectMedia(root, markdown);

    // Determine page title
    let pageTitle = document.title;
    if (config.titleSelector) {
      try {
        const titleEl = document.querySelector(config.titleSelector);
        if (titleEl) {
           // Get text and remove punctuation (keep only alphanumeric and whitespace)
           pageTitle = titleEl.textContent.replace(/[^\p{L}\p{N}\s]/gu, '').trim();
           console.log(`Found title using selector '${config.titleSelector}': ${pageTitle}`);
        }
      } catch (e) {
        console.warn('Invalid title selector:', e);
      }
    }
    pageTitle = pageTitle || 'extracted';

    // Generate and download zip
    await generateZip(updatedMarkdown, mediaFiles, pageTitle);

  } catch (error) {
    console.error('Error during extraction:', error);
    showToast('Extraction failed: ' + error.message, true);
    hideToast(4000);
  }
}

// Listen for messages from background script
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    console.log('Content script received message:', message);
    if (message.action === 'extract') {
      extractPage();
      sendResponse({ status: 'started' });
    }
    return true;
  });
  console.log('Xtract: Message listener registered');
} else {
  console.error('Xtract: chrome.runtime.onMessage not available');
}
