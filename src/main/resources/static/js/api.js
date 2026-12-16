/**
 * RetryGuard AI - API Client Module
 * 
 * Handles all HTTP requests with CSRF protection, error handling, and response parsing.
 * 
 * @author RetryGuard AI Team
 * @version 2.0.0
 */

const API = (() => {
  'use strict';

  // Base configuration
  const config = {
    baseUrl: '',
    timeout: 30000,
    retryAttempts: 3,
    retryDelay: 1000,
  };

  /**
   * Extract CSRF token from cookies
   * @returns {string|null} CSRF token or null if not found
   */
  function getCsrfToken() {
    const match = document.cookie.match(/(?:^|;\s*)XSRF-TOKEN=([^;]*)/);
    return match ? decodeURIComponent(match[1]) : null;
  }

  /**
   * Check if the HTTP method is a mutating operation
   * @param {string} method - HTTP method
   * @returns {boolean} True if the method mutates data
   */
  function isMutatingMethod(method) {
    return ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method?.toUpperCase());
  }

  /**
   * Build request headers
   * @param {Object} options - Request options
   * @returns {Object} Headers object
   */
  function buildHeaders(options = {}) {
    const headers = {
      'Accept': 'application/json',
      ...(options.headers || {}),
    };

    // Add Content-Type for requests with body
    if (options.body && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    // Add CSRF token for mutating requests
    if (isMutatingMethod(options.method)) {
      const token = getCsrfToken();
      if (token) {
        headers['X-XSRF-TOKEN'] = token;
      }
    }

    return headers;
  }

  /**
   * Parse response body
   * @param {Response} response - Fetch response object
   * @returns {Promise<any>} Parsed response body
   */
  async function parseResponse(response) {
    const text = await response.text();
    
    if (!text) {
      return null;
    }

    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  }

  /**
   * Extract error message from response
   * @param {any} body - Response body
   * @param {Response} response - Fetch response object
   * @returns {string} Error message
   */
  function extractErrorMessage(body, response) {
    if (body && typeof body === 'object') {
      return body.detail || body.message || body.title || body.error || `Request failed (${response.status})`;
    }
    
    if (typeof body === 'string' && body.length < 200) {
      return body;
    }
    
    return `Request failed with status ${response.status}`;
  }

  /**
   * Create a custom API error
   * @param {string} message - Error message
   * @param {number} status - HTTP status code
   * @param {any} data - Additional error data
   * @returns {Error} API Error object
   */
  function createApiError(message, status, data = null) {
    const error = new Error(message);
    error.name = 'ApiError';
    error.status = status;
    error.data = data;
    return error;
  }

  /**
   * Delay execution
   * @param {number} ms - Milliseconds to delay
   * @returns {Promise<void>}
   */
  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Make an HTTP request
   * @param {string} path - API endpoint path
   * @param {Object} options - Request options
   * @returns {Promise<any>} Response data
   */
  async function request(path, options = {}) {
    const url = `${config.baseUrl}${path}`;
    const headers = buildHeaders(options);
    
    const fetchOptions = {
      method: options.method || 'GET',
      headers,
      credentials: 'same-origin',
    };

    // Add body for mutating requests
    if (options.body) {
      fetchOptions.body = typeof options.body === 'string' 
        ? options.body 
        : JSON.stringify(options.body);
    }

    // Execute request with timeout
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), options.timeout || config.timeout);
    fetchOptions.signal = controller.signal;

    try {
      const response = await fetch(url, fetchOptions);
      clearTimeout(timeoutId);

      const body = await parseResponse(response);

      if (!response.ok) {
        throw createApiError(
          extractErrorMessage(body, response),
          response.status,
          body
        );
      }

      return body;
    } catch (error) {
      clearTimeout(timeoutId);

      if (error.name === 'AbortError') {
        throw createApiError('Request timed out', 408);
      }

      if (error.name === 'ApiError') {
        throw error;
      }

      // Network error
      throw createApiError(
        error.message || 'Network error occurred',
        0
      );
    }
  }

  /**
   * Make a request with retry logic
   * @param {string} path - API endpoint path
   * @param {Object} options - Request options
   * @returns {Promise<any>} Response data
   */
  async function requestWithRetry(path, options = {}) {
    const maxAttempts = options.retryAttempts || config.retryAttempts;
    const retryDelay = options.retryDelay || config.retryDelay;
    
    let lastError;
    
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      try {
        return await request(path, options);
      } catch (error) {
        lastError = error;
        
        // Don't retry client errors (4xx) except for rate limiting (429)
        if (error.status >= 400 && error.status < 500 && error.status !== 429) {
          throw error;
        }
        
        // Don't retry on last attempt
        if (attempt === maxAttempts) {
          throw error;
        }
        
        // Exponential backoff
        await delay(retryDelay * Math.pow(2, attempt - 1));
      }
    }
    
    throw lastError;
  }

  // Public API methods
  return {
    /**
     * GET request
     * @param {string} path - API endpoint path
     * @param {Object} options - Request options
     * @returns {Promise<any>}
     */
    get(path, options = {}) {
      return request(path, { ...options, method: 'GET' });
    },

    /**
     * POST request
     * @param {string} path - API endpoint path
     * @param {any} body - Request body
     * @param {Object} options - Request options
     * @returns {Promise<any>}
     */
    post(path, body = null, options = {}) {
      return request(path, { ...options, method: 'POST', body });
    },

    /**
     * PUT request
     * @param {string} path - API endpoint path
     * @param {any} body - Request body
     * @param {Object} options - Request options
     * @returns {Promise<any>}
     */
    put(path, body = null, options = {}) {
      return request(path, { ...options, method: 'PUT', body });
    },

    /**
     * PATCH request
     * @param {string} path - API endpoint path
     * @param {any} body - Request body
     * @param {Object} options - Request options
     * @returns {Promise<any>}
     */
    patch(path, body = null, options = {}) {
      return request(path, { ...options, method: 'PATCH', body });
    },

    /**
     * DELETE request
     * @param {string} path - API endpoint path
     * @param {Object} options - Request options
     * @returns {Promise<any>}
     */
    delete(path, options = {}) {
      return request(path, { ...options, method: 'DELETE' });
    },

    /**
     * Request with automatic retry
     * @param {string} path - API endpoint path
     * @param {Object} options - Request options
     * @returns {Promise<any>}
     */
    requestWithRetry,

    /**
     * Get CSRF token
     * @returns {string|null}
     */
    getCsrfToken,

    /**
     * Update configuration
     * @param {Object} newConfig - New configuration values
     */
    configure(newConfig) {
      Object.assign(config, newConfig);
    },
  };
})();

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
  module.exports = API;
}
