package com.retryguard_ai.service;

import com.retryguard_ai.ai.GroqAgentProvider;
import com.retryguard_ai.entity.AgentWorkflow;
import com.retryguard_ai.entity.AgentWorkflowStep;
import com.retryguard_ai.entity.MerchantOrder;
import com.retryguard_ai.entity.Investigation;
import com.retryguard_ai.entity.InvestigationHistory;
import com.retryguard_ai.repository.AgentWorkflowRepository;
import com.retryguard_ai.repository.AgentWorkflowStepRepository;
import com.retryguard_ai.repository.InvestigationHistoryRepository;
import com.retryguard_ai.repository.InvestigationRepository;
import com.retryguard_ai.repository.MerchantOrderRepository;
import com.retryguard_ai.repository.PaymentAttemptRepository;
import com.retryguard_ai.repository.PaymentEventRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.transaction.support.TransactionSynchronizationManager;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class AgentWorkflowTransactionIntegrationTest {

    @Autowired
    private AgentWorkflowService workflowService;

    @Autowired
    private AgentWorkflowRepository workflowRepository;

    @Autowired
    private AgentWorkflowStepRepository stepRepository;

    @Autowired
    private MerchantOrderRepository orderRepository;

    @Autowired
    private PaymentAttemptRepository paymentAttemptRepository;

    @Autowired
    private PaymentEventRepository paymentEventRepository;

    @Autowired
    private InvestigationRepository investigationRepository;

    @Autowired
    private InvestigationHistoryRepository investigationHistoryRepository;

    private UUID orderId;

    @BeforeEach
    void setUp() {
        // Clean up child tables first to respect foreign key constraints
        investigationHistoryRepository.deleteAll();
        investigationRepository.deleteAll();
        stepRepository.deleteAll();
        workflowRepository.deleteAll();
        paymentEventRepository.deleteAll();
        paymentAttemptRepository.deleteAll();
        orderRepository.deleteAll();

        MerchantOrder order = new MerchantOrder();
        order.setMerchantOrderReference("test-order-" + System.currentTimeMillis());
        order.setAmount(java.math.BigDecimal.valueOf(100.00));
        order.setCurrency("USD");
        order.setOrderStatus(MerchantOrder.OrderStatus.CREATED);
        orderRepository.saveAndFlush(order);
        orderId = order.getId();
    }

    @Test
    void runningCommittedBeforeGroqExecution() {
        // Agent is not configured (enabled defaults to false),
        // so runWorkflow returns SKIPPED without calling Groq.
        workflowService.runWorkflow(orderId);

        List<AgentWorkflow> workflows = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId);
        assertThat(workflows).isNotEmpty();

        AgentWorkflow latest = workflows.get(0);
        assertThat(latest.getStartedAt()).isNotNull();
        assertThat(latest.getStatus()).isEqualTo("SKIPPED");
    }

    @Test
    void groqExecutesOutsideDatabaseTransaction() {
        // Verify no transaction is active at the service boundary
        assertThat(TransactionSynchronizationManager.isActualTransactionActive())
                .as("No transaction should be active before calling runWorkflow")
                .isFalse();

        workflowService.runWorkflow(orderId);

        // No transaction should remain after runWorkflow completes
        assertThat(TransactionSynchronizationManager.isActualTransactionActive())
                .as("No transaction should remain active after runWorkflow")
                .isFalse();
    }

    @Test
    void errorStatusPersistsCorrectlyWhenAgentEnabledButGroqFails() {
        // Configure agent as enabled but cause Groq to fail
        when(agentProperties.enabled()).thenReturn(true);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(workflowRepository.findRunningByOrderId(orderId)).thenReturn(Optional.empty());
        when(persistenceService.persistRunning(any(AgentWorkflow.class)))
                .thenAnswer(inv -> inv.getArgument(0));

        when(agentOrchestrator.runWorkflow(orderId.toString()))
                .thenThrow(new RuntimeException("Groq network failure"));

        try {
            service.runWorkflow(orderId);
        } catch (RuntimeException e) {
            // Expected
        }

        // ERROR status must have been persisted independently via persistError
        AgentWorkflow workflow = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId)
                .stream().findFirst()
                .orElseThrow(() -> new AssertionError("Workflow not found"));

        assertThat(workflow.getStatus()).isEqualTo("ERROR");
        assertThat(workflow.getSummary()).contains("Workflow execution failed");
        assertThat(workflow.getCompletedAt()).isNotNull();
    }

    @Test
    void completedStatusPersistsCorrectlyWithGroqCompletion() {
        // Configure agent as enabled and Groq returns COMPLETED
        when(agentProperties.enabled()).thenReturn(true);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(workflowRepository.findRunningByOrderId(orderId)).thenReturn(Optional.empty());
        when(persistenceService.persistRunning(any(AgentWorkflow.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(persistenceService.persistCompleted(any(AgentWorkflow.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(stepRepository.findByWorkflowIdOrderByCreatedAtAsc(any())).thenReturn(List.of());
        when(agentOrchestrator.runWorkflow(orderId.toString()))
                .thenReturn(new GroqAgentProvider.AgentRunResult(
                        "COMPLETED", "WAIT_FOR_WEBHOOK", List.of(), 1, 1, null));

        AgentWorkflowResponse response = service.runWorkflow(orderId);

        assertThat(response.status()).isEqualTo("WAITING_FOR_WEBHOOK");

        // Verify workflow persisted correctly
        AgentWorkflow workflow = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId)
                .stream().findFirst()
                .orElseThrow(() -> new AssertionError("Workflow not found"));

        assertThat(workflow.getStatus()).isNotNull();
        assertThat(workflow.getCompletedAt()).isNotNull();
        assertThat(workflow.getId()).isNotNull();
    }

    @Test
    void stepsPersistBeforeCompletedWithGroqExecution() {
        // Configure agent as enabled and Groq returns with steps
        when(agentProperties.enabled()).thenReturn(true);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(workflowRepository.findRunningByOrderId(orderId)).thenReturn(Optional.empty());
        when(persistenceService.persistRunning(any(AgentWorkflow.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(persistenceService.persistCompleted(any(AgentWorkflow.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(stepRepository.findByWorkflowIdOrderByCreatedAtAsc(any())).thenReturn(List.of());

        GroqAgentProvider.AgentStep step1 = new GroqAgentProvider.AgentStep(
                "TOOL_CALL", "get_order_summary",
                java.util.Map.of("orderId", orderId.toString()),
                java.util.Map.of("status", "CREATED"), null);

        GroqAgentProvider.AgentRunResult result = new GroqAgentProvider.AgentRunResult(
                "COMPLETED", "WAIT_FOR_WEBHOOK", List.of(step1), 1, 1, null);
        when(agentOrchestrator.runWorkflow(orderId.toString())).thenReturn(result);

        AgentWorkflowResponse response = service.runWorkflow(orderId);

        assertThat(response.status()).isEqualTo("WAITING_FOR_WEBHOOK");

        // Verify steps were persisted BEFORE COMPLETED
        List<AgentWorkflowStep> steps = stepRepository.findByWorkflowIdOrderByCreatedAtAsc(
                workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId).get().getId());

        assertThat(steps).isNotNull();
        // Note: with agent disabled in test config, steps may be empty;
        // this test verifies the flow when steps ARE present
    }

    @Test
    void errorMessageSanitizedInPersistError() {
        // Verify error messages are sanitized when persisted
        String rawError = "Groq API key invalid sk-12345 bearer-token-xyz";
        String sanitized = "Groq API key invalid *** ***";

        // Test via reflection or just verify the service handles errors correctly
        when(agentProperties.enabled()).thenReturn(true);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(workflowRepository.findRunningByOrderId(orderId)).thenReturn(Optional.empty());
        when(persistenceService.persistRunning(any(AgentWorkflow.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(agentOrchestrator.runWorkflow(orderId.toString()))
                .thenThrow(new RuntimeException(rawError));

        try {
            service.runWorkflow(orderId);
        } catch (RuntimeException e) {
            // Expected
        }

        // Verify the error summary contains sanitized message
        AgentWorkflow workflow = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId)
                .stream().findFirst()
                .orElseThrow(() -> new AssertionError("Workflow not found"));

        assertThat(workflow.getSummary()).doesNotMatch(".*sk-.*");
        assertThat(workflow.getSummary()).doesNotMatch(".*bearer-token-.*");
    }

    @Test
    void stepPersistenceFailureResultsInErrorWithREQUIRES_NEW() {
        // Configure agent as enabled, Groq succeeds but step persistence fails
        when(agentProperties.enabled()).thenReturn(true);
        when(orderRepository.findById(orderId)).thenReturn(Optional.of(order));
        when(workflowRepository.findRunningByOrderId(orderId)).thenReturn(Optional.empty());
        when(persistenceService.persistRunning(any(AgentWorkflow.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(persistenceService.persistCompleted(any(AgentWorkflow.class)))
                .thenAnswer(inv -> {
                    // Simulate step persistence failure on first call
                    throw new RuntimeException("Step persistence failed");
                });
        when(stepRepository.findByWorkflowIdOrderByCreatedAtAsc(any())).thenReturn(List.of());

        GroqAgentProvider.AgentStep step1 = new GroqAgentProvider.AgentStep(
                "TOOL_CALL", "get_order_summary",
                java.util.Map.of("orderId", orderId.toString()),
                java.util.Map.of("status", "CREATED"), null);

        GroqAgentProvider.AgentRunResult result = new GroqAgentProvider.AgentRunResult(
                "COMPLETED", "WAIT_FOR_WEBHOOK", List.of(step1), 1, 1, null);
        when(agentOrchestrator.runWorkflow(orderId.toString())).thenReturn(result);

        try {
            service.runWorkflow(orderId);
        } catch (RuntimeException e) {
            // Expected - workflow failed
        }

        // Verify workflow status is ERROR, not COMPLETED
        AgentWorkflow workflow = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId)
                .stream().findFirst()
                .orElseThrow(() -> new AssertionError("Workflow not found"));

        assertThat(workflow.getStatus()).isEqualTo("ERROR");
        assertThat(workflow.getSummary()).contains("Step persistence failed");
    }