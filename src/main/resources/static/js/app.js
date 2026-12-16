/**
 * RetryGuard AI - Main Application
 * 
 * Core application logic, state management, and event handlers.
 * 
 * @author RetryGuard AI Team
 * @version 2.0.0
 */

const App = (() => {
  'use strict';

  // Dependencies
  const { $, $$, $$$, escapeHtml, shortId, formatDateTime, formatCurrency, show, hide, on, debounce } = Utils;
  const { showStatus, hideStatus, showLoading, setEmptyState, renderStatsGrid, renderTimeline, 
          renderInvestigationResult, renderWorkflowStatus, renderHistoryList, renderApprovalLink, Icons } = Components;

  // ============================================
  // STATE MANAGEMENT
  // ============================================

  const state = {
    // Current selections
    orderId: '',
    attemptId: '',
    investigationId: '',
    workflowId: '',
    
    // Data
    orders: [],
    
    // Workflow state
    workflowStatus: '',
    workflowSteps: [],
    workflowStepCount: 0,
    workflowResult: '',
    workflowRecommendation: '',
    
    // UI state
    currentStep: 1,
    currentTab: 'orders',
    isLoading: false,
    pollingInterval: null,
  };

  // Error status set for workflow
  const WORKFLOW_ERROR_STATUSES = new Set([
    'ERROR', 'PROVIDER_ERROR', 'PROVIDER_UNAVAILABLE', 'NOT_CONFIGURED',
    'BUDGET_EXCEEDED', 'INVALID_TOOL', 'TOOL_ERROR', 'INVALID_RESPONSE', 'FAILED'
  ]);

  // ============================================
  // TAB NAVIGATION
  // ============================================

  function initTabs() {
    const tabs = $$$('.nav-tab');
    const panels = $$$('.tab-panel');
    const stepCards = $$$('.step-card');

    tabs.forEach(tab => {
      on(tab, 'click', () => switchTab(tab.dataset.tab));
    });

    stepCards.forEach(card => {
      on(card, 'click', () => {
        const tabId = card.dataset.tab;
        if (tabId) switchTab(tabId);
      });
    });
  }

  function switchTab(tabId) {
    state.currentTab = tabId;
    
    $$$('.nav-tab').forEach(t => {
      t.classList.toggle('active', t.dataset.tab === tabId);
      t.setAttribute('aria-selected', t.dataset.tab === tabId);
    });

    $$$('.tab-panel').forEach(p => {
      p.classList.toggle('active', p.id === `tab-${tabId}`);
    });
  }

  // ============================================
  // QUICK START GUIDE
  // ============================================

  function initGuide() {
    const toggleBtn = $('toggle-guide');
    const stepsFlow = $('steps-flow');
    const testInstructions = $('test-instructions');
    let guideVisible = true;

    if (toggleBtn) {
      on(toggleBtn, 'click', () => {
        guideVisible = !guideVisible;
        stepsFlow.style.display = guideVisible ? 'grid' : 'none';
        testInstructions.style.display = guideVisible ? 'block' : 'none';
        toggleBtn.textContent = guideVisible ? 'Hide Guide' : 'Show Guide';
      });
    }
  }

  function updateStepHighlight(step) {
    state.currentStep = step;
    $$$('.step-card').forEach(card => {
      const cardStep = parseInt(card.dataset.step);
      card.classList.toggle('active', cardStep === step);
      card.classList.toggle('completed', cardStep < step);
    });
  }

  // ============================================
  // ORDERS MANAGEMENT
  // ============================================

  async function loadOrders(preferredId = state.orderId) {
    const select = $('order-select');
    if (!select) return;

    select.innerHTML = '<option value="">Loading orders...</option>';

    try {
      const orders = await API.get('/api/orders');
      state.orders = Array.isArray(orders) ? orders : [];

      if (!state.orders.length) {
        select.innerHTML = '<option value="">No orders yet - create one above</option>';
        clearOrderSelection();
        return;
      }

      select.innerHTML = state.orders.map(order => `
        <option value="${escapeHtml(order.id)}">
          ${escapeHtml(order.merchantOrderReference)} — ${order.status} — ${order.currency} ${order.amount}
        </option>
      `).join('');

      const targetId = preferredId && state.orders.find(o => o.id === preferredId)
        ? preferredId
        : state.orders[0].id;

      select.value = targetId;
      await selectOrder(targetId);

    } catch (error) {
      select.innerHTML = '<option value="">Failed to load orders</option>';
      showStatus('create-status', error.message, 'error');
    }
  }

  function clearOrderSelection() {
    state.orderId = '';
    state.attemptId = '';
    state.investigationId = '';

    // Reset order summary
    const orderSummary = $('order-summary');
    if (orderSummary) {
      orderSummary.className = 'order-panel empty';
      orderSummary.innerHTML = `
        ${Icons.document}
        <p>Select an order to view details</p>
      `;
    }

    // Reset attempts
    const attemptSelect = $('attempt-select');
    if (attemptSelect) {
      attemptSelect.innerHTML = '<option value="">No attempts yet</option>';
    }

    // Reset timeline
    const timeline = $('timeline');
    if (timeline) {
      timeline.className = 'timeline empty';
      timeline.innerHTML = `
        ${Icons.clock}
        <p>Select an order to view its timeline</p>
      `;
    }
    const timelineLabel = $('timeline-label');
    if (timelineLabel) timelineLabel.textContent = 'No order selected';

    // Reset investigation
    const investigationSelect = $('investigation-select');
    if (investigationSelect) {
      investigationSelect.innerHTML = '<option value="">No investigations yet</option>';
    }

    const investigationResult = $('investigation-result');
    if (investigationResult) {
      investigationResult.className = 'investigation-result empty';
      investigationResult.innerHTML = `
        ${Icons.search}
        <p>Run an investigation to see results</p>
      `;
    }

    const explainBtn = $('explain');
    if (explainBtn) explainBtn.disabled = true;
    hide($('explanation'));

    // Reset history
    const history = $('history');
    if (history) {
      history.className = 'history-list empty';
      history.innerHTML = `
        ${Icons.history}
        <p>Select an investigation to view history</p>
      `;
    }
    const historyLabel = $('history-label');
    if (historyLabel) historyLabel.textContent = 'No history';

    // Reset workflow
    resetWorkflowUI();
    const startWorkflowBtn = $('start-workflow');
    if (startWorkflowBtn) startWorkflowBtn.disabled = true;

    updateStepHighlight(1);
  }

  async function selectOrder(orderId) {
    if (!orderId) {
      clearOrderSelection();
      return;
    }

    state.orderId = orderId;
    const order = state.orders.find(o => o.id === orderId);

    if (order) {
      const statusClass = order.status === 'PAID' ? 'success' :
                          order.status === 'PENDING' ? 'warning' : 'danger';

      const orderSummary = $('order-summary');
      if (orderSummary) {
        orderSummary.className = 'order-panel';
        orderSummary.innerHTML = renderStatsGrid([
          { label: 'Order ID', value: shortId(order.id) },
          { label: 'Reference', value: order.merchantOrderReference },
          { label: 'Amount', value: `${order.currency} ${order.amount}` },
          { label: 'Status', value: order.status, status: statusClass },
          { label: 'Created', value: formatDateTime(order.createdAt) },
        ]);
      }
    }

    // Enable workflow button
    const startWorkflowBtn = $('start-workflow');
    if (startWorkflowBtn) startWorkflowBtn.disabled = false;

    // Update workflow order display
    const workflowOrderSelect = $('workflow-order-select');
    if (workflowOrderSelect && order) {
      workflowOrderSelect.className = 'workflow-panel';
      workflowOrderSelect.innerHTML = renderStatsGrid([
        { label: 'Selected Order', value: order.merchantOrderReference || shortId(orderId) },
        { label: 'Amount', value: `${order.currency || 'USD'} ${order.amount || '0.00'}` },
      ]);
    }

    updateStepHighlight(2);

    // Load related data in parallel
    await Promise.all([
      loadAttempts(),
      loadTimeline(),
      loadInvestigations(),
      loadWorkflowHistory(),
    ]);
  }

  async function createOrder(event) {
    event.preventDefault();
    
    const form = event.target;
    const submitBtn = $('create-order');
    submitBtn.disabled = true;
    hideStatus('create-status');

    const formData = new FormData(form);
    const payload = {
      merchantOrderReference: formData.get('merchantOrderReference'),
      amount: parseFloat(formData.get('amount')),
      currency: formData.get('currency').toUpperCase(),
    };

    try {
      const result = await API.post('/api/orders', payload);
      showStatus('create-status', `Order created: ${result.merchantOrderReference}`, 'success');
      form.reset();
      $('currency').value = 'USD';
      await loadOrders(result.id);
      updateStepHighlight(2);
    } catch (error) {
      showStatus('create-status', error.message, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ============================================
  // PAYMENT ATTEMPTS
  // ============================================

  async function loadAttempts() {
    const select = $('attempt-select');
    if (!select) return;

    select.innerHTML = '<option value="">Loading...</option>';

    try {
      const timeline = await API.get(`/api/orders/${encodeURIComponent(state.orderId)}/timeline`);
      const events = Array.isArray(timeline) ? timeline : (timeline?.events || []);
      const attempts = events.filter(e => e.paymentAttemptId);
      const uniqueAttempts = [...new Map(attempts.map(a => [a.paymentAttemptId, a])).values()];

      if (!uniqueAttempts.length) {
        select.innerHTML = '<option value="">No attempts - create one</option>';
        state.attemptId = '';
        return;
      }

      select.innerHTML = uniqueAttempts.map(a => `
        <option value="${escapeHtml(a.paymentAttemptId)}">
          ${shortId(a.paymentAttemptId)} — ${a.paymentStatus || 'UNKNOWN'}
        </option>
      `).join('');

      state.attemptId = uniqueAttempts[uniqueAttempts.length - 1].paymentAttemptId;
      select.value = state.attemptId;
      updateStepHighlight(3);

    } catch (error) {
      select.innerHTML = '<option value="">Failed to load</option>';
    }
  }

  async function createAttempt() {
    if (!state.orderId) {
      showStatus('attempt-status', 'Select an order first (Step 1)', 'error');
      return;
    }

    const submitBtn = $('create-attempt');
    submitBtn.disabled = true;
    hideStatus('attempt-status');

    try {
      const provider = $('provider').value;
      const result = await API.post(
        `/api/orders/${encodeURIComponent(state.orderId)}/payment-attempts`,
        { provider }
      );

      showStatus('attempt-status', `Attempt created: ${shortId(result.id)}`, 'success');
      await loadAttempts();
      await loadTimeline();
      updateStepHighlight(3);

    } catch (error) {
      showStatus('attempt-status', error.message, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ============================================
  // TIMELINE
  // ============================================

  async function loadTimeline() {
    const container = $('timeline');
    const label = $('timeline-label');
    if (!container) return;

    try {
      const timeline = await API.get(`/api/orders/${encodeURIComponent(state.orderId)}/timeline`);
      const events = Array.isArray(timeline) ? timeline : (timeline?.events || []);

      if (!events.length) {
        container.className = 'timeline empty';
        container.innerHTML = `${Icons.clock}<p>No events recorded yet</p>`;
        if (label) label.textContent = 'No events';
        return;
      }

      if (label) label.textContent = `${events.length} event${events.length !== 1 ? 's' : ''}`;
      container.className = 'timeline';
      container.innerHTML = renderTimeline(events);

    } catch (error) {
      container.className = 'timeline empty';
      container.innerHTML = `<p>Error: ${escapeHtml(error.message)}</p>`;
      if (label) label.textContent = 'Error';
    }
  }

  // ============================================
  // PAYPAL ACTIONS
  // ============================================

  async function createPayPalOrder() {
    if (!state.attemptId) {
      showStatus('paypal-status', 'Create a payment attempt first (Step 2)', 'error');
      return;
    }

    const submitBtn = $('paypal-order');
    submitBtn.disabled = true;
    hide($('approval-link'));
    showLoading('paypal-status', 'Creating PayPal order...');

    try {
      const result = await API.post(
        `/api/payment-attempts/${encodeURIComponent(state.attemptId)}/paypal/order`
      );

      showStatus('paypal-status', `Order created (${result.providerStatus}). Click the link below.`, 'success');

      if (result.approvalUrl) {
        const approvalLink = $('approval-link');
        approvalLink.innerHTML = renderApprovalLink(result.approvalUrl);
        show(approvalLink);
      }

      await loadTimeline();
      updateStepHighlight(4);

    } catch (error) {
      showStatus('paypal-status', error.message, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  }

  async function capturePayPalPayment() {
    if (!state.attemptId) {
      showStatus('paypal-status', 'Create a payment attempt first (Step 2)', 'error');
      return;
    }

    if (!window.confirm('Capture this PayPal payment? Make sure you approved it in PayPal first.')) {
      return;
    }

    const submitBtn = $('paypal-capture');
    submitBtn.disabled = true;
    showLoading('paypal-status', 'Capturing payment...');

    try {
      const result = await API.post(
        `/api/payment-attempts/${encodeURIComponent(state.attemptId)}/paypal/capture`
      );

      showStatus('paypal-status', `Capture: ${result.providerStatus} · Status: ${result.paymentStatus}`, 'success');
      await loadTimeline();
      await loadOrders(state.orderId);
      updateStepHighlight(5);

    } catch (error) {
      showStatus('paypal-status', error.message, 'error');
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ============================================
  // INVESTIGATIONS
  // ============================================

  async function loadInvestigations(preferredId = '') {
    const select = $('investigation-select');
    if (!select) return;

    try {
      const investigations = await API.get(`/api/orders/${encodeURIComponent(state.orderId)}/investigations`);
      const list = Array.isArray(investigations) ? investigations : (investigations?.content || []);

      if (!list.length) {
        select.innerHTML = '<option value="">No investigations yet</option>';
        state.investigationId = '';
        return;
      }

      select.innerHTML = list.map(inv => `
        <option value="${escapeHtml(inv.id)}">
          ${inv.decision} — ${formatDateTime(inv.investigatedAt || inv.createdAt)}
        </option>
      `).join('');

      const targetId = preferredId || list[list.length - 1].id;
      select.value = targetId;
      await selectInvestigation(targetId);

    } catch (error) {
      select.innerHTML = '<option value="">Failed to load</option>';
    }
  }

  async function selectInvestigation(investigationId) {
    if (!investigationId) {
      state.investigationId = '';
      const explainBtn = $('explain');
      if (explainBtn) explainBtn.disabled = true;
      return;
    }

    state.investigationId = investigationId;
    const explainBtn = $('explain');
    if (explainBtn) explainBtn.disabled = false;

    const container = $('investigation-result');
    if (!container) return;

    container.className = 'investigation-result';
    container.innerHTML = '<div class="text-center"><div class="spinner"></div><p>Loading...</p></div>';

    try {
      const result = await API.get(`/api/investigations/${encodeURIComponent(investigationId)}`);
      container.innerHTML = renderInvestigationResult(result);
      await loadHistory(investigationId);
      updateStepHighlight(6);

    } catch (error) {
      container.className = 'investigation-result empty';
      container.innerHTML = `<p>Error: ${escapeHtml(error.message)}</p>`;
    }
  }

  async function runInvestigation() {
    if (!state.orderId) {
      setEmptyState('investigation-result', 'search', 'Select an order first (Step 1)');
      return;
    }

    const submitBtn = $('run-investigation');
    submitBtn.disabled = true;

    const container = $('investigation-result');
    container.className = 'investigation-result';
    container.innerHTML = '<div class="text-center"><div class="spinner"></div><p>Analyzing payment evidence...</p></div>';

    try {
      const result = await API.post(`/api/orders/${encodeURIComponent(state.orderId)}/investigations`);
      await loadInvestigations(result.id);
      updateStepHighlight(6);

    } catch (error) {
      container.className = 'investigation-result empty';
      container.innerHTML = `<p style="color: var(--color-danger);">${escapeHtml(error.message)}</p>`;
    } finally {
      submitBtn.disabled = false;
    }
  }

  async function explainDecision() {
    if (!state.investigationId) return;

    const submitBtn = $('explain');
    submitBtn.disabled = true;

    const box = $('explanation');
    show(box);
    box.innerHTML = '<div class="text-center"><div class="spinner"></div> Getting explanation...</div>';

    try {
      const result = await API.post(`/api/investigations/${encodeURIComponent(state.investigationId)}/explanation`);
      box.textContent = `Decision: ${result.decision}\n\n${result.explanation}`;
    } catch (error) {
      box.textContent = `Error: ${error.message}`;
    } finally {
      submitBtn.disabled = false;
    }
  }

  // ============================================
  // HISTORY
  // ============================================

  async function loadHistory(investigationId) {
    const container = $('history');
    const label = $('history-label');
    if (!container) return;

    try {
      const history = await API.get(`/api/investigations/${encodeURIComponent(investigationId)}/history`);
      const entries = Array.isArray(history) ? history : (history?.entries || []);

      if (!entries.length) {
        container.className = 'history-list empty';
        container.innerHTML = `${Icons.history}<p>No history entries</p>`;
        if (label) label.textContent = 'No history';
        return;
      }

      if (label) label.textContent = `${entries.length} entr${entries.length !== 1 ? 'ies' : 'y'}`;
      container.className = 'history-list';
      container.innerHTML = renderHistoryList(entries);

    } catch (error) {
      container.className = 'history-list empty';
      container.innerHTML = '<p>Failed to load history</p>';
      if (label) label.textContent = 'Error';
    }
  }

  // ============================================
  // WORKFLOW
  // ============================================

  function resetWorkflowUI() {
    state.workflowId = '';
    state.workflowStatus = '';
    state.workflowSteps = [];
    state.workflowStepCount = 0;
    state.workflowResult = '';
    state.workflowRecommendation = '';

    hideStatus('workflow-status');

    const details = $('workflow-details');
    if (details) details.style.display = 'none';

    const refreshBtn = $('refresh-workflow');
    if (refreshBtn) refreshBtn.style.display = 'none';

    const workflowOrderSelect = $('workflow-order-select');
    if (workflowOrderSelect) {
      workflowOrderSelect.className = 'workflow-panel empty';
      workflowOrderSelect.innerHTML = `
        ${Icons.document}
        <p>Complete Steps 1-5 first</p>
      `;
    }

    // Clear any existing polling
    if (state.pollingInterval) {
      clearInterval(state.pollingInterval);
      state.pollingInterval = null;
    }
  }

  function applyWorkflow(workflow) {
    if (!workflow || typeof workflow !== 'object') {
      throw new Error('Invalid workflow response');
    }

    state.workflowId = workflow.id || state.workflowId;
    state.workflowStatus = workflow.status || 'UNKNOWN';
    state.workflowSteps = Array.isArray(workflow.steps) ? workflow.steps : [];
    state.workflowStepCount = state.workflowSteps.length;
    state.workflowResult = workflow.summary || '';

    const recommendationStep = state.workflowSteps.find(s => s.stepType === 'RECOMMENDATION');
    state.workflowRecommendation = recommendationStep?.stepName || workflow.recommendation || workflow.summary || '';

    updateWorkflowUI();
  }

  function updateWorkflowUI() {
    const status = state.workflowStatus || 'UNKNOWN';
    const isRunning = status === 'RUNNING';
    const isError = WORKFLOW_ERROR_STATUSES.has(status);

    // Status message
    const statusType = isError ? 'error' : (isRunning ? 'info' : 'success');
    const statusText = isRunning
      ? `Workflow running... (${shortId(state.workflowId)})`
      : `${Utils.toTitleCase(status)} - ${shortId(state.workflowId)}`;

    showStatus('workflow-status', statusText, statusType);

    // Workflow details
    const details = $('workflow-details');
    if (details) {
      details.style.display = 'block';
      details.className = 'workflow-panel';
      details.innerHTML = renderWorkflowStatus({
        id: state.workflowId,
        status: state.workflowStatus,
        steps: state.workflowSteps,
        summary: state.workflowResult,
        recommendation: state.workflowRecommendation,
      });
    }

    // Buttons
    const startBtn = $('start-workflow');
    if (startBtn) startBtn.disabled = !state.orderId || isRunning;

    const refreshBtn = $('refresh-workflow');
    if (refreshBtn) refreshBtn.style.display = state.workflowId ? 'inline-flex' : 'none';
  }

  async function startWorkflow() {
    if (!state.orderId) {
      showStatus('workflow-status', 'Select an order first', 'error');
      return;
    }

    const submitBtn = $('start-workflow');
    submitBtn.disabled = true;
    showLoading('workflow-status', 'Starting agent workflow...');

    const refreshBtn = $('refresh-workflow');
    if (refreshBtn) refreshBtn.style.display = 'none';

    try {
      const result = await API.post(`/api/agent/workflows/orders/${encodeURIComponent(state.orderId)}`);
      applyWorkflow(result);

      if (refreshBtn) refreshBtn.style.display = 'inline-flex';

      if (state.workflowStatus === 'RUNNING') {
        startPolling();
      }

    } catch (error) {
      showStatus('workflow-status', error.message, 'error');
      submitBtn.disabled = false;
    }
  }

  function startPolling() {
    // Clear existing interval
    if (state.pollingInterval) {
      clearInterval(state.pollingInterval);
    }

    state.pollingInterval = setInterval(async () => {
      if (!state.workflowId || state.workflowStatus !== 'RUNNING') {
        clearInterval(state.pollingInterval);
        state.pollingInterval = null;
        return;
      }

      try {
        const workflow = await API.get(`/api/agent/workflows/${encodeURIComponent(state.workflowId)}`);
        applyWorkflow(workflow);

        if (state.workflowStatus !== 'RUNNING') {
          clearInterval(state.pollingInterval);
          state.pollingInterval = null;
        }
      } catch (error) {
        showStatus('workflow-status', `Refresh failed: ${error.message}`, 'error');
      }
    }, 3000);
  }

  async function refreshWorkflow() {
    if (!state.workflowId) {
      await loadWorkflowHistory();
      return;
    }

    const refreshBtn = $('refresh-workflow');
    if (refreshBtn) refreshBtn.disabled = true;

    try {
      const workflow = await API.get(`/api/agent/workflows/${encodeURIComponent(state.workflowId)}`);
      applyWorkflow(workflow);
    } catch (error) {
      showStatus('workflow-status', `Refresh failed: ${error.message}`, 'error');
    } finally {
      if (refreshBtn) refreshBtn.disabled = false;
    }
  }

  async function loadWorkflowHistory() {
    if (!state.orderId) return;

    const workflowOrderSelect = $('workflow-order-select');
    if (workflowOrderSelect) {
      workflowOrderSelect.className = 'workflow-panel';
      workflowOrderSelect.innerHTML = '<div class="text-center"><div class="spinner"></div><p>Loading...</p></div>';
    }

    try {
      const response = await API.get(`/api/agent/workflows?orderId=${encodeURIComponent(state.orderId)}`);
      const workflows = Array.isArray(response) ? response :
                       (Array.isArray(response?.content) ? response.content :
                       (Array.isArray(response?.items) ? response.items : []));

      const order = state.orders.find(o => o.id === state.orderId);

      if (!workflows.length) {
        if (workflowOrderSelect) {
          workflowOrderSelect.innerHTML = renderStatsGrid([
            { label: 'Selected Order', value: order?.merchantOrderReference || shortId(state.orderId) },
            { label: 'Workflows Run', value: '0' },
          ]);
        }
        resetWorkflowUI();
        if (workflowOrderSelect) workflowOrderSelect.className = 'workflow-panel';
        const startBtn = $('start-workflow');
        if (startBtn) startBtn.disabled = false;
        return;
      }

      const latest = [...workflows].sort((a, b) => {
        const dateA = Date.parse(a.startedAt || a.createdAt || a.completedAt || '') || 0;
        const dateB = Date.parse(b.startedAt || b.createdAt || b.completedAt || '') || 0;
        return dateA - dateB;
      }).at(-1);

      if (workflowOrderSelect) {
        workflowOrderSelect.innerHTML = renderStatsGrid([
          { label: 'Selected Order', value: order?.merchantOrderReference || shortId(state.orderId) },
          { label: 'Workflows Run', value: String(workflows.length) },
        ]);
      }

      if (latest?.id) {
        state.workflowId = latest.id;
        const detail = await API.get(`/api/agent/workflows/${encodeURIComponent(latest.id)}`);
        applyWorkflow(detail);

        const refreshBtn = $('refresh-workflow');
        if (refreshBtn) refreshBtn.style.display = 'inline-flex';
      }

    } catch (error) {
      if (workflowOrderSelect) {
        workflowOrderSelect.innerHTML = `<p style="color: var(--color-danger);">Error: ${escapeHtml(error.message)}</p>`;
      }
      const startBtn = $('start-workflow');
      if (startBtn) startBtn.disabled = !state.orderId;
    }
  }

  // ============================================
  // EVENT HANDLERS SETUP
  // ============================================

  function initEventHandlers() {
    // Order form
    const orderForm = $('order-form');
    if (orderForm) on(orderForm, 'submit', createOrder);

    // Refresh orders
    const refreshOrdersBtn = $('refresh-orders');
    if (refreshOrdersBtn) on(refreshOrdersBtn, 'click', () => loadOrders());

    // Order select
    const orderSelect = $('order-select');
    if (orderSelect) on(orderSelect, 'change', (e) => selectOrder(e.target.value));

    // Attempt select
    const attemptSelect = $('attempt-select');
    if (attemptSelect) on(attemptSelect, 'change', (e) => { state.attemptId = e.target.value; });

    // Create attempt
    const createAttemptBtn = $('create-attempt');
    if (createAttemptBtn) on(createAttemptBtn, 'click', createAttempt);

    // PayPal actions
    const paypalOrderBtn = $('paypal-order');
    if (paypalOrderBtn) on(paypalOrderBtn, 'click', createPayPalOrder);

    const paypalCaptureBtn = $('paypal-capture');
    if (paypalCaptureBtn) on(paypalCaptureBtn, 'click', capturePayPalPayment);

    // Investigation
    const runInvestigationBtn = $('run-investigation');
    if (runInvestigationBtn) on(runInvestigationBtn, 'click', runInvestigation);

    const investigationSelect = $('investigation-select');
    if (investigationSelect) on(investigationSelect, 'change', (e) => selectInvestigation(e.target.value));

    const explainBtn = $('explain');
    if (explainBtn) on(explainBtn, 'click', explainDecision);

    // Workflow
    const startWorkflowBtn = $('start-workflow');
    if (startWorkflowBtn) on(startWorkflowBtn, 'click', startWorkflow);

    const refreshWorkflowBtn = $('refresh-workflow');
    if (refreshWorkflowBtn) on(refreshWorkflowBtn, 'click', refreshWorkflow);
  }

  // ============================================
  // INITIALIZATION
  // ============================================

  function init() {
    console.log('RetryGuard AI - Initializing...');

    initTabs();
    initGuide();
    initEventHandlers();

    // Load initial data
    loadOrders().catch(error => {
      const orderSelect = $('order-select');
      if (orderSelect) {
        orderSelect.innerHTML = '<option value="">Failed to load orders</option>';
      }
      setEmptyState('order-summary', 'document', `Error: ${error.message}`);
    });

    console.log('RetryGuard AI - Ready');
  }

  // Public API
  return {
    init,
    state,
    
    // Expose for debugging
    loadOrders,
    selectOrder,
    loadTimeline,
    runInvestigation,
    startWorkflow,
  };
})();

// Initialize on DOM ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', App.init);
} else {
  App.init();
}
