/**
 * RetryGuard AI - UI Components
 * 
 * Reusable UI component functions for rendering alerts, status messages, etc.
 * 
 * @author RetryGuard AI Team
 * @version 2.0.0
 */

const Components = (() => {
  'use strict';

  const { $, escapeHtml, shortId, formatDateTime, getStatusClass, getSeverityClass } = Utils;

  // ============================================
  // SVG ICONS
  // ============================================

  const Icons = {
    success: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    
    error: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg>`,
    
    warning: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
    
    info: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>`,
    
    plus: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`,
    
    refresh: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>`,
    
    play: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"></polygon></svg>`,
    
    search: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>`,
    
    document: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>`,
    
    clock: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>`,
    
    creditCard: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"></rect><line x1="1" y1="10" x2="23" y2="10"></line></svg>`,
    
    externalLink: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg>`,
    
    ai: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M12 1v6m0 6v6"></path><path d="m21 12-6 0m-6 0-6 0"></path></svg>`,
    
    history: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"></path><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path></svg>`,
    
    question: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`,
    
    list: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg>`,
    
    check: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"></polyline></svg>`,
    
    loader: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="spinner"><circle cx="12" cy="12" r="10" stroke-opacity="0.25"></circle><path d="M12 2a10 10 0 0 1 10 10" stroke-opacity="1"></path></svg>`,
  };

  /**
   * Get icon HTML by name
   * @param {string} name - Icon name
   * @returns {string} SVG HTML
   */
  function getIcon(name) {
    return Icons[name] || Icons.info;
  }

  // ============================================
  // STATUS MESSAGES
  // ============================================

  /**
   * Show status message
   * @param {string} elementId - Container element ID
   * @param {string} message - Message text
   * @param {string} type - Message type (success|error|warning|info)
   */
  function showStatus(elementId, message, type = 'info') {
    const element = $(elementId);
    if (!element) return;

    const icon = type === 'success' ? Icons.success :
                 type === 'error' ? Icons.error :
                 type === 'warning' ? Icons.warning :
                 Icons.info;

    element.className = `alert alert-${type}`;
    element.innerHTML = `${icon}<span>${escapeHtml(message)}</span>`;
    element.classList.remove('hidden');
  }

  /**
   * Hide status message
   * @param {string} elementId - Container element ID
   */
  function hideStatus(elementId) {
    const element = $(elementId);
    if (element) {
      element.classList.add('hidden');
    }
  }

  /**
   * Show loading state
   * @param {string} elementId - Container element ID
   * @param {string} message - Loading message
   */
  function showLoading(elementId, message = 'Loading...') {
    const element = $(elementId);
    if (!element) return;

    element.className = 'alert alert-info';
    element.innerHTML = `<div class="spinner"></div><span>${escapeHtml(message)}</span>`;
    element.classList.remove('hidden');
  }

  // ============================================
  // EMPTY STATES
  // ============================================

  /**
   * Render empty state
   * @param {string} icon - Icon name
   * @param {string} message - Message text
   * @returns {string} HTML string
   */
  function renderEmptyState(icon, message) {
    return `
      <div class="empty-state">
        ${getIcon(icon)}
        <p class="empty-state-description">${escapeHtml(message)}</p>
      </div>
    `;
  }

  /**
   * Set element to empty state
   * @param {string} elementId - Element ID
   * @param {string} icon - Icon name
   * @param {string} message - Message text
   */
  function setEmptyState(elementId, icon, message) {
    const element = $(elementId);
    if (element) {
      element.className = element.className.replace(/\s*empty\s*/g, ' ') + ' empty';
      element.innerHTML = renderEmptyState(icon, message);
    }
  }

  // ============================================
  // STATS GRID
  // ============================================

  /**
   * Render stats grid
   * @param {Array<{label: string, value: string, status?: string}>} stats - Stats array
   * @returns {string} HTML string
   */
  function renderStatsGrid(stats) {
    if (!stats || !stats.length) return '';

    return `
      <div class="stats-grid">
        ${stats.map(stat => `
          <div class="stat-card">
            <div class="stat-label">${escapeHtml(stat.label)}</div>
            <div class="stat-value ${stat.status || ''}">${escapeHtml(stat.value)}</div>
          </div>
        `).join('')}
      </div>
    `;
  }

  // ============================================
  // TIMELINE
  // ============================================

  /**
   * Render timeline
   * @param {Array} events - Timeline events
   * @returns {string} HTML string
   */
  function renderTimeline(events) {
    if (!events || !events.length) {
      return renderEmptyState('clock', 'No events recorded yet');
    }

    return events.map(event => {
      const dotClass = getStatusClass(event.eventType);
      
      return `
        <div class="timeline-item">
          <div class="timeline-dot ${dotClass}"></div>
          <div class="timeline-content">
            <div class="timeline-header">
              <span class="timeline-title">${escapeHtml(event.eventType || 'Event')}</span>
              <span class="timeline-time">${formatDateTime(event.eventTime)}</span>
            </div>
            <p class="timeline-description">${escapeHtml(event.description || event.details || '')}</p>
          </div>
        </div>
      `;
    }).join('');
  }

  // ============================================
  // INVESTIGATION RESULTS
  // ============================================

  /**
   * Render investigation result
   * @param {Object} investigation - Investigation data
   * @returns {string} HTML string
   */
  function renderInvestigationResult(investigation) {
    if (!investigation) {
      return renderEmptyState('search', 'Run an investigation to see results');
    }

    const findings = investigation.findings || [];
    
    return `
      <div class="decision-badge ${investigation.decision || ''}">${investigation.decision || 'UNKNOWN'}</div>
      <p style="color: var(--color-text-secondary); margin-bottom: var(--spacing-4);">
        ${escapeHtml(investigation.reasoning || investigation.summary || 'No summary available')}
      </p>
      ${findings.length ? renderFindings(findings) : '<p class="text-muted">No detailed findings available</p>'}
    `;
  }

  /**
   * Render findings list
   * @param {Array} findings - Findings array
   * @returns {string} HTML string
   */
  function renderFindings(findings) {
    return `
      <div class="findings-list">
        <h4 class="findings-title">Findings (${findings.length})</h4>
        ${findings.map(finding => `
          <div class="finding-card">
            <div class="finding-header">
              <span class="finding-title">${escapeHtml(finding.title || finding.code || 'Finding')}</span>
              <span class="severity-badge ${finding.severity || 'INFO'}">${finding.severity || 'INFO'}</span>
            </div>
            <p class="finding-description">${escapeHtml(finding.description || finding.message || '')}</p>
            ${finding.recommendation ? `<p class="finding-recommendation">${escapeHtml(finding.recommendation)}</p>` : ''}
            ${finding.evidenceRefs?.length ? renderEvidenceRefs(finding.evidenceRefs) : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  /**
   * Render evidence references
   * @param {Array<string>} refs - Evidence reference IDs
   * @returns {string} HTML string
   */
  function renderEvidenceRefs(refs) {
    return `
      <div class="evidence-refs">
        ${refs.map(ref => `<span class="evidence-ref">${escapeHtml(ref)}</span>`).join('')}
      </div>
    `;
  }

  // ============================================
  // WORKFLOW
  // ============================================

  /**
   * Render workflow status
   * @param {Object} workflow - Workflow data
   * @returns {string} HTML string
   */
  function renderWorkflowStatus(workflow) {
    if (!workflow) {
      return renderEmptyState('ai', 'No workflow has been run yet');
    }

    const status = workflow.status || 'UNKNOWN';
    const isRunning = status === 'RUNNING';
    const isError = ['ERROR', 'FAILED', 'PROVIDER_ERROR'].includes(status);
    const statusClass = isRunning ? 'running' : isError ? 'error' : 'completed';

    return `
      <div class="workflow-status">
        <div class="workflow-status-indicator ${statusClass}"></div>
        <span class="workflow-status-text">${Utils.toTitleCase(status)}</span>
      </div>
      ${renderWorkflowSummary(workflow)}
      ${workflow.steps?.length ? renderWorkflowSteps(workflow.steps) : ''}
      <p class="text-muted text-sm mt-4">Advisory only - no payment actions executed.</p>
    `;
  }

  /**
   * Render workflow summary
   * @param {Object} workflow - Workflow data
   * @returns {string} HTML string
   */
  function renderWorkflowSummary(workflow) {
    const steps = workflow.steps || [];
    const recommendationStep = steps.find(s => s.stepType === 'RECOMMENDATION');
    const recommendation = recommendationStep?.stepName || workflow.recommendation || workflow.summary || 'None';

    return `
      <div class="workflow-summary">
        <div class="workflow-summary-row">
          <span class="workflow-summary-label">Workflow ID</span>
          <span class="workflow-summary-value">${escapeHtml(shortId(workflow.id))}</span>
        </div>
        <div class="workflow-summary-row">
          <span class="workflow-summary-label">Steps Executed</span>
          <span class="workflow-summary-value">${steps.length}</span>
        </div>
        <div class="workflow-summary-row">
          <span class="workflow-summary-label">Summary</span>
          <span class="workflow-summary-value">${escapeHtml(workflow.summary || 'No summary')}</span>
        </div>
        <div class="workflow-summary-row">
          <span class="workflow-summary-label">Recommendation</span>
          <span class="workflow-summary-value recommendation">${escapeHtml(recommendation)}</span>
        </div>
      </div>
    `;
  }

  /**
   * Render workflow steps
   * @param {Array} steps - Workflow steps
   * @returns {string} HTML string
   */
  function renderWorkflowSteps(steps) {
    if (!steps || !steps.length) return '';

    return `
      <div class="workflow-steps">
        <h4 class="workflow-steps-title">Execution Steps (${steps.length})</h4>
        ${steps.map((step, index) => `
          <div class="workflow-step">
            <div class="workflow-step-header">
              <span class="workflow-step-name">${index + 1}. ${escapeHtml(step.stepName || step.name || `Step ${index + 1}`)}</span>
              <span class="workflow-step-type">${escapeHtml(step.stepType || 'STEP')}</span>
            </div>
            ${step.outputSummary || step.inputSummary ? 
              `<p class="workflow-step-output">${escapeHtml(step.outputSummary || step.inputSummary)}</p>` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  // ============================================
  // HISTORY LIST
  // ============================================

  /**
   * Render history list
   * @param {Array} entries - History entries
   * @returns {string} HTML string
   */
  function renderHistoryList(entries) {
    if (!entries || !entries.length) {
      return renderEmptyState('history', 'No history entries');
    }

    return entries.map(entry => `
      <div class="history-item">
        <div class="history-item-header">
          <span class="history-item-title">${escapeHtml(entry.action || entry.eventType || 'Change')}</span>
          <span class="history-item-time">${formatDateTime(entry.timestamp || entry.createdAt)}</span>
        </div>
        <p class="history-item-description">${escapeHtml(entry.description || entry.details || '')}</p>
      </div>
    `).join('');
  }

  // ============================================
  // APPROVAL LINK
  // ============================================

  /**
   * Render approval link
   * @param {string} url - Approval URL
   * @returns {string} HTML string
   */
  function renderApprovalLink(url) {
    if (!url) return '';

    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' || !parsed.hostname.includes('paypal.com')) {
        return '';
      }

      return `
        <div class="approval-link">
          <a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
            ${Icons.externalLink}
            Open PayPal to Approve Payment
          </a>
        </div>
      `;
    } catch {
      return '';
    }
  }

  // Public API
  return {
    // Icons
    Icons,
    getIcon,
    
    // Status
    showStatus,
    hideStatus,
    showLoading,
    
    // Empty states
    renderEmptyState,
    setEmptyState,
    
    // Stats
    renderStatsGrid,
    
    // Timeline
    renderTimeline,
    
    // Investigation
    renderInvestigationResult,
    renderFindings,
    renderEvidenceRefs,
    
    // Workflow
    renderWorkflowStatus,
    renderWorkflowSummary,
    renderWorkflowSteps,
    
    // History
    renderHistoryList,
    
    // Approval
    renderApprovalLink,
  };
})();

// Export for module systems
if (typeof module !== 'undefined' && module.exports) {
  module.exports = Components;
}
