/**
 * RetryGuard AI - Utility Functions
 * 
 * Common helper functions for DOM manipulation, formatting, and validation.
 * 
 * @author RetryGuard AI Team
 * @version 2.0.0
 */

const Utils = (() => {
  'use strict';

  // ============================================
  // DOM UTILITIES
  // ============================================

  /**
   * Get element by ID
   * @param {string} id - Element ID
   * @returns {HTMLElement|null}
   */
  function $(id) {
    return document.getElementById(id);
  }

  /**
   * Query selector shorthand
   * @param {string} selector - CSS selector
   * @param {Element} context - Parent element (default: document)
   * @returns {Element|null}
   */
  function $$(selector, context = document) {
    return context.querySelector(selector);
  }

  /**
   * Query selector all shorthand
   * @param {string} selector - CSS selector
   * @param {Element} context - Parent element (default: document)
   * @returns {NodeList}
   */
  function $$$(selector, context = document) {
    return context.querySelectorAll(selector);
  }

  /**
   * Create element with attributes and children
   * @param {string} tag - HTML tag name
   * @param {Object} attrs - Element attributes
   * @param {...(string|Element)} children - Child elements or text
   * @returns {HTMLElement}
   */
  function createElement(tag, attrs = {}, ...children) {
    const element = document.createElement(tag);
    
    Object.entries(attrs).forEach(([key, value]) => {
      if (key === 'className') {
        element.className = value;
      } else if (key === 'dataset') {
        Object.entries(value).forEach(([dataKey, dataValue]) => {
          element.dataset[dataKey] = dataValue;
        });
      } else if (key.startsWith('on') && typeof value === 'function') {
        element.addEventListener(key.slice(2).toLowerCase(), value);
      } else if (value !== null && value !== undefined) {
        element.setAttribute(key, value);
      }
    });
    
    children.forEach(child => {
      if (typeof child === 'string') {
        element.appendChild(document.createTextNode(child));
      } else if (child instanceof Element) {
        element.appendChild(child);
      }
    });
    
    return element;
  }

  /**
   * Add event listener to element(s)
   * @param {string|Element|NodeList} target - Selector, element, or nodelist
   * @param {string} event - Event type
   * @param {Function} handler - Event handler
   * @param {Object} options - Event listener options
   */
  function on(target, event, handler, options = {}) {
    const elements = typeof target === 'string' ? $$$(target) : 
                     target instanceof NodeList ? target : [target];
    
    elements.forEach(el => el?.addEventListener(event, handler, options));
  }

  /**
   * Remove event listener from element(s)
   * @param {string|Element|NodeList} target - Selector, element, or nodelist
   * @param {string} event - Event type
   * @param {Function} handler - Event handler
   */
  function off(target, event, handler) {
    const elements = typeof target === 'string' ? $$$(target) : 
                     target instanceof NodeList ? target : [target];
    
    elements.forEach(el => el?.removeEventListener(event, handler));
  }

  /**
   * Toggle class on element
   * @param {Element} element - Target element
   * @param {string} className - Class name to toggle
   * @param {boolean} force - Force add/remove
   * @returns {boolean} Whether class is now present
   */
  function toggleClass(element, className, force) {
    return element?.classList.toggle(className, force);
  }

  /**
   * Show element
   * @param {Element} element - Target element
   */
  function show(element) {
    element?.classList.remove('hidden');
  }

  /**
   * Hide element
   * @param {Element} element - Target element
   */
  function hide(element) {
    element?.classList.add('hidden');
  }

  /**
   * Check if element is visible
   * @param {Element} element - Target element
   * @returns {boolean}
   */
  function isVisible(element) {
    return element && !element.classList.contains('hidden');
  }

  // ============================================
  // STRING UTILITIES
  // ============================================

  /**
   * Escape HTML special characters
   * @param {any} value - Value to escape
   * @returns {string} Escaped string
   */
  function escapeHtml(value) {
    const str = String(value ?? '');
    const escapeMap = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return str.replace(/[&<>"']/g, char => escapeMap[char]);
  }

  /**
   * Truncate string to specified length
   * @param {string} str - String to truncate
   * @param {number} length - Maximum length
   * @param {string} suffix - Suffix to add (default: '...')
   * @returns {string}
   */
  function truncate(str, length, suffix = '...') {
    if (!str || str.length <= length) return str;
    return str.slice(0, length - suffix.length) + suffix;
  }

  /**
   * Shorten UUID for display
   * @param {string} id - UUID string
   * @param {number} length - Display length (default: 8)
   * @returns {string}
   */
  function shortId(id, length = 8) {
    if (!id) return 'N/A';
    return id.length > length ? `${id.slice(0, length)}...` : id;
  }

  /**
   * Capitalize first letter
   * @param {string} str - Input string
   * @returns {string}
   */
  function capitalize(str) {
    if (!str) return '';
    return str.charAt(0).toUpperCase() + str.slice(1).toLowerCase();
  }

  /**
   * Convert snake_case or SCREAMING_SNAKE_CASE to Title Case
   * @param {string} str - Input string
   * @returns {string}
   */
  function toTitleCase(str) {
    if (!str) return '';
    return str
      .toLowerCase()
      .split('_')
      .map(word => capitalize(word))
      .join(' ');
  }

  /**
   * Convert to kebab-case
   * @param {string} str - Input string
   * @returns {string}
   */
  function toKebabCase(str) {
    if (!str) return '';
    return str
      .replace(/([a-z])([A-Z])/g, '$1-$2')
      .replace(/[\s_]+/g, '-')
      .toLowerCase();
  }

  // ============================================
  // DATE/TIME UTILITIES
  // ============================================

  /**
   * Format date/time for display
   * @param {string|Date|number} value - Date value
   * @param {Object} options - Intl.DateTimeFormat options
   * @returns {string}
   */
  function formatDateTime(value, options = {}) {
    if (!value) return 'N/A';
    
    try {
      const date = value instanceof Date ? value : new Date(value);
      
      if (isNaN(date.getTime())) return 'Invalid date';
      
      const defaultOptions = {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        ...options,
      };
      
      return new Intl.DateTimeFormat('en-US', defaultOptions).format(date);
    } catch {
      return 'Invalid date';
    }
  }

  /**
   * Format date only
   * @param {string|Date|number} value - Date value
   * @returns {string}
   */
  function formatDate(value) {
    return formatDateTime(value, { hour: undefined, minute: undefined });
  }

  /**
   * Format time only
   * @param {string|Date|number} value - Date value
   * @returns {string}
   */
  function formatTime(value) {
    return formatDateTime(value, { 
      year: undefined, 
      month: undefined, 
      day: undefined,
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }

  /**
   * Get relative time string (e.g., "5 minutes ago")
   * @param {string|Date|number} value - Date value
   * @returns {string}
   */
  function formatRelativeTime(value) {
    if (!value) return 'N/A';
    
    try {
      const date = value instanceof Date ? value : new Date(value);
      const now = new Date();
      const diffMs = now - date;
      const diffSec = Math.floor(diffMs / 1000);
      const diffMin = Math.floor(diffSec / 60);
      const diffHour = Math.floor(diffMin / 60);
      const diffDay = Math.floor(diffHour / 24);
      
      if (diffSec < 60) return 'Just now';
      if (diffMin < 60) return `${diffMin} minute${diffMin !== 1 ? 's' : ''} ago`;
      if (diffHour < 24) return `${diffHour} hour${diffHour !== 1 ? 's' : ''} ago`;
      if (diffDay < 7) return `${diffDay} day${diffDay !== 1 ? 's' : ''} ago`;
      
      return formatDate(date);
    } catch {
      return 'Invalid date';
    }
  }

  // ============================================
  // NUMBER UTILITIES
  // ============================================

  /**
   * Format currency
   * @param {number} amount - Amount to format
   * @param {string} currency - Currency code (default: 'USD')
   * @returns {string}
   */
  function formatCurrency(amount, currency = 'USD') {
    if (amount === null || amount === undefined) return 'N/A';
    
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: currency,
      }).format(amount);
    } catch {
      return `${currency} ${amount}`;
    }
  }

  /**
   * Format number with separators
   * @param {number} value - Number to format
   * @param {number} decimals - Decimal places
   * @returns {string}
   */
  function formatNumber(value, decimals = 0) {
    if (value === null || value === undefined) return 'N/A';
    
    return new Intl.NumberFormat('en-US', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(value);
  }

  /**
   * Format percentage
   * @param {number} value - Value to format (0-1 or 0-100)
   * @param {boolean} isDecimal - Whether value is decimal (0-1)
   * @returns {string}
   */
  function formatPercent(value, isDecimal = true) {
    if (value === null || value === undefined) return 'N/A';
    
    const percent = isDecimal ? value * 100 : value;
    return `${percent.toFixed(1)}%`;
  }

  // ============================================
  // VALIDATION UTILITIES
  // ============================================

  /**
   * Check if value is empty (null, undefined, empty string, empty array)
   * @param {any} value - Value to check
   * @returns {boolean}
   */
  function isEmpty(value) {
    if (value === null || value === undefined) return true;
    if (typeof value === 'string') return value.trim() === '';
    if (Array.isArray(value)) return value.length === 0;
    if (typeof value === 'object') return Object.keys(value).length === 0;
    return false;
  }

  /**
   * Check if string is valid UUID
   * @param {string} str - String to check
   * @returns {boolean}
   */
  function isUUID(str) {
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    return uuidRegex.test(str);
  }

  /**
   * Check if string is valid email
   * @param {string} str - String to check
   * @returns {boolean}
   */
  function isEmail(str) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(str);
  }

  // ============================================
  // OBJECT UTILITIES
  // ============================================

  /**
   * Deep clone object
   * @param {any} obj - Object to clone
   * @returns {any}
   */
  function deepClone(obj) {
    if (obj === null || typeof obj !== 'object') return obj;
    if (obj instanceof Date) return new Date(obj);
    if (Array.isArray(obj)) return obj.map(deepClone);
    
    return Object.fromEntries(
      Object.entries(obj).map(([key, value]) => [key, deepClone(value)])
    );
  }

  /**
   * Get nested property value safely
   * @param {Object} obj - Source object
   * @param {string} path - Property path (e.g., 'a.b.c')
   * @param {any} defaultValue - Default value if not found
   * @returns {any}
   */
  function get(obj, path, defaultValue = undefined) {
    const keys = path.split('.');
    let result = obj;
    
    for (const key of keys) {
      if (result === null || result === undefined) {
        return defaultValue;
      }
      result = result[key];
    }
    
    return result !== undefined ? result : defaultValue;
  }

  /**
   * Set nested property value
   * @param {Object} obj - Target object
   * @param {string} path - Property path
   * @param {any} value - Value to set
   * @returns {Object} Modified object
   */
  function set(obj, path, value) {
    const keys = path.split('.');
    let current = obj;
    
    for (let i = 0; i < keys.length - 1; i++) {
      const key = keys[i];
      if (!(key in current)) {
        current[key] = {};
      }
      current = current[key];
    }
    
    current[keys[keys.length - 1]] = value;
    return obj;
  }

  // ============================================
  // ASYNC UTILITIES
  // ============================================

  /**
   * Delay execution
   * @param {number} ms - Milliseconds to wait
   * @returns {Promise<void>}
   */
  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Debounce function
   * @param {Function} fn - Function to debounce
   * @param {number} wait - Wait time in ms
   * @returns {Function}
   */
  function debounce(fn, wait) {
    let timeoutId;
    
    return function debounced(...args) {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(() => fn.apply(this, args), wait);
    };
  }

  /**
   * Throttle function
   * @param {Function} fn - Function to throttle
   * @param {number} limit - Time limit in ms
   * @returns {Function}
   */
  function throttle(fn, limit) {
    let inThrottle;
    
    return function throttled(...args) {
      if (!inThrottle) {
        fn.apply(this, args);
        inThrottle = true;
        setTimeout(() => inThrottle = false, limit);
      }
    };
  }

  // ============================================
  // STATUS/STATE UTILITIES
  // ============================================

  /**
   * Get status color class based on status string
   * @param {string} status - Status string
   * @returns {string} CSS class name
   */
  function getStatusClass(status) {
    if (!status) return '';
    
    const statusLower = status.toLowerCase();
    
    // Success states
    if (['paid', 'completed', 'success', 'succeeded', 'captured', 'approved'].some(s => statusLower.includes(s))) {
      return 'success';
    }
    
    // Error states
    if (['failed', 'error', 'denied', 'rejected', 'cancelled', 'canceled'].some(s => statusLower.includes(s))) {
      return 'error';
    }
    
    // Warning/Pending states
    if (['pending', 'waiting', 'processing', 'created', 'running'].some(s => statusLower.includes(s))) {
      return 'warning';
    }
    
    return 'info';
  }

  /**
   * Get severity color class
   * @param {string} severity - Severity level
   * @returns {string} CSS class name
   */
  function getSeverityClass(severity) {
    const map = {
      'CRITICAL': 'danger',
      'HIGH': 'danger',
      'MEDIUM': 'warning',
      'LOW': 'info',
      'INFO': 'success',
    };
    return map[severity?.toUpperCase()] || 'secondary';
  }

  // Public API
  return {
    // DOM
    $,
    $$,
    $$$,
    createElement,
    on,
    off,
    toggleClass,
    show,
    hide,
    isVisible,
    
    // Strings
    escapeHtml,
    truncate,
    shortId,
    capitalize,
    toTitleCase,
    toKebabCase,
    
    // Dates
    formatDateTime,
    formatDate,
    formatTime,
    formatRelativeTime,
    
    // Numbers
    formatCurrency,
    formatNumber,
    formatPercent,
    
    // Validation
    isEmpty,
    isUUID,
    isEmail,
    
    // Objects
    deepClone,
    get,
    set,
    
    // Async
    delay,
    debounce,
    throttle,
    
    // Status
    getStatusClass,
    getSeverityClass,
  };
})();

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Utils;
}
