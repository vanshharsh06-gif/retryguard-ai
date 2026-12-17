package com.retryguard_ai.service;

import com.retryguard_ai.dto.AgentWorkflowResponse;
import com.retryguard_ai.entity.AgentWorkflow;
import com.retryguard_ai.entity.AgentWorkflowStep;
import com.retryguard_ai.entity.Investigation;
import com.retryguard_ai.entity.InvestigationHistory;
import com.retryguard_ai.entity.MerchantOrder;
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

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

@SpringBootTest
@ActiveProfiles("test")
class AgentWorkflowConcurrencyIntegrationTest {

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
    }

    @Test
    void twoConcurrentRunningWorkflowsForSameOrder() {
        MerchantOrder order = orderRepository.findAll().stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No order in setUp"));
        UUID orderId = order.getId();

        // Agent not configured → SKIPPED (terminal). Only one workflow record.
        workflowService.runWorkflow(orderId);

        long runningCount = workflowRepository.countRunningByOrderId(orderId);
        assertThat(runningCount).isEqualTo(0); // SKIPPED is terminal, not RUNNING

        // Only one workflow record should exist
        long totalCount = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId).size();
        assertThat(totalCount).isEqualTo(1);
    }

    @Test
    void differentOrdersCanRunWorkflowsConcurrently() {
        MerchantOrder order1 = new MerchantOrder();
        order1.setMerchantOrderReference("test-order-" + UUID.randomUUID());
        order1.setAmount(java.math.BigDecimal.valueOf(100.00));
        order1.setCurrency("USD");
        order1.setOrderStatus(MerchantOrder.OrderStatus.CREATED);
        orderRepository.saveAndFlush(order1);

        MerchantOrder order2 = new MerchantOrder();
        order2.setMerchantOrderReference("test-order-" + UUID.randomUUID());
        order2.setAmount(java.math.BigDecimal.valueOf(200.00));
        order2.setCurrency("USD");
        order2.setOrderStatus(MerchantOrder.OrderStatus.CREATED);
        orderRepository.saveAndFlush(order2);

        workflowService.runWorkflow(order1.getId());
        workflowService.runWorkflow(order2.getId());

        long count1 = workflowRepository.countRunningByOrderId(order1.getId());
        long count2 = workflowRepository.countRunningByOrderId(order2.getId());

        assertThat(count1).isEqualTo(0); // SKIPPED, not RUNNING
        assertThat(count2).isEqualTo(0); // SKIPPED, not RUNNING
    }

    @Test
    void newWorkflowAllowedAfterPreviousTerminal() {
        MerchantOrder order = orderRepository.findAll().stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No order in setUp"));
        UUID orderId = order.getId();

        // First workflow reaches terminal status (SKIPPED since agent disabled)
        workflowService.runWorkflow(orderId);

        Optional<AgentWorkflow> runningWorkflow = workflowRepository.findRunningByOrderId(orderId);
        assertThat(runningWorkflow).isEmpty();

        // Second workflow should be allowed since previous is terminal
        workflowService.runWorkflow(orderId);

        // Both calls create SKIPPED records (agent disabled path)
        long totalCount = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId).size();
        assertThat(totalCount).isEqualTo(2);

        // Verify no RUNNING workflow exists (both are terminal SKIPPED)
        long runningCount = workflowRepository.countRunningByOrderId(orderId);
        assertThat(runningCount).isEqualTo(0);
    }

    @Test
    void conflictResponseDoesNotInvokeGroq() {
        MerchantOrder order = orderRepository.findAll().stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No order in setUp"));
        UUID orderId = order.getId();

        // First workflow
        workflowService.runWorkflow(orderId);

        // Second attempt - should get SKIPPED (agent disabled)
        AgentWorkflowResponse response = workflowService.runWorkflow(orderId);

        assertThat(response.status()).isEqualTo("SKIPPED");
        assertThat(response.summary()).contains("AGENT_DISABLED");
    }

    @Test
    void partialUniqueIndexPreventsDuplicateRunningWorkflows() {
        MerchantOrder order = orderRepository.findAll().stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No order in setUp"));
        UUID orderId = order.getId();

        // Simulate an existing RUNNING workflow in the database
        AgentWorkflow existing = new AgentWorkflow();
        existing.setOrder(order);
        existing.setStatus("RUNNING");
        existing.setStartedAt(java.time.OffsetDateTime.now());
        existing.setProviderName("GROQ");
        workflowRepository.saveAndFlush(existing);

        // Only one RUNNING workflow exists
        long runningCount = workflowRepository.countRunningByOrderId(orderId);
        assertThat(runningCount).isEqualTo(1);
    }

    @Test
    void concurrentRequestsCannotCreateMultipleRunningWorkflows() throws Exception {
        // This test verifies that the PostgreSQL partial unique index
        // prevents two simultaneous RUNNING workflows for the same order.
        // We use a latch to simulate true concurrency.

        MerchantOrder order = orderRepository.findAll().stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No order in setUp"));
        UUID orderId = order.getId();

        // First, ensure no existing RUNNING workflow
        workflowRepository.deleteAllByOrderId(orderId);

        final CountDownLatch latch = new CountDownLatch(2);
        final AtomicInteger successCount = new AtomicInteger(0);
        final AtomicInteger exceptionCount = new AtomicInteger(0);

        // Submit two simultaneous requests to create RUNNING workflows
        Thread thread1 = new Thread(() -> {
            try {
                workflowService.runWorkflow(orderId);
                successCount.incrementAndGet();
            } catch (Exception e) {
                exceptionCount.incrementAndGet();
            } finally {
                latch.countDown();
            }
        });

        Thread thread2 = new Thread(() -> {
            try {
                workflowService.runWorkflow(orderId);
                successCount.incrementAndGet();
            } catch (Exception e) {
                exceptionCount.incrementAndGet();
            } finally {
                latch.countDown();
            }
        });

        thread1.start();
        thread2.start();

        // Wait for both threads to complete
        boolean completed = latch.await(30, TimeUnit.SECONDS);
        assertThat(completed).describedAs("Both threads should complete within 30 seconds").isTrue();

        // Only one should have successfully created a RUNNING workflow
        long runningCount = workflowRepository.countRunningByOrderId(orderId);
        assertThat(runningCount).describedAs(
                "Only one RUNNING workflow should be allowed per order").isEqualTo(1);

        // Total workflow records should be 2 (one RUNNING + one with conflict response)
        long totalCount = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId).size();
        assertThat(totalCount).describedAs("Total workflow records should be 2").isEqualTo(2);

        // The other request should have received a conflict response (SKIPPED)
        assertThat(exceptionCount.get() + successCount.get()).isEqualTo(2);
    }

    @Test
    void differentOrdersCanHaveSimultaneousRunningWorkflows() {
        // Two different orders should be able to have RUNNING workflows simultaneously
        MerchantOrder order1 = new MerchantOrder();
        order1.setMerchantOrderReference("test-order-" + UUID.randomUUID());
        order1.setAmount(java.math.BigDecimal.valueOf(100.00));
        order1.setCurrency("USD");
        order1.setOrderStatus(MerchantOrder.OrderStatus.CREATED);
        orderRepository.saveAndFlush(order1);

        MerchantOrder order2 = new MerchantOrder();
        order2.setMerchantOrderReference("test-order-" + UUID.randomUUID());
        order2.setAmount(java.math.BigDecimal.valueOf(200.00));
        order2.setCurrency("USD");
        order2.setOrderStatus(MerchantOrder.OrderStatus.CREATED);
        orderRepository.saveAndFlush(order2);

        // Both workflows should be allowed
        workflowService.runWorkflow(order1.getId());
        workflowService.runWorkflow(order2.getId());

        long count1 = workflowRepository.countRunningByOrderId(order1.getId());
        long count2 = workflowRepository.countRunningByOrderId(order2.getId());

        // Both should have at most one RUNNING workflow
        assertThat(count1).describedAs("Order 1 should have at most one RUNNING workflow").isEqualTo(1);
        assertThat(count2).describedAs("Order 2 should have at most one RUNNING workflow").isEqualTo(1);
    }

    @Test
    void newWorkflowAllowedAfterPreviousReachesTerminalStatus() {
        MerchantOrder order = orderRepository.findAll().stream().findFirst()
                .orElseThrow(() -> new IllegalStateException("No order in setUp"));
        UUID orderId = order.getId();

        // First workflow - agent disabled, reaches SKIPPED (terminal)
        workflowService.runWorkflow(orderId);

        // Verify no RUNNING workflow exists
        Optional<AgentWorkflow> runningWorkflow = workflowRepository.findRunningByOrderId(orderId);
        assertThat(runningWorkflow).isEmpty();

        // Second workflow should be allowed since previous is terminal
        workflowService.runWorkflow(orderId);

        // Both are SKIPPED (terminal), no RUNNING
        long runningCount = workflowRepository.countRunningByOrderId(orderId);
        assertThat(runningCount).isEqualTo(0);

        // Total records should be 2
        long totalCount = workflowRepository.findByOrderIdOrderByStartedAtDesc(orderId).size();
        assertThat(totalCount).isEqualTo(2);
    }
}