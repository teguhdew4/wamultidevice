/**
 * WhatsApp Gateway Dashboard - Application Logic
 */

// API Configuration
const API_BASE = window.location.origin;
const socket = io(API_BASE);

// DOM Elements
const elements = {
    // Navigation
    navItems: document.querySelectorAll('.nav-item'),
    pageTitle: document.getElementById('pageTitle'),

    // Sections
    sessionsSection: document.getElementById('sessionsSection'),
    messagesSection: document.getElementById('messagesSection'),
    apiDocsSection: document.getElementById('api-docsSection'),
    logsSection: document.getElementById('logsSection'),

    // Sessions
    sessionsList: document.getElementById('sessionsList'),
    createSessionBtn: document.getElementById('createSessionBtn'),
    refreshSessions: document.getElementById('refreshSessions'),

    // Messages
    messageForm: document.getElementById('messageForm'),
    msgSession: document.getElementById('msgSession'),
    msgTo: document.getElementById('msgTo'),
    msgType: document.getElementById('msgType'),
    msgContent: document.getElementById('msgContent'),
    mediaUrl: document.getElementById('mediaUrl'),
    mediaUrlGroup: document.getElementById('mediaUrlGroup'),

    // Logs
    logsContainer: document.getElementById('logsContainer'),
    clearLogs: document.getElementById('clearLogs'),

    // Modals
    qrModal: document.getElementById('qrModal'),
    qrCode: document.getElementById('qrCode'),
    closeQrModal: document.getElementById('closeQrModal'),
    createSessionModal: document.getElementById('createSessionModal'),
    createSessionForm: document.getElementById('createSessionForm'),
    closeCreateModal: document.getElementById('closeCreateModal'),

    // Status
    wsStatus: document.getElementById('wsStatus'),
    wsStatusText: document.getElementById('wsStatusText'),

    // Toast
    toastContainer: document.getElementById('toastContainer')
};

// State
let currentSection = 'sessions';
let sessions = [];
let pendingSessionId = null;
let authToken = localStorage.getItem('wa_gateway_token');
let currentUser = JSON.parse(localStorage.getItem('wa_gateway_user') || 'null');

// ========================================
// Authentication
// ========================================

async function checkAuthentication() {
    if (!authToken) {
        redirectToLogin();
        return false;
    }

    try {
        const response = await fetch(`${API_BASE}/api/auth/me`, {
            headers: {
                'Authorization': `Bearer ${authToken}`
            }
        });
        const data = await response.json();

        if (!data.success) {
            // Token invalid
            clearAuth();
            redirectToLogin();
            return false;
        }

        currentUser = data.user;
        return true;
    } catch (error) {
        console.error('Auth check failed:', error);
        clearAuth();
        redirectToLogin();
        return false;
    }
}

function redirectToLogin() {
    window.location.href = '/login.html';
}

function clearAuth() {
    authToken = null;
    currentUser = null;
    localStorage.removeItem('wa_gateway_token');
    localStorage.removeItem('wa_gateway_user');
}

function logout() {
    clearAuth();
    redirectToLogin();
}

// Get auth headers for API calls
function getAuthHeaders() {
    const headers = {
        'Content-Type': 'application/json'
    };
    if (authToken) {
        headers['Authorization'] = `Bearer ${authToken}`;
    }
    return headers;
}

// ========================================
// Utility Functions
// ========================================

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.textContent = message;
    elements.toastContainer.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateX(100%)';
        setTimeout(() => toast.remove(), 300);
    }, 4000);
}

function formatTime(date = new Date()) {
    return date.toLocaleTimeString('en-US', { hour12: false });
}

function addLog(type, message) {
    const logEntry = document.createElement('div');
    logEntry.className = `log-entry log-${type}`;
    logEntry.innerHTML = `
    <span class="log-time">${formatTime()}</span>
    <span class="log-type">${type.toUpperCase()}</span>
    <span class="log-message">${message}</span>
  `;

    elements.logsContainer.insertBefore(logEntry, elements.logsContainer.firstChild);

    // Keep only last 100 logs
    while (elements.logsContainer.children.length > 100) {
        elements.logsContainer.lastChild.remove();
    }
}

// ========================================
// API Functions
// ========================================

async function api(endpoint, options = {}) {
    try {
        const response = await fetch(`${API_BASE}${endpoint}`, {
            headers: {
                ...getAuthHeaders(),
                ...options.headers
            },
            ...options
        });

        // Handle 401 unauthorized
        if (response.status === 401) {
            clearAuth();
            redirectToLogin();
            return { success: false, message: 'Session expired' };
        }

        return await response.json();
    } catch (error) {
        console.error('API Error:', error);
        showToast('Network error', 'error');
        throw error;
    }
}

async function loadSessions() {
    try {
        const result = await api('/api/sessions');
        sessions = result.sessions || [];
        renderSessions();
        updateSessionDropdown();
    } catch (error) {
        console.error('Failed to load sessions:', error);
    }
}

async function createSession(sessionId) {
    try {
        pendingSessionId = sessionId;
        const result = await api('/api/session/create', {
            method: 'POST',
            body: JSON.stringify({ sessionId })
        });

        if (result.success) {
            showToast('Session created, waiting for QR...', 'info');
            addLog('info', `Session "${sessionId}" created`);
            closeModal(elements.createSessionModal);
            openModal(elements.qrModal);
            loadSessions();
        } else {
            showToast(result.message, 'error');
            addLog('error', result.message);
        }
    } catch (error) {
        showToast('Failed to create session', 'error');
    }
}

async function deleteSession(sessionId) {
    if (!confirm(`Delete session "${sessionId}"?`)) return;

    try {
        const result = await api(`/api/session/${sessionId}`, {
            method: 'DELETE'
        });

        if (result.success) {
            showToast('Session deleted', 'success');
            addLog('warning', `Session "${sessionId}" deleted`);
            loadSessions();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to delete session', 'error');
    }
}

async function sendMessage(e) {
    e.preventDefault();

    const sessionId = elements.msgSession.value;
    const to = elements.msgTo.value;
    const type = elements.msgType.value;
    const content = elements.msgContent.value;
    const mediaUrl = elements.mediaUrl.value;

    // Confirmation dialog before sending
    const messagePreview = content.length > 50 ? content.substring(0, 50) + '...' : content;
    const typeLabel = type === 'text' ? 'Text Message' : type === 'image' ? 'Image' : 'Document';
    if (!confirm(`Send ${typeLabel} to ${to}?\n\nMessage: ${messagePreview}`)) {
        return;
    }

    let endpoint = '/api/message/send';
    let body = { sessionId, to, text: content };

    if (type === 'image') {
        endpoint = '/api/message/send-image';
        body = { sessionId, to, imageUrl: mediaUrl, caption: content };
    } else if (type === 'document') {
        endpoint = '/api/message/send-document';
        body = { sessionId, to, documentUrl: mediaUrl, filename: 'document' };
    }

    try {
        const result = await api(endpoint, {
            method: 'POST',
            body: JSON.stringify(body)
        });

        if (result.success) {
            showToast('Message sent!', 'success');
            addLog('success', `Message sent to ${to}`);
            elements.msgContent.value = '';
            elements.mediaUrl.value = '';
        } else {
            showToast(result.message, 'error');
            addLog('error', `Failed: ${result.message}`);
        }
    } catch (error) {
        showToast('Failed to send message', 'error');
    }
}

// ========================================
// Render Functions
// ========================================

function renderSessions() {
    if (sessions.length === 0) {
        elements.sessionsList.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">📵</span>
        <p>No active sessions</p>
        <small>Click "New Session" to get started</small>
      </div>
    `;
        return;
    }

    elements.sessionsList.innerHTML = sessions.map(session => `
    <div class="session-card">
      <div class="session-header">
        <span class="session-id">${session.sessionId}</span>
        <span class="session-status ${session.status}">
          ${getStatusIcon(session.status)} ${formatStatus(session.status)}
        </span>
      </div>
      <div class="session-actions">
        ${session.hasQr ? `
          <button class="btn btn-secondary btn-sm" onclick="showQr('${session.sessionId}')">
            📷 Show QR
          </button>
        ` : ''}
        <button class="btn btn-danger btn-sm" onclick="deleteSession('${session.sessionId}')">
          🗑️ Delete
        </button>
      </div>
    </div>
  `).join('');
}

function getStatusIcon(status) {
    switch (status) {
        case 'connected': return '🟢';
        case 'waiting_qr': return '🟡';
        case 'connecting': return '🔵';
        default: return '⚪';
    }
}

function formatStatus(status) {
    return status.replace('_', ' ').replace(/\b\w/g, l => l.toUpperCase());
}

function updateSessionDropdown() {
    const connectedSessions = sessions.filter(s => s.status === 'connected');
    elements.msgSession.innerHTML = `
    <option value="">Select session...</option>
    ${connectedSessions.map(s => `
      <option value="${s.sessionId}">${s.sessionId}</option>
    `).join('')}
  `;
}

// ========================================
// Modal Functions
// ========================================

function openModal(modal) {
    modal.classList.add('active');
}

function closeModal(modal) {
    modal.classList.remove('active');
}

async function showQr(sessionId) {
    pendingSessionId = sessionId;
    openModal(elements.qrModal);

    try {
        const result = await api(`/api/session/${sessionId}`);
        if (result.qrCode) {
            displayQrCode(result.qrCode);
        }
    } catch (error) {
        console.error('Failed to get QR:', error);
    }
}

function displayQrCode(qrData) {
    // Use a QR code library or display as text
    const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=256x256&data=${encodeURIComponent(qrData)}`;
    elements.qrCode.innerHTML = `<img src="${qrUrl}" alt="QR Code">`;
}

// ========================================
// Navigation
// ========================================

function switchSection(section) {
    currentSection = section;

    // Update nav
    elements.navItems.forEach(item => {
        item.classList.toggle('active', item.dataset.section === section);
    });

    // Update title
    const titles = {
        sessions: 'Sessions',
        contacts: 'Contacts',
        automation: 'Automation',
        messages: 'Send Message',
        settings: 'Settings',
        reports: 'Reports',
        'api-docs': 'API Documentation',
        logs: 'Event Logs'
    };
    elements.pageTitle.textContent = titles[section];

    // Show/hide sections
    elements.sessionsSection.classList.toggle('hidden', section !== 'sessions');
    elements.messagesSection.classList.toggle('hidden', section !== 'messages');
    if (elements.apiDocsSection) {
        elements.apiDocsSection.classList.toggle('hidden', section !== 'api-docs');
    }
    elements.logsSection.classList.toggle('hidden', section !== 'logs');

    // Contacts section
    const contactsSection = document.getElementById('contactsSection');
    if (contactsSection) {
        contactsSection.classList.toggle('hidden', section !== 'contacts');
    }

    // Settings section
    const settingsSection = document.getElementById('settingsSection');
    if (settingsSection) {
        settingsSection.classList.toggle('hidden', section !== 'settings');
    }

    // Automation section
    const automationSection = document.getElementById('automationSection');
    if (automationSection) {
        automationSection.classList.toggle('hidden', section !== 'automation');
    }

    // Update header button visibility
    document.querySelector('.header-actions').style.display =
        section === 'sessions' ? 'block' : 'none';

    // Update base URL in API docs
    const baseUrlEl = document.getElementById('baseUrl');
    if (baseUrlEl) {
        baseUrlEl.textContent = window.location.origin;
    }

    // Load contacts data when switching to contacts section
    if (section === 'contacts') {
        loadContacts();
        loadGroups();
    }

    // Load settings when switching to settings section
    if (section === 'settings') {
        loadSettings();
    }

    // Load automation data when switching to automation section
    if (section === 'automation') {
        loadAutoReplies();
        loadChatFlows();
        loadScheduledMessages();
        loadWebhooks();
    }

    // Reports section
    const reportsSection = document.getElementById('reportsSection');
    if (reportsSection) {
        reportsSection.classList.toggle('hidden', section !== 'reports');
    }

    // Load reports when switching to reports section
    if (section === 'reports') {
        loadReports();
    }
}

// ========================================
// WebSocket Events
// ========================================

socket.on('connect', () => {
    elements.wsStatus.className = 'status-dot connected';
    elements.wsStatusText.textContent = 'Connected';
    addLog('success', 'WebSocket connected');
});

socket.on('disconnect', () => {
    elements.wsStatus.className = 'status-dot disconnected';
    elements.wsStatusText.textContent = 'Disconnected';
    addLog('error', 'WebSocket disconnected');
});

socket.on('qr', (data) => {
    addLog('info', `QR code generated for ${data.sessionId}`);
    if (data.sessionId === pendingSessionId) {
        displayQrCode(data.qrCode);
    }
    loadSessions();
});

socket.on('connection.update', (data) => {
    addLog('info', `Session ${data.sessionId}: ${data.status}`);

    if (data.status === 'connected') {
        showToast(`Session "${data.sessionId}" connected!`, 'success');
        closeModal(elements.qrModal);
        pendingSessionId = null;
    }

    loadSessions();
});

socket.on('message', (data) => {
    const from = data.message?.from || 'unknown';
    const text = data.message?.text || '[media]';
    addLog('info', `📩 ${data.sessionId}: ${from} - ${text.substring(0, 50)}...`);
});

socket.on('logged.out', (data) => {
    addLog('warning', `Session "${data.sessionId}" logged out`);
    showToast(`Session "${data.sessionId}" logged out`, 'warning');
    loadSessions();
});

// ========================================
// Event Listeners
// ========================================

// Navigation
elements.navItems.forEach(item => {
    item.addEventListener('click', (e) => {
        e.preventDefault();
        switchSection(item.dataset.section);
    });
});

// Sessions
elements.createSessionBtn.addEventListener('click', () => {
    openModal(elements.createSessionModal);
});

elements.refreshSessions.addEventListener('click', loadSessions);

elements.createSessionForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const sessionId = document.getElementById('sessionId').value.trim();
    if (sessionId) {
        createSession(sessionId);
        document.getElementById('sessionId').value = '';
    }
});

// Messages
elements.messageForm.addEventListener('submit', sendMessage);

elements.msgType.addEventListener('change', () => {
    const showMedia = ['image', 'document'].includes(elements.msgType.value);
    elements.mediaUrlGroup.classList.toggle('hidden', !showMedia);
});

// Logs
elements.clearLogs.addEventListener('click', () => {
    elements.logsContainer.innerHTML = `
    <div class="log-entry log-info">
      <span class="log-time">${formatTime()}</span>
      <span class="log-type">INFO</span>
      <span class="log-message">Logs cleared</span>
    </div>
  `;
});

// Modals
elements.closeQrModal.addEventListener('click', () => closeModal(elements.qrModal));
elements.closeCreateModal.addEventListener('click', () => closeModal(elements.createSessionModal));

document.querySelectorAll('.modal-backdrop').forEach(backdrop => {
    backdrop.addEventListener('click', () => {
        closeModal(backdrop.closest('.modal'));
    });
});

// ========================================
// Initialize
// ========================================

document.addEventListener('DOMContentLoaded', async () => {
    // Check authentication first
    const isAuthenticated = await checkAuthentication();
    if (!isAuthenticated) {
        return; // Will redirect to login
    }

    // Update user display if exists
    const userDisplay = document.getElementById('userDisplay');
    if (userDisplay && currentUser) {
        userDisplay.textContent = currentUser.username;
    }

    loadSessions();
    addLog('info', 'Dashboard initialized');
});

// Make functions globally available
window.deleteSession = deleteSession;
window.showQr = showQr;
window.logout = logout;

// ========================================
// API Documentation Functions
// ========================================

function toggleEndpoint(header) {
    header.classList.toggle('active');
    const body = header.nextElementSibling;
    if (body) {
        body.classList.toggle('active');
    }
}

function copyCode(btn) {
    const codeBlock = btn.closest('.code-block');
    const code = codeBlock.querySelector('code');
    if (code) {
        navigator.clipboard.writeText(code.textContent).then(() => {
            btn.textContent = '✅ Copied!';
            btn.classList.add('copied');
            setTimeout(() => {
                btn.textContent = '📋 Copy';
                btn.classList.remove('copied');
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy:', err);
        });
    }
}

// Make API docs functions globally available
window.toggleEndpoint = toggleEndpoint;
window.copyCode = copyCode;

// ========================================
// Contacts Management
// ========================================

// Contact state
let contacts = [];
let groups = [];
let currentGroupFilter = '';
let contactsPage = 1;
let contactsLimit = 50;
let totalContacts = 0;
let contactSearchTimeout = null;
let selectedImportFile = null;

// Contact Elements
const contactElements = {
    contactsSection: document.getElementById('contactsSection'),
    contactsTableBody: document.getElementById('contactsTableBody'),
    contactSearch: document.getElementById('contactSearch'),
    groupsList: document.getElementById('groupsList'),
    allContactsCount: document.getElementById('allContactsCount'),
    paginationInfo: document.querySelector('.pagination-info'),
    prevPageBtn: document.getElementById('prevPageBtn'),
    nextPageBtn: document.getElementById('nextPageBtn'),
    addContactBtn: document.getElementById('addContactBtn'),
    addGroupBtn: document.getElementById('addGroupBtn'),
    importContactsBtn: document.getElementById('importContactsBtn'),
    exportContactsBtn: document.getElementById('exportContactsBtn'),
    contactModal: document.getElementById('contactModal'),
    contactForm: document.getElementById('contactForm'),
    closeContactModal: document.getElementById('closeContactModal'),
    groupModal: document.getElementById('groupModal'),
    groupForm: document.getElementById('groupForm'),
    closeGroupModal: document.getElementById('closeGroupModal'),
    importModal: document.getElementById('importModal'),
    closeImportModal: document.getElementById('closeImportModal'),
    importDropzone: document.getElementById('importDropzone'),
    importFile: document.getElementById('importFile'),
    importGroup: document.getElementById('importGroup'),
    startImportBtn: document.getElementById('startImportBtn'),
    previewCount: document.getElementById('previewCount'),
    importPreview: document.getElementById('importPreview'),
    groupIconPicker: document.getElementById('groupIconPicker'),
    selectAllContacts: document.getElementById('selectAllContacts')
};

// Load contacts
async function loadContacts() {
    try {
        const search = contactElements.contactSearch?.value || '';
        const result = await api(`/api/contacts?page=${contactsPage}&limit=${contactsLimit}&search=${encodeURIComponent(search)}&group=${currentGroupFilter}`);

        if (result.success) {
            contacts = result.contacts;
            totalContacts = result.pagination.total;
            renderContacts();
            updatePagination(result.pagination);
        }
    } catch (error) {
        console.error('Failed to load contacts:', error);
    }
}

// Load groups
async function loadGroups() {
    try {
        const result = await api('/api/contacts/groups/list');
        if (result.success) {
            groups = result.groups;
            renderGroups();
            updateGroupDropdowns();
        }
    } catch (error) {
        console.error('Failed to load groups:', error);
    }
}

// Render contacts table
function renderContacts() {
    if (!contactElements.contactsTableBody) return;

    if (contacts.length === 0) {
        contactElements.contactsTableBody.innerHTML = `
            <tr class="empty-row">
                <td colspan="7">
                    <div class="empty-state">
                        <span class="empty-icon">👥</span>
                        <p>No contacts found</p>
                        <small>Add contacts or import from CSV/Excel</small>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    contactElements.contactsTableBody.innerHTML = contacts.map(contact => `
        <tr data-id="${contact._id}">
            <td><input type="checkbox" class="contact-checkbox" value="${contact._id}"></td>
            <td class="contact-name">${escapeHtml(contact.name)}</td>
            <td class="contact-phone">${contact.phone}</td>
            <td>${contact.email || '-'}</td>
            <td>${contact.company || '-'}</td>
            <td class="contact-groups">
                ${(contact.groups || []).map(g => `
                    <span class="group-badge" style="background: ${g.color}20; color: ${g.color}">
                        ${g.icon || '👥'} ${g.name}
                    </span>
                `).join('')}
            </td>
            <td class="contact-actions">
                <button onclick="editContact('${contact._id}')" title="Edit">✏️</button>
                <button onclick="deleteContact('${contact._id}')" title="Delete">🗑️</button>
                <button onclick="sendToContact('${contact.phone}')" title="Send Message">💬</button>
            </td>
        </tr>
    `).join('');
}

// Render groups list
function renderGroups() {
    if (!contactElements.groupsList) return;

    const allCount = totalContacts;
    let html = `
        <div class="group-item ${currentGroupFilter === '' ? 'active' : ''}" data-group="" onclick="filterByGroup('')">
            <span class="group-icon">👥</span>
            <span class="group-name">All Contacts</span>
            <span class="group-count">${allCount}</span>
        </div>
    `;

    html += groups.map(group => `
        <div class="group-item ${currentGroupFilter === group._id ? 'active' : ''}" data-group="${group._id}" onclick="filterByGroup('${group._id}')">
            <span class="group-icon">${group.icon || '👥'}</span>
            <span class="group-name">${escapeHtml(group.name)}</span>
            <span class="group-count">${group.memberCount || 0}</span>
            <div class="group-actions">
                <button class="group-action-btn" onclick="event.stopPropagation(); editGroup('${group._id}')" title="Edit">✏️</button>
                <button class="group-action-btn" onclick="event.stopPropagation(); deleteGroup('${group._id}')" title="Delete">🗑️</button>
            </div>
        </div>
    `).join('');

    contactElements.groupsList.innerHTML = html;
}

// Update pagination
function updatePagination(pagination) {
    if (!contactElements.paginationInfo) return;

    const start = (pagination.page - 1) * pagination.limit + 1;
    const end = Math.min(pagination.page * pagination.limit, pagination.total);

    contactElements.paginationInfo.textContent = pagination.total > 0
        ? `Showing ${start}-${end} of ${pagination.total} contacts`
        : 'No contacts';

    if (contactElements.prevPageBtn) {
        contactElements.prevPageBtn.disabled = pagination.page <= 1;
    }
    if (contactElements.nextPageBtn) {
        contactElements.nextPageBtn.disabled = pagination.page >= pagination.pages;
    }
}

// Update group dropdowns
function updateGroupDropdowns() {
    const contactGroupsSelect = document.getElementById('contactGroups');
    const importGroupSelect = document.getElementById('importGroup');

    if (contactGroupsSelect) {
        contactGroupsSelect.innerHTML = groups.map(g =>
            `<option value="${g._id}">${g.icon || '👥'} ${g.name}</option>`
        ).join('');
    }

    if (importGroupSelect) {
        importGroupSelect.innerHTML = `<option value="">No group</option>` +
            groups.map(g => `<option value="${g._id}">${g.icon || '👥'} ${g.name}</option>`).join('');
    }
}

// Filter by group
function filterByGroup(groupId) {
    currentGroupFilter = groupId;
    contactsPage = 1;
    loadContacts();
    loadGroups(); // Refresh to update active state
}

// Open add contact modal
function openAddContactModal() {
    document.getElementById('contactModalTitle').textContent = 'Add Contact';
    document.getElementById('contactId').value = '';
    contactElements.contactForm.reset();
    openModal(contactElements.contactModal);
}

// Edit contact
async function editContact(id) {
    try {
        const result = await api(`/api/contacts/${id}`);
        if (result.success) {
            const contact = result.contact;
            document.getElementById('contactModalTitle').textContent = 'Edit Contact';
            document.getElementById('contactId').value = contact._id;
            document.getElementById('contactName').value = contact.name;
            document.getElementById('contactPhone').value = contact.phone;
            document.getElementById('contactEmail').value = contact.email || '';
            document.getElementById('contactCompany').value = contact.company || '';
            document.getElementById('contactNotes').value = contact.notes || '';

            // Select groups
            const groupSelect = document.getElementById('contactGroups');
            if (groupSelect) {
                Array.from(groupSelect.options).forEach(opt => {
                    opt.selected = (contact.groups || []).some(g => g._id === opt.value);
                });
            }

            openModal(contactElements.contactModal);
        }
    } catch (error) {
        showToast('Failed to load contact', 'error');
    }
}

// Save contact
async function saveContact(e) {
    e.preventDefault();

    const id = document.getElementById('contactId').value;
    const groupSelect = document.getElementById('contactGroups');
    const selectedGroups = Array.from(groupSelect?.selectedOptions || []).map(opt => opt.value);

    const data = {
        name: document.getElementById('contactName').value,
        phone: document.getElementById('contactPhone').value,
        email: document.getElementById('contactEmail').value || null,
        company: document.getElementById('contactCompany').value || null,
        notes: document.getElementById('contactNotes').value || null,
        groups: selectedGroups
    };

    try {
        const endpoint = id ? `/api/contacts/${id}` : '/api/contacts';
        const method = id ? 'PUT' : 'POST';

        const result = await api(endpoint, {
            method,
            body: JSON.stringify(data)
        });

        if (result.success) {
            showToast(id ? 'Contact updated' : 'Contact created', 'success');
            closeModal(contactElements.contactModal);
            loadContacts();
            loadGroups();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to save contact', 'error');
    }
}

// Delete contact
async function deleteContact(id) {
    if (!confirm('Delete this contact?')) return;

    try {
        const result = await api(`/api/contacts/${id}`, { method: 'DELETE' });
        if (result.success) {
            showToast('Contact deleted', 'success');
            loadContacts();
            loadGroups();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to delete contact', 'error');
    }
}

// Send message to contact
function sendToContact(phone) {
    document.getElementById('msgTo').value = phone;
    switchSection('messages');
}

// Open add group modal
function openAddGroupModal() {
    document.getElementById('groupModalTitle').textContent = 'Add Group';
    document.getElementById('groupId').value = '';
    contactElements.groupForm.reset();
    document.getElementById('groupColor').value = '#6366f1';
    document.getElementById('groupIcon').value = '👥';

    // Reset icon picker
    document.querySelectorAll('.icon-option').forEach(opt => {
        opt.classList.toggle('selected', opt.dataset.icon === '👥');
    });

    openModal(contactElements.groupModal);
}

// Edit group
async function editGroup(id) {
    const group = groups.find(g => g._id === id);
    if (!group) return;

    document.getElementById('groupModalTitle').textContent = 'Edit Group';
    document.getElementById('groupId').value = group._id;
    document.getElementById('groupName').value = group.name;
    document.getElementById('groupDescription').value = group.description || '';
    document.getElementById('groupColor').value = group.color || '#6366f1';
    document.getElementById('groupIcon').value = group.icon || '👥';

    // Update icon picker
    document.querySelectorAll('.icon-option').forEach(opt => {
        opt.classList.toggle('selected', opt.dataset.icon === (group.icon || '👥'));
    });

    openModal(contactElements.groupModal);
}

// Save group
async function saveGroup(e) {
    e.preventDefault();

    const id = document.getElementById('groupId').value;
    const data = {
        name: document.getElementById('groupName').value,
        description: document.getElementById('groupDescription').value || null,
        color: document.getElementById('groupColor').value,
        icon: document.getElementById('groupIcon').value
    };

    try {
        const endpoint = id ? `/api/contacts/groups/${id}` : '/api/contacts/groups';
        const method = id ? 'PUT' : 'POST';

        const result = await api(endpoint, {
            method,
            body: JSON.stringify(data)
        });

        if (result.success) {
            showToast(id ? 'Group updated' : 'Group created', 'success');
            closeModal(contactElements.groupModal);
            loadGroups();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to save group', 'error');
    }
}

// Delete group
async function deleteGroup(id) {
    if (!confirm('Delete this group? Contacts will not be deleted.')) return;

    try {
        const result = await api(`/api/contacts/groups/${id}`, { method: 'DELETE' });
        if (result.success) {
            showToast('Group deleted', 'success');
            if (currentGroupFilter === id) {
                currentGroupFilter = '';
            }
            loadGroups();
            loadContacts();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to delete group', 'error');
    }
}

// Open import modal
function openImportModal() {
    selectedImportFile = null;
    if (contactElements.importDropzone) {
        contactElements.importDropzone.classList.remove('has-file');
        contactElements.importDropzone.querySelector('p').textContent = 'Drag & drop your file here';
    }
    if (contactElements.importPreview) {
        contactElements.importPreview.classList.add('hidden');
    }
    if (contactElements.startImportBtn) {
        contactElements.startImportBtn.disabled = true;
    }
    if (contactElements.importFile) {
        contactElements.importFile.value = '';
    }
    openModal(contactElements.importModal);
}

// Handle file select for import
function handleImportFile(file) {
    if (!file) return;

    const validTypes = ['.csv', '.xlsx', '.xls'];
    const ext = '.' + file.name.split('.').pop().toLowerCase();

    if (!validTypes.includes(ext)) {
        showToast('Please select a CSV or Excel file', 'error');
        return;
    }

    selectedImportFile = file;

    if (contactElements.importDropzone) {
        contactElements.importDropzone.classList.add('has-file');
        contactElements.importDropzone.querySelector('p').textContent = file.name;
    }
    if (contactElements.startImportBtn) {
        contactElements.startImportBtn.disabled = false;
    }
    if (contactElements.importPreview) {
        contactElements.importPreview.classList.remove('hidden');
        contactElements.previewCount.textContent = 'File ready for import';
    }
}

// Start import
async function startImport() {
    if (!selectedImportFile) return;

    const formData = new FormData();
    formData.append('file', selectedImportFile);

    const groupId = contactElements.importGroup?.value;
    if (groupId) {
        formData.append('groupId', groupId);
    }

    try {
        contactElements.startImportBtn.disabled = true;
        contactElements.startImportBtn.textContent = 'Importing...';

        // For FormData, only send Authorization header (no Content-Type)
        const headers = {};
        if (authToken) {
            headers['Authorization'] = `Bearer ${authToken}`;
        }

        const response = await fetch(`${API_BASE}/api/contacts/import`, {
            method: 'POST',
            headers,
            body: formData
        });

        const result = await response.json();

        if (result.success) {
            showToast(result.message, 'success');
            closeModal(contactElements.importModal);
            loadContacts();
            loadGroups();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Import failed', 'error');
    } finally {
        contactElements.startImportBtn.disabled = false;
        contactElements.startImportBtn.textContent = 'Import Contacts';
    }
}

// Export contacts
async function exportContacts() {
    try {
        const groupParam = currentGroupFilter ? `?group=${currentGroupFilter}` : '';
        window.open(`${API_BASE}/api/contacts/export/csv${groupParam}`, '_blank');
    } catch (error) {
        showToast('Export failed', 'error');
    }
}

// Helper function
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Contact event listeners (initialize if elements exist)
if (contactElements.addContactBtn) {
    contactElements.addContactBtn.addEventListener('click', openAddContactModal);
}
if (contactElements.addGroupBtn) {
    contactElements.addGroupBtn.addEventListener('click', openAddGroupModal);
}
if (contactElements.importContactsBtn) {
    contactElements.importContactsBtn.addEventListener('click', openImportModal);
}
if (contactElements.exportContactsBtn) {
    contactElements.exportContactsBtn.addEventListener('click', exportContacts);
}
if (contactElements.contactForm) {
    contactElements.contactForm.addEventListener('submit', saveContact);
}
if (contactElements.groupForm) {
    contactElements.groupForm.addEventListener('submit', saveGroup);
}
if (contactElements.closeContactModal) {
    contactElements.closeContactModal.addEventListener('click', () => closeModal(contactElements.contactModal));
}
if (contactElements.closeGroupModal) {
    contactElements.closeGroupModal.addEventListener('click', () => closeModal(contactElements.groupModal));
}
if (contactElements.closeImportModal) {
    contactElements.closeImportModal.addEventListener('click', () => closeModal(contactElements.importModal));
}
if (contactElements.contactSearch) {
    contactElements.contactSearch.addEventListener('input', (e) => {
        clearTimeout(contactSearchTimeout);
        contactSearchTimeout = setTimeout(() => {
            contactsPage = 1;
            loadContacts();
        }, 300);
    });
}
if (contactElements.prevPageBtn) {
    contactElements.prevPageBtn.addEventListener('click', () => {
        if (contactsPage > 1) {
            contactsPage--;
            loadContacts();
        }
    });
}
if (contactElements.nextPageBtn) {
    contactElements.nextPageBtn.addEventListener('click', () => {
        contactsPage++;
        loadContacts();
    });
}

// Import drag & drop
if (contactElements.importDropzone) {
    contactElements.importDropzone.addEventListener('click', () => {
        contactElements.importFile?.click();
    });

    contactElements.importDropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        contactElements.importDropzone.classList.add('dragover');
    });

    contactElements.importDropzone.addEventListener('dragleave', () => {
        contactElements.importDropzone.classList.remove('dragover');
    });

    contactElements.importDropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        contactElements.importDropzone.classList.remove('dragover');
        const file = e.dataTransfer.files[0];
        handleImportFile(file);
    });
}

if (contactElements.importFile) {
    contactElements.importFile.addEventListener('change', (e) => {
        handleImportFile(e.target.files[0]);
    });
}

if (contactElements.startImportBtn) {
    contactElements.startImportBtn.addEventListener('click', startImport);
}

// Icon picker
if (contactElements.groupIconPicker) {
    contactElements.groupIconPicker.addEventListener('click', (e) => {
        if (e.target.classList.contains('icon-option')) {
            document.querySelectorAll('.icon-option').forEach(opt => opt.classList.remove('selected'));
            e.target.classList.add('selected');
            document.getElementById('groupIcon').value = e.target.dataset.icon;
        }
    });
}

// Make contact functions globally available
window.editContact = editContact;
window.deleteContact = deleteContact;
window.sendToContact = sendToContact;
window.filterByGroup = filterByGroup;
window.editGroup = editGroup;
window.deleteGroup = deleteGroup;

// ========================================
// Settings Management
// ========================================

// Settings elements
const settingsElements = {
    delayEnabled: document.getElementById('delayEnabled'),
    minDelay: document.getElementById('minDelay'),
    maxDelay: document.getElementById('maxDelay'),
    minDelayValue: document.getElementById('minDelayValue'),
    maxDelayValue: document.getElementById('maxDelayValue'),
    randomDelay: document.getElementById('randomDelay'),
    typingIndicator: document.getElementById('typingIndicator'),
    saveSettingsBtn: document.getElementById('saveSettingsBtn'),
    apiKeyDisplay: document.getElementById('apiKeyDisplay'),
    copyApiKeyBtn: document.getElementById('copyApiKeyBtn')
};

// Update slider value display
function updateSliderValue(slider, display) {
    if (!slider || !display) return;
    const seconds = (slider.value / 1000).toFixed(1);
    display.textContent = `${seconds}s`;
}

// Load settings from API
async function loadSettings() {
    try {
        const result = await api('/api/settings');
        if (result.success && result.settings) {
            if (settingsElements.apiKeyDisplay) {
                settingsElements.apiKeyDisplay.value = result.settings.apiKey || 'No API Key found';
            }
            const { delay } = result.settings;

            if (settingsElements.delayEnabled) {
                settingsElements.delayEnabled.checked = delay.enabled;
            }
            if (settingsElements.minDelay) {
                settingsElements.minDelay.value = delay.minDelay;
                updateSliderValue(settingsElements.minDelay, settingsElements.minDelayValue);
            }
            if (settingsElements.maxDelay) {
                settingsElements.maxDelay.value = delay.maxDelay;
                updateSliderValue(settingsElements.maxDelay, settingsElements.maxDelayValue);
            }
            if (settingsElements.randomDelay) {
                settingsElements.randomDelay.checked = delay.randomDelay;
            }
            if (settingsElements.typingIndicator) {
                settingsElements.typingIndicator.checked = delay.typingIndicator;
            }
        }

        // Load IP whitelist
        loadIpWhitelist();
    } catch (error) {
        console.error('Failed to load settings:', error);
    }
}

// Save settings to API
async function saveSettings() {
    try {
        const delay = {
            enabled: settingsElements.delayEnabled?.checked ?? true,
            minDelay: parseInt(settingsElements.minDelay?.value) || 1000,
            maxDelay: parseInt(settingsElements.maxDelay?.value) || 3000,
            randomDelay: settingsElements.randomDelay?.checked ?? true,
            typingIndicator: settingsElements.typingIndicator?.checked ?? true
        };

        // Validate min <= max
        if (delay.minDelay > delay.maxDelay) {
            delay.maxDelay = delay.minDelay;
            if (settingsElements.maxDelay) {
                settingsElements.maxDelay.value = delay.maxDelay;
                updateSliderValue(settingsElements.maxDelay, settingsElements.maxDelayValue);
            }
        }

        const result = await api('/api/settings', {
            method: 'PUT',
            body: JSON.stringify({ delay })
        });

        if (result.success) {
            showToast('Settings saved', 'success');
        } else {
            showToast(result.message || 'Failed to save', 'error');
        }
    } catch (error) {
        showToast('Failed to save settings', 'error');
    }
}

// Settings event listeners
if (settingsElements.minDelay) {
    settingsElements.minDelay.addEventListener('input', () => {
        updateSliderValue(settingsElements.minDelay, settingsElements.minDelayValue);
    });
}

if (settingsElements.maxDelay) {
    settingsElements.maxDelay.addEventListener('input', () => {
        updateSliderValue(settingsElements.maxDelay, settingsElements.maxDelayValue);
    });
}

if (settingsElements.saveSettingsBtn) {
    settingsElements.saveSettingsBtn.addEventListener('click', saveSettings);
}

if (settingsElements.copyApiKeyBtn) {
    settingsElements.copyApiKeyBtn.addEventListener('click', () => {
        const key = settingsElements.apiKeyDisplay?.value;
        if (key && key !== 'Loading...') {
            navigator.clipboard.writeText(key)
                .then(() => showToast('API Key copied to clipboard', 'success'))
                .catch(() => showToast('Failed to copy', 'error'));
        }
    });
}

// ========================================
// Auto Reply Management
// ========================================

let autoReplies = [];

// Auto Reply DOM elements - use getters to avoid null references
const autoReplyElements = {
    get tableBody() { return document.getElementById('autoReplyTableBody'); },
    get addBtn() { return document.getElementById('addAutoReplyBtn'); },
    get modal() { return document.getElementById('autoReplyModal'); },
    get closeModal() { return document.getElementById('closeAutoReplyModal'); },
    get form() { return document.getElementById('autoReplyForm'); },
    get modalTitle() { return document.getElementById('autoReplyModalTitle'); },
    get id() { return document.getElementById('autoReplyId'); },
    get name() { return document.getElementById('autoReplyName'); },
    get keyword() { return document.getElementById('autoReplyKeyword'); },
    get matchType() { return document.getElementById('autoReplyMatchType'); },
    get response() { return document.getElementById('autoReplyResponse'); },
    get priority() { return document.getElementById('autoReplyPriority'); },
    get active() { return document.getElementById('autoReplyActive'); }
};

// Load auto-reply rules
async function loadAutoReplies() {
    try {
        const result = await api('/api/auto-reply');
        if (result.success) {
            autoReplies = result.rules;
            renderAutoReplies();
        }
    } catch (error) {
        console.error('Failed to load auto-replies:', error);
    }
}

// Render auto-reply table
function renderAutoReplies() {
    if (!autoReplyElements.tableBody) return;

    if (autoReplies.length === 0) {
        autoReplyElements.tableBody.innerHTML = `
            <tr class="empty-row">
                <td colspan="7">
                    <div class="empty-state">
                        <span class="empty-icon">🔄</span>
                        <p>No auto-reply rules yet</p>
                        <small>Click "Add Rule" to create your first auto-reply</small>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    autoReplyElements.tableBody.innerHTML = autoReplies.map(rule => `
        <tr>
            <td>
                <span class="status-badge ${rule.isActive ? 'active' : 'inactive'}">
                    ${rule.isActive ? '✓ Active' : '○ Inactive'}
                </span>
            </td>
            <td>${escapeHtml(rule.name)}</td>
            <td><span class="keyword-badge">${escapeHtml(rule.keyword)}</span></td>
            <td><span class="match-type-badge">${rule.matchType}</span></td>
            <td><span class="response-preview">${escapeHtml(rule.response)}</span></td>
            <td>${rule.triggerCount || 0}</td>
            <td>
                <div class="action-btns">
                    <button onclick="editAutoReply('${rule._id}')" title="Edit">✏️</button>
                    <button onclick="toggleAutoReply('${rule._id}')" title="${rule.isActive ? 'Deactivate' : 'Activate'}">
                        ${rule.isActive ? '⏸️' : '▶️'}
                    </button>
                    <button onclick="deleteAutoReply('${rule._id}')" title="Delete">🗑️</button>
                </div>
            </td>
        </tr>
    `).join('');
}

// Escape HTML for XSS prevention
function escapeHtml(text) {
    if (!text) return '';
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Open add auto-reply modal
function openAddAutoReplyModal() {
    autoReplyElements.modalTitle.textContent = 'Add Auto Reply Rule';
    autoReplyElements.form.reset();
    autoReplyElements.id.value = '';
    autoReplyElements.active.checked = true;
    autoReplyElements.modal.classList.add('active');
}

// Edit auto-reply
function editAutoReply(id) {
    const rule = autoReplies.find(r => r._id === id);
    if (!rule) return;

    autoReplyElements.modalTitle.textContent = 'Edit Auto Reply Rule';
    autoReplyElements.id.value = rule._id;
    autoReplyElements.name.value = rule.name;
    autoReplyElements.keyword.value = rule.keyword;
    autoReplyElements.matchType.value = rule.matchType;
    autoReplyElements.response.value = rule.response;
    autoReplyElements.priority.value = rule.priority || 0;
    autoReplyElements.active.checked = rule.isActive;
    autoReplyElements.modal.classList.add('active');
}

// Save auto-reply
async function saveAutoReply(e) {
    e.preventDefault();

    const data = {
        name: autoReplyElements.name.value,
        keyword: autoReplyElements.keyword.value,
        matchType: autoReplyElements.matchType.value,
        response: autoReplyElements.response.value,
        priority: parseInt(autoReplyElements.priority.value) || 0,
        isActive: autoReplyElements.active.checked
    };

    const id = autoReplyElements.id.value;
    const url = id ? `/api/auto-reply/${id}` : '/api/auto-reply';
    const method = id ? 'PUT' : 'POST';

    try {
        const result = await api(url, { method, body: JSON.stringify(data) });
        if (result.success) {
            showToast(id ? 'Rule updated' : 'Rule created', 'success');
            autoReplyElements.modal.classList.remove('active');
            loadAutoReplies();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to save rule', 'error');
    }
}

// Toggle auto-reply status
async function toggleAutoReply(id) {
    try {
        const result = await api(`/api/auto-reply/${id}/toggle`, { method: 'POST' });
        if (result.success) {
            showToast(result.message, 'success');
            loadAutoReplies();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to toggle rule', 'error');
    }
}

// Delete auto-reply
async function deleteAutoReply(id) {
    if (!confirm('Delete this auto-reply rule?')) return;

    try {
        const result = await api(`/api/auto-reply/${id}`, { method: 'DELETE' });
        if (result.success) {
            showToast('Rule deleted', 'success');
            loadAutoReplies();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to delete rule', 'error');
    }
}

// Close modal
function closeAutoReplyModal() {
    autoReplyElements.modal.classList.remove('active');
}

// Auto-reply event listeners - initialize after DOM is ready
document.addEventListener('DOMContentLoaded', () => {
    const addBtn = document.getElementById('addAutoReplyBtn');
    const closeModal = document.getElementById('closeAutoReplyModal');
    const form = document.getElementById('autoReplyForm');
    const modal = document.getElementById('autoReplyModal');

    if (addBtn) {
        addBtn.addEventListener('click', openAddAutoReplyModal);
    }
    if (closeModal) {
        closeModal.addEventListener('click', closeAutoReplyModal);
    }
    if (form) {
        form.addEventListener('submit', saveAutoReply);
    }
    if (modal) {
        const backdrop = modal.querySelector('.modal-backdrop');
        if (backdrop) {
            backdrop.addEventListener('click', closeAutoReplyModal);
        }
    }
});

// ========================================
// Chatbot Flow Management
// ========================================

let chatFlows = [];

// Chatbot Flow DOM elements - use getters
const chatFlowElements = {
    get tableBody() { return document.getElementById('chatFlowTableBody'); },
    get addBtn() { return document.getElementById('addChatFlowBtn'); },
    get modal() { return document.getElementById('chatFlowModal'); },
    get closeModal() { return document.getElementById('closeChatFlowModal'); },
    get form() { return document.getElementById('chatFlowForm'); },
    get modalTitle() { return document.getElementById('chatFlowModalTitle'); },
    get id() { return document.getElementById('chatFlowId'); },
    get name() { return document.getElementById('chatFlowName'); },
    get description() { return document.getElementById('chatFlowDescription'); },
    get trigger() { return document.getElementById('chatFlowTrigger'); },
    get matchType() { return document.getElementById('chatFlowMatchType'); },
    get timeout() { return document.getElementById('chatFlowTimeout'); },
    get active() { return document.getElementById('chatFlowActive'); }
};

// Load chatbot flows
async function loadChatFlows() {
    try {
        const result = await api('/api/chatbot/flows');
        if (result.success) {
            chatFlows = result.flows;
            renderChatFlows();
        }
    } catch (error) {
        console.error('Failed to load chatbot flows:', error);
    }
}

// Render chatbot flow table
function renderChatFlows() {
    if (!chatFlowElements.tableBody) return;

    if (chatFlows.length === 0) {
        chatFlowElements.tableBody.innerHTML = `
            <tr class="empty-row">
                <td colspan="6">
                    <div class="empty-state">
                        <span class="empty-icon">🤖</span>
                        <p>No chatbot flows yet</p>
                        <small>Click "New Flow" to create your first chatbot</small>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    chatFlowElements.tableBody.innerHTML = chatFlows.map(flow => `
        <tr>
            <td>
                <span class="status-badge ${flow.isActive ? 'active' : 'inactive'}">
                    ${flow.isActive ? '✓ Active' : '○ Inactive'}
                </span>
            </td>
            <td>${escapeHtml(flow.name)}</td>
            <td><span class="keyword-badge">${escapeHtml(flow.triggerKeyword)}</span></td>
            <td><span class="match-type-badge">${flow.triggerMatchType || 'contains'}</span></td>
            <td>${flow.sessionCount || 0}</td>
            <td>
                <div class="action-btns">
                    <button onclick="editChatFlow('${flow._id}')" title="Edit">✏️</button>
                    <button onclick="toggleChatFlow('${flow._id}')" title="${flow.isActive ? 'Deactivate' : 'Activate'}">
                        ${flow.isActive ? '⏸️' : '▶️'}
                    </button>
                    <button onclick="deleteChatFlow('${flow._id}')" title="Delete">🗑️</button>
                </div>
            </td>
        </tr>
    `).join('');
}

// Open add chatbot flow modal
function openAddChatFlowModal() {
    chatFlowElements.modalTitle.textContent = 'New Chatbot Flow';
    chatFlowElements.id.value = '';
    chatFlowElements.name.value = '';
    chatFlowElements.description.value = '';
    chatFlowElements.trigger.value = '';
    chatFlowElements.matchType.value = 'contains';
    chatFlowElements.timeout.value = '30';
    chatFlowElements.active.checked = true;
    chatFlowElements.modal.classList.add('active');
}

// Edit chatbot flow
async function editChatFlow(id) {
    const flow = chatFlows.find(f => f._id === id);
    if (!flow) return;

    chatFlowElements.modalTitle.textContent = 'Edit Chatbot Flow';
    chatFlowElements.id.value = flow._id;
    chatFlowElements.name.value = flow.name;
    chatFlowElements.description.value = flow.description || '';
    chatFlowElements.trigger.value = flow.triggerKeyword;
    chatFlowElements.matchType.value = flow.triggerMatchType || 'contains';
    chatFlowElements.timeout.value = flow.sessionTimeout || 30;
    chatFlowElements.active.checked = flow.isActive;
    chatFlowElements.modal.classList.add('active');
}

// Save chatbot flow
async function saveChatFlow(e) {
    e.preventDefault();

    const data = {
        name: chatFlowElements.name.value,
        description: chatFlowElements.description.value,
        triggerKeyword: chatFlowElements.trigger.value,
        triggerMatchType: chatFlowElements.matchType.value,
        sessionTimeout: parseInt(chatFlowElements.timeout.value) || 30,
        isActive: chatFlowElements.active.checked
    };

    const id = chatFlowElements.id.value;
    const url = id ? `/api/chatbot/flows/${id}` : '/api/chatbot/flows';
    const method = id ? 'PUT' : 'POST';

    try {
        const result = await api(url, { method, body: JSON.stringify(data) });
        if (result.success) {
            showToast(id ? 'Flow updated' : 'Flow created', 'success');
            chatFlowElements.modal.classList.remove('active');
            loadChatFlows();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to save flow', 'error');
    }
}

// Toggle chatbot flow status
async function toggleChatFlow(id) {
    try {
        const result = await api(`/api/chatbot/flows/${id}/toggle`, { method: 'POST' });
        if (result.success) {
            showToast(result.message, 'success');
            loadChatFlows();
        }
    } catch (error) {
        showToast('Failed to toggle flow', 'error');
    }
}

// Delete chatbot flow
async function deleteChatFlow(id) {
    if (!confirm('Delete this chatbot flow?')) return;

    try {
        const result = await api(`/api/chatbot/flows/${id}`, { method: 'DELETE' });
        if (result.success) {
            showToast('Flow deleted', 'success');
            loadChatFlows();
        }
    } catch (error) {
        showToast('Failed to delete flow', 'error');
    }
}

// Close chatbot flow modal
function closeChatFlowModal() {
    chatFlowElements.modal.classList.remove('active');
}

// Chatbot flow event listeners
document.addEventListener('DOMContentLoaded', () => {
    const addBtn = document.getElementById('addChatFlowBtn');
    const closeModal = document.getElementById('closeChatFlowModal');
    const form = document.getElementById('chatFlowForm');
    const modal = document.getElementById('chatFlowModal');

    if (addBtn) {
        addBtn.addEventListener('click', openAddChatFlowModal);
    }
    if (closeModal) {
        closeModal.addEventListener('click', closeChatFlowModal);
    }
    if (form) {
        form.addEventListener('submit', saveChatFlow);
    }
    if (modal) {
        const backdrop = modal.querySelector('.modal-backdrop');
        if (backdrop) {
            backdrop.addEventListener('click', closeChatFlowModal);
        }
    }
});

// ========================================
// Scheduled Messages Management
// ========================================

let scheduledMessages = [];

// Scheduled Message DOM elements
const scheduledElements = {
    get tableBody() { return document.getElementById('scheduledTableBody'); },
    get addBtn() { return document.getElementById('addScheduledBtn'); },
    get modal() { return document.getElementById('scheduledModal'); },
    get closeModal() { return document.getElementById('closeScheduledModal'); },
    get form() { return document.getElementById('scheduledForm'); },
    get modalTitle() { return document.getElementById('scheduledModalTitle'); },
    get id() { return document.getElementById('scheduledId'); },
    get to() { return document.getElementById('scheduledTo'); },
    get message() { return document.getElementById('scheduledMessage'); },
    get type() { return document.getElementById('scheduledType'); },
    get mediaGroup() { return document.getElementById('scheduledMediaGroup'); },
    get mediaUrl() { return document.getElementById('scheduledMediaUrl'); },
    get time() { return document.getElementById('scheduledTime'); },
    get repeat() { return document.getElementById('scheduledRepeat'); }
};

// Load scheduled messages
async function loadScheduledMessages() {
    try {
        const result = await api('/api/scheduled');
        if (result.success) {
            scheduledMessages = result.messages;
            renderScheduledMessages();
        }
    } catch (error) {
        console.error('Failed to load scheduled messages:', error);
    }
}

// Render scheduled messages table
function renderScheduledMessages() {
    if (!scheduledElements.tableBody) return;

    if (scheduledMessages.length === 0) {
        scheduledElements.tableBody.innerHTML = `
            <tr class="empty-row">
                <td colspan="7">
                    <div class="empty-state">
                        <span class="empty-icon">📅</span>
                        <p>No scheduled messages</p>
                        <small>Click "Schedule Message" to create one</small>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    scheduledElements.tableBody.innerHTML = scheduledMessages.map(msg => `
        <tr>
            <td>
                <span class="status-badge ${msg.status}">
                    ${msg.status}
                </span>
            </td>
            <td>${msg.to}</td>
            <td>${escapeHtml(msg.message).substring(0, 30)}${msg.message.length > 30 ? '...' : ''}</td>
            <td>${msg.messageType}</td>
            <td>${new Date(msg.scheduledAt).toLocaleString()}</td>
            <td>${msg.repeat || 'None'}</td>
            <td>
                <div class="action-btns">
                    ${msg.status === 'pending' ? `
                        <button onclick="cancelScheduledMessage('${msg._id}')" title="Cancel">⏹️</button>
                    ` : ''}
                    <button onclick="deleteScheduledMessage('${msg._id}')" title="Delete">🗑️</button>
                </div>
            </td>
        </tr>
    `).join('');
}

// Open add scheduled message modal
function openAddScheduledModal() {
    scheduledElements.modalTitle.textContent = 'Schedule Message';
    scheduledElements.id.value = '';
    scheduledElements.to.value = '';
    scheduledElements.message.value = '';
    scheduledElements.type.value = 'text';
    scheduledElements.mediaUrl.value = '';
    scheduledElements.mediaGroup.classList.add('hidden');
    scheduledElements.repeat.value = 'none';

    // Default time: now + 5 mins
    const now = new Date();
    now.setMinutes(now.getMinutes() + 5);
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset()); // Adjust to local
    scheduledElements.time.value = now.toISOString().slice(0, 16);

    scheduledElements.modal.classList.add('active');
}

// Save scheduled message
async function saveScheduledMessage(e) {
    e.preventDefault();

    const data = {
        to: scheduledElements.to.value,
        message: scheduledElements.message.value,
        messageType: scheduledElements.type.value,
        mediaUrl: scheduledElements.mediaUrl.value,
        scheduledAt: scheduledElements.time.value,
        repeat: scheduledElements.repeat.value,
        sessionId: sessions[0]?.sessionId || 'default' // Use first session or default
    };

    if (!document.querySelector('.session-card')) {
        showToast('Please create a WhatsApp session first', 'error');
        return;
    }

    try {
        const result = await api('/api/scheduled', { method: 'POST', body: JSON.stringify(data) });
        if (result.success) {
            showToast('Message scheduled', 'success');
            scheduledElements.modal.classList.remove('active');
            loadScheduledMessages();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to schedule message', 'error');
    }
}

// Cancel scheduled message
async function cancelScheduledMessage(id) {
    if (!confirm('Cancel this scheduled message?')) return;

    try {
        const result = await api(`/api/scheduled/${id}/cancel`, { method: 'POST' });
        if (result.success) {
            showToast('Message cancelled', 'success');
            loadScheduledMessages();
        }
    } catch (error) {
        showToast('Failed to cancel message', 'error');
    }
}

// Delete scheduled message
async function deleteScheduledMessage(id) {
    if (!confirm('Delete this scheduled message?')) return;

    try {
        const result = await api(`/api/scheduled/${id}`, { method: 'DELETE' });
        if (result.success) {
            showToast('Message deleted', 'success');
            loadScheduledMessages();
        }
    } catch (error) {
        showToast('Failed to delete message', 'error');
    }
}

// Close scheduled modal
function closeScheduledModal() {
    scheduledElements.modal.classList.remove('active');
}

// Scheduled message event listeners
document.addEventListener('DOMContentLoaded', () => {
    const addBtn = document.getElementById('addScheduledBtn');
    const closeModal = document.getElementById('closeScheduledModal');
    const form = document.getElementById('scheduledForm');
    const modal = document.getElementById('scheduledModal');
    const typeSelect = document.getElementById('scheduledType');

    if (addBtn) {
        addBtn.addEventListener('click', openAddScheduledModal);
    }
    if (closeModal) {
        closeModal.addEventListener('click', closeScheduledModal);
    }
    if (form) {
        form.addEventListener('submit', saveScheduledMessage);
    }
    if (modal) {
        const backdrop = modal.querySelector('.modal-backdrop');
        if (backdrop) {
            backdrop.addEventListener('click', closeScheduledModal);
        }
    }
    if (typeSelect) {
        typeSelect.addEventListener('change', () => {
            const showMedia = ['image', 'document'].includes(typeSelect.value);
            document.getElementById('scheduledMediaGroup').classList.toggle('hidden', !showMedia);
        });
    }
});

// Make functions globally available
window.editChatFlow = editChatFlow;
window.toggleChatFlow = toggleChatFlow;
window.deleteChatFlow = deleteChatFlow;

// Tab switching
document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
        const tab = btn.dataset.tab;

        // Update tab buttons
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');

        // Update tab content
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        document.getElementById(`${tab}Tab`)?.classList.add('active');
    });
});

// Make functions globally available
window.editAutoReply = editAutoReply;
window.toggleAutoReply = toggleAutoReply;
window.deleteAutoReply = deleteAutoReply;

// ========================================
// Reports Section
// ========================================

async function loadReports() {
    try {
        // Load summary stats
        const summaryResult = await api('/api/stats/summary');
        if (summaryResult.success) {
            document.getElementById('statTotalMessages').textContent = formatNumber(summaryResult.stats.totalMessages);
            document.getElementById('statTodayMessages').textContent = formatNumber(summaryResult.stats.todayMessages);
            document.getElementById('statIncoming').textContent = formatNumber(summaryResult.stats.incomingMessages);
            document.getElementById('statOutgoing').textContent = formatNumber(summaryResult.stats.outgoingMessages);
        }

        // Load daily stats
        const dailyResult = await api('/api/stats/daily?days=14');
        if (dailyResult.success) {
            renderDailyChart(dailyResult.stats);
        }

        // Load top contacts
        const contactsResult = await api('/api/stats/top-contacts?limit=5');
        if (contactsResult.success) {
            renderTopContacts(contactsResult.stats);
        }

        // Load message types
        const typesResult = await api('/api/stats/types?days=30');
        if (typesResult.success) {
            renderMessageTypes(typesResult.stats);
        }
    } catch (error) {
        console.error('Failed to load reports:', error);
    }
}

function formatNumber(num) {
    if (num >= 1000000) return (num / 1000000).toFixed(1) + 'M';
    if (num >= 1000) return (num / 1000).toFixed(1) + 'K';
    return num.toString();
}

function renderDailyChart(stats) {
    const container = document.getElementById('dailyChartBars');
    if (!container || stats.length === 0) return;

    const maxValue = Math.max(...stats.map(s => Math.max(s.incoming, s.outgoing, 1)));

    container.innerHTML = stats.map(day => {
        const inHeight = (day.incoming / maxValue) * 160;
        const outHeight = (day.outgoing / maxValue) * 160;
        const dateStr = day._id.substring(5); // MM-DD

        return `
            <div class="chart-bar-group">
                <div class="chart-bar-wrapper">
                    <div class="chart-bar incoming" style="height: ${inHeight}px" title="${day.incoming} incoming"></div>
                    <div class="chart-bar outgoing" style="height: ${outHeight}px" title="${day.outgoing} outgoing"></div>
                </div>
                <span class="chart-date">${dateStr}</span>
            </div>
        `;
    }).join('');
}

function renderTopContacts(contacts) {
    const tbody = document.getElementById('topContactsBody');
    if (!tbody) return;

    if (contacts.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="empty-state">No data yet</td></tr>';
        return;
    }

    tbody.innerHTML = contacts.map((c, i) => `
        <tr>
            <td>${i + 1}</td>
            <td>${escapeHtml(c.name)}</td>
            <td>${c.phone}</td>
            <td>${c.messageCount}</td>
        </tr>
    `).join('');
}

function renderMessageTypes(types) {
    const typeMap = {};
    types.forEach(t => typeMap[t._id] = t.count);

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = formatNumber(value || 0);
    };

    setText('typeText', typeMap.text);
    setText('typeImage', typeMap.image);
    setText('typeDocument', typeMap.document);
    setText('typeVideo', typeMap.video);
    setText('typeAudio', typeMap.audio);
}

// ========================================
// Webhook Management
// ========================================

let webhooks = [];

const webhookElements = {
    tableBody: document.getElementById('webhookTableBody'),
    addBtn: document.getElementById('addWebhookBtn'),
    modal: document.getElementById('webhookModal'),
    closeModal: document.getElementById('closeWebhookModal'),
    form: document.getElementById('webhookForm'),
    modalTitle: document.getElementById('webhookModalTitle'),
    id: document.getElementById('webhookId'),
    name: document.getElementById('webhookName'),
    url: document.getElementById('webhookUrl'),
    headers: document.getElementById('webhookHeaders'),
    active: document.getElementById('webhookActive')
};

async function loadWebhooks() {
    try {
        const result = await api('/api/webhooks');
        if (result.success) {
            webhooks = result.webhooks;
            renderWebhooks();
        }
    } catch (error) {
        console.error('Failed to load webhooks:', error);
    }
}

function renderWebhooks() {
    if (!webhookElements.tableBody) return;

    if (webhooks.length === 0) {
        webhookElements.tableBody.innerHTML = `
            <tr class="empty-row">
                <td colspan="6">
                    <div class="empty-state">
                        <span class="empty-icon">🔗</span>
                        <p>No webhooks configured</p>
                    </div>
                </td>
            </tr>
        `;
        return;
    }

    webhookElements.tableBody.innerHTML = webhooks.map(w => `
        <tr>
            <td>
                <span class="status-badge ${w.isActive ? 'active' : 'inactive'}">
                    ${w.isActive ? '✓ Active' : '○ Inactive'}
                </span>
            </td>
            <td>${escapeHtml(w.name)}</td>
            <td><span class="url-badge" title="${w.url}">${w.url}</span></td>
            <td>
                <div class="event-badges">
                    ${(w.events || []).map(e => `<span class="event-badge">${e.split('.')[1]}</span>`).join('')}
                </div>
            </td>
            <td>
                <div class="stats-mini">
                    <span class="success">✓${w.successCount || 0}</span>
                    <span class="fail">✗${w.failCount || 0}</span>
                </div>
            </td>
            <td>
                <div class="action-btns">
                    <button onclick="testWebhook('${w._id}')" title="Test">🧪</button>
                    <button onclick="editWebhook('${w._id}')" title="Edit">✏️</button>
                    <button onclick="deleteWebhook('${w._id}')" title="Delete">🗑️</button>
                </div>
            </td>
        </tr>
    `).join('');
}

function openAddWebhookModal() {
    webhookElements.modalTitle.textContent = 'Add Webhook';
    webhookElements.form.reset();
    webhookElements.id.value = '';
    webhookElements.active.checked = true;
    document.querySelectorAll('[name="webhookEvents"]').forEach(c => c.checked = c.value === 'message.received');
    webhookElements.modal.classList.add('active');
}

function editWebhook(id) {
    const w = webhooks.find(x => x._id === id);
    if (!w) return;

    webhookElements.modalTitle.textContent = 'Edit Webhook';
    webhookElements.id.value = w._id;
    webhookElements.name.value = w.name;
    webhookElements.url.value = w.url;
    webhookElements.headers.value = w.headers ? JSON.stringify(Object.fromEntries(w.headers)) : '';
    webhookElements.active.checked = w.isActive;
    document.querySelectorAll('[name="webhookEvents"]').forEach(c => {
        c.checked = (w.events || []).includes(c.value);
    });
    webhookElements.modal.classList.add('active');
}

async function saveWebhook(e) {
    e.preventDefault();

    const events = Array.from(document.querySelectorAll('[name="webhookEvents"]:checked')).map(c => c.value);
    let headers = {};
    try {
        if (webhookElements.headers.value.trim()) {
            headers = JSON.parse(webhookElements.headers.value);
        }
    } catch (err) {
        showToast('Invalid JSON for headers', 'error');
        return;
    }

    const data = {
        name: webhookElements.name.value,
        url: webhookElements.url.value,
        events,
        headers,
        isActive: webhookElements.active.checked
    };

    const id = webhookElements.id.value;
    const url = id ? `/api/webhooks/${id}` : '/api/webhooks';
    const method = id ? 'PUT' : 'POST';

    try {
        const result = await api(url, { method, body: JSON.stringify(data) });
        if (result.success) {
            showToast(id ? 'Webhook updated' : 'Webhook created', 'success');
            webhookElements.modal.classList.remove('active');
            loadWebhooks();
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to save webhook', 'error');
    }
}

async function testWebhook(id) {
    try {
        const result = await api(`/api/webhooks/${id}/test`, { method: 'POST' });
        showToast(result.message, result.success ? 'success' : 'error');
    } catch (error) {
        showToast('Test failed', 'error');
    }
}

async function deleteWebhook(id) {
    if (!confirm('Delete this webhook?')) return;
    try {
        const result = await api(`/api/webhooks/${id}`, { method: 'DELETE' });
        if (result.success) {
            showToast('Webhook deleted', 'success');
            loadWebhooks();
        }
    } catch (error) {
        showToast('Failed to delete', 'error');
    }
}

// Webhook event listeners
if (webhookElements.addBtn) webhookElements.addBtn.addEventListener('click', openAddWebhookModal);
if (webhookElements.closeModal) webhookElements.closeModal.addEventListener('click', () => webhookElements.modal.classList.remove('active'));
if (webhookElements.form) webhookElements.form.addEventListener('submit', saveWebhook);
if (webhookElements.modal) webhookElements.modal.querySelector('.modal-backdrop')?.addEventListener('click', () => webhookElements.modal.classList.remove('active'));

window.editWebhook = editWebhook;
window.testWebhook = testWebhook;
window.deleteWebhook = deleteWebhook;

// ========================================
// Bulk Messaging
// ========================================

const bulkElements = {
    sessionSelect: document.getElementById('bulkSessionSelect'),
    template: document.getElementById('bulkTemplate'),
    preview: document.getElementById('bulkPreview'),
    recipients: document.getElementById('bulkRecipients'),
    variables: document.getElementById('bulkVariables'),
    recipientCount: document.getElementById('recipientCount'),
    sendBtn: document.getElementById('sendBulkBtn')
};

function updateBulkPreview() {
    if (!bulkElements.template || !bulkElements.preview) return;

    const template = bulkElements.template.value || '';
    const vars = (bulkElements.variables.value || '').split(',').map(v => v.trim()).filter(v => v);

    // Get first line of recipients for preview
    const firstLine = (bulkElements.recipients.value || '').split('\n')[0];
    const values = firstLine.split(',').slice(1);

    let preview = template;
    vars.forEach((v, i) => {
        if (values[i]) {
            preview = preview.replace(new RegExp(`\\{${v}\\}`, 'g'), values[i]);
        }
    });

    bulkElements.preview.innerHTML = preview || '<em>Enter template above...</em>';
}

function updateRecipientCount() {
    if (!bulkElements.recipients || !bulkElements.recipientCount) return;
    const lines = bulkElements.recipients.value.split('\n').filter(l => l.trim());
    bulkElements.recipientCount.textContent = `${lines.length} recipients`;
}

async function loadBulkSessions() {
    if (!bulkElements.sessionSelect) return;
    try {
        const result = await api('/api/sessions');
        if (result.success) {
            bulkElements.sessionSelect.innerHTML = '<option value="">Select session...</option>' +
                result.sessions.filter(s => s.status === 'connected').map(s =>
                    `<option value="${s.sessionId}">${s.sessionId}</option>`
                ).join('');
        }
    } catch (error) {
        console.error('Failed to load sessions', error);
    }
}

async function sendBulkMessages() {
    const sessionId = bulkElements.sessionSelect.value;
    const template = bulkElements.template.value;
    const vars = (bulkElements.variables.value || '').split(',').map(v => v.trim()).filter(v => v);
    const lines = bulkElements.recipients.value.split('\n').filter(l => l.trim());

    if (!sessionId) return showToast('Select a session', 'error');
    if (!template) return showToast('Enter a template', 'error');
    if (lines.length === 0) return showToast('Add recipients', 'error');

    const recipients = lines.map(line => {
        const parts = line.split(',').map(p => p.trim());
        const obj = { phone: parts[0] };
        vars.forEach((v, i) => obj[v] = parts[i + 1] || '');
        return obj;
    });

    try {
        const result = await api('/api/message/bulk', {
            method: 'POST',
            body: JSON.stringify({ sessionId, template, recipients })
        });
        if (result.success) {
            showToast(`Sending to ${recipients.length} recipients`, 'success');
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to send', 'error');
    }
}

// Bulk event listeners
if (bulkElements.template) bulkElements.template.addEventListener('input', updateBulkPreview);
if (bulkElements.variables) bulkElements.variables.addEventListener('input', updateBulkPreview);
if (bulkElements.recipients) {
    bulkElements.recipients.addEventListener('input', () => {
        updateRecipientCount();
        updateBulkPreview();
    });
}
if (bulkElements.sendBtn) bulkElements.sendBtn.addEventListener('click', sendBulkMessages);

// Load webhooks when switching to webhooks tab
document.querySelector('[data-tab="webhooks"]')?.addEventListener('click', loadWebhooks);
document.querySelector('[data-tab="bulk"]')?.addEventListener('click', loadBulkSessions);

// ========================================
// IP Whitelist Management
// ========================================

const ipElements = {
    input: document.getElementById('newIpInput'),
    addBtn: document.getElementById('addIpBtn'),
    list: document.getElementById('ipWhitelistTable'),
    status: document.getElementById('ipWhitelistStatus'),
    clearBtn: document.getElementById('clearAllIpsBtn')
};

async function loadIpWhitelist() {
    try {
        const result = await api('/api/settings/ip-whitelist');
        if (result.success) {
            renderIpWhitelist(result.whitelist);
            updateIpStatus(result.enabled);
        }
    } catch (error) {
        console.error('Failed to load IP whitelist:', error);
    }
}

function updateIpStatus(enabled) {
    if (!ipElements.status) return;
    ipElements.status.className = `status-badge ${enabled ? 'active' : 'inactive'}`;
    ipElements.status.textContent = enabled ? 'Enabled' : 'Disabled';
}

function renderIpWhitelist(ips) {
    if (!ipElements.list) return;

    if (!ips || ips.length === 0) {
        ipElements.list.innerHTML = '<div class="empty-state-small">No IPs in whitelist (All allowed)</div>';
        return;
    }

    ipElements.list.innerHTML = ips.map(ip => `
        <div class="ip-item">
            <span class="ip-value">${ip}</span>
            <button class="btn-icon delete-ip" onclick="deleteIpWhitelist('${ip}')" title="Remove IP">❌</button>
        </div>
    `).join('');
}

async function addIpWhitelist() {
    const ip = ipElements.input.value.trim();
    if (!ip) return showToast('Enter an IP address', 'error');

    try {
        const result = await api('/api/settings/ip-whitelist', {
            method: 'POST',
            body: JSON.stringify({ ip })
        });

        if (result.success) {
            showToast('IP added to whitelist', 'success');
            ipElements.input.value = '';
            renderIpWhitelist(result.whitelist);
            updateIpStatus(true);
        } else {
            showToast(result.message, 'error');
        }
    } catch (error) {
        showToast('Failed to add IP', 'error');
    }
}

async function deleteIpWhitelist(ip) {
    if (!confirm(`Remove IP ${ip} from whitelist?`)) return;

    try {
        const result = await api(`/api/settings/ip-whitelist/${encodeURIComponent(ip)}`, {
            method: 'DELETE'
        });

        if (result.success) {
            showToast('IP removed', 'success');
            renderIpWhitelist(result.whitelist);
            updateIpStatus(result.whitelist.length > 0);
        }
    } catch (error) {
        showToast('Failed to remove IP', 'error');
    }
}

async function clearAllIps() {
    if (!confirm('Clear all IPs? This will allow access from ANY IP address.')) return;

    try {
        const result = await api('/api/settings/ip-whitelist', {
            method: 'DELETE'
        });

        if (result.success) {
            showToast('Whitelist cleared', 'success');
            renderIpWhitelist([]);
            updateIpStatus(false);
        }
    } catch (error) {
        showToast('Failed to clear whitelist', 'error');
    }
}

// IP Whitelist event listeners
if (ipElements.addBtn) ipElements.addBtn.addEventListener('click', addIpWhitelist);
if (ipElements.clearBtn) ipElements.clearBtn.addEventListener('click', clearAllIps);

// Make functions globally available
window.deleteIpWhitelist = deleteIpWhitelist;
