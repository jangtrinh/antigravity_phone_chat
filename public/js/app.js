// --- Elements ---
const chatContainer = document.getElementById('chatContainer');
const chatContent = document.getElementById('chatContent');
const messageInput = document.getElementById('messageInput');
const sendBtn = document.getElementById('sendBtn');
const scrollToBottomBtn = document.getElementById('scrollToBottom');
const statusDot = document.getElementById('statusDot');
const statusText = document.getElementById('statusText');
const stopBtn = document.getElementById('stopBtn');

const modeBtn = document.getElementById('modeBtn');
const modelBtn = document.getElementById('modelBtn');
const modalOverlay = document.getElementById('modalOverlay');
const modalList = document.getElementById('modalList');
const modalTitle = document.getElementById('modalTitle');
const modeText = document.getElementById('modeText');
const modelText = document.getElementById('modelText');
const historyLayer = document.getElementById('historyLayer');
const historyList = document.getElementById('historyList');

// --- State ---
let autoRefreshEnabled = true;
let userIsScrolling = false;
let userScrollLockUntil = 0; // Timestamp until which we respect user scroll
let lastScrollPosition = 0;
let ws = null;
let idleTimer = null;
let lastHash = '';
let currentMode = 'Fast';
let chatIsOpen = true; // Track if a chat is currently open
let firstSnapshotLoaded = false; // Track if we've gotten our first snapshot
let skeletonTimeoutId = null; // Timer for "Still waiting" message
let wsRetryCount = 0; // WebSocket reconnection counter
let connectionBannerTimeout = null; // Auto-hide timer for connection banner

// --- Debug Mode (show stats with ?debug=true) ---
const DEBUG = new URLSearchParams(location.search).has('debug');
if (DEBUG) {
    const debugEls = document.querySelectorAll('.debug-only');
    debugEls.forEach(el => el.classList.add('show'));
}

// --- Connection Banner Elements ---
const connectionBanner = document.getElementById('connectionBanner');
const connectionIcon = document.getElementById('connectionIcon');
const connectionMsg = document.getElementById('connectionMsg');
const connectionRetry = document.getElementById('connectionRetry');

// --- Toast System (UC-11) ---
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const icons = { success: '✓', error: '✕', info: 'ℹ' };
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<span class="toast-icon">${icons[type] || ''}</span>${message}`;
    toast.addEventListener('click', () => {
        toast.style.animation = 'toastOut 0.3s forwards';
        setTimeout(() => toast.remove(), 300);
    });
    container.appendChild(toast);

    // Max 2 toasts visible
    while (container.children.length > 2) {
        container.firstChild.remove();
    }

    const duration = type === 'error' ? 5000 : 3000;
    setTimeout(() => {
        if (toast.parentNode) {
            toast.style.animation = 'toastOut 0.3s forwards';
            setTimeout(() => toast.remove(), 300);
        }
    }, duration);
}

// --- Connection Banner (UC-10) ---
function showConnectionBanner(state, message, retryNum) {
    if (!connectionBanner) return;

    // Clear previous auto-hide
    clearTimeout(connectionBannerTimeout);

    connectionBanner.className = `connection-banner show ${state}`;
    connectionIcon.textContent = state === 'connected' ? '✓' : state === 'error' ? '✕' : '⟳';
    connectionMsg.textContent = message;
    connectionRetry.textContent = retryNum ? `Retry ${retryNum}/5...` : '';

    // Auto-hide success after 3s
    if (state === 'connected') {
        connectionBannerTimeout = setTimeout(() => {
            connectionBanner.classList.remove('show');
        }, 3000);
    }

    // Show refresh action if disconnected > 30s
    if (state === 'error' && retryNum >= 5) {
        connectionRetry.innerHTML = '<button class="connection-banner-action" onclick="location.reload()">Refresh</button>';
    }
}

function hideConnectionBanner() {
    if (!connectionBanner) return;
    connectionBanner.classList.remove('show');
}


// --- Auth Utilities ---
async function fetchWithAuth(url, options = {}) {
    // Add ngrok skip warning header to all requests
    if (!options.headers) options.headers = {};
    options.headers['ngrok-skip-browser-warning'] = 'true';

    try {
        const res = await fetch(url, options);
        if (res.status === 401) {
            console.log('[AUTH] Unauthorized, redirecting to login...');
            window.location.href = '/login.html';
            return new Promise(() => { }); // Halt execution
        }
        return res;
    } catch (e) {
        throw e;
    }
}
const USER_SCROLL_LOCK_DURATION = 3000; // 3 seconds of scroll protection

// --- Sync State (Desktop is Always Priority) ---
async function fetchAppState() {
    try {
        const res = await fetchWithAuth('/app-state');
        const data = await res.json();

        // Mode Sync (Fast/Planning) - Desktop is source of truth
        if (data.mode && data.mode !== 'Unknown') {
            modeText.textContent = data.mode;
            modeBtn.classList.toggle('active', data.mode === 'Planning');
            currentMode = data.mode;
        }

        // Model Sync - Desktop is source of truth
        if (data.model && data.model !== 'Unknown') {
            modelText.textContent = data.model;
        }

        console.log('[SYNC] State refreshed from Desktop:', data);
    } catch (e) { console.error('[SYNC] Failed to sync state', e); }
}

// --- SSL Banner ---
const sslBanner = document.getElementById('sslBanner');

async function checkSslStatus() {
    // Only show banner if currently on HTTP
    if (window.location.protocol === 'https:') return;

    // Check if user dismissed the banner before
    if (localStorage.getItem('sslBannerDismissed')) return;

    sslBanner.style.display = 'flex';
}

async function enableHttps() {
    const btn = document.getElementById('enableHttpsBtn');
    btn.textContent = 'Generating...';
    btn.disabled = true;

    try {
        const res = await fetchWithAuth('/generate-ssl', { method: 'POST' });
        const data = await res.json();

        if (data.success) {
            sslBanner.innerHTML = `
                <span>✅ ${data.message}</span>
                <button onclick="location.reload()">Reload After Restart</button>
            `;
            sslBanner.style.background = 'linear-gradient(90deg, #22c55e, #16a34a)';
        } else {
            btn.textContent = 'Failed - Retry';
            btn.disabled = false;
        }
    } catch (e) {
        btn.textContent = 'Error - Retry';
        btn.disabled = false;
    }
}

function dismissSslBanner() {
    sslBanner.style.display = 'none';
    localStorage.setItem('sslBannerDismissed', 'true');
}

// Check SSL on load
checkSslStatus();
// --- Models ---
const MODELS = [
    "Gemini 3.1 Pro (High)",
    "Gemini 3.1 Pro (Low)",
    "Gemini 3 Flash",
    "Claude Sonnet 4.6 (Thinking)",
    "Claude Opus 4.6 (Thinking)",
    "GPT-OSS 120B (Medium)"
];

// --- WebSocket (enhanced with UC-10 connection state) ---
function connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    ws = new WebSocket(`${protocol}//${window.location.host}`);

    ws.onopen = () => {
        console.log('WS Connected');
        updateStatus(true);
        loadSnapshot();

        // Connection banner: show success if we were reconnecting
        if (wsRetryCount > 0) {
            showConnectionBanner('connected', 'Connected ✓');
            showToast('Connection restored', 'success');
        }
        wsRetryCount = 0;
    };

    ws.onmessage = (event) => {
        const data = JSON.parse(event.data);
        if (data.type === 'error' && data.message === 'Unauthorized') {
            window.location.href = '/login.html';
            return;
        }
        if (data.type === 'snapshot_update' && autoRefreshEnabled && !userIsScrolling) {
            loadSnapshot();
        }
    };

    ws.onclose = () => {
        console.log('WS Disconnected');
        updateStatus(false);
        wsRetryCount++;

        // Connection banner feedback
        if (wsRetryCount >= 5) {
            showConnectionBanner('error', 'Connection lost', wsRetryCount);
        } else {
            showConnectionBanner('reconnecting', 'Reconnecting...', wsRetryCount);
        }

        // Exponential backoff capped at 10s
        const delay = Math.min(2000 * wsRetryCount, 10000);
        setTimeout(connectWebSocket, delay);
    };
}

function updateStatus(connected) {
    if (connected) {
        statusDot.classList.remove('disconnected');
        statusDot.classList.add('connected');
        statusText.textContent = 'Live';
    } else {
        statusDot.classList.remove('connected');
        statusDot.classList.add('disconnected');
        statusText.textContent = 'Reconnecting';
    }
}

// --- Skeleton Loader (UC-04) ---
function showSkeleton() {
    const skeleton = document.getElementById('skeletonLoader');
    if (skeleton) skeleton.style.display = '';

    // Start 5s timeout for "Still waiting" message
    clearTimeout(skeletonTimeoutId);
    skeletonTimeoutId = setTimeout(() => {
        const timeoutMsg = document.getElementById('skeletonTimeout');
        if (timeoutMsg && !firstSnapshotLoaded) {
            timeoutMsg.style.display = '';
        }
    }, 5000);
}

function hideSkeleton() {
    const skeleton = document.getElementById('skeletonLoader');
    if (skeleton) skeleton.style.display = 'none';
    clearTimeout(skeletonTimeoutId);
    const timeoutMsg = document.getElementById('skeletonTimeout');
    if (timeoutMsg) timeoutMsg.style.display = 'none';
}

// --- Rendering ---
async function loadSnapshot() {
    try {
        // Add spin animation to refresh chip
        const refreshChip = document.getElementById('refreshChip');
        const icon = refreshChip?.querySelector('svg');
        if (icon) {
            icon.classList.remove('spin-anim');
            void icon.offsetWidth; // trigger reflow
            icon.classList.add('spin-anim');
        }

        const response = await fetchWithAuth('/snapshot');
        if (!response.ok) {
            if (response.status === 503) {
                // No snapshot available - likely no chat open
                chatIsOpen = false;
                hideSkeleton();
                showEmptyState();
                return;
            }
            throw new Error('Failed to load');
        }

        // Mark chat as open since we got a valid snapshot
        chatIsOpen = true;

        const data = await response.json();

        // Capture scroll state BEFORE updating content
        const scrollPos = chatContainer.scrollTop;
        const scrollHeight = chatContainer.scrollHeight;
        const clientHeight = chatContainer.clientHeight;
        const isNearBottom = scrollHeight - scrollPos - clientHeight < 120;
        const isUserScrollLocked = Date.now() < userScrollLockUntil;

        // --- UPDATE STATS ---
        if (data.stats) {
            const kbs = Math.round((data.stats.htmlSize + data.stats.cssSize) / 1024);
            const nodes = data.stats.nodes;
            const statsText = document.getElementById('statsText');
            if (statsText) statsText.textContent = `${nodes} Nodes · ${kbs}KB`;
        }

        // --- CSS INJECTION (Cached) ---
        let styleTag = document.getElementById('cdp-styles');
        if (!styleTag) {
            styleTag = document.createElement('style');
            styleTag.id = 'cdp-styles';
            document.head.appendChild(styleTag);
        }

        const themeOverrides = '/* --- BASE SNAPSHOT CSS --- */\n' +
            data.css +
            '\n\n/* --- LIGHT THEME OVERRIDES --- */\n' +
            ':root {\n' +
            '    --bg-app: #f8fafc;\n' +
            '    --text-main: #0f172a;\n' +
            '    --text-muted: #64748b;\n' +
            '    --border-color: #e2e8f0;\n' +
            '}\n' +
            '\n' +
            '#conversation, #chat, #cascade {\n' +
            '    background-color: transparent !important;\n' +
            '    color: var(--text-main) !important;\n' +
            '    font-family: \'Inter\', system-ui, sans-serif !important;\n' +
            '    position: relative !important;\n' +
            '    height: auto !important;\n' +
            '    width: 100% !important;\n' +
            '}\n' +
            '\n' +
            '/* Fix stacking BUT preserve absolute/fixed positioning for dropdowns */\n' +
            '#conversation > div, #chat > div, #cascade > div {\n' +
            '    position: static !important;\n' +
            '}\n' +
            '/* Preserve absolute positioning needed for dropdowns, tooltips, popups */\n' +
            '[style*="position: absolute"], [style*="position: fixed"],\n' +
            '[data-headlessui-state], [id*="headlessui"] {\n' +
            '    position: absolute !important;\n' +
            '}\n' +
            '\n' +
            '#conversation p, #chat p, #cascade p, #conversation h1, #chat h1, #cascade h1, #conversation h2, #chat h2, #cascade h2, #conversation h3, #chat h3, #cascade h3, #conversation h4, #chat h4, #cascade h4, #conversation h5, #chat h5, #cascade h5, #conversation span, #chat span, #cascade span, #conversation div, #chat div, #cascade div, #conversation li, #chat li, #cascade li {\n' +
            '    color: inherit !important;\n' +
            '}\n' +
            '\n' +
            '/* Force white inline text to dark for light theme */\n' +
            '[style*="color: rgb(255, 255, 255)"], [style*="color: white"],\n' +
            '[style*="color:#fff"], [style*="color: #fff"],\n' +
            '[style*="color: rgb(248, 250, 252)"], [style*="color: rgb(226, 232, 240)"] {\n' +
            '    color: #0f172a !important;\n' +
            '}\n' +
            '\n' +
            '#conversation a, #chat a, #cascade a {\n' +
            '    color: #4f46e5 !important;\n' +
            '    text-decoration: underline;\n' +
            '}\n' +
            '\n' +
            '/* Hide broken local file icons (served from /c:/Users/... paths) */\n' +
            'img[src^="/c:"], img[src^="/C:"], img[src*="AppData"] {\n' +
            '    display: none !important;\n' +
            '}\n' +
            '\n' +
            '/* Override Tailwind default block display for embedded file icons */\n' +
            'img, svg {\n' +
            '    display: inline !important;\n' +
            '    vertical-align: middle !important;\n' +
            '}\n' +
            '/* Force file-reference wrappers (icon + filename) to stay inline */\n' +
            'div:has(> img[src^="data:"]), div:has(> img[alt]), span:has(> img) {\n' +
            '    display: inline !important;\n' +
            '    vertical-align: middle !important;\n' +
            '}\n' +
            '/* Inline-flex containers from Antigravity (e.g. file mentions) */\n' +
            '[class*="inline-flex"], [class*="inline-block"], [class*="items-center"]:has(img) {\n' +
            '    display: inline-flex !important;\n' +
            '    vertical-align: middle !important;\n' +
            '}\n' +
            '\n' +
            '/* Fix Inline Code - Ultra-compact */\n' +
            ':not(pre) > code {\n' +
            '    padding: 0px 2px !important;\n' +
            '    border-radius: 2px !important;\n' +
            '    background-color: rgba(0, 0, 0, 0.06) !important;\n' +
            '    font-size: 0.82em !important;\n' +
            '    line-height: 1 !important;\n' +
            '    white-space: normal !important;\n' +
            '}\n' +
            '\n' +
            'pre, code, .monaco-editor-background, [class*="terminal"] {\n' +
            '    background-color: #f1f5f9 !important;\n' +
            '    color: #334155 !important;\n' +
            '    font-family: \'JetBrains Mono\', monospace !important;\n' +
            '    border-radius: 3px;\n' +
            '    border: 1px solid #e2e8f0;\n' +
            '}\n' +
            '                \n' +
            '/* Multi-line Code Block - Minimal */\n' +
            'pre {\n' +
            '    position: relative !important;\n' +
            '    white-space: pre-wrap !important; \n' +
            '    word-break: break-word !important;\n' +
            '    padding: 4px 6px !important;\n' +
            '    margin: 2px 0 !important;\n' +
            '    display: block !important;\n' +
            '    width: 100% !important;\n' +
            '}\n' +
            '                \n' +
            'pre.has-copy-btn {\n' +
            '    padding-right: 28px !important;\n' +
            '}\n' +
            '                \n' +
            '/* Single-line Code Block - Minimal */\n' +
            'pre.single-line-pre {\n' +
            '    display: inline-block !important;\n' +
            '    width: auto !important;\n' +
            '    max-width: 100% !important;\n' +
            '    padding: 0px 4px !important;\n' +
            '    margin: 0px !important;\n' +
            '    vertical-align: middle !important;\n' +
            '    background-color: #f1f5f9 !important;\n' +
            '    font-size: 0.85em !important;\n' +
            '}\n' +
            '                \n' +
            'pre.single-line-pre > code {\n' +
            '    display: inline !important;\n' +
            '    white-space: nowrap !important;\n' +
            '}\n' +
            '                \n' +
            'pre:not(.single-line-pre) > code {\n' +
            '    display: block !important;\n' +
            '    width: 100% !important;\n' +
            '    overflow-x: auto !important;\n' +
            '    background: transparent !important;\n' +
            '    border: none !important;\n' +
            '    padding: 0 !important;\n' +
            '    margin: 0 !important;\n' +
            '}\n' +
            '                \n' +
            '.mobile-copy-btn {\n' +
            '    position: absolute !important;\n' +
            '    top: 2px !important;\n' +
            '    right: 2px !important;\n' +
            '    background: rgba(0, 0, 0, 0.06) !important;\n' +
            '    color: #64748b !important;\n' +
            '    border: none !important;\n' +
            '    width: 24px !important; \n' +
            '    height: 24px !important;\n' +
            '    padding: 0 !important;\n' +
            '    cursor: pointer !important;\n' +
            '    display: flex !important;\n' +
            '    align-items: center !important;\n' +
            '    justify-content: center !important;\n' +
            '    border-radius: 4px !important;\n' +
            '    transition: all 0.2s ease !important;\n' +
            '    -webkit-tap-highlight-color: transparent !important;\n' +
            '    z-index: 10 !important;\n' +
            '    margin: 0 !important;\n' +
            '}\n' +
            '                \n' +
            '.mobile-copy-btn:hover,\n' +
            '.mobile-copy-btn:focus {\n' +
            '    background: rgba(99, 102, 241, 0.15) !important;\n' +
            '    color: #4f46e5 !important;\n' +
            '}\n' +
            '                \n' +
            '.mobile-copy-btn svg {\n' +
            '    width: 16px !important;\n' +
            '    height: 16px !important;\n' +
            '    stroke: currentColor !important;\n' +
            '    stroke-width: 2 !important;\n' +
            '    fill: none !important;\n' +
            '}\n' +
            '                \n' +
            'blockquote {\n' +
            '    border-left: 3px solid #6366f1 !important;\n' +
            '    background: rgba(99, 102, 241, 0.08) !important;\n' +
            '    color: #334155 !important;\n' +
            '    padding: 8px 12px !important;\n' +
            '    margin: 8px 0 !important;\n' +
            '}\n' +
            '\n' +
            'table {\n' +
            '    border-collapse: collapse !important;\n' +
            '    width: 100% !important;\n' +
            '    border: 1px solid #e2e8f0 !important;\n' +
            '}\n' +
            'th, td {\n' +
            '    border: 1px solid #e2e8f0 !important;\n' +
            '    padding: 8px !important;\n' +
            '    color: #334155 !important;\n' +
            '}\n' +
            '\n' +
            '::-webkit-scrollbar {\n' +
            '    width: 0 !important;\n' +
            '}\n' +
            '                \n' +
            '/* Force dark backgrounds to transparent in light theme */\n' +
            '[style*="background-color: rgb(15, 23, 42)"],\n' +
            '[style*="background-color: rgb(30, 41, 59)"],\n' +
            '[style*="background-color: rgb(9, 14, 23)"] {\n' +
            '    background-color: transparent !important;\n' +
            '}' +
            '\n\n/* --- UC-05: Code Block Headers --- */\n' +
            '.code-header {\n' +
            '    display: flex !important;\n' +
            '    justify-content: space-between !important;\n' +
            '    align-items: center !important;\n' +
            '    padding: 4px 8px !important;\n' +
            '    background: rgba(0, 0, 0, 0.04) !important;\n' +
            '    border-bottom: 1px solid #e2e8f0 !important;\n' +
            '    border-radius: 3px 3px 0 0 !important;\n' +
            '    margin: 0 !important;\n' +
            '}\n' +
            '.code-lang-badge {\n' +
            '    color: #64748b !important;\n' +
            '    font-family: "JetBrains Mono", monospace !important;\n' +
            '    font-size: 10px !important;\n' +
            '    text-transform: uppercase !important;\n' +
            '    letter-spacing: 0.5px !important;\n' +
            '}\n' +
            '.code-header .mobile-copy-btn {\n' +
            '    position: static !important;\n' +
            '    width: auto !important;\n' +
            '    height: auto !important;\n' +
            '    padding: 2px 6px !important;\n' +
            '    font-size: 10px !important;\n' +
            '}\n' +
            'pre.has-code-header {\n' +
            '    border-top-left-radius: 0 !important;\n' +
            '    border-top-right-radius: 0 !important;\n' +
            '    margin-top: 0 !important;\n' +
            '}';
        styleTag.textContent = themeOverrides;

        // Hide skeleton, show content with fade
        hideSkeleton();
        chatContent.innerHTML = data.html;
        if (!firstSnapshotLoaded) {
            chatContent.classList.add('loaded');
            firstSnapshotLoaded = true;
        }

        // Detect generation state for contextual STOP button (UC-01)
        const isGenerating = chatContent.querySelector('[class*="thinking"], [class*="Thinking"], .streaming, [data-generating]') ||
            chatContent.textContent.includes('Thinking...') ||
            chatContent.textContent.includes('Generating...');
        stopBtn.classList.toggle('active', !!isGenerating);

        // Add mobile copy buttons to all code blocks
        addMobileCopyButtons();

        // Smart scroll behavior: respect user scroll, only auto-scroll when appropriate
        if (isUserScrollLocked) {
            // User recently scrolled - try to maintain their approximate position
            // Use percentage-based restoration for better accuracy
            const scrollPercent = scrollHeight > 0 ? scrollPos / scrollHeight : 0;
            const newScrollPos = chatContainer.scrollHeight * scrollPercent;
            chatContainer.scrollTop = newScrollPos;
        } else if (isNearBottom || scrollPos === 0) {
            // User was at bottom or hasn't scrolled - auto scroll to bottom
            scrollToBottom();
        } else {
            // Preserve exact scroll position
            chatContainer.scrollTop = scrollPos;
        }

    } catch (err) {
        console.error(err);
    }
}

// --- Mobile Code Block Copy Functionality (UC-05 Enhanced) ---
function addMobileCopyButtons() {
    const codeBlocks = chatContent.querySelectorAll('pre');

    codeBlocks.forEach((pre, index) => {
        // Skip if already processed
        if (pre.querySelector('.mobile-copy-btn') || pre.dataset.processed) return;
        pre.dataset.processed = 'true';

        const codeElement = pre.querySelector('code') || pre;
        const textToCopy = (codeElement.textContent || codeElement.innerText).trim();
        const hasNewline = /\n/.test(textToCopy);

        if (!hasNewline) {
            pre.classList.remove('has-copy-btn');
            pre.classList.add('single-line-pre');
            return;
        }

        // UC-05: Detect language from class
        const langMatch = (codeElement.className || '').match(/language-(\w+)/);
        const lang = langMatch ? langMatch[1] : '';

        // Create copy button
        const copyBtn = document.createElement('button');
        copyBtn.className = 'mobile-copy-btn';
        copyBtn.setAttribute('aria-label', 'Copy code');
        copyBtn.innerHTML = `
            <svg viewBox="0 0 24 24" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px">
                <rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect>
                <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path>
            </svg>
        `;

        // Copy click handler
        copyBtn.addEventListener('click', async (e) => {
            e.preventDefault();
            e.stopPropagation();
            const success = await copyToClipboard(textToCopy);
            if (success) {
                copyBtn.innerHTML = '<svg viewBox="0 0 24 24" style="width:14px;height:14px"><polyline points="20 6 9 17 4 12" stroke-linecap="round" stroke-linejoin="round"></polyline></svg>';
                if (navigator.vibrate) navigator.vibrate(10);
                setTimeout(() => {
                    copyBtn.innerHTML = '<svg viewBox="0 0 24 24" style="width:14px;height:14px" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
                }, 2000);
            }
        });

        // UC-05: If we have a language, create a header bar
        if (lang) {
            const header = document.createElement('div');
            header.className = 'code-header';
            header.innerHTML = `<span class="code-lang-badge">${lang}</span>`;
            header.appendChild(copyBtn);
            pre.parentNode.insertBefore(header, pre);
            pre.classList.add('has-code-header');
            pre.classList.remove('has-copy-btn');
        } else {
            // No language: put copy button inside pre (original behavior)
            pre.classList.add('has-copy-btn');
            pre.appendChild(copyBtn);
        }
    });
}


// --- Cross-platform Clipboard Copy ---
async function copyToClipboard(text) {
    // Method 1: Modern Clipboard API (works on HTTPS or localhost)
    if (navigator.clipboard && window.isSecureContext) {
        try {
            await navigator.clipboard.writeText(text);
            console.log('[COPY] Success via Clipboard API');
            return true;
        } catch (err) {
            console.warn('[COPY] Clipboard API failed:', err);
        }
    }

    // Method 2: Fallback using execCommand (works on HTTP, older browsers)
    try {
        const textArea = document.createElement('textarea');
        textArea.value = text;

        // Avoid scrolling to bottom on iOS
        textArea.style.position = 'fixed';
        textArea.style.top = '0';
        textArea.style.left = '0';
        textArea.style.width = '2em';
        textArea.style.height = '2em';
        textArea.style.padding = '0';
        textArea.style.border = 'none';
        textArea.style.outline = 'none';
        textArea.style.boxShadow = 'none';
        textArea.style.background = 'transparent';
        textArea.style.opacity = '0';

        document.body.appendChild(textArea);

        // iOS specific handling
        if (navigator.userAgent.match(/ipad|iphone/i)) {
            const range = document.createRange();
            range.selectNodeContents(textArea);
            const selection = window.getSelection();
            selection.removeAllRanges();
            selection.addRange(range);
            textArea.setSelectionRange(0, text.length);
        } else {
            textArea.select();
        }

        const success = document.execCommand('copy');
        document.body.removeChild(textArea);

        if (success) {
            console.log('[COPY] Success via execCommand fallback');
            return true;
        }
    } catch (err) {
        console.warn('[COPY] execCommand fallback failed:', err);
    }

    // Method 3: For Android WebView or restricted contexts
    // Show the text in a selectable modal if all else fails
    console.error('[COPY] All copy methods failed');
    return false;
}

function scrollToBottom() {
    chatContainer.scrollTo({
        top: chatContainer.scrollHeight,
        behavior: 'smooth'
    });
}

// --- Inputs ---
async function sendMessage() {
    const message = messageInput.value.trim();
    if (!message) return;

    // Optimistic UI updates
    const previousValue = messageInput.value;
    messageInput.value = ''; // Clear immediately
    messageInput.style.height = 'auto'; // Reset height
    messageInput.blur(); // Close keyboard on mobile immediately

    sendBtn.disabled = true;
    sendBtn.style.opacity = '0.5';

    try {
        // If no chat is open, start a new one first
        if (!chatIsOpen) {
            const newChatRes = await fetchWithAuth('/new-chat', { method: 'POST' });
            const newChatData = await newChatRes.json();
            if (newChatData.success) {
                // Wait for the new chat to be ready
                await new Promise(r => setTimeout(r, 800));
                chatIsOpen = true;
            }
        }

        const res = await fetchWithAuth('/send', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ message })
        });

        // Always reload snapshot to check if message appeared
        setTimeout(loadSnapshot, 300);
        setTimeout(loadSnapshot, 800);
        setTimeout(checkChatStatus, 1000);

        // Don't revert the input - if user sees the message in chat, it was sent
        if (!res.ok) {
            console.warn('Send response not ok, but message may have been sent:', await res.json().catch(() => ({})));
            showToast('Message may not have been sent', 'error');
        } else {
            showToast('Message sent', 'success');
        }
    } catch (e) {
        // Network error - still try to refresh in case it went through
        console.error('Send error:', e);
        showToast('Send failed — retrying...', 'error');
        setTimeout(loadSnapshot, 500);
    } finally {
        sendBtn.disabled = false;
        sendBtn.style.opacity = '1';
    }
}

// --- Event Listeners ---
sendBtn.addEventListener('click', sendMessage);

const refreshChipEl = document.getElementById('refreshChip');
if (refreshChipEl) {
    refreshChipEl.addEventListener('click', () => {
        loadSnapshot();
        fetchAppState();
    });
}

messageInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

messageInput.addEventListener('input', function () {
    this.style.height = 'auto';
    this.style.height = (this.scrollHeight) + 'px';

    // UC-09: Character counter
    const charCount = document.getElementById('charCount');
    if (charCount) {
        const len = this.value.length;
        if (len > 500) {
            charCount.textContent = `${len}/5000`;
            charCount.style.display = '';
        } else {
            charCount.style.display = 'none';
        }
    }

    // UC-09: Send button glow when text present
    sendBtn.classList.toggle('has-text', this.value.trim().length > 0);

    // UC-09: Draft persistence
    sessionStorage.setItem('messageDraft', this.value);
});

// --- Scroll Sync to Desktop ---
let scrollSyncTimeout = null;
let lastScrollSync = 0;
const SCROLL_SYNC_DEBOUNCE = 150; // ms between scroll syncs
let snapshotReloadPending = false;

async function syncScrollToDesktop() {
    const scrollPercent = chatContainer.scrollTop / (chatContainer.scrollHeight - chatContainer.clientHeight);
    try {
        await fetchWithAuth('/remote-scroll', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scrollPercent })
        });

        // After scrolling desktop, reload snapshot to get newly visible content
        // (Antigravity uses virtualized scrolling - only visible messages are in DOM)
        if (!snapshotReloadPending) {
            snapshotReloadPending = true;
            setTimeout(() => {
                loadSnapshot();
                snapshotReloadPending = false;
            }, 300);
        }
    } catch (e) {
        console.log('Scroll sync failed:', e.message);
    }
}

chatContainer.addEventListener('scroll', () => {
    userIsScrolling = true;
    // Set a lock to prevent auto-scroll jumping for a few seconds
    userScrollLockUntil = Date.now() + USER_SCROLL_LOCK_DURATION;
    clearTimeout(idleTimer);

    const isNearBottom = chatContainer.scrollHeight - chatContainer.scrollTop - chatContainer.clientHeight < 120;
    if (isNearBottom) {
        scrollToBottomBtn.classList.remove('show');
        // If user scrolled to bottom, clear the lock so auto-scroll works
        userScrollLockUntil = 0;
    } else {
        scrollToBottomBtn.classList.add('show');
    }

    // Debounced scroll sync to desktop
    const now = Date.now();
    if (now - lastScrollSync > SCROLL_SYNC_DEBOUNCE) {
        lastScrollSync = now;
        clearTimeout(scrollSyncTimeout);
        scrollSyncTimeout = setTimeout(syncScrollToDesktop, 100);
    }

    idleTimer = setTimeout(() => {
        userIsScrolling = false;
        autoRefreshEnabled = true;
    }, 5000);
});

scrollToBottomBtn.addEventListener('click', () => {
    userIsScrolling = false;
    userScrollLockUntil = 0; // Clear lock so auto-scroll works again
    scrollToBottom();
});

// --- Quick Actions ---
function quickAction(text) {
    // Find the chip that was clicked via event bubbling
    const chip = event?.target?.closest?.('.action-chip');
    if (chip) {
        chip.classList.add('loading');
        // Clear loading state after send cycle
        setTimeout(() => chip.classList.remove('loading'), 2500);
    }

    messageInput.value = text;
    messageInput.style.height = 'auto';
    messageInput.style.height = messageInput.scrollHeight + 'px';
    // Auto-send for quick actions
    sendMessage();
}

// --- Stop Logic ---
stopBtn.addEventListener('click', async () => {
    stopBtn.style.opacity = '0.5';
    try {
        const res = await fetchWithAuth('/stop', { method: 'POST' });
        const data = await res.json();
        if (data.success) {
            showToast('Generation stopped', 'info');
        } else {
            showToast('Failed to stop: ' + (data.error || 'Unknown'), 'error');
        }
    } catch (e) {
        showToast('Stop failed', 'error');
    }
    setTimeout(() => stopBtn.style.opacity = '1', 500);
});

// --- New Chat Logic ---
async function startNewChat() {
    const newChatTab = document.getElementById('tabNewChat');
    if (newChatTab) {
        newChatTab.style.opacity = '0.5';
        newChatTab.style.pointerEvents = 'none';
    }

    try {
        const res = await fetchWithAuth('/new-chat', { method: 'POST' });
        const data = await res.json();

        if (data.success) {
            showToast('New chat started', 'success');
            // Reload snapshot to show new empty chat
            setTimeout(loadSnapshot, 500);
            setTimeout(loadSnapshot, 1000);
            setTimeout(checkChatStatus, 1500);
        } else {
            showToast('Failed to start new chat', 'error');
            console.error('Failed to start new chat:', data.error);
        }
    } catch (e) {
        showToast('New chat failed', 'error');
        console.error('New chat error:', e);
    }

    setTimeout(() => {
        if (newChatTab) {
            newChatTab.style.opacity = '1';
            newChatTab.style.pointerEvents = 'auto';
        }
    }, 500);
}

// startNewChat is called by bottom bar tab handler (tabNewChat)

// --- Chat History Logic ---
async function showChatHistory() {
    const historyLayer = document.getElementById('historyLayer');
    const historyList = document.getElementById('historyList');

    // Show loading state
    historyList.innerHTML = `
        <div class="history-state-container">
            <div class="history-spinner"></div>
            <div class="history-state-text">Loading History...</div>
        </div>
    `;
    historyLayer.classList.add('show');

    try {
        const res = await fetchWithAuth('/chat-history');
        const data = await res.json();

        if (data.error) {
            historyList.innerHTML = `
                <div class="history-state-container">
                    <div class="history-state-icon">⚠️</div>
                    <div class="history-state-title">Error loading history</div>
                    <div class="history-state-desc">${data.error}</div>
                    <button class="history-new-btn mt-4" onclick="hideChatHistory(); startNewChat();">
                        <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19"></line>
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                        </svg>
                        Start New Conversation
                    </button>
                </div>
            `;
            return;
        }

        const chats = data.chats || [];
        if (chats.length === 0) {
            historyList.innerHTML = `
                <div class="history-state-container">
                    <div class="history-state-icon">📝</div>
                    <div class="history-state-title">No recent chats found</div>
                    <div class="history-state-desc">Start a new conversation to see them here.</div>
                    <button class="history-new-btn mt-4" onclick="hideChatHistory(); startNewChat();">
                        <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                            <line x1="12" y1="5" x2="12" y2="19"></line>
                            <line x1="5" y1="12" x2="19" y2="12"></line>
                        </svg>
                        Start New Conversation
                    </button>
                </div>
            `;
            return;
        }

        // Render chats
        let html = `
            <div class="history-action-container">
                <button class="history-new-btn" onclick="hideChatHistory(); startNewChat();">
                    <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                        <line x1="12" y1="5" x2="12" y2="19"></line>
                        <line x1="5" y1="12" x2="19" y2="12"></line>
                    </svg>
                    New Conversation
                </button>
            </div>
            <div class="history-list-group">
        `;

        chats.forEach(chat => {
            const safeTitle = chat.title.replace(/"/g, '&quot;').replace(/'/g, '&#39;');
            html += `
                <div class="history-card" onclick="hideChatHistory(); selectChat('${safeTitle}');">
                    <div class="history-card-icon">
                        <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                            <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                        </svg>
                    </div>
                    <div class="history-card-content">
                        <span class="history-card-title">${escapeHtml(chat.title)}</span>
                    </div>
                    <div class="history-card-arrow">
                        <svg viewBox="0 0 24 24" width="20" height="20" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round">
                            <polyline points="9 18 15 12 9 6"></polyline>
                        </svg>
                    </div>
                </div>
            `;
        });

        html += `</div>`;

        historyList.innerHTML = html;

    } catch (e) {
        historyList.innerHTML = `
            <div class="history-state-container">
                <div class="history-state-icon">🔌</div>
                <div class="history-state-title">Connection Error</div>
                <div class="history-state-desc">Failed to reach the server.</div>
            </div>
        `;
    }
}


function hideChatHistory() {
    historyLayer.classList.remove('show');
    // Send an escape key to Antigravity to close the History panel
    try {
        fetchWithAuth('/close-history', { method: 'POST' });
    } catch (e) {
        console.error('Failed to close history on desktop:', e);
    }
}

// historyBtn click moved to bottom bar tab handler (tabHistory)

// --- Select Chat from History ---
async function selectChat(title) {
    try {
        const res = await fetchWithAuth('/select-chat', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ title })
        });
        const data = await res.json();

        if (data.success) {
            showToast(`Switched to: ${title}`, 'success');
            setTimeout(loadSnapshot, 300);
            setTimeout(loadSnapshot, 800);
            setTimeout(checkChatStatus, 1000);
        } else {
            showToast('Failed to switch chat', 'error');
            console.error('Failed to select chat:', data.error);
        }
    } catch (e) {
        showToast('Switch chat failed', 'error');
        console.error('Select chat error:', e);
    }
}

// --- Check Chat Status ---
async function checkChatStatus() {
    try {
        const res = await fetchWithAuth('/chat-status');
        const data = await res.json();

        chatIsOpen = data.hasChat || data.editorFound;

        if (!chatIsOpen) {
            showEmptyState();
        }
    } catch (e) {
        console.error('Chat status check failed:', e);
    }
}

// --- Empty State (No Chat Open) ---
function showEmptyState() {
    chatContent.innerHTML = `
        <div class="empty-state">
            <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                <line x1="9" y1="10" x2="15" y2="10"></line>
            </svg>
            <h2>No Chat Open</h2>
            <p>Start a new conversation or select one from your history to begin chatting.</p>
            <button class="empty-state-btn" onclick="startNewChat()">
                Start New Conversation
            </button>
        </div>
    `;
}

// --- Utility: Escape HTML ---
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// --- Settings Logic ---


function openModal(title, options, onSelect) {
    modalTitle.textContent = title;
    modalList.innerHTML = '';
    options.forEach(opt => {
        const div = document.createElement('div');
        div.className = 'modal-option';
        div.textContent = opt;
        div.onclick = () => {
            onSelect(opt);
            closeModal();
        };
        modalList.appendChild(div);
    });
    modalOverlay.classList.add('show');
}

function closeModal() {
    modalOverlay.classList.remove('show');
}

modalOverlay.onclick = (e) => {
    if (e.target === modalOverlay) closeModal();
};

modeBtn.addEventListener('click', () => {
    openModal('Select Mode', ['Fast', 'Planning'], async (mode) => {
        modeText.textContent = 'Setting...';
        try {
            const res = await fetchWithAuth('/set-mode', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode })
            });
            const data = await res.json();
            if (data.success) {
                currentMode = mode;
                modeText.textContent = mode;
                modeBtn.classList.toggle('active', mode === 'Planning');
                showToast(`Mode: ${mode}`, 'success');
            } else {
                showToast('Failed to set mode: ' + (data.error || 'Unknown'), 'error');
                modeText.textContent = currentMode;
            }
        } catch (e) {
            showToast('Mode change failed', 'error');
            modeText.textContent = currentMode;
        }
    });
});

modelBtn.addEventListener('click', () => {
    openModal('Select Model', MODELS, async (model) => {
        const prev = modelText.textContent;
        modelText.textContent = 'Setting...';
        try {
            const res = await fetchWithAuth('/set-model', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ model })
            });
            const data = await res.json();
            if (data.success) {
                modelText.textContent = model;
                showToast(`Model: ${model}`, 'success');
            } else {
                showToast('Failed to set model: ' + (data.error || 'Unknown'), 'error');
                modelText.textContent = prev;
            }
        } catch (e) {
            showToast('Model change failed', 'error');
            modelText.textContent = prev;
        }
    });
});

// --- Viewport / Keyboard Handling (enhanced for bottom bar) ---
if (window.visualViewport) {
    function handleResize() {
        document.body.style.height = window.visualViewport.height + 'px';

        // Detect keyboard open/close for bottom bar
        const bottomBar = document.getElementById('bottomBar');
        const isKeyboardOpen = window.visualViewport.height < window.innerHeight * 0.75;
        if (bottomBar) {
            bottomBar.classList.toggle('keyboard-open', isKeyboardOpen);
        }

        if (document.activeElement === messageInput) {
            setTimeout(scrollToBottom, 100);
        }
    }

    window.visualViewport.addEventListener('resize', handleResize);
    window.visualViewport.addEventListener('scroll', handleResize);
    handleResize();
} else {
    window.addEventListener('resize', () => {
        document.body.style.height = window.innerHeight + 'px';
    });
    document.body.style.height = window.innerHeight + 'px';
}

// --- Remote Click Logic (Thinking/Thought) ---
chatContainer.addEventListener('click', async (e) => {
    // Strategy: Check if the clicked element OR its parent contains "Thought" or "Thinking" text.
    // This handles both opening (collapsed) and closing (expanded) states.

    // 1. Find the nearest container that might be the "Thought" block
    const target = e.target.closest('div, span, p, summary, button, details');
    if (!target) return;

    const text = target.innerText || '';

    // Check if this looks like a thought toggle (matches "Thought for Xs" or "Thinking" patterns)
    // Also match the header of expanded thoughts which may have more content
    const isThoughtToggle = /Thought|Thinking/i.test(text) && text.length < 500;

    if (isThoughtToggle) {
        // Visual feedback - briefly dim the clicked element
        target.style.opacity = '0.5';
        setTimeout(() => target.style.opacity = '1', 300);

        // Extract just the first line for matching (e.g., "Thought for 3s")
        const firstLine = text.split('\n')[0].trim();

        // Determine which occurrence of this text the user tapped
        // This handles multiple Thought blocks with identical labels
        const allElements = chatContainer.querySelectorAll(target.tagName.toLowerCase());
        let tapIndex = 0;
        for (let i = 0; i < allElements.length; i++) {
            const el = allElements[i];
            const elText = el.innerText || '';
            const elFirstLine = elText.split('\n')[0].trim();

            // Only count if it looks like a thought toggle and matches the first line exactly
            if (/Thought|Thinking/i.test(elText) && elText.length < 500 && elFirstLine === firstLine) {
                // If this is our target (or contains it), we've found the correct index
                if (el === target || el.contains(target)) {
                    break;
                }
                tapIndex++;
            }
        }

        try {
            const response = await fetchWithAuth('/remote-click', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    selector: target.tagName.toLowerCase(),
                    index: tapIndex,
                    textContent: firstLine  // Use first line for more reliable matching
                })
            });

            // Reload snapshot multiple times to catch the UI change
            // Desktop animation takes time, so we poll a few times
            setTimeout(loadSnapshot, 400);   // Quick check
            setTimeout(loadSnapshot, 800);   // After animation starts
            setTimeout(loadSnapshot, 1500);  // After animation completes
        } catch (e) {
            console.error('Remote click failed:', e);
        }
        return;
    }

    // --- Command Action Buttons (Run / Reject) ---
    const btn = e.target.closest('button');
    if (btn) {
        const btnText = (btn.innerText || '').trim();
        // Match "Run", "Run Alt+⏎", "Reject"
        const isRun = /^Run/i.test(btnText);
        const isReject = /^Reject$/i.test(btnText);

        if (isRun || isReject) {
            btn.style.opacity = '0.5';
            setTimeout(() => btn.style.opacity = '1', 300);

            // Determine which occurrence of this button text the user tapped
            const label = isRun ? 'Run' : 'Reject';
            const allButtons = Array.from(chatContainer.querySelectorAll('button'));

            // Filter to only those that match our specific label (to handle multiple commands)
            const matchingButtons = allButtons.filter(b => (b.innerText || '').includes(label));
            const btnIndex = matchingButtons.indexOf(btn);

            try {
                await fetchWithAuth('/remote-click', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        selector: 'button',
                        index: btnIndex >= 0 ? btnIndex : 0,
                        textContent: label
                    })
                });
                setTimeout(loadSnapshot, 500);
                setTimeout(loadSnapshot, 1500);
                setTimeout(loadSnapshot, 3000);
            } catch (err) {
                console.error('Remote command click failed:', err);
            }
        }
    }
});

// ========================================
// WAVE 2 — Bottom Bar, Bottom Sheet, Input
// ========================================

// --- Bottom Bar Tab Handlers (UC-02) ---
const tabHome = document.getElementById('tabHome');
const tabHistory = document.getElementById('tabHistory');
const tabNewChat = document.getElementById('tabNewChat');
const tabSettings = document.getElementById('tabSettings');

function setActiveTab(activeId) {
    document.querySelectorAll('.bottom-bar-item').forEach(item => {
        item.classList.toggle('active', item.id === activeId);
    });
}

if (tabHome) {
    tabHome.addEventListener('click', () => {
        setActiveTab('tabHome');
        const historyLayer = document.getElementById('historyLayer');
        if (historyLayer) historyLayer.classList.remove('show');
    });
}

if (tabHistory) {
    tabHistory.addEventListener('click', () => {
        setActiveTab('tabHistory');
        showChatHistory();
    });
}

if (tabNewChat) {
    tabNewChat.addEventListener('click', () => {
        setActiveTab('tabHome');
        startNewChat();
    });
}

if (tabSettings) {
    tabSettings.addEventListener('click', () => {
        openBottomSheet();
    });
}

// --- Refresh Chip in Settings Bar ---
const refreshChip = document.getElementById('refreshChip');
if (refreshChip) {
    refreshChip.addEventListener('click', () => {
        loadSnapshot();
        fetchAppState();
        showToast('Refreshed', 'info');
    });
}

// --- Bottom Sheet (UC-08) ---
const bottomSheet = document.getElementById('bottomSheet');
const bottomSheetOverlay = document.getElementById('bottomSheetOverlay');
const sheetModeSection = document.getElementById('sheetModeSection');
const sheetModelSection = document.getElementById('sheetModelSection');
let sheetDragStartY = 0;
let sheetDragging = false;

function openBottomSheet() {
    if (!bottomSheet || !bottomSheetOverlay) return;

    // Build Mode options
    const modes = ['Fast', 'Planning'];
    const modeOptionsHtml = modes.map(mode => `
        <div class="bottom-sheet-option ${mode === currentMode ? 'selected' : ''}" data-value="${mode}" data-type="mode">
            <div class="bottom-sheet-option-radio"></div>
            <span>${mode}</span>
        </div>
    `).join('');
    sheetModeSection.innerHTML = '<div class="bottom-sheet-section-label">Mode</div>' + modeOptionsHtml;

    // Build Model options
    const currentModel = modelText.textContent;
    const modelOptionsHtml = MODELS.map(model => `
        <div class="bottom-sheet-option ${model === currentModel ? 'selected' : ''}" data-value="${model}" data-type="model">
            <div class="bottom-sheet-option-radio"></div>
            <span>${model}</span>
        </div>
    `).join('');
    sheetModelSection.innerHTML = '<div class="bottom-sheet-section-label">Model</div>' + modelOptionsHtml;

    // Show
    bottomSheetOverlay.classList.add('show');
    requestAnimationFrame(() => {
        bottomSheet.classList.add('show');
    });

    // Wire click handlers
    bottomSheet.querySelectorAll('.bottom-sheet-option').forEach(opt => {
        opt.addEventListener('click', () => handleSheetOptionClick(opt));
    });
}

function closeBottomSheet() {
    if (!bottomSheet || !bottomSheetOverlay) return;
    bottomSheet.classList.remove('show');
    setTimeout(() => {
        bottomSheetOverlay.classList.remove('show');
    }, 300);
}

async function handleSheetOptionClick(opt) {
    const type = opt.dataset.type;
    const value = opt.dataset.value;

    if (type === 'mode') {
        bottomSheet.querySelectorAll('[data-type="mode"]').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');

        try {
            const res = await fetchWithAuth('/set-mode', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ mode: value })
            });
            const data = await res.json();
            if (data.success) {
                currentMode = value;
                modeText.textContent = value;
                modeBtn.classList.toggle('active', value === 'Planning');
                showToast(`Mode: ${value}`, 'success');
            } else {
                showToast('Failed to set mode', 'error');
            }
        } catch (e) {
            showToast('Mode change failed', 'error');
        }
    } else if (type === 'model') {
        const prev = modelText.textContent;
        bottomSheet.querySelectorAll('[data-type="model"]').forEach(o => o.classList.remove('selected'));
        opt.classList.add('selected');

        try {
            const res = await fetchWithAuth('/set-model', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ model: value })
            });
            const data = await res.json();
            if (data.success) {
                modelText.textContent = value;
                showToast(`Model: ${value}`, 'success');
            } else {
                showToast('Failed to set model', 'error');
                modelText.textContent = prev;
            }
        } catch (e) {
            showToast('Model change failed', 'error');
            modelText.textContent = prev;
        }
    }

    setTimeout(closeBottomSheet, 200);
}

// Bottom sheet: overlay tap to close
if (bottomSheetOverlay) {
    bottomSheetOverlay.addEventListener('click', closeBottomSheet);
}

// Bottom sheet: drag-to-dismiss
if (bottomSheet) {
    bottomSheet.addEventListener('touchstart', (e) => {
        const rect = bottomSheet.getBoundingClientRect();
        if (e.touches[0].clientY - rect.top < 40) {
            sheetDragStartY = e.touches[0].clientY;
            sheetDragging = true;
            bottomSheet.style.transition = 'none';
        }
    });

    bottomSheet.addEventListener('touchmove', (e) => {
        if (!sheetDragging) return;
        const deltaY = e.touches[0].clientY - sheetDragStartY;
        if (deltaY > 0) {
            bottomSheet.style.transform = `translateY(${deltaY}px)`;
        }
    });

    bottomSheet.addEventListener('touchend', (e) => {
        if (!sheetDragging) return;
        sheetDragging = false;
        bottomSheet.style.transition = '';
        const deltaY = (e.changedTouches[0]?.clientY || 0) - sheetDragStartY;
        if (deltaY > 100) {
            closeBottomSheet();
        } else {
            bottomSheet.style.transform = '';
            bottomSheet.classList.add('show');
        }
    });
}

// --- UC-09: Restore draft on load ---
const savedDraft = sessionStorage.getItem('messageDraft');
if (savedDraft && messageInput) {
    messageInput.value = savedDraft;
    messageInput.style.height = 'auto';
    messageInput.style.height = messageInput.scrollHeight + 'px';
    sendBtn.classList.toggle('has-text', savedDraft.trim().length > 0);
}

// ========================================
// WAVE 3 — Pull-to-Refresh, Smart Actions, Swipe
// ========================================

// --- Pull-to-Refresh (UC-06) ---
const ptrIndicator = document.getElementById('ptrIndicator');
let ptrStartY = 0;
let ptrActive = false;
let ptrPulling = false;

if (chatContainer && ptrIndicator) {
    chatContainer.addEventListener('touchstart', (e) => {
        // Only activate if scrolled to top
        if (chatContainer.scrollTop <= 0) {
            ptrStartY = e.touches[0].clientY;
            ptrActive = true;
        }
    }, { passive: true });

    chatContainer.addEventListener('touchmove', (e) => {
        if (!ptrActive) return;
        const deltaY = e.touches[0].clientY - ptrStartY;

        if (deltaY > 10 && chatContainer.scrollTop <= 0) {
            ptrPulling = true;
            const progress = Math.min(deltaY / 100, 1);
            ptrIndicator.classList.add('pulling');
            ptrIndicator.style.transform = `translateX(-50%) translateY(${Math.min(deltaY * 0.5, 60)}px)`;
            ptrIndicator.style.opacity = progress;

            // Rotate the icon based on pull distance
            const svg = ptrIndicator.querySelector('svg');
            if (svg) svg.style.transform = `rotate(${deltaY * 2}deg)`;
        }
    }, { passive: true });

    chatContainer.addEventListener('touchend', () => {
        if (!ptrActive || !ptrPulling) {
            ptrActive = false;
            return;
        }

        const currentY = parseFloat(ptrIndicator.style.opacity || 0);

        if (currentY >= 0.8) {
            // Trigger refresh
            ptrIndicator.classList.add('refreshing');
            ptrIndicator.classList.remove('pulling');
            if (navigator.vibrate) navigator.vibrate(15);

            loadSnapshot();
            fetchAppState();
            showToast('Refreshed', 'info');

            setTimeout(() => {
                ptrIndicator.classList.remove('refreshing');
                ptrIndicator.style.transform = '';
                ptrIndicator.style.opacity = '0';
                const svg = ptrIndicator.querySelector('svg');
                if (svg) svg.style.transform = '';
            }, 1200);
        } else {
            // Cancel — snap back
            ptrIndicator.classList.remove('pulling');
            ptrIndicator.style.transform = '';
            ptrIndicator.style.opacity = '0';
            const svg = ptrIndicator.querySelector('svg');
            if (svg) svg.style.transform = '';
        }

        ptrActive = false;
        ptrPulling = false;
    });
}

// --- Smart Quick Actions (UC-07) ---
function updateSmartActions() {
    const chatHtml = chatContent.innerHTML || '';
    const chips = document.querySelectorAll('.action-chip');

    // Reset all
    chips.forEach(c => c.classList.remove('suggested'));

    // Detect context from snapshot content
    const hasError = /error|fail|exception|bug|crash/i.test(chatHtml);
    const isWaiting = /generating|thinking|waiting|streaming/i.test(chatHtml);
    const hasCode = chatContent.querySelectorAll('pre').length > 0;

    chips.forEach(chip => {
        const text = chip.textContent.trim().toLowerCase();
        if (isWaiting && text.includes('continue')) {
            chip.classList.add('suggested');
        } else if (hasError && text.includes('fix')) {
            chip.classList.add('suggested');
        } else if (hasCode && text.includes('explain')) {
            chip.classList.add('suggested');
        }
    });
}

// Run smart actions on every snapshot load
const _origLoadSnapshot = loadSnapshot;
// We'll call updateSmartActions after each snapshot by hooking into MutationObserver
const smartActionObserver = new MutationObserver(() => {
    updateSmartActions();
});
smartActionObserver.observe(chatContent, { childList: true, subtree: true });

// --- Swipe-to-Dismiss History Cards (UC-03) ---
function enableSwipeDismiss() {
    const historyList = document.getElementById('historyList');
    if (!historyList) return;

    let swipeStartX = 0;
    let swipeCard = null;

    historyList.addEventListener('touchstart', (e) => {
        const card = e.target.closest('.history-card');
        if (!card) return;
        swipeStartX = e.touches[0].clientX;
        swipeCard = card;
        card.classList.add('swiping');
    }, { passive: true });

    historyList.addEventListener('touchmove', (e) => {
        if (!swipeCard) return;
        const deltaX = e.touches[0].clientX - swipeStartX;
        // Only allow left swipe
        if (deltaX < 0) {
            swipeCard.style.transform = `translateX(${deltaX}px)`;
            swipeCard.style.opacity = Math.max(0.3, 1 + deltaX / 200);
        }
    }, { passive: true });

    historyList.addEventListener('touchend', (e) => {
        if (!swipeCard) return;
        const deltaX = (e.changedTouches[0]?.clientX || swipeStartX) - swipeStartX;
        swipeCard.classList.remove('swiping');

        if (deltaX < -80) {
            // Dismissed
            if (navigator.vibrate) navigator.vibrate(10);
            swipeCard.classList.add('dismissed');
            swipeCard = null;
        } else {
            // Snap back
            swipeCard.style.transform = '';
            swipeCard.style.opacity = '';
            swipeCard = null;
        }
    });
}

// Hook swipe dismiss into history rendering
const _origShowChatHistory = showChatHistory;
const origShowChatHistoryWrapper = showChatHistory;
// Use MutationObserver on historyList to wire swipe after DOM updates
const historyListEl = document.getElementById('historyList');
if (historyListEl) {
    const historyObserver = new MutationObserver(() => {
        enableSwipeDismiss();
    });
    historyObserver.observe(historyListEl, { childList: true });
}

// --- Init ---
connectWebSocket();
// Sync state initially and every 5 seconds to keep phone in sync with desktop changes
fetchAppState();
setInterval(fetchAppState, 5000);

// Check chat status initially and periodically
checkChatStatus();
setInterval(checkChatStatus, 10000); // Check every 10 seconds
