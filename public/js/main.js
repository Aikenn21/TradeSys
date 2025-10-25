// Main JavaScript for Trading System

// Initialize Socket.IO
const socket = io();

// Global variables
let currentUser = null;
let authToken = null;

// Initialize on page load
document.addEventListener('DOMContentLoaded', function() {
    initializeAuth();
    initializeTooltips();
    initializeImagePreview();
    initializeFileUpload();
    initializeChat();
    initializeTradeActions();
    initializeNotifications();
});

// Authentication Management
function initializeAuth() {
    // Get auth data from localStorage
    authToken = localStorage.getItem('token');
    const userData = localStorage.getItem('user');

    if (userData) {
        try {
            currentUser = JSON.parse(userData);
        } catch (e) {
            console.error('Error parsing user data:', e);
            localStorage.removeItem('user');
            localStorage.removeItem('token');
        }
    }
}

// Tooltips
function initializeTooltips() {
    const tooltipTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="tooltip"]'));
    tooltipTriggerList.map(function (tooltipTriggerEl) {
        return new bootstrap.Tooltip(tooltipTriggerEl);
    });
}

// Image Preview
function initializeImagePreview() {
    const imageInputs = document.querySelectorAll('input[type="file"][accept*="image"]');

    imageInputs.forEach(input => {
        input.addEventListener('change', function(e) {
            const files = e.target.files;
            const previewContainer = document.getElementById('imagePreview');

            if (previewContainer && files.length > 0) {
                previewContainer.innerHTML = '';

                Array.from(files).forEach((file, index) => {
                    if (file.type.startsWith('image/')) {
                        const reader = new FileReader();
                        reader.onload = function(e) {
                            const imgElement = document.createElement('div');
                            imgElement.className = 'col-md-3 mb-3';
                            imgElement.innerHTML = `
                                <div class="position-relative">
                                    <img src="${e.target.result}" class="img-fluid rounded" style="height: 150px; width: 100%; object-fit: cover;">
                                    <button type="button" class="btn btn-danger btn-sm position-absolute top-0 end-0 m-1" onclick="removeImage(${index})">
                                        <i class="fas fa-times"></i>
                                    </button>
                                </div>
                            `;
                            previewContainer.appendChild(imgElement);
                        };
                        reader.readAsDataURL(file);
                    }
                });
            }
        });
    });
}

// File Upload with Drag & Drop
function initializeFileUpload() {
    const uploadAreas = document.querySelectorAll('.file-upload-area');

    uploadAreas.forEach(area => {
        const input = area.querySelector('input[type="file"]');

        area.addEventListener('dragover', function(e) {
            e.preventDefault();
            this.classList.add('dragover');
        });

        area.addEventListener('dragleave', function(e) {
            e.preventDefault();
            this.classList.remove('dragover');
        });

        area.addEventListener('drop', function(e) {
            e.preventDefault();
            this.classList.remove('dragover');

            if (input) {
                input.files = e.dataTransfer.files;
                input.dispatchEvent(new Event('change'));
            }
        });

        area.addEventListener('click', function() {
            if (input) {
                input.click();
            }
        });
    });
}

// Chat Functionality
function initializeChat() {
    if (!currentUser) return;

    // Listen for new messages globally
    socket.on('new-message', function(data) {
        // If on the conversation page, display the message
        if (window.location.pathname.includes(`/chat/${data.chatId}`)) {
            displayMessage(data.message);
        }

        // Show a notification regardless
        showNotification(`New message from ${data.message.sender.username}`, 'info');
    });

    // Listen for trade notifications
    socket.on('new-trade-request', function(data) {
        if (data.receiverId === currentUser.id) {
            showNotification(`New trade request from ${data.requester.username}`, 'success');
        }
    });

    socket.on('trade-accepted', function(data) {
        showNotification('Your trade request was accepted!', 'success');
    });

    socket.on('trade-rejected', function(data) {
        showNotification('Your trade request was rejected', 'warning');
    });

    // If on a conversation page, join the chat room and load messages
    if (window.location.pathname.startsWith('/chat/')) {
        const chatSessionId = document.body.getAttribute('data-chat-session-id');
        const authToken = document.body.getAttribute('data-auth-token');
        const receiverId = document.body.getAttribute('data-receiver-id');
        const messageForm = document.getElementById('messageForm');

        if (chatSessionId && authToken) {
            socket.emit('join-chat', chatSessionId);
            loadMessages(chatSessionId, authToken);
        }

        if (messageForm) {
            messageForm.addEventListener('submit', function(e) {
                e.preventDefault(); // Prevent page reload
                if (chatSessionId && receiverId && authToken) {
                    sendMessage(chatSessionId, receiverId, authToken);
                }
            });
        }
    }
}

// Display chat message
function displayMessage(data) {
    const messagesContainer = document.getElementById('chatMessages');
    if (!messagesContainer) return;

    // Get current user ID from the body data attribute
    const currentUserId = document.body.getAttribute('data-current-user-id');

    const messageElement = document.createElement('li');
    messageElement.className = `d-flex justify-content-${currentUserId && data.senderId === currentUserId ? 'end' : 'start'} mb-3`;
    
    messageElement.innerHTML = `
        <div class="card" style="max-width: 70%;">
            <div class="card-body p-2">
                <p class="card-text small mb-0">${data.content}</p>
                <small class="text-muted float-end">${new Date(data.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</small>
            </div>
        </div>
    `;

    messagesContainer.appendChild(messageElement);
    messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// Send message
async function sendMessage(chatId, receiverId, token) {
    const messageInput = document.getElementById('messageInput');
    const content = messageInput.value.trim();
    const clientToken = token || authToken; // Use passed token or global one
 
    if (!content) return;

    if (!clientToken) {
        alert('Please log in to send messages');
        return;
    }

    try {
        const response = await makeAuthenticatedRequest(`/api/chat/${chatId}/messages`, {
            method: 'POST',
            body: JSON.stringify({ content, receiverId })
        }, clientToken);

        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || 'Failed to send message');
        }

        // Clear inputs after sending
        messageInput.value = '';
        // The server will broadcast the message back via socket, no need to display it here
    } catch (error) {
        console.error('Send message error:', error);
        showNotification('Failed to send message: ' + error.message, 'danger');
    }
}

// Load initial chat messages
async function loadMessages(chatId, token) {
    const messagesContainer = document.getElementById('chatMessages');
    if (!messagesContainer) return;

    messagesContainer.innerHTML = '<div class="text-center p-5"><div class="spinner-border text-success" role="status"><span class="visually-hidden">Loading...</span></div></div>';

    try {
        const response = await makeAuthenticatedRequest(`/api/chat/${chatId}/messages`, {}, token);
        const result = await response.json();

        if (!response.ok) {
            throw new Error(result.error || 'Failed to load messages');
        }

        messagesContainer.innerHTML = ''; // Clear loading spinner

        if (result.messages && result.messages.length > 0) {
            result.messages.forEach(message => {
                displayMessage(message);
            });
        } else {
            messagesContainer.innerHTML = `
                <div class="text-center text-muted p-5">
                    <p>This is the beginning of your conversation.</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('Load messages error:', error);
        messagesContainer.innerHTML = `<div class="text-center text-danger p-4">Error loading messages: ${error.message}</div>`;
    }
}

// Trade action buttons
function initializeTradeActions() {
    document.body.addEventListener('click', function(e) {
        // Handle chat button clicks on trade lists
        if (e.target && e.target.matches('.btn-go-to-chat')) {
            const tradeId = e.target.getAttribute('data-trade-id');
            if (tradeId) {
                window.location.href = `/chat/${tradeId}`;
            }
        }
    });
}

// Notifications
function initializeNotifications() {
    // Request notification permission
    if ('Notification' in window && Notification.permission === 'default') {
        Notification.requestPermission();
    }
}

function showNotification(message, type = 'info') {
    // Show browser notification
    if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('Trading System', {
            body: message,
            icon: '/public/images/logo.png'
        });
    }

    // Show toast notification
    showToast(message, type);
}

function showToast(message, type = 'info') {
    const toastContainer = document.getElementById('toastContainer') || createToastContainer();

    const toast = document.createElement('div');
    toast.className = `toast align-items-center text-white bg-${type} border-0`;
    toast.setAttribute('role', 'alert');
    toast.innerHTML = `
        <div class="d-flex">
            <div class="toast-body">
                ${message}
            </div>
            <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast"></button>
        </div>
    `;

    toastContainer.appendChild(toast);

    const bsToast = new bootstrap.Toast(toast);
    bsToast.show();

    // Remove toast after it's hidden
    toast.addEventListener('hidden.bs.toast', function() {
        this.remove();
    });
}

function createToastContainer() {
    const container = document.createElement('div');
    container.id = 'toastContainer';
    container.className = 'toast-container position-fixed top-0 end-0 p-3';
    container.style.zIndex = '1055';
    document.body.appendChild(container);
    return container;
}

// Utility Functions
function formatPrice(price) {
    return new Intl.NumberFormat('en-PH', {
        style: 'currency',
        currency: 'PHP'
    }).format(price);
}

function formatDate(dateString) {
    return new Date(dateString).toLocaleDateString('en-PH', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function removeImage(index) {
    const previewContainer = document.getElementById('imagePreview');
    const images = previewContainer.children;

    if (images[index]) {
        images[index].remove();
    }
}

// API Helper Functions

// Form Validation
function validateForm(formId) {
    const form = document.getElementById(formId);
    if (!form) return false;

    const inputs = form.querySelectorAll('[required]');
    let isValid = true;

    inputs.forEach(input => {
        if (!input.value.trim()) {
            input.classList.add('is-invalid');
            isValid = false;
        } else {
            input.classList.remove('is-invalid');
        }
    });

    return isValid;
}

// Loading State Management
function showLoading(element) {
    const originalText = element.innerHTML;
    element.setAttribute('data-original-text', originalText);
    element.innerHTML = '<i class="fas fa-spinner fa-spin me-2"></i>Loading...';
    element.disabled = true;
}

function hideLoading(element) {
    const originalText = element.getAttribute('data-original-text');
    if (originalText) {
        element.innerHTML = originalText;
        element.removeAttribute('data-original-text');
    }
    element.disabled = false;
}

// Search Functionality
function initializeSearch() {
    const searchInput = document.getElementById('searchInput');
    if (!searchInput) return;

    let searchTimeout;

    searchInput.addEventListener('input', function() {
        clearTimeout(searchTimeout);
        searchTimeout = setTimeout(() => {
            const query = this.value.trim();
            if (query.length >= 3) {
                performSearch(query);
            }
        }, 500);
    });
}

function performSearch(query) {
    const searchResults = document.getElementById('searchResults');
    if (!searchResults) return;

    fetch(`/api/items?search=${encodeURIComponent(query)}&limit=5`)
        .then(response => response.json())
        .then(data => {
            displaySearchResults(data.items || []);
        })
        .catch(error => {
            console.error('Search error:', error);
        });
}

function displaySearchResults(items) {
    const searchResults = document.getElementById('searchResults');

    if (items.length === 0) {
        searchResults.innerHTML = '<div class="dropdown-item text-muted">No items found</div>';
        return;
    }

    searchResults.innerHTML = items.map(item => `
        <a href="/items/${item.id}" class="dropdown-item">
            <div class="d-flex align-items-center">
                ${item.images && item.images[0] ?
                    `<img src="${item.images[0]}" class="me-2 rounded" style="width: 40px; height: 40px; object-fit: cover;">` :
                    '<div class="me-2 bg-light rounded d-flex align-items-center justify-content-center" style="width: 40px; height: 40px;"><i class="fas fa-image text-muted"></i></div>'
                }
                <div>
                    <div class="fw-bold">${item.title}</div>
                    <small class="text-muted">${formatPrice(item.price)}</small>
                </div>
            </div>
        </a>
    `).join('');
}

// API Helper Functions
function makeAuthenticatedRequest(url, options = {}, tokenOverride = null) {
    const headers = {
        'Content-Type': 'application/json', // Default, will be overridden or deleted if FormData
        ...options.headers
    };

    const token = tokenOverride || authToken;
    if (token) {
        headers['Authorization'] = `Bearer ${token}`;
    }

    // If the body is FormData, let the browser set the Content-Type header
    if (options.body instanceof FormData) {
        delete headers['Content-Type'];
    }

    return fetch(url, { ...options, headers });
}

// Export functions for global use
window.showNotification = showNotification;
window.showToast = showToast;
window.formatPrice = formatPrice;
window.formatDate = formatDate;
window.makeAuthenticatedRequest = makeAuthenticatedRequest;
window.validateForm = validateForm;
window.showLoading = showLoading;
window.hideLoading = hideLoading;