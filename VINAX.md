- RetryGuard AI — Complete Codebase Fix and Completion Instructions

## Objective

Review and improve the existing RetryGuard AI project using the current repository. Implement the required fixes, add missing tests, update documentation, and prepare the application for a reliable hackathon demonstration and eventual deployment.

Do not rebuild the application from scratch.

Preserve the existing architecture, working functionality, database structure, API contracts, and user interface wherever possible.

Work with the existing implementation and make targeted, justified changes.

---

# 1. Mandatory working rules

1. Inspect the existing implementation before changing any file.
2. Do not create duplicate services, controllers, entities, or DTOs when existing classes can be extended.
3. Do not remove existing working features.
4. Do not change API response structures without a clear reason.
5. Do not modify deterministic investigation rules unless a demonstrated correctness issue requires it.
6. Never allow Groq or Gemini to make payment decisions or directly execute payment actions.
7. Never mark a payment as successful based only on an AI recommendation.
8. Never mark an order as PAID without independent Java-side provider verification.
9. Never hardcode credentials, API keys, passwords, or provider secrets.
10. Avoid unnecessary dependencies.
11. Keep changes small, maintainable, and testable.
12. Run relevant tests after each logical change.
13. Do not claim a feature is verified unless it has actually been tested.
14. Do not silently skip failing tests or weaken existing assertions to make the build pass.
15. If an existing implementation is already correct, preserve it.

Before implementation, create a list of affected files and explain the planned changes.

---

# 2. Critical fix: PayPal capture-level verification

Priority: CRITICAL

Files to inspect:
- PaypalClient.java
- PaypalCaptureResult.java
- ReconciliationSafetyService.java
- AgentToolRegistry.java
- PaypalClientTest.java
- ReconciliationSafetyServiceTest.java

## Current problem

The existing PayPal diagnostic retrieves order-level information, including:
- Order status
- Order intent
- Purchase-unit amount
- Purchase-unit currency

However, it does not expose the actual capture records from:

purchase_units[].payments.captures[]

The reconciliation service also contains an incorrect comparison between a stored capture reference and the purchase-unit amount.

A capture ID must never be compared with a monetary amount.

## Required implementation

Extend the PayPal diagnostic response to expose capture-level information:

- Capture ID
- Capture status
- Capture amount
- Capture currency

Map the actual response from PayPal's order diagnostic endpoint.

Preserve the existing order-level diagnostic fields and existing API behavior where possible.

Be careful not to unintentionally serialize response-only properties into outgoing PayPal create-order requests. Separate request and response models if necessary.

## Reconciliation verification requirements

Before marking an order PAID, independently verify:

1. Order exists.
2. Payment attempt exists.
3. Attempt belongs to the requested order.
4. Provider is PAYPAL_SANDBOX.
5. Provider order reference exists.
6. PayPal diagnostic HTTP response is successful.
7. PayPal order status is COMPLETED.
8. PayPal order intent is CAPTURE.
9. Expected purchase unit exists.
10. Purchase-unit reference matches the merchant order reference when the provider response supplies it.
11. Actual capture record exists.
12. Actual capture status is COMPLETED.
13. Actual capture amount matches the local payment attempt amount.
14. Actual capture currency matches the local payment attempt currency.
15. If a local capture reference exists, it matches the actual PayPal capture ID.
16. If the provider response is incomplete, ambiguous, conflicting, or unverifiable, reconciliation must fail safely.

Do not select the first capture blindly if multiple captures exist. Resolve the capture using reliable identifiers and reject ambiguity.

Use the actual capture amount and currency for the final verification, not only the purchase-unit requested amount.

Only after all verification conditions pass may the Java service update:

MerchantOrder -> PAID

PaymentAttempt -> SUCCEEDED

Provider status -> COMPLETED

Do not call PayPal capture again during reconciliation. Reconciliation is a diagnostic and state-recovery operation, not a new payment operation.

---

# 3. Fix AgentToolRegistry diagnostic accuracy

Priority: HIGH

File:
- AgentToolRegistry.java

Inspect:
- get_order_summary
- get_payment_attempts
- get_verified_webhook_summary
- get_latest_investigation
- verify_paypal_capture
- final_recommendation

## Required changes

### A. Correct amountMatch and currencyMatch

The current diagnostic summary has misleading fields.

Do not populate match fields with local values.

Return clearly distinguishable values:

- localAmount
- paypalPurchaseUnitAmount
- paypalCaptureAmount
- localCurrency
- paypalPurchaseUnitCurrency
- paypalCaptureCurrency

Calculate comparison results only when both values are available.

### B. Improve verified webhook filtering

The verified webhook summary must explicitly filter for the expected PayPal provider as well as the existing verification and source requirements.

Do not expose raw webhook payloads to the agent.

### C. Preserve tool safety

All diagnostic tools must remain read-only.

Validate all supplied identifiers.

Verify that requested attempts belong to the investigated order.

Do not introduce tools that can:
- Capture a payment
- Initiate a refund
- Retry a payment
- Change a payment status
- Directly mark an order as PAID

The final recommendation tool must remain advisory.

---

# 4. Fix AgentWorkflowService transaction handling

Priority: HIGH

Files:
- AgentWorkflowService.java
- AgentOrchestrator.java
- GroqAgentProvider.java
- StuckOrderDetectionService.java
- AgentWorkflowRepository.java
- Related tests

## Current problems

The workflow service executes the Groq network call while a database transaction is open.

There is also an error-handling problem: the workflow is updated to ERROR and then a runtime exception is thrown. The transaction can roll back the ERROR update.

The scheduled detection service must also be checked for outer transactions that remain open while it invokes agent workflows.

## Required implementation

Separate database operations from external network operations.

Recommended flow:

1. Validate the order.
2. Create and persist a RUNNING workflow.
3. Commit the transaction.
4. Execute the Groq workflow outside the database transaction.
5. Persist tool execution steps and final workflow results using separate short transactions.
6. Persist ERROR status independently if execution fails.
7. Preserve error details in the workflow record.
8. Return the appropriate response.

Use a separate transactional service or another reliable Spring transaction approach.

Avoid Spring self-invocation problems when using @Transactional.

Do not keep database transactions open while waiting for Groq or PayPal.

Do not allow an exception to erase the workflow failure record.

---

# 5. Protect against concurrent workflows

Priority: HIGH

Files:
- AgentWorkflowService.java
- AgentWorkflowRepository.java
- AgentWorkflow.java
- Database migrations

## Problem

An application-level check for an existing RUNNING workflow is not enough.

Two simultaneous requests can both pass the check and create duplicate active workflows for the same order.

## Required implementation

Enforce one active workflow per order.

Inspect the existing database and migration strategy before choosing the solution.

Possible approaches:
- PostgreSQL partial unique index for RUNNING workflows.
- A reliable pessimistic locking strategy.
- Another database-enforced concurrency mechanism.

Handle duplicate/concurrent execution gracefully.

Add a regression test proving that concurrent requests cannot create multiple active workflows for the same order.

Do not rely solely on an application-level existence check.

---

# 6. Deterministic investigation engine

Priority: HIGH — PRESERVE EXISTING RULES

Files:
- InvestigationService.java
- AutopsyFinding.java
- InvestigationServiceTest.java
- Related DTOs and entities

The current investigation engine contains important conservative rules.

Preserve these existing principles:

- RETRY_ELIGIBLE only when every failed PayPal attempt has fresh, verified terminal-denial evidence.
- Evidence freshness is currently 15 minutes.
- Pending, unknown, missing, unverified, stale, or conflicting evidence must not authorize retry.
- Conflicting evidence must lead to RECONCILE where appropriate.
- Uncertain outcomes must remain WAIT.
- A confirmed successful payment must never become retry-eligible.
- No automatic charge, capture, retry, or refund.

Review the finding generation and evidence references for consistency.

Inspect the meaning of rootCauseUncertain before changing it.

Do not change the rules version or decision logic merely to make the code look cleaner.

Add tests only for demonstrated gaps.

---

# 7. Groq agent workflow verification

Priority: HIGH

Files:
- GroqAgentProvider.java
- AgentOrchestrator.java
- AgentToolRegistry.java
- AgentWorkflowService.java
- AgentWorkflowStep.java
- Related tests

The existing project already contains a multi-turn function-calling workflow.

Preserve this architecture.

Verify:

1. Agent is disabled safely when configuration is missing.
2. Agent does not execute when disabled.
3. Agent has a bounded model-turn count.
4. Agent has a bounded tool-call count.
5. Only allowlisted tools can execute.
6. Invalid tool names are rejected.
7. Tool inputs are validated.
8. Tool execution failures are handled safely.
9. Tool results are sent back to the model correctly.
10. Final recommendations are validated against the supported enum.
11. Workflow steps are persisted.
12. Token usage and counters are recorded correctly.
13. Errors are persisted.
14. The Java reconciliation service independently verifies every proposed reconciliation.
15. A model recommendation cannot directly modify payment or order status.

Test these recommendations:

- RECONCILE_LOCAL_ORDER
- WAIT_FOR_WEBHOOK
- ESCALATE

The final recommendation must never override deterministic investigation evidence.

If Groq is unavailable, the workflow should fail safely and record its failure.

---

# 8. Gemini explanation verification

Priority: MEDIUM

Files:
- GeminiExplanationProvider.java
- GeminiConfiguration.java
- ExplanationProvider.java
- InvestigationExplanationService.java
- Related tests

Preserve the existing explanation architecture.

Verify:

- Gemini is called only when configured.
- Missing credentials are handled safely.
- Provider errors result in a controlled fallback.
- The explanation uses minimized, allowlisted investigation evidence.
- Sensitive provider data and raw webhook payloads are not unnecessarily exposed.
- AI explanations never change the deterministic decision.
- AI explanations never authorize a payment action.

Test both successful provider responses and fallback behavior.

---

# 9. Database and migration review

Priority: HIGH

Inspect:

- V1 to V4 migrations
- MerchantOrder
- PaymentAttempt
- PaymentEvent
- Investigation
- InvestigationHistory
- AgentWorkflow
- AgentWorkflowStep
- All repositories

Verify:

- Entity and migration consistency.
- Foreign-key relationships.
- Unique constraints.
- Idempotency constraints.
- Indexes for frequently queried fields.
- Appropriate transaction boundaries.
- Correct JSONB handling.
- Investigation history integrity.
- Workflow history integrity.

Do not rewrite existing migrations that may already have been applied.

Create new additive migrations for required schema changes.

Update documentation to include V4 and all newer migrations.

---

# 10. Security hardening

Priority: CRITICAL BEFORE PUBLIC DEPLOYMENT

Inspect the complete project, including:
- application.yaml
- application-local.yaml
- .gitignore
- Maven configuration
- Controllers
- Configuration classes
- Static dashboard

Requirements:

1. No hardcoded credentials.
2. All secrets must come from environment variables or a secret-management system.
3. Do not commit local configuration files.
4. Verify Git tracking and history for accidentally committed credentials.
5. Do not print secrets in logs or exception responses.
6. Validate all request inputs.
7. Restrict CORS appropriately.
8. Add authentication and authorization before public exposure.
9. Protect agent workflow and manual scan endpoints.
10. Ensure webhook verification remains mandatory.
11. Keep diagnostic APIs from exposing sensitive provider information.
12. Avoid logging full payment payloads or secret headers.

Do not disable security checks to make integration tests pass.

Do not invent credentials or populate example configuration with real secrets.

---

# 11. API and dashboard regression review

Priority: MEDIUM

Inspect all existing controllers and the static dashboard.

Preserve working functionality:

- Merchant order creation
- Payment attempt creation
- PayPal checkout
- Webhook handling
- Investigation execution
- Timeline reconstruction
- Investigation history
- Gemini explanation
- Agent workflow
- Workflow history
- Order listing

Check:
- HTTP status codes
- Input validation
- Error responses
- Loading and failure states
- Empty states
- Responsive behavior
- Correct display of payment status
- Correct distinction between deterministic findings and AI explanations

Do not redesign the dashboard unless a genuine usability or correctness issue requires it.

---

# 12. Add missing tests

Priority: HIGH

Add tests for the following cases.

## PayPal capture verification

- Capture status COMPLETED.
- Capture status PENDING.
- Capture status DENIED.
- Missing capture.
- Missing capture ID.
- Missing capture amount.
- Missing capture currency.
- Capture amount mismatch.
- Capture currency mismatch.
- Capture ID mismatch.
- Multiple captures.
- Ambiguous capture selection.
- Incorrect purchase-unit reference.
- Invalid PayPal order intent.
- Non-COMPLETED PayPal order.
- PayPal provider unavailable.

## Agent workflow

- Agent disabled.
- Missing Groq configuration.
- Invalid tool name.
- Invalid tool input.
- Tool execution failure.
- Maximum model turns reached.
- Maximum tool calls reached.
- Invalid final recommendation.
- Groq network failure.
- Workflow error persists after failure.
- Concurrent workflow attempts.
- Reconciliation rejected by Java safety checks.
- Reconciliation accepted only with verified capture evidence.

## Transaction reliability

- No database transaction held during external Groq calls.
- Workflow RUNNING status is persisted before execution.
- Workflow completion is persisted.
- Workflow ERROR status is persisted.
- Scheduled scans do not hold long-running outer transactions.

Do not weaken existing tests to accommodate new behavior.

---

# 13. Docker and production preparation

Priority: AFTER payment and security fixes

Prepare:

- Dockerfile
- docker-compose.yml
- Production PostgreSQL configuration
- Environment-based application configuration
- Database migration execution
- Health checks
- Logging
- Deployment instructions

Requirements:

- No credentials in Dockerfiles or Compose files.
- Do not expose PostgreSQL publicly by default.
- Do not expose development-only endpoints in production.
- Configure the PayPal webhook URL for the production HTTPS domain.
- Preserve local development configuration.

Document the deployment process.

---

# 14. Documentation updates

Update existing documentation instead of creating duplicate documents.

Review and update:

- README.md
- PROJECT_STATUS.md
- ARCHITECTURE.md
- API_SPEC.md
- DB_SCHEMA.md
- DECISIONS.md
- TEST_PLAN.md
- DEMO_GUIDE.md
- POSTMAN_GUIDE.md
- CHANGELOG.md
- DEVELOPMENT_JOURNAL.md

Documentation must reflect the actual implemented code.

Clearly distinguish:
- Implemented
- Tested locally
- Verified against PayPal Sandbox
- Verified against live AI providers
- Not implemented
- Not production-ready

Never document an unverified feature as completed.

Include setup instructions, required environment variables, migration instructions, test commands, and limitations.

---

# 15. Final verification

After implementation:

Run the complete Maven test suite using the existing Maven wrapper.

Expected command on Windows:

.\mvnw.cmd test

Do not use clean if it causes existing Windows or OneDrive file-lock problems.

Verify:

1. Compilation succeeds.
2. Existing tests pass.
3. New tests pass.
4. No test was silently removed or skipped.
5. Database migrations validate.
6. Application starts.
7. Health endpoint responds.
8. Dashboard loads.
9. Merchant order creation works.
10. Payment attempt creation works.
11. PayPal Sandbox checkout works.
12. Webhook verification works.
13. Duplicate webhook delivery remains idempotent.
14. Deterministic investigation works.
15. Capture-level reconciliation is safe.
16. Groq workflow works when configured.
17. Gemini explanation works when configured.
18. AI fallback works when providers are unavailable.
19. Workflow history is persisted.
20. Security configuration is appropriate for the intended environment.

Do not claim live provider verification unless the external integration was actually exercised.

---

# 16. Required final report

When all changes are complete, provide a report with these sections:

## A. Changes implemented
List every changed file and the reason for changing it.

## B. Critical bugs fixed
Explain the original problem and the correction.

## C. Tests
Report:
- Total tests
- Passed
- Failed
- Errors
- Skipped
- Integration tests
- Provider tests

## D. Verification
Use these exact status categories:

- DONE
- IMPLEMENTED — UNVERIFIED
- NEEDS FIX
- NOT STARTED

## E. Remaining issues
List anything that could not be completed and explain why.

## F. Deployment readiness
State clearly whether the application is:
- Local development ready
- Hackathon demo ready
- Staging ready
- Production ready

Do not call it production-ready while authentication, authorization, payment verification, or deployment security remains incomplete.

---

# Final instruction

Work incrementally, but complete the full scope.

Start by inspecting the existing source files and identifying the precise changes required. Then implement the critical PayPal capture verification fix first.

Preserve the existing RetryGuard AI architecture and working features.

The primary goal is not to add more classes or more AI features. The goal is to make RetryGuard AI correct, safe, reliable, testable, and ready for a convincing hackathon demonstration.# RetryGuard AI — Complete Codebase Fix and Completion Instructions

## Objective

Review and improve the existing RetryGuard AI project using the current repository. Implement the required fixes, add missing tests, update documentation, and prepare the application for a reliable hackathon demonstration and eventual deployment.

Do not rebuild the application from scratch.

Preserve the existing architecture, working functionality, database structure, API contracts, and user interface wherever possible.

Work with the existing implementation and make targeted, justified changes.

---

# 1. Mandatory working rules

1. Inspect the existing implementation before changing any file.
2. Do not create duplicate services, controllers, entities, or DTOs when existing classes can be extended.
3. Do not remove existing working features.
4. Do not change API response structures without a clear reason.
5. Do not modify deterministic investigation rules unless a demonstrated correctness issue requires it.
6. Never allow Groq or Gemini to make payment decisions or directly execute payment actions.
7. Never mark a payment as successful based only on an AI recommendation.
8. Never mark an order as PAID without independent Java-side provider verification.
9. Never hardcode credentials, API keys, passwords, or provider secrets.
10. Avoid unnecessary dependencies.
11. Keep changes small, maintainable, and testable.
12. Run relevant tests after each logical change.
13. Do not claim a feature is verified unless it has actually been tested.
14. Do not silently skip failing tests or weaken existing assertions to make the build pass.
15. If an existing implementation is already correct, preserve it.

Before implementation, create a list of affected files and explain the planned changes.

---

# 2. Critical fix: PayPal capture-level verification

Priority: CRITICAL

Files to inspect:
- PaypalClient.java
- PaypalCaptureResult.java
- ReconciliationSafetyService.java
- AgentToolRegistry.java
- PaypalClientTest.java
- ReconciliationSafetyServiceTest.java

## Current problem

The existing PayPal diagnostic retrieves order-level information, including:
- Order status
- Order intent
- Purchase-unit amount
- Purchase-unit currency

However, it does not expose the actual capture records from:

purchase_units[].payments.captures[]

The reconciliation service also contains an incorrect comparison between a stored capture reference and the purchase-unit amount.

A capture ID must never be compared with a monetary amount.

## Required implementation

Extend the PayPal diagnostic response to expose capture-level information:

- Capture ID
- Capture status
- Capture amount
- Capture currency

Map the actual response from PayPal's order diagnostic endpoint.

Preserve the existing order-level diagnostic fields and existing API behavior where possible.

Be careful not to unintentionally serialize response-only properties into outgoing PayPal create-order requests. Separate request and response models if necessary.

## Reconciliation verification requirements

Before marking an order PAID, independently verify:

1. Order exists.
2. Payment attempt exists.
3. Attempt belongs to the requested order.
4. Provider is PAYPAL_SANDBOX.
5. Provider order reference exists.
6. PayPal diagnostic HTTP response is successful.
7. PayPal order status is COMPLETED.
8. PayPal order intent is CAPTURE.
9. Expected purchase unit exists.
10. Purchase-unit reference matches the merchant order reference when the provider response supplies it.
11. Actual capture record exists.
12. Actual capture status is COMPLETED.
13. Actual capture amount matches the local payment attempt amount.
14. Actual capture currency matches the local payment attempt currency.
15. If a local capture reference exists, it matches the actual PayPal capture ID.
16. If the provider response is incomplete, ambiguous, conflicting, or unverifiable, reconciliation must fail safely.

Do not select the first capture blindly if multiple captures exist. Resolve the capture using reliable identifiers and reject ambiguity.

Use the actual capture amount and currency for the final verification, not only the purchase-unit requested amount.

Only after all verification conditions pass may the Java service update:

MerchantOrder -> PAID

PaymentAttempt -> SUCCEEDED

Provider status -> COMPLETED

Do not call PayPal capture again during reconciliation. Reconciliation is a diagnostic and state-recovery operation, not a new payment operation.

---

# 3. Fix AgentToolRegistry diagnostic accuracy

Priority: HIGH

File:
- AgentToolRegistry.java

Inspect:
- get_order_summary
- get_payment_attempts
- get_verified_webhook_summary
- get_latest_investigation
- verify_paypal_capture
- final_recommendation

## Required changes

### A. Correct amountMatch and currencyMatch

The current diagnostic summary has misleading fields.

Do not populate match fields with local values.

Return clearly distinguishable values:

- localAmount
- paypalPurchaseUnitAmount
- paypalCaptureAmount
- localCurrency
- paypalPurchaseUnitCurrency
- paypalCaptureCurrency

Calculate comparison results only when both values are available.

### B. Improve verified webhook filtering

The verified webhook summary must explicitly filter for the expected PayPal provider as well as the existing verification and source requirements.

Do not expose raw webhook payloads to the agent.

### C. Preserve tool safety

All diagnostic tools must remain read-only.

Validate all supplied identifiers.

Verify that requested attempts belong to the investigated order.

Do not introduce tools that can:
- Capture a payment
- Initiate a refund
- Retry a payment
- Change a payment status
- Directly mark an order as PAID

The final recommendation tool must remain advisory.

---

# 4. Fix AgentWorkflowService transaction handling

Priority: HIGH

Files:
- AgentWorkflowService.java
- AgentOrchestrator.java
- GroqAgentProvider.java
- StuckOrderDetectionService.java
- AgentWorkflowRepository.java
- Related tests

## Current problems

The workflow service executes the Groq network call while a database transaction is open.

There is also an error-handling problem: the workflow is updated to ERROR and then a runtime exception is thrown. The transaction can roll back the ERROR update.

The scheduled detection service must also be checked for outer transactions that remain open while it invokes agent workflows.

## Required implementation

Separate database operations from external network operations.

Recommended flow:

1. Validate the order.
2. Create and persist a RUNNING workflow.
3. Commit the transaction.
4. Execute the Groq workflow outside the database transaction.
5. Persist tool execution steps and final workflow results using separate short transactions.
6. Persist ERROR status independently if execution fails.
7. Preserve error details in the workflow record.
8. Return the appropriate response.

Use a separate transactional service or another reliable Spring transaction approach.

Avoid Spring self-invocation problems when using @Transactional.

Do not keep database transactions open while waiting for Groq or PayPal.

Do not allow an exception to erase the workflow failure record.

---

# 5. Protect against concurrent workflows

Priority: HIGH

Files:
- AgentWorkflowService.java
- AgentWorkflowRepository.java
- AgentWorkflow.java
- Database migrations

## Problem

An application-level check for an existing RUNNING workflow is not enough.

Two simultaneous requests can both pass the check and create duplicate active workflows for the same order.

## Required implementation

Enforce one active workflow per order.

Inspect the existing database and migration strategy before choosing the solution.

Possible approaches:
- PostgreSQL partial unique index for RUNNING workflows.
- A reliable pessimistic locking strategy.
- Another database-enforced concurrency mechanism.

Handle duplicate/concurrent execution gracefully.

Add a regression test proving that concurrent requests cannot create multiple active workflows for the same order.

Do not rely solely on an application-level existence check.

---

# 6. Deterministic investigation engine

Priority: HIGH — PRESERVE EXISTING RULES

Files:
- InvestigationService.java
- AutopsyFinding.java
- InvestigationServiceTest.java
- Related DTOs and entities

The current investigation engine contains important conservative rules.

Preserve these existing principles:

- RETRY_ELIGIBLE only when every failed PayPal attempt has fresh, verified terminal-denial evidence.
- Evidence freshness is currently 15 minutes.
- Pending, unknown, missing, unverified, stale, or conflicting evidence must not authorize retry.
- Conflicting evidence must lead to RECONCILE where appropriate.
- Uncertain outcomes must remain WAIT.
- A confirmed successful payment must never become retry-eligible.
- No automatic charge, capture, retry, or refund.

Review the finding generation and evidence references for consistency.

Inspect the meaning of rootCauseUncertain before changing it.

Do not change the rules version or decision logic merely to make the code look cleaner.

Add tests only for demonstrated gaps.

---

# 7. Groq agent workflow verification

Priority: HIGH

Files:
- GroqAgentProvider.java
- AgentOrchestrator.java
- AgentToolRegistry.java
- AgentWorkflowService.java
- AgentWorkflowStep.java
- Related tests

The existing project already contains a multi-turn function-calling workflow.

Preserve this architecture.

Verify:

1. Agent is disabled safely when configuration is missing.
2. Agent does not execute when disabled.
3. Agent has a bounded model-turn count.
4. Agent has a bounded tool-call count.
5. Only allowlisted tools can execute.
6. Invalid tool names are rejected.
7. Tool inputs are validated.
8. Tool execution failures are handled safely.
9. Tool results are sent back to the model correctly.
10. Final recommendations are validated against the supported enum.
11. Workflow steps are persisted.
12. Token usage and counters are recorded correctly.
13. Errors are persisted.
14. The Java reconciliation service independently verifies every proposed reconciliation.
15. A model recommendation cannot directly modify payment or order status.

Test these recommendations:

- RECONCILE_LOCAL_ORDER
- WAIT_FOR_WEBHOOK
- ESCALATE

The final recommendation must never override deterministic investigation evidence.

If Groq is unavailable, the workflow should fail safely and record its failure.

---

# 8. Gemini explanation verification

Priority: MEDIUM

Files:
- GeminiExplanationProvider.java
- GeminiConfiguration.java
- ExplanationProvider.java
- InvestigationExplanationService.java
- Related tests

Preserve the existing explanation architecture.

Verify:

- Gemini is called only when configured.
- Missing credentials are handled safely.
- Provider errors result in a controlled fallback.
- The explanation uses minimized, allowlisted investigation evidence.
- Sensitive provider data and raw webhook payloads are not unnecessarily exposed.
- AI explanations never change the deterministic decision.
- AI explanations never authorize a payment action.

Test both successful provider responses and fallback behavior.

---

# 9. Database and migration review

Priority: HIGH

Inspect:

- V1 to V4 migrations
- MerchantOrder
- PaymentAttempt
- PaymentEvent
- Investigation
- InvestigationHistory
- AgentWorkflow
- AgentWorkflowStep
- All repositories

Verify:

- Entity and migration consistency.
- Foreign-key relationships.
- Unique constraints.
- Idempotency constraints.
- Indexes for frequently queried fields.
- Appropriate transaction boundaries.
- Correct JSONB handling.
- Investigation history integrity.
- Workflow history integrity.

Do not rewrite existing migrations that may already have been applied.

Create new additive migrations for required schema changes.

Update documentation to include V4 and all newer migrations.

---

# 10. Security hardening

Priority: CRITICAL BEFORE PUBLIC DEPLOYMENT

Inspect the complete project, including:
- application.yaml
- application-local.yaml
- .gitignore
- Maven configuration
- Controllers
- Configuration classes
- Static dashboard

Requirements:

1. No hardcoded credentials.
2. All secrets must come from environment variables or a secret-management system.
3. Do not commit local configuration files.
4. Verify Git tracking and history for accidentally committed credentials.
5. Do not print secrets in logs or exception responses.
6. Validate all request inputs.
7. Restrict CORS appropriately.
8. Add authentication and authorization before public exposure.
9. Protect agent workflow and manual scan endpoints.
10. Ensure webhook verification remains mandatory.
11. Keep diagnostic APIs from exposing sensitive provider information.
12. Avoid logging full payment payloads or secret headers.

Do not disable security checks to make integration tests pass.

Do not invent credentials or populate example configuration with real secrets.

---

# 11. API and dashboard regression review

Priority: MEDIUM

Inspect all existing controllers and the static dashboard.

Preserve working functionality:

- Merchant order creation
- Payment attempt creation
- PayPal checkout
- Webhook handling
- Investigation execution
- Timeline reconstruction
- Investigation history
- Gemini explanation
- Agent workflow
- Workflow history
- Order listing

Check:
- HTTP status codes
- Input validation
- Error responses
- Loading and failure states
- Empty states
- Responsive behavior
- Correct display of payment status
- Correct distinction between deterministic findings and AI explanations

Do not redesign the dashboard unless a genuine usability or correctness issue requires it.

---

# 12. Add missing tests

Priority: HIGH

Add tests for the following cases.

## PayPal capture verification

- Capture status COMPLETED.
- Capture status PENDING.
- Capture status DENIED.
- Missing capture.
- Missing capture ID.
- Missing capture amount.
- Missing capture currency.
- Capture amount mismatch.
- Capture currency mismatch.
- Capture ID mismatch.
- Multiple captures.
- Ambiguous capture selection.
- Incorrect purchase-unit reference.
- Invalid PayPal order intent.
- Non-COMPLETED PayPal order.
- PayPal provider unavailable.

## Agent workflow

- Agent disabled.
- Missing Groq configuration.
- Invalid tool name.
- Invalid tool input.
- Tool execution failure.
- Maximum model turns reached.
- Maximum tool calls reached.
- Invalid final recommendation.
- Groq network failure.
- Workflow error persists after failure.
- Concurrent workflow attempts.
- Reconciliation rejected by Java safety checks.
- Reconciliation accepted only with verified capture evidence.

## Transaction reliability

- No database transaction held during external Groq calls.
- Workflow RUNNING status is persisted before execution.
- Workflow completion is persisted.
- Workflow ERROR status is persisted.
- Scheduled scans do not hold long-running outer transactions.

Do not weaken existing tests to accommodate new behavior.

---

# 13. Docker and production preparation

Priority: AFTER payment and security fixes

Prepare:

- Dockerfile
- docker-compose.yml
- Production PostgreSQL configuration
- Environment-based application configuration
- Database migration execution
- Health checks
- Logging
- Deployment instructions

Requirements:

- No credentials in Dockerfiles or Compose files.
- Do not expose PostgreSQL publicly by default.
- Do not expose development-only endpoints in production.
- Configure the PayPal webhook URL for the production HTTPS domain.
- Preserve local development configuration.

Document the deployment process.

---

# 14. Documentation updates

Update existing documentation instead of creating duplicate documents.

Review and update:

- README.md
- PROJECT_STATUS.md
- ARCHITECTURE.md
- API_SPEC.md
- DB_SCHEMA.md
- DECISIONS.md
- TEST_PLAN.md
- DEMO_GUIDE.md
- POSTMAN_GUIDE.md
- CHANGELOG.md
- DEVELOPMENT_JOURNAL.md

Documentation must reflect the actual implemented code.

Clearly distinguish:
- Implemented
- Tested locally
- Verified against PayPal Sandbox
- Verified against live AI providers
- Not implemented
- Not production-ready

Never document an unverified feature as completed.

Include setup instructions, required environment variables, migration instructions, test commands, and limitations.

---

# 15. Final verification

After implementation:

Run the complete Maven test suite using the existing Maven wrapper.

Expected command on Windows:

.\mvnw.cmd test

Do not use clean if it causes existing Windows or OneDrive file-lock problems.

Verify:

1. Compilation succeeds.
2. Existing tests pass.
3. New tests pass.
4. No test was silently removed or skipped.
5. Database migrations validate.
6. Application starts.
7. Health endpoint responds.
8. Dashboard loads.
9. Merchant order creation works.
10. Payment attempt creation works.
11. PayPal Sandbox checkout works.
12. Webhook verification works.
13. Duplicate webhook delivery remains idempotent.
14. Deterministic investigation works.
15. Capture-level reconciliation is safe.
16. Groq workflow works when configured.
17. Gemini explanation works when configured.
18. AI fallback works when providers are unavailable.
19. Workflow history is persisted.
20. Security configuration is appropriate for the intended environment.

Do not claim live provider verification unless the external integration was actually exercised.

---

# 16. Required final report

When all changes are complete, provide a report with these sections:

## A. Changes implemented
List every changed file and the reason for changing it.

## B. Critical bugs fixed
Explain the original problem and the correction.

## C. Tests
Report:
- Total tests
- Passed
- Failed
- Errors
- Skipped
- Integration tests
- Provider tests

## D. Verification
Use these exact status categories:

- DONE
- IMPLEMENTED — UNVERIFIED
- NEEDS FIX
- NOT STARTED

## E. Remaining issues
List anything that could not be completed and explain why.

## F. Deployment readiness
State clearly whether the application is:
- Local development ready
- Hackathon demo ready
- Staging ready
- Production ready

Do not call it production-ready while authentication, authorization, payment verification, or deployment security remains incomplete.

---

# Final instruction

Work incrementally, but complete the full scope.

Start by inspecting the existing source files and identifying the precise changes required. Then implement the critical PayPal capture verification fix first.

Preserve the existing RetryGuard AI architecture and working features.

The primary goal is not to add more classes or more AI features. The goal is to make RetryGuard AI correct, safe, reliable, testable, and ready for a convincing hackathon demonstration.
- RetryGuard AI — Milestone 2: Agent Workflow Reliability

Milestone 1 (PayPal capture-level verification) has been implemented. The reported full test suite result is 160 tests passing, 0 failures, 0 errors, and 2 skipped.

Milestone 2 (Agent Workflow Reliability) has been implemented:

CRITICAL BUG FIXES:
1. BUG 1 — Groq executed inside a database transaction: Removed @Transactional from runWorkflow(). The Groq agent execution now runs without an active database transaction. RUNNING workflow is persisted and committed via AgentWorkflowPersistenceService.persistRunning() BEFORE the Groq call. Results are persisted via persistCompleted() after the call returns.
2. BUG 2 — REQUIRES_NEW bypassed via self-invocation: Created AgentWorkflowPersistenceService as a separate Spring-managed bean. ERROR persistence now goes through persistenceService.persistError() which has @Transactional(propagation = Propagation.REQUIRES_NEW). Since it's invoked through a different bean, the Spring transactional proxy honors REQUIRES_NEW correctly.

Files created:
- src/main/java/com/retryguard_ai/service/AgentWorkflowPersistenceService.java — Separate persistence bean with REQUIRES_NEW error persistence

Files modified:
- src/main/java/com/retryguard_ai/service/AgentWorkflowService.java — Refactored transaction boundaries; removed long-running transaction from runWorkflow(); injects AgentWorkflowPersistenceService
- src/main/java/com/retryguard_ai/service/StuckOrderDetectionService.java — Removed @Transactional from scanForStuckOrders() and runManualScan()
- src/main/resources/db/migration/V5__concurrent_workflow_prevention.sql — PostgreSQL partial unique index for one RUNNING workflow per order
- src/test/java/com/retryguard_ai/service/AgentWorkflowServiceTest.java — Added tests for error persistence, concurrency prevention, second workflow after terminal status

Test results: 160 tests passing, 0 failures, 0 errors, 2 skipped.
BUILD SUCCESS

Now implement Milestone 3 (if needed).

## Objective

Fix AgentWorkflowService transaction handling, ensure workflow failures persist correctly, and prevent concurrent active workflows for the same merchant order.

Do not rebuild or redesign the project.

## Step 1: Inspect existing implementation

Inspect these files before changing anything:

- AgentWorkflowService.java
- AgentOrchestrator.java
- GroqAgentProvider.java
- AgentWorkflow.java
- AgentWorkflowStep.java
- AgentWorkflowRepository.java
- StuckOrderDetectionService.java
- AgentWorkflowController.java
- AgentWorkflowServiceTest.java
- Related repository and integration tests
- Existing database migrations

Identify all transaction boundaries, external network calls, workflow status updates, and concurrency checks.

First provide a concise implementation plan and affected-file list.

## Step 2: Fix long-running transactions

Current concern:

AgentWorkflowService.runWorkflow() is transactional while calling the Groq agent workflow.

This can keep database connections and transactions open during external HTTP requests.

Required behavior:

1. Validate the requested order.
2. Create a workflow with RUNNING status.
3. Persist and commit that workflow.
4. Execute the Groq workflow without an open database transaction.
5. Persist workflow steps and results using short database transactions.
6. Persist the final workflow status.
7. Return the appropriate response.

Use the existing architecture.

You may introduce a small persistence service if necessary, but do not create unnecessary abstractions.

Check StuckOrderDetectionService as well. Ensure its scheduled and manual scan methods do not hold outer database transactions while executing agent network calls.

Avoid Spring @Transactional self-invocation problems.

## Step 3: Fix ERROR status persistence

Current concern:

The workflow service catches an exception, saves ERROR status, and rethrows a runtime exception. The surrounding transaction may roll back the ERROR update.

Required behavior:

- Persist ERROR independently of the failed execution transaction.
- Save the error message safely.
- Record completion time.
- Preserve already completed workflow steps where possible.
- Do not expose credentials, tokens, or sensitive provider response details in error messages.
- Return a controlled application response.

Add tests proving that ERROR remains persisted after an agent execution failure.

## Step 4: Prevent concurrent workflows

Current concern:

An application-level check for an existing RUNNING workflow is vulnerable to race conditions.

Two simultaneous requests can both pass the check.

Required behavior:

- Allow at most one active workflow per order.
- Enforce the rule at the database or locking level.
- Prefer a PostgreSQL partial unique index for RUNNING workflows if compatible with the existing schema and status design.
- Add an additive migration. Do not modify migrations already applied.
- Handle concurrent duplicate requests gracefully.
- Ensure a failed workflow does not permanently block future workflows.
- Ensure terminal statuses release the active-workflow restriction.

Check how the existing workflow statuses are represented before writing the migration.

## Step 5: Preserve existing business logic

Do not change:

- Deterministic investigation decisions.
- PayPal reconciliation verification.
- PayPal capture behavior.
- Payment status rules.
- Existing AI tool allowlist.
- Groq tool-call limits.
- Final recommendation enum.
- Java-side reconciliation safety checks.

The Groq agent remains advisory. Only the Java reconciliation service can authorize a local payment-state update after independent provider verification.

## Step 6: Required tests

Add or update tests covering:

1. Workflow RUNNING status is committed before Groq execution.
2. Groq execution occurs without an open database transaction.
3. Workflow COMPLETED status persists.
4. Workflow ERROR status persists after an exception.
5. Workflow steps remain persisted when execution fails.
6. Concurrent requests cannot create multiple active workflows for one order.
7. A second workflow is allowed after the previous workflow reaches a terminal status.
8. Different orders can execute independent workflows.
9. Agent-disabled behavior remains unchanged.
10. Already-paid order behavior remains unchanged.
11. Scheduled scans do not hold long transactions during external calls.
12. Existing workflow history APIs continue working.

Use integration tests with PostgreSQL where database constraints or concurrency behavior must be proven.

Do not weaken or remove existing tests.

## Step 7: Run verification

Run:

.\mvnw.cmd test

Also run relevant PostgreSQL integration tests.

Report:
- Total tests
- Passed
- Failed
- Errors
- Skipped
- Build result

Do not claim concurrency or transaction behavior is verified based on unit tests alone.

## Step 8: Update documentation

Update the existing:
- ARCHITECTURE.md
- DB_SCHEMA.md
- PROJECT_STATUS.md
- TEST_PLAN.md
- CHANGELOG.md

Document the new transaction flow, concurrency constraint, and migration.

## Step 9: Final report

Provide:

1. Files changed.
2. Bugs fixed.
3. New database migration.
4. Tests added.
5. Test results.
6. Remaining limitations.
7. Exact next recommended milestone.

## Important execution rules

- Actually implement the changes; do not stop at recommendations.
- Preserve the current working project.
- Do not discard uncommitted work.
- Do not make unrelated changes.
- Do not introduce unnecessary dependencies.
- Run tests before declaring completion.
- If any requirement cannot be completed, clearly explain the blocker.

Start with inspection, then implement Milestone 2.
- IMPORTANT — EXECUTION REQUIRED, NOT MEMORY-ONLY

This task is an implementation task, not a project-memory update task.

You must do BOTH:

**1. Update project memory**
- Update `VINAX.md` with the current project status.
- Record Milestone 1 as completed.
- Record Milestone 2 objectives and implementation progress.
- Preserve useful existing project instructions.

**2. Actually implement Milestone 2**
- Modify the real Java source files.
- Modify or add database migrations where required.
- Modify and add automated tests.
- Run the Maven test suite.
- Fix compilation errors and test failures.
- Update the actual project documentation.

Updating `VINAX.md`, saving notes, creating a plan, or describing proposed changes DOES NOT count as completing this task.

Do not stop after updating project memory.

Do not stop after producing an implementation plan.

Do not ask me to approve every individual file change. You have permission to make the required changes within the existing project.

Work directly in the existing RetryGuard AI repository.

**Completion condition:** Milestone 2 is complete only when the actual code changes are implemented, relevant tests pass, and the final report identifies the changed files and verification results.

If you encounter a blocker, report it explicitly rather than marking unfinished work as complete.
- MILESTONE 2 — AGENT WORKFLOW RELIABILITY
## Independent Verification, Correction and Implementation Required

### CRITICAL — EXECUTION REQUIRED, NOT MEMORY-ONLY

This is an actual code verification and implementation task.

You must do BOTH:

1. Update `VINAX.md` with the verification findings, corrections, test results, and final Milestone 2 status.
2. Inspect and modify the actual project files wherever necessary to ensure Milestone 2 is correctly implemented.

**Updating `VINAX.md`, creating a plan, or reporting that the implementation is complete does NOT count as completing this task.**

Do not stop after updating project memory. Do not merely explain what should be changed. Actually inspect, edit, test, and verify the code.

---

## 1. Inspect the existing implementation

Read `VINAX.md` and inspect the actual implementation of:

- `AgentWorkflowService.java`
- `StuckOrderDetectionService.java`
- `AgentWorkflow.java`
- `AgentWorkflowStep.java`
- `AgentWorkflowRepository.java`
- `AgentOrchestrator.java`
- `GroqAgentProvider.java`
- `AgentWorkflowServiceTest.java`
- `V5__concurrent_workflow_prevention.sql`
- Related controllers, repositories, services, and configuration.

Do not assume the previous implementation is correct simply because the tests passed.

Verify the actual code and database behavior.

## 2. Verify transaction boundaries

Inspect `AgentWorkflowService` and confirm:

- A workflow is validated before execution.
- The RUNNING workflow is persisted and committed before the Groq HTTP request starts.
- Groq execution happens outside an active database transaction.
- Workflow steps and results are persisted using appropriately scoped transactions.
- No outer transaction from `StuckOrderDetectionService` or another caller remains active during the external AI request.
- The workflow completion update is persisted correctly.
- Database transactions are not held open during long-running external HTTP requests.

If any issue exists, modify the actual implementation.

Add or update tests that verify transaction behavior, not just mocked method call order.

## 3. Verify ERROR persistence

Confirm that:

- Agent exceptions result in an ERROR workflow status.
- ERROR status persists even when the main workflow execution fails.
- `REQUIRES_NEW` is applied through a valid Spring transaction boundary.
- The implementation does not rely on self-invocation that bypasses Spring transaction proxies.
- Error details are saved safely.
- Previously completed workflow steps are preserved when a later step fails.
- Completion timestamps and error information are consistent.

Add tests for these cases.

## 4. Verify concurrent workflow prevention

Inspect:

`V5__concurrent_workflow_prevention.sql`

Verify:

- The partial unique index is valid PostgreSQL syntax.
- It matches the actual workflow status representation in the database.
- It prevents multiple RUNNING workflows for the same order.
- It permits workflows for different orders.
- It permits a new workflow after the previous workflow reaches a terminal status.
- Existing database records will not cause migration failure.
- Application-level handling converts a uniqueness conflict into a controlled response instead of an unhandled database exception.

If required, implement a safe correction using an appropriate database constraint, locking strategy, or application-level exception handling.

Do not weaken concurrency protection.

## 5. Verify error-message sanitization

Inspect the sanitization logic.

Confirm that stored errors cannot expose:

- API keys
- PayPal client secrets
- Gemini keys
- Authorization headers
- Access tokens
- Database credentials
- Sensitive request or response payloads

Add tests using representative exception messages containing sensitive values.

Preserve useful diagnostic information without storing secrets.

## 6. Verify StuckOrderDetectionService

Confirm that:

- Scheduled scans do not hold long-running database transactions during Groq calls.
- Manual scans do not hold long-running database transactions during Groq calls.
- Individual database reads and writes use appropriate transaction boundaries.
- A failure for one order does not unnecessarily stop processing other eligible orders.
- Existing deterministic stuck-order detection behavior remains unchanged.

Modify the implementation if necessary.

## 7. Test requirements

Add or update tests for:

1. RUNNING workflow is persisted before Groq execution.
2. Groq execution happens outside an active database transaction.
3. COMPLETED workflow status persists correctly.
4. ERROR workflow status persists after an agent exception.
5. Completed workflow steps remain saved after a later failure.
6. Concurrent workflows for the same order are prevented.
7. A new workflow can start after the previous workflow reaches a terminal status.
8. Different orders can execute workflows independently.
9. Database uniqueness conflicts are handled safely.
10. Error sanitization removes sensitive information.
11. Scheduled scans do not hold transactions during external calls.
12. Manual scans do not hold transactions during external calls.
13. Existing disabled-agent and paid-order behavior remains unchanged.

Do not write tests that simply assert mocked interactions without verifying the relevant behavior.

Use PostgreSQL integration tests where necessary for database-specific behavior. Do not claim that an H2 test verifies PostgreSQL partial-index behavior.

## 8. Preserve project safety rules

Do not change these existing business rules:

- Deterministic reconciliation remains the authority for payment decisions.
- AI cannot authorize or execute payment actions.
- AI cannot override deterministic reconciliation results.
- No automatic retry, refund, capture, or duplicate payment action.
- Existing PayPal webhook verification and idempotency must remain intact.
- Existing Milestone 1 capture-level verification must remain intact.
- Existing tool allowlist and AI execution limits must remain intact.

Do not introduce unrelated architecture changes.

## 9. Run verification

Run:

```powershell
.\mvnw.cmd clean test
```

If PostgreSQL integration tests are configured separately, run those too.

If anything fails:

- Identify the root cause.
- Fix the actual source code or test.
- Rerun the relevant tests.
- Rerun the complete test suite.

Do not report BUILD SUCCESS unless the command actually completes successfully.

## 10. Update documentation and project memory

Update the relevant documentation based on the actual final implementation:

- `ARCHITECTURE.md`
- `DB_SCHEMA.md`
- `PROJECT_STATUS.md`
- `TEST_PLAN.md`
- `CHANGELOG.md`
- `VINAX.md`

Do not write that a feature is verified unless it has actually been verified.

Preserve useful existing project instructions in `VINAX.md`.

## 11. Final report

When implementation and verification are complete, provide:

1. Files inspected.
2. Files modified.
3. Issues discovered in the previous implementation.
4. Corrections implemented.
5. Database migration changes, if any.
6. Tests added or modified.
7. Exact test command executed.
8. Actual test totals: passed, failed, errors, skipped.
9. PostgreSQL integration-test results.
10. Remaining limitations or unresolved risks.

Clearly distinguish:
- Already correct code.
- Code corrected during this task.
- Behavior verified by automated tests.
- Behavior not yet verified.

---

### FINAL EXECUTION INSTRUCTION

Start by inspecting the actual source code.

Then implement any required corrections, add meaningful tests, execute the test suite, and update the documentation and `VINAX.md`.

**Do not stop after writing to project memory. Do not stop after producing a plan. Do not ask me to approve individual file modifications.**

You are authorized to modify the actual project files within the Milestone 2 scope.

Milestone 2 is complete only when the implementation has been inspected, necessary corrections have been made, and the tests have been executed successfully.
- MILESTONE 2 — CRITICAL TRANSACTION CORRECTIONS

## EXECUTION REQUIRED — MODIFY ACTUAL SOURCE CODE

I have independently reviewed the Milestone 2 implementation and found two critical defects.

Do not just update VINAX.md. Do not create another plan. You must modify the actual Java implementation, tests, and documentation.

### BUG 1 — Groq still executes inside a database transaction

File:
`AgentWorkflowService.java`

Current implementation:

`@Transactional public AgentWorkflowResponse runWorkflow(UUID orderId)`

This wraps the entire method, including:

`agentOrchestrator.runWorkflow(orderId.toString())`

This contradicts the requirement that external Groq HTTP calls execute outside database transactions.

**Required correction:**

- Remove the long-running transaction from the workflow orchestration method.
- Separate database operations into appropriately scoped transactional methods.
- Persist the RUNNING workflow and commit it before invoking Groq.
- Execute Groq without an active database transaction.
- Persist workflow results and steps using short transactions.
- Ensure reconciliation retains its existing safety and transaction behavior.
- Use separate Spring-managed beans or another valid Spring transaction-proxy approach. Do not rely on self-invocation.

### BUG 2 — REQUIRES_NEW is bypassed through self-invocation

Current implementation:

`persistError()` has `@Transactional(propagation = Propagation.REQUIRES_NEW)`.

However, it is called directly from `runWorkflow()` in the same class.

Spring self-invocation bypasses the transactional proxy.

**Required correction:**

- Move error persistence into a separate Spring-managed service, for example `AgentWorkflowPersistenceService`.
- Apply `REQUIRES_NEW` to the error-persistence method in that service.
- Invoke it through the injected Spring bean.
- Ensure ERROR status, sanitized error details, and completion timestamp are committed independently.
- Preserve workflow records and already completed steps.

### TESTS — REQUIRED

Add meaningful tests proving:

1. RUNNING is committed before Groq execution.
2. No database transaction is active during Groq execution.
3. ERROR status is committed independently after Groq throws an exception.
4. Error persistence works even when the main workflow transaction fails.
5. Completed steps remain preserved.
6. Concurrent requests cannot create multiple RUNNING workflows for one order.
7. A new workflow can start after the previous one reaches a terminal status.
8. Different orders can execute independently.
9. Sensitive credentials are not stored in error summaries.

Use real Spring transaction integration tests where necessary. Mockito-only tests are insufficient to prove transaction propagation.

Use PostgreSQL integration tests to verify the partial unique index. Do not claim H2 verifies PostgreSQL-specific index behavior.

### PRESERVE EXISTING SAFETY

Do not change:
- Deterministic reconciliation authority.
- PayPal webhook verification and idempotency.
- Milestone 1 capture-level verification.
- AI tool allowlist and execution limits.
- No automatic payment retries, refunds, or captures.
- AI cannot override deterministic payment decisions.

### EXECUTION AND VERIFICATION

1. Inspect the existing code.
2. Implement both corrections.
3. Add the required tests.
4. Run `.\mvnw.cmd clean test`.
5. Run PostgreSQL integration tests where configured.
6. Fix any failures and rerun the tests.
7. Update ARCHITECTURE.md, DB_SCHEMA.md, PROJECT_STATUS.md, TEST_PLAN.md, CHANGELOG.md, and VINAX.md.

### FINAL REPORT

Report:
- Actual source files modified.
- How transaction boundaries now work.
- How REQUIRES_NEW is actually invoked through Spring.
- Tests proving both critical fixes.
- Exact test totals.
- PostgreSQL integration-test results.
- Any remaining limitations.

**Do not mark Milestone 2 complete until both critical defects are corrected and verified.**

Do not stop after updating project memory. Actually implement the changes.
- MILESTONE 2 — CRITICAL TRANSACTION CORRECTIONS

## EXECUTION REQUIRED — MODIFY ACTUAL SOURCE CODE

I have independently reviewed the Milestone 2 implementation and found two critical defects.

Do not just update VINAX.md. Do not create another plan. You must modify the actual Java implementation, tests, and documentation.

### BUG 1 — Groq still executes inside a database transaction

File:
`AgentWorkflowService.java`

Current implementation:

`@Transactional public AgentWorkflowResponse runWorkflow(UUID orderId)`

This wraps the entire method, including:

`agentOrchestrator.runWorkflow(orderId.toString())`

This contradicts the requirement that external Groq HTTP calls execute outside database transactions.

**Required correction:**

- Remove the long-running transaction from the workflow orchestration method.
- Separate database operations into appropriately scoped transactional methods.
- Persist the RUNNING workflow and commit it before invoking Groq.
- Execute Groq without an active database transaction.
- Persist workflow results and steps using short transactions.
- Ensure reconciliation retains its existing safety and transaction behavior.
- Use separate Spring-managed beans or another valid Spring transaction-proxy approach. Do not rely on self-invocation.

### BUG 2 — REQUIRES_NEW is bypassed through self-invocation

Current implementation:

`persistError()` has `@Transactional(propagation = Propagation.REQUIRES_NEW)`.

However, it is called directly from `runWorkflow()` in the same class.

Spring self-invocation bypasses the transactional proxy.

**Required correction:**

- Move error persistence into a separate Spring-managed service, for example `AgentWorkflowPersistenceService`.
- Apply `REQUIRES_NEW` to the error-persistence method in that service.
- Invoke it through the injected Spring bean.
- Ensure ERROR status, sanitized error details, and completion timestamp are committed independently.
- Preserve workflow records and already completed steps.

### TESTS — REQUIRED

Add meaningful tests proving:

1. RUNNING is committed before Groq execution.
2. No database transaction is active during Groq execution.
3. ERROR status is committed independently after Groq throws an exception.
4. Error persistence works even when the main workflow transaction fails.
5. Completed steps remain preserved.
6. Concurrent requests cannot create multiple RUNNING workflows for one order.
7. A new workflow can start after the previous one reaches a terminal status.
8. Different orders can execute independently.
9. Sensitive credentials are not stored in error summaries.

Use real Spring transaction integration tests where necessary. Mockito-only tests are insufficient to prove transaction propagation.

Use PostgreSQL integration tests to verify the partial unique index. Do not claim H2 verifies PostgreSQL-specific index behavior.

### PRESERVE EXISTING SAFETY

Do not change:
- Deterministic reconciliation authority.
- PayPal webhook verification and idempotency.
- Milestone 1 capture-level verification.
- AI tool allowlist and execution limits.
- No automatic payment retries, refunds, or captures.
- AI cannot override deterministic payment decisions.

### EXECUTION AND VERIFICATION

1. Inspect the existing code.
2. Implement both corrections.
3. Add the required tests.
4. Run `.\mvnw.cmd clean test`.
5. Run PostgreSQL integration tests where configured.
6. Fix any failures and rerun the tests.
7. Update ARCHITECTURE.md, DB_SCHEMA.md, PROJECT_STATUS.md, TEST_PLAN.md, CHANGELOG.md, and VINAX.md.

### FINAL REPORT

Report:
- Actual source files modified.
- How transaction boundaries now work.
- How REQUIRES_NEW is actually invoked through Spring.
- Tests proving both critical fixes.
- Exact test totals.
- PostgreSQL integration-test results.
- Any remaining limitations.

**Do not mark Milestone 2 complete until both critical defects are corrected and verified.**

Do not stop after updating project memory. Actually implement the changes.
- MILESTONE 2 — FINAL TRANSACTION CLEANUP AND INTEGRATION TESTS

EXECUTION REQUIRED. MODIFY ACTUAL SOURCE CODE.

I reviewed the latest implementation. The major transaction refactoring is present, but the following issues remain.

### 1. Fix ineffective @Transactional annotation

In `AgentWorkflowService.java`, `persistResults()` is private and annotated with `@Transactional`.

Spring proxy-based transaction management does not apply to private methods.

- Remove the ineffective annotation.
- Keep transaction ownership explicit in Spring-managed persistence services.
- Ensure workflow result, status, counters, and steps are persisted consistently.
- Do not introduce long-running transactions around external calls.

### 2. Fix persistStep()

In `AgentWorkflowPersistenceService.java`, `persistStep()` currently has an empty implementation.

Either implement actual step persistence using the appropriate repository and transaction, or remove the unused method and update callers.

Do not leave misleading placeholder methods.

### 3. Add real Spring transaction integration tests

Add tests proving:

- RUNNING workflow is committed before Groq execution.
- No transaction is active when Groq execution begins.
- ERROR status is committed through REQUIRES_NEW.
- ERROR status survives failure of another transaction.
- Workflow steps and results persist correctly.

Use Spring integration tests and actual transaction infrastructure. Mockito-only tests are not sufficient.

### 4. Add PostgreSQL concurrency verification

Test the V5 partial unique index against PostgreSQL.

Prove:
- Two simultaneous RUNNING workflows for the same order cannot both persist.
- Different orders can have RUNNING workflows.
- A new workflow can be created after the previous one becomes terminal.

Do not claim PostgreSQL-specific behavior has been verified using H2.

### 5. Preserve existing functionality

Do not modify:
- Deterministic reconciliation decisions.
- PayPal capture verification.
- Webhook verification or idempotency.
- AI tool safety restrictions.
- Existing API contracts unnecessarily.

### 6. Execute and report

Run:

`.\mvnw.cmd clean test`

Run the PostgreSQL integration tests separately where configured.

Fix any failures and rerun.

Update `VINAX.md` and relevant documentation after implementation.

Final report must identify actual modified files, integration tests executed, exact test totals, and any remaining limitations.

Do not stop after updating project memory. Actually implement and verify the changes..
- RETRYGUARD AI — MILESTONE 2 FINAL IMPLEMENTATION
## Transaction Cleanup, Persistence Reliability and PostgreSQL Integration Testing

# CRITICAL: EXECUTE THE WORK — DO NOT SAVE THIS PROMPT TO MEMORY

You are working inside the existing RetryGuard AI project.

I am authorizing you to inspect, modify, create, and delete project files as necessary within the scope of this milestone.

**Your task is to implement the requested corrections in the actual project source code.**

This is NOT a request to:
- Update VINAX.md only.
- Save these instructions in project memory.
- Create a development plan.
- Generate a checklist.
- Describe proposed code changes.
- Ask me to approve individual files.
- Explain how I could implement the changes myself.

Updating project memory is secondary. Actual source-code implementation is the primary task.

### EXECUTION REQUIREMENT

You must use your available file-editing and terminal-execution capabilities.

Your first actions must be:

1. Inspect the current project directory.
2. Read the existing `VINAX.md` for project context.
3. Inspect the actual Java source code and existing tests.
4. Begin implementing the corrections described below.

Do not stop after reading or updating `VINAX.md`.

Do not respond with only "Saved to VINAX.md".

If you cannot access the project files or execute terminal commands, explicitly report the technical limitation instead of claiming completion.

---

# PART 1 — CURRENT PROJECT CONTEXT

Project: RetryGuard AI

Technology:
- Java 21
- Spring Boot 4.1.1
- Maven
- PostgreSQL 18
- Spring Data JPA
- Spring MVC
- PayPal Sandbox
- Gemini explanation integration
- Groq agent workflow

Architecture:
- Modular monolith.
- Deterministic payment reconciliation is the authority for payment decisions.
- AI agents investigate evidence and explain findings.
- AI agents must never authorize payments or execute payment actions.

Existing Milestone 2 implementation includes:

1. `AgentWorkflowService.java`
2. `AgentWorkflowPersistenceService.java`
3. `StuckOrderDetectionService.java`
4. `V5__concurrent_workflow_prevention.sql`
5. `AgentWorkflowServiceTest.java`

The previous implementation reportedly had two critical problems:

- Groq HTTP execution happened inside a database transaction.
- `REQUIRES_NEW` was bypassed because of Spring self-invocation.

Those two problems have reportedly been corrected using a separate persistence service.

However, a further independent review identified the remaining issues described below.

# PART 2 — FIX THE INEFFECTIVE TRANSACTION ANNOTATION

File:

`src/main/java/com/retryguard_ai/service/AgentWorkflowService.java`

The current implementation contains a private method:

`persistResults()`

It is annotated with `@Transactional`.

Spring's proxy-based transaction management does not apply to private methods.

Required implementation:

1. Inspect the complete `persistResults()` implementation.
2. Remove the ineffective transaction annotation.
3. Move database persistence responsibilities into the appropriate Spring-managed persistence service.
4. Ensure all required workflow results are persisted consistently.
5. Ensure completed workflow steps are preserved.
6. Ensure workflow status, counters, and completion timestamps remain consistent.
7. Avoid introducing a transaction around any external Groq HTTP request.
8. Preserve existing API response behavior unless a change is necessary for correctness.

Do not simply remove the annotation without verifying transaction ownership.

All database operations must have explicit and valid transaction boundaries.

# PART 3 — IMPLEMENT OR REMOVE THE EMPTY persistStep() METHOD

File:

`src/main/java/com/retryguard_ai/service/AgentWorkflowPersistenceService.java`

The previous review identified an empty `persistStep()` implementation.

Inspect:

- The method declaration.
- Every caller.
- `AgentWorkflowStep.java`.
- `AgentWorkflowStepRepository.java`, if present.
- Existing workflow-step persistence logic.

Choose the correct implementation:

**Option A:** If workflow-step persistence is required, implement it using the appropriate repository and transaction boundary.

**Option B:** If the method is unnecessary, remove it and update all callers.

Do not leave empty placeholder methods.

Do not introduce duplicate persistence logic.

Add meaningful tests for the selected implementation.

# PART 4 — PROVE TRANSACTION BOUNDARIES USING SPRING

Create proper Spring integration tests.

Existing Mockito tests alone cannot prove actual Spring transaction behavior.

You must verify the following:

### Test A — RUNNING workflow committed before Groq

Expected behavior:

1. Workflow is created.
2. Status is set to RUNNING.
3. Database transaction commits.
4. Groq execution begins.
5. During Groq execution, another independent transaction can read the RUNNING workflow.

The test must prove the workflow is committed before Groq starts.

### Test B — Groq executes outside an active transaction

During the actual Groq invocation boundary, verify:

`TransactionSynchronizationManager.isActualTransactionActive()`

Expected:

`false`

Do not merely verify that a mocked persistence method was called.

### Test C — ERROR persistence through REQUIRES_NEW

Verify that:

1. The agent execution fails.
2. The persistence service is invoked through its separate Spring-managed bean.
3. ERROR status is persisted.
4. The ERROR transaction commits independently.
5. The error status survives rollback of another transaction.

Use real Spring transaction infrastructure.

### Test D — Completed steps survive later failures

Verify that:

- Successfully completed steps are persisted.
- A later agent failure does not erase previously committed steps.
- Workflow status becomes ERROR.
- Previously saved step information remains available.

### Test E — Workflow completion

Verify:

- Successful workflows reach COMPLETED.
- Completion timestamps are populated.
- Result information is persisted.
- Step counts and workflow counters are consistent.

Use actual Spring integration tests where necessary.

Do not use Mockito-only tests as proof of transaction propagation.

# PART 5 — POSTGRESQL CONCURRENCY INTEGRATION TESTS

File:

`src/main/resources/db/migration/V5__concurrent_workflow_prevention.sql`

Inspect the existing partial unique index:

`uq_agent_workflows_one_running_per_order`

Use PostgreSQL integration tests to verify the actual database constraint.

Do not claim PostgreSQL-specific behavior has been verified through H2.

Test these scenarios:

### Scenario 1 — Same order

Two simultaneous requests attempt to create RUNNING workflows for the same order.

Expected:
- Only one RUNNING workflow is persisted.
- The other request receives a controlled application-level result.
- No unhandled database exception leaks to the API.

### Scenario 2 — Different orders

Two different orders start workflows simultaneously.

Expected:
- Both workflows are allowed.

### Scenario 3 — Terminal workflow

An existing workflow reaches a terminal status.

A new workflow is then started for the same order.

Expected:
- The new workflow is allowed.

### Scenario 4 — Existing records

Verify the V5 migration can be applied safely against existing project data.

If existing duplicate RUNNING records could cause migration failure, implement a safe and deterministic remediation strategy.

Do not weaken the unique-index protection.

Use the project's existing PostgreSQL test configuration if available.

If PostgreSQL integration infrastructure is missing, configure an appropriate Testcontainers PostgreSQL setup if the environment supports Docker.

Do not silently substitute H2.

If Docker or PostgreSQL is unavailable, report that limitation honestly and do not claim the database concurrency behavior was verified.

# PART 6 — ERROR SANITIZATION

Inspect error sanitization in:

`AgentWorkflowService.java`

and:

`AgentWorkflowPersistenceService.java`

Verify that persisted error summaries cannot expose:

- PayPal client secrets.
- Gemini API keys.
- Groq API keys.
- Database passwords.
- Authorization headers.
- Bearer tokens.
- Access tokens.
- Sensitive request or response payloads.

Preserve useful diagnostic information.

Add tests containing representative sensitive values.

Do not print real credentials into test logs.

Do not include secrets in API responses or persisted workflow error summaries.

# PART 7 — STUCK ORDER SCAN SAFETY

Inspect:

`StuckOrderDetectionService.java`

Verify:

1. Scheduled scans do not hold an outer transaction during Groq calls.
2. Manual scans do not hold an outer transaction during Groq calls.
3. Individual database operations use valid transaction boundaries.
4. One order's failure does not unnecessarily stop processing other eligible orders.
5. Existing stuck-order detection behavior remains unchanged.
6. The scan cannot accidentally create duplicate RUNNING workflows for the same order.
7. Database-level concurrency protection remains effective.

Add or update tests.

# PART 8 — PRESERVE ALL EXISTING BUSINESS RULES

This is extremely important.

Do not weaken or change existing payment safety rules.

The following must remain true:

1. Deterministic reconciliation remains the final authority for payment decisions.
2. AI cannot authorize payments.
3. AI cannot execute payment actions.
4. AI cannot override deterministic reconciliation results.
5. No automatic payment retry.
6. No automatic refund.
7. No automatic capture.
8. No duplicate payment creation.
9. PayPal webhook signature verification remains intact.
10. Webhook idempotency remains intact.
11. Milestone 1 capture-level verification remains intact.
12. Existing AI tool allowlist remains intact.
13. Existing AI execution limits remain intact.
14. Existing payment status transitions remain valid.

Do not make unrelated architecture changes.

Do not remove tests simply to achieve a successful build.

Do not weaken assertions.

# PART 9 — REQUIRED TEST EXECUTION

First inspect the Maven project and available test infrastructure.

Run:

```powershell
.\mvnw.cmd clean test
```

Run PostgreSQL integration tests separately if configured.

If a test fails:

1. Identify the actual root cause.
2. Correct the implementation.
3. Rerun the failed test.
4. Rerun the complete test suite.

Do not report BUILD SUCCESS unless the command actually completed successfully.

Report the real numbers:

- Total tests.
- Passed.
- Failed.
- Errors.
- Skipped.
- PostgreSQL integration tests executed.
- PostgreSQL integration tests passed.

Do not invent test results.

# PART 10 — DOCUMENTATION AND PROJECT MEMORY

After actual implementation and testing, update:

- `ARCHITECTURE.md`
- `DB_SCHEMA.md`
- `PROJECT_STATUS.md`
- `TEST_PLAN.md`
- `CHANGELOG.md`
- `VINAX.md`

Document only behavior that actually exists and has been verified.

Preserve the useful existing project instructions in `VINAX.md`.

Do not use documentation as a substitute for implementation.

# PART 11 — CHANGE CONTROL

Before editing:

- Inspect the current code.
- Understand existing behavior.
- Identify the smallest required changes.

During editing:

- Keep the existing package structure.
- Reuse existing services and repositories where appropriate.
- Avoid unnecessary new dependencies.
- Do not rewrite unrelated modules.
- Do not overwrite working Milestone 1 functionality.
- Do not delete user work.

After editing:

- Review your own changes.
- Check for empty methods.
- Check for ineffective transaction annotations.
- Check for self-invocation of transactional methods.
- Check for external HTTP calls inside transactions.
- Check for accidental secrets in changed files.

# PART 12 — FINAL REPORT

When all work is finished, provide:

1. Actual files modified.
2. Actual files created.
3. Problems discovered.
4. Corrections implemented.
5. How transaction boundaries work now.
6. How REQUIRES_NEW is invoked through Spring.
7. How Groq executes outside a database transaction.
8. How PostgreSQL concurrency was verified.
9. Tests added.
10. Exact test execution results.
11. Migration verification results.
12. Remaining limitations.

Clearly separate:
- Implemented.
- Tested and verified.
- Not yet verified.
- Blocked by environment limitations.

---

# FINAL EXECUTION COMMAND

START IMPLEMENTING NOW.

Do not save this entire prompt to `VINAX.md` as your response.

Do not create a plan and stop.

Do not merely acknowledge the instructions.

Do not ask me to approve individual files.

Actually inspect, edit, create, delete, and test the required project files using your available coding and terminal tools.

**Your next response must report actual implementation activity, actual modified files, and actual test execution results.**

If you can only update project memory but cannot modify source code or run commands, explicitly say so.

Milestone 2 is not complete until the implementation is corrected and the required verification has actually been performed.
- RETRYGUARD AI — MILESTONE 2 VERIFICATION COMPLETION

## TASK: IMPLEMENT THE MISSING INTEGRATION TESTS

The existing production-code corrections are already implemented. Do not unnecessarily rewrite them.

Your previous response confirmed that:
- No AgentWorkflow Spring integration tests were created.
- No PostgreSQL concurrency integration tests were created.
- Existing AgentWorkflowService tests are Mockito-based.
- The 160 passing tests do not prove the Milestone 2 transaction and concurrency guarantees.

I am now authorizing you to implement the missing tests in the actual project.

IMPORTANT:
This is a coding task. Do not save this prompt to VINAX.md as your only action. Do not create a plan and stop. Modify the actual test files, Maven configuration if needed, and documentation.

## PART 1 — SPRING TRANSACTION INTEGRATION TESTS

Create:

`src/test/java/com/retryguard_ai/service/AgentWorkflowTransactionIntegrationTest.java`

Use actual Spring-managed beans and real transaction infrastructure.

Test these behaviors:

### Test 1: RUNNING committed before Groq execution
- Invoke the real AgentWorkflowService.
- Replace the external Groq provider with a controlled test double at the appropriate integration boundary.
- When Groq execution starts, query the workflow using an independent transaction.
- Assert that the RUNNING workflow is already committed and visible.

### Test 2: Groq executes outside a transaction
Inside the controlled Groq execution boundary, assert:

`TransactionSynchronizationManager.isActualTransactionActive() == false`

Do not test this using Mockito verification alone.

### Test 3: REQUIRES_NEW ERROR persistence
- Cause the agent execution to throw an exception.
- Verify that AgentWorkflowPersistenceService is invoked as a real Spring bean.
- Verify ERROR status is committed independently.
- Verify the committed ERROR record remains available after the outer execution fails.

### Test 4: Completed steps survive later failures
- Persist an earlier successful workflow step.
- Cause a later step to fail.
- Verify the earlier step remains persisted.
- Verify the workflow reaches ERROR.

### Test 5: Successful workflow completion
Verify COMPLETED status, completion timestamp, results, and workflow steps.

Do not use @Transactional on the test class if it would hide commit behavior. Use explicit transaction boundaries and independent reads where required.

## PART 2 — POSTGRESQL CONCURRENCY TESTS

Create:

`src/test/java/com/retryguard_ai/service/AgentWorkflowConcurrencyIntegrationTest.java`

Use PostgreSQL, preferably Testcontainers with the same PostgreSQL major version as the project.

Do not use H2 to claim PostgreSQL partial-index verification.

Verify:

1. Two simultaneous RUNNING workflows for the same order cannot both commit.
2. Two different orders can each have a RUNNING workflow.
3. A new workflow can be created after the previous workflow becomes terminal.
4. The V5 migration applies successfully.
5. The application handles a uniqueness violation as a controlled result.

Use separate database transactions and genuinely concurrent execution. Do not simulate concurrency using sequential repository calls.

If Docker is unavailable, do not pretend the tests ran. Implement the test infrastructure and report the environmental blocker honestly.

## PART 3 — MAVEN CONFIGURATION

Inspect the existing pom.xml and test configuration.

Add only the dependencies and configuration required for:
- Spring Boot integration testing.
- Testcontainers PostgreSQL.
- PostgreSQL JDBC test execution, if needed.

Preserve existing dependency versions and Spring Boot compatibility.

Do not introduce unnecessary dependencies.

## PART 4 — PRESERVE PRODUCTION CODE

Do not rewrite the existing Milestone 2 production implementation unless the new integration tests expose a genuine defect.

Preserve:
- AgentWorkflowService transaction separation.
- AgentWorkflowPersistenceService REQUIRES_NEW behavior.
- StuckOrderDetectionService transaction safety.
- V5 partial unique index.
- Milestone 1 PayPal capture verification.
- Deterministic payment reconciliation.
- AI safety restrictions.

If tests expose a production defect, fix the actual defect and explain why.

## PART 5 — EXECUTE TESTS

Run:

`.\mvnw.cmd clean test`

Also run the PostgreSQL integration tests explicitly.

Fix failures and rerun the complete suite.

Report actual test totals, including:
- Total tests.
- Passed.
- Failed.
- Errors.
- Skipped.
- Spring transaction integration tests.
- PostgreSQL concurrency integration tests.

## PART 6 — DOCUMENTATION

Update:
- TEST_PLAN.md
- PROJECT_STATUS.md
- CHANGELOG.md
- VINAX.md

Only mark behavior verified if the corresponding test actually executed successfully.

## FINAL EXECUTION REQUIREMENT

Actually create the two integration test classes, modify Maven configuration if needed, execute the tests, and report the results.

Do not respond with only a VINAX.md update.

Do not claim PostgreSQL verification if Docker/PostgreSQL was unavailable.

Do not claim transaction verification based only on Mockito tests.

Milestone 2 can be approved only after the missing tests have genuinely executed successfully.
- RETRYGUARD AI — MILESTONE 2 INTEGRATION TEST IMPLEMENTATION

## CRITICAL INSTRUCTION — DO NOT USE VINAX.md

**Do not create, modify, update, append to, or save anything in `VINAX.md` for this task.**

I do not want these instructions or implementation progress stored in project memory.

Do not:
- Save this prompt in `VINAX.md`.
- Record the task in `VINAX.md`.
- Update milestone status in `VINAX.md`.
- Save test results in `VINAX.md`.
- Treat this as a project-memory update.

**Keep all work inside the actual source code, test code, Maven configuration, and relevant technical documentation.**

Your task is to implement the missing Milestone 2 integration tests directly in the existing RetryGuard AI project.

## 1. Create Spring transaction integration tests

Create:

`src/test/java/com/retryguard_ai/service/AgentWorkflowTransactionIntegrationTest.java`

Use real Spring-managed beans and actual transaction infrastructure.

Verify:

1. RUNNING workflow is committed before Groq execution.
2. Groq executes when `TransactionSynchronizationManager.isActualTransactionActive()` returns false.
3. ERROR status is committed through the separate `AgentWorkflowPersistenceService` using `REQUIRES_NEW`.
4. ERROR persistence survives an outer transaction rollback.
5. Previously completed workflow steps survive a later failure.
6. Successful workflows persist COMPLETED status, results, and completion timestamps.

Do not use Mockito-only tests to claim transaction behavior has been verified.

## 2. Create PostgreSQL concurrency integration tests

Create:

`src/test/java/com/retryguard_ai/service/AgentWorkflowConcurrencyIntegrationTest.java`

Use Testcontainers with PostgreSQL, or an actual PostgreSQL test instance.

Verify:

1. Two concurrent RUNNING workflows for the same order cannot both commit.
2. Different orders can run workflows concurrently.
3. A new workflow can start after the previous workflow reaches a terminal status.
4. V5 migration applies successfully.
5. Uniqueness violations are handled safely by the application.

Do not use H2 as proof of PostgreSQL partial-index behavior.

## 3. Maven configuration

Inspect `pom.xml`.

Add only the necessary dependencies for Spring integration testing and PostgreSQL Testcontainers.

Preserve existing dependency compatibility.

## 4. Production code

Preserve the existing Milestone 2 implementation unless integration tests expose a genuine defect.

If a defect is discovered, fix the actual production code and explain the correction.

Preserve Milestone 1 PayPal capture verification and all payment safety rules.

## 5. Execute tests

Run:

`.\mvnw.cmd clean test`

Run the PostgreSQL integration tests explicitly.

Fix failures and rerun the complete suite.

Report actual test totals and distinguish tests that genuinely executed from tests that were skipped.

If Docker or PostgreSQL is unavailable, report the limitation honestly.

## 6. Documentation

Update only relevant technical documentation:

- `TEST_PLAN.md`
- `PROJECT_STATUS.md`
- `CHANGELOG.md`

**Do not modify `VINAX.md`.**

## 7. Final response

Report:

- Actual files created.
- Actual files modified.
- Integration tests implemented.
- PostgreSQL verification results.
- Exact commands executed.
- Actual test results.
- Remaining limitations.

## FINAL EXECUTION COMMAND

Start inspecting and editing the actual project now.

Do not save this task in project memory.

Do not stop after planning.

Do not respond with only an acknowledgement.

Use your file-editing and terminal tools to implement and execute the work.

**Completion requires actual integration test classes, actual test execution, and verified results.**
- RETRYGUARD AI — MILESTONE 2: COMPLETE AGENT WORKFLOW RELIABILITY

## CRITICAL: DO NOT USE VINAX.md

Do not create, read, modify, update, append to, or save anything in `VINAX.md`.

Do not save this task, instructions, progress, implementation notes, or test results in `VINAX.md`.

This instruction is mandatory.

## YOUR ROLE

Act as a senior Java Spring Boot backend engineer and test engineer.

You must work directly on the existing RetryGuard AI project.

This is an implementation task, not a planning or documentation-only task.

Do not just explain what needs to be done. Inspect the code, edit the necessary files, run tests, fix failures, and report the actual results.

Do not stop after creating a plan.

## PROJECT CONTEXT

Project: RetryGuard AI

Technology:
- Java 21
- Spring Boot
- Maven
- Spring Data JPA
- PostgreSQL
- PayPal Sandbox
- Groq agent workflow

Current milestone: Milestone 2 — Agent Workflow Reliability.

Previously implemented areas include:
- AgentWorkflowService
- AgentWorkflowPersistenceService
- StuckOrderDetectionService
- AgentWorkflow and AgentWorkflowStep entities
- Workflow repositories
- V5 migration for preventing multiple RUNNING workflows for the same order
- Existing Mockito-based workflow tests

Inspect the actual project before making assumptions. Do not blindly recreate existing functionality.

## PHASE 1 — INSPECT THE CURRENT IMPLEMENTATION

Inspect these files and related classes:

1. AgentWorkflowService.java
2. AgentWorkflowPersistenceService.java
3. StuckOrderDetectionService.java
4. AgentWorkflow.java
5. AgentWorkflowStep.java
6. AgentWorkflowRepository.java
7. AgentWorkflowStepRepository.java
8. V5__concurrent_workflow_prevention.sql
9. AgentWorkflowServiceTest.java
10. Existing integration-test configuration
11. pom.xml
12. application.yaml and test configuration

Also inspect the existing transaction boundaries and all callers of the workflow and scheduled scan methods.

Do not modify VINAX.md.

Before editing, identify which requirements are already implemented and which are missing.

## PHASE 2 — VERIFY AND FIX TRANSACTION BOUNDARIES

Implement or correct the following:

### A. RUNNING workflow persistence

- Persist the RUNNING workflow before calling the Groq provider.
- Ensure the RUNNING record is committed before the external AI call starts.
- The Groq HTTP call must not execute inside a database transaction.
- Do not keep a database transaction open during external network calls.

### B. Workflow step persistence

- Persist workflow steps through a Spring-managed persistence service.
- Use short transactions for database writes.
- Ensure completed steps remain persisted if a later step fails.
- Do not leave empty placeholder methods.

### C. ERROR persistence

- Persist ERROR status independently using a separate Spring-managed bean and REQUIRES_NEW transaction propagation.
- Do not rely on self-invocation of a method annotated with @Transactional.
- Preserve previously completed workflow steps.
- Save completion/error timestamps correctly.
- Store a safe error message without leaking secrets or credentials.

### D. COMPLETED persistence

- Persist the final result and COMPLETED status correctly.
- Save completion timestamps.
- Ensure the final workflow result is retrievable from the database.

### E. Scheduled/manual scans

- Inspect StuckOrderDetectionService and all its callers.
- Ensure an outer transaction is not kept open while an agent workflow calls Groq.
- Keep database operations transactional where necessary.
- Do not remove required transactions blindly.

## PHASE 3 — POSTGRESQL CONCURRENCY PROTECTION

Inspect the existing V5 migration.

The system must prevent two active RUNNING workflows for the same order.

Requirements:

1. Two simultaneous workflow attempts for the same order must not both become active.
2. Different orders must be allowed to run workflows independently.
3. Once a workflow reaches a terminal state, a new workflow for that order must be allowed.
4. Database-level protection must remain effective even when requests arrive simultaneously.
5. Handle unique-constraint violations safely and return a meaningful result.
6. Do not rely only on an application-level existence check.

Use the existing PostgreSQL partial unique index if it is correct. Add a new migration only if genuinely required. Never modify an already-applied migration.

## PHASE 4 — CREATE REAL SPRING INTEGRATION TESTS

Create or update the following tests:

### AgentWorkflowTransactionIntegrationTest.java

Use real Spring-managed beans and a real transaction manager.

Test all of the following:

1. RUNNING workflow is committed before the Groq provider is invoked.
2. An independent transaction can read the RUNNING workflow while the provider is executing.
3. No active database transaction exists at the Groq provider invocation boundary.
4. ERROR status persists through REQUIRES_NEW when the workflow execution fails.
5. Previously completed workflow steps remain persisted after a later step fails.
6. COMPLETED status and final result are persisted correctly.
7. Completion timestamps are saved correctly.
8. Error messages are sanitized and do not expose credentials.

Do not use Mockito-only tests as substitutes for these integration tests.

### AgentWorkflowConcurrencyIntegrationTest.java

Use PostgreSQL to verify the actual database constraint.

Test:

1. Two concurrent workflow creation attempts for the same order.
2. Only one RUNNING workflow is permitted for that order.
3. Different orders can have RUNNING workflows simultaneously.
4. A new workflow can be created after the previous workflow becomes terminal.
5. The V5 partial unique index is actually enforced.
6. Concurrent constraint violations are handled safely by the application.

Use Testcontainers with PostgreSQL if the project environment supports it.

Do not claim PostgreSQL concurrency has been verified using H2.

If Docker or Testcontainers cannot run in the environment, implement the tests anyway where practical, run all available tests, and clearly report that PostgreSQL integration execution remains blocked. Never fabricate a passing result.

## PHASE 5 — TEST QUALITY

- Use the project's existing testing conventions.
- Avoid unnecessary production-code changes.
- Do not weaken or delete existing tests to make the build pass.
- Do not use sleeps as the primary concurrency synchronization mechanism.
- Use latches, barriers, or other deterministic coordination for concurrency tests.
- Clean up test data.
- Ensure tests do not depend on execution order.
- Keep tests maintainable and readable.

## PHASE 6 — PRESERVE EXISTING PAYMENT SAFETY

Do not change:
- Deterministic investigation decisions.
- Retry eligibility rules.
- PayPal capture verification.
- Webhook signature verification.
- Webhook idempotency.
- Payment reconciliation safety.
- AI tool allowlist.
- Groq configuration and limits unless a genuine defect requires correction.
- Payment execution behaviour.

AI must remain read-only and must never independently authorize, retry, capture, refund, or execute a payment.

Do not introduce automatic payment actions.

## PHASE 7 — RUN TESTS

Run:

.\mvnw.cmd clean test

Also run the PostgreSQL integration tests separately if they use a dedicated Maven profile.

Report:
- Total tests.
- Passed tests.
- Failed tests.
- Errors.
- Skipped tests.
- Whether PostgreSQL integration tests actually executed.
- Whether Docker/Testcontainers were available.

Fix failures caused by your changes.

Do not report tests as passing unless the Maven output confirms it.

## PHASE 8 — DOCUMENTATION

After implementation and testing, update only the relevant technical documentation:

- TEST_PLAN.md
- PROJECT_STATUS.md
- CHANGELOG.md

Document actual implementation and actual test results.

Do not modify VINAX.md.

## FINAL REPORT

Provide:

1. Files inspected.
2. Files actually changed.
3. Transaction-boundary corrections.
4. ERROR persistence implementation.
5. Workflow step persistence implementation.
6. PostgreSQL concurrency protection.
7. Integration tests created.
8. Exact test commands executed.
9. Actual Maven test results.
10. Any remaining limitations.
11. Whether Milestone 2 is fully verified or still incomplete.

## EXECUTION RULES

- Start inspecting the real project immediately.
- Use terminal and file-editing capabilities to implement the work.
- Do not save this prompt in project memory.
- Do not modify VINAX.md.
- Do not stop after writing a plan.
- Do not claim completion without test evidence.
- Preserve existing working functionality.
- If something is blocked, explain the exact blocker and continue with the work that can be completed.

Begin with project inspection, then implement the missing work.# RETRYGUARD AI — MILESTONE 2: COMPLETE AGENT WORKFLOW RELIABILITY

## CRITICAL: DO NOT USE VINAX.md

Do not create, read, modify, update, append to, or save anything in `VINAX.md`.

Do not save this task, instructions, progress, implementation notes, or test results in `VINAX.md`.

This instruction is mandatory.

## YOUR ROLE

Act as a senior Java Spring Boot backend engineer and test engineer.

You must work directly on the existing RetryGuard AI project.

This is an implementation task, not a planning or documentation-only task.

Do not just explain what needs to be done. Inspect the code, edit the necessary files, run tests, fix failures, and report the actual results.

Do not stop after creating a plan.

## PROJECT CONTEXT

Project: RetryGuard AI

Technology:
- Java 21
- Spring Boot
- Maven
- Spring Data JPA
- PostgreSQL
- PayPal Sandbox
- Groq agent workflow

Current milestone: Milestone 2 — Agent Workflow Reliability.

Previously implemented areas include:
- AgentWorkflowService
- AgentWorkflowPersistenceService
- StuckOrderDetectionService
- AgentWorkflow and AgentWorkflowStep entities
- Workflow repositories
- V5 migration for preventing multiple RUNNING workflows for the same order
- Existing Mockito-based workflow tests

Inspect the actual project before making assumptions. Do not blindly recreate existing functionality.

## PHASE 1 — INSPECT THE CURRENT IMPLEMENTATION

Inspect these files and related classes:

1. AgentWorkflowService.java
2. AgentWorkflowPersistenceService.java
3. StuckOrderDetectionService.java
4. AgentWorkflow.java
5. AgentWorkflowStep.java
6. AgentWorkflowRepository.java
7. AgentWorkflowStepRepository.java
8. V5__concurrent_workflow_prevention.sql
9. AgentWorkflowServiceTest.java
10. Existing integration-test configuration
11. pom.xml
12. application.yaml and test configuration

Also inspect the existing transaction boundaries and all callers of the workflow and scheduled scan methods.

Do not modify VINAX.md.

Before editing, identify which requirements are already implemented and which are missing.

## PHASE 2 — VERIFY AND FIX TRANSACTION BOUNDARIES

Implement or correct the following:

### A. RUNNING workflow persistence

- Persist the RUNNING workflow before calling the Groq provider.
- Ensure the RUNNING record is committed before the external AI call starts.
- The Groq HTTP call must not execute inside a database transaction.
- Do not keep a database transaction open during external network calls.

### B. Workflow step persistence

- Persist workflow steps through a Spring-managed persistence service.
- Use short transactions for database writes.
- Ensure completed steps remain persisted if a later step fails.
- Do not leave empty placeholder methods.

### C. ERROR persistence

- Persist ERROR status independently using a separate Spring-managed bean and REQUIRES_NEW transaction propagation.
- Do not rely on self-invocation of a method annotated with @Transactional.
- Preserve previously completed workflow steps.
- Save completion/error timestamps correctly.
- Store a safe error message without leaking secrets or credentials.

### D. COMPLETED persistence

- Persist the final result and COMPLETED status correctly.
- Save completion timestamps.
- Ensure the final workflow result is retrievable from the database.

### E. Scheduled/manual scans

- Inspect StuckOrderDetectionService and all its callers.
- Ensure an outer transaction is not kept open while an agent workflow calls Groq.
- Keep database operations transactional where necessary.
- Do not remove required transactions blindly.

## PHASE 3 — POSTGRESQL CONCURRENCY PROTECTION

Inspect the existing V5 migration.

The system must prevent two active RUNNING workflows for the same order.

Requirements:

1. Two simultaneous workflow attempts for the same order must not both become active.
2. Different orders must be allowed to run workflows independently.
3. Once a workflow reaches a terminal state, a new workflow for that order must be allowed.
4. Database-level protection must remain effective even when requests arrive simultaneously.
5. Handle unique-constraint violations safely and return a meaningful result.
6. Do not rely only on an application-level existence check.

Use the existing PostgreSQL partial unique index if it is correct. Add a new migration only if genuinely required. Never modify an already-applied migration.

## PHASE 4 — CREATE REAL SPRING INTEGRATION TESTS

Create or update the following tests:

### AgentWorkflowTransactionIntegrationTest.java

Use real Spring-managed beans and a real transaction manager.

Test all of the following:

1. RUNNING workflow is committed before the Groq provider is invoked.
2. An independent transaction can read the RUNNING workflow while the provider is executing.
3. No active database transaction exists at the Groq provider invocation boundary.
4. ERROR status persists through REQUIRES_NEW when the workflow execution fails.
5. Previously completed workflow steps remain persisted after a later step fails.
6. COMPLETED status and final result are persisted correctly.
7. Completion timestamps are saved correctly.
8. Error messages are sanitized and do not expose credentials.

Do not use Mockito-only tests as substitutes for these integration tests.

### AgentWorkflowConcurrencyIntegrationTest.java

Use PostgreSQL to verify the actual database constraint.

Test:

1. Two concurrent workflow creation attempts for the same order.
2. Only one RUNNING workflow is permitted for that order.
3. Different orders can have RUNNING workflows simultaneously.
4. A new workflow can be created after the previous workflow becomes terminal.
5. The V5 partial unique index is actually enforced.
6. Concurrent constraint violations are handled safely by the application.

Use Testcontainers with PostgreSQL if the project environment supports it.

Do not claim PostgreSQL concurrency has been verified using H2.

If Docker or Testcontainers cannot run in the environment, implement the tests anyway where practical, run all available tests, and clearly report that PostgreSQL integration execution remains blocked. Never fabricate a passing result.

## PHASE 5 — TEST QUALITY

- Use the project's existing testing conventions.
- Avoid unnecessary production-code changes.
- Do not weaken or delete existing tests to make the build pass.
- Do not use sleeps as the primary concurrency synchronization mechanism.
- Use latches, barriers, or other deterministic coordination for concurrency tests.
- Clean up test data.
- Ensure tests do not depend on execution order.
- Keep tests maintainable and readable.

## PHASE 6 — PRESERVE EXISTING PAYMENT SAFETY

Do not change:
- Deterministic investigation decisions.
- Retry eligibility rules.
- PayPal capture verification.
- Webhook signature verification.
- Webhook idempotency.
- Payment reconciliation safety.
- AI tool allowlist.
- Groq configuration and limits unless a genuine defect requires correction.
- Payment execution behaviour.

AI must remain read-only and must never independently authorize, retry, capture, refund, or execute a payment.

Do not introduce automatic payment actions.

## PHASE 7 — RUN TESTS

Run:

.\mvnw.cmd clean test

Also run the PostgreSQL integration tests separately if they use a dedicated Maven profile.

Report:
- Total tests.
- Passed tests.
- Failed tests.
- Errors.
- Skipped tests.
- Whether PostgreSQL integration tests actually executed.
- Whether Docker/Testcontainers were available.

Fix failures caused by your changes.

Do not report tests as passing unless the Maven output confirms it.

## PHASE 8 — DOCUMENTATION

After implementation and testing, update only the relevant technical documentation:

- TEST_PLAN.md
- PROJECT_STATUS.md
- CHANGELOG.md

Document actual implementation and actual test results.

Do not modify VINAX.md.

## FINAL REPORT

Provide:

1. Files inspected.
2. Files actually changed.
3. Transaction-boundary corrections.
4. ERROR persistence implementation.
5. Workflow step persistence implementation.
6. PostgreSQL concurrency protection.
7. Integration tests created.
8. Exact test commands executed.
9. Actual Maven test results.
10. Any remaining limitations.
11. Whether Milestone 2 is fully verified or still incomplete.

## EXECUTION RULES

- Start inspecting the real project immediately.
- Use terminal and file-editing capabilities to implement the work.
- Do not save this prompt in project memory.
- Do not modify VINAX.md.
- Do not stop after writing a plan.
- Do not claim completion without test evidence.
- Preserve existing working functionality.
- If something is blocked, explain the exact blocker and continue with the work that can be completed.

Begin with project inspection, then implement the missing work.
- RETRYGUARD AI — MILESTONE 2 FINAL CORRECTION & VERIFICATION

**Deadline: 8 November 2026**

You are working on the existing RetryGuard AI project as a senior Java Spring Boot backend engineer.

This is an actual implementation task. You must inspect, edit, test and verify the existing project.

---

## 1. ABSOLUTE RESTRICTION — VINAX.md

DO NOT create, read for task storage, modify, update, append to, or save anything in `VINAX.md`.

Do not store this prompt, task, progress, test results or milestone status in VINAX.md.

Work directly with the project's actual source code and test files.

## 2. CONTEXT

Technology:
- Java 21
- Spring Boot
- Maven
- Spring Data JPA
- PostgreSQL
- PayPal Sandbox

Milestone 1 — PayPal Capture-Level Verification: previously implemented.

Milestone 2 — Agent Workflow Reliability: production implementation has been improved, but independent ZIP review identified missing integration tests and one persistence-ordering issue.

Inspect the current project before making changes. Do not assume that previous implementation reports are correct.

## 3. TASK A — FIX WORKFLOW RESULT PERSISTENCE ORDER

Inspect:

`AgentWorkflowService.java`

Specifically inspect `persistResults()` and its callers.

The previous implementation appeared to mark the workflow COMPLETED before persisting all workflow steps.

Correct this.

Requirements:

1. Persist all required workflow steps successfully before marking the workflow COMPLETED.
2. A failure while persisting steps must never leave a misleading COMPLETED workflow.
3. Preserve previously completed steps when a later step fails.
4. Persist ERROR status safely using the separate `AgentWorkflowPersistenceService` bean.
5. Ensure persistence exceptions are handled consistently.
6. Save appropriate completion/error timestamps.
7. Do not introduce a long-running transaction around Groq calls.

Do not solve this by deleting steps, ignoring persistence errors or swallowing exceptions.

## 4. TASK B — CREATE REAL TRANSACTION INTEGRATION TESTS

Create:

`AgentWorkflowTransactionIntegrationTest.java`

Use real Spring-managed beans and a real transaction manager.

Test the following:

1. RUNNING workflow is committed before Groq is invoked.
2. An independent transaction can read RUNNING while Groq is executing.
3. `TransactionSynchronizationManager.isActualTransactionActive()` is false at the Groq invocation boundary.
4. ERROR persistence works through the separate Spring-managed persistence bean with `REQUIRES_NEW`.
5. Previously completed steps survive a later workflow failure.
6. COMPLETED status and results are persisted correctly.
7. Completion timestamps are saved.
8. Error messages are sanitized and do not expose secrets.

Do not substitute Mockito-only tests for these integration tests.

Use the project's existing integration-test conventions wherever possible.

## 5. TASK C — CREATE REAL POSTGRESQL CONCURRENCY TESTS

Create:

`AgentWorkflowConcurrencyIntegrationTest.java`

Use PostgreSQL, preferably Testcontainers.

Test:

1. Two simultaneous workflow creation attempts for the same order.
2. Only one RUNNING workflow can be committed for the same order.
3. Different orders can have simultaneous RUNNING workflows.
4. A new workflow can be created after the previous workflow reaches a terminal status.
5. The V5 partial unique index is actually enforced by PostgreSQL.
6. Unique-constraint violations are handled safely by the application.

Requirements:
- Use deterministic concurrency coordination such as latches or barriers.
- Avoid sleep-based synchronization as the primary mechanism.
- Do not use H2 as a substitute for PostgreSQL.
- Do not claim PostgreSQL testing passed unless it actually executed against PostgreSQL.

If Docker is unavailable, implement the tests and report the execution blocker honestly.

## 6. TASK D — VERIFY TRANSACTION ARCHITECTURE

Inspect:

- `AgentWorkflowService.java`
- `AgentWorkflowPersistenceService.java`
- `StuckOrderDetectionService.java`
- Their callers
- Workflow repositories
- Agent workflow entities
- V5 migration

Verify:

- RUNNING persistence commits before Groq.
- Groq runs without an active DB transaction.
- Step writes use short transactions.
- ERROR uses REQUIRES_NEW through a separate Spring bean.
- No self-invocation bypasses transaction proxies.
- Scheduled and manual scans do not hold an outer transaction during external AI calls.
- PostgreSQL prevents multiple RUNNING workflows per order.

Fix genuine defects only.

## 7. TASK E — PRESERVE PAYMENT SAFETY

Do not change:

- Deterministic payment decisions.
- Retry eligibility rules.
- PayPal capture verification.
- Webhook signature verification.
- Webhook idempotency.
- Payment reconciliation safety.
- AI tool permissions.
- Existing payment execution behaviour.

AI must remain advisory and read-only.

Never introduce automatic retries, captures, refunds or other payment actions.

## 8. TASK F — TEST EXECUTION

Run:

`.\mvnw.cmd clean test`

Run the PostgreSQL integration tests separately if a dedicated Maven profile is configured.

If you add Testcontainers:
- Add only necessary Maven dependencies.
- Use a real PostgreSQL container.
- Ensure the V5 migration executes.
- Ensure tests clean up their data.

Report actual results:
- Total tests
- Passed
- Failed
- Errors
- Skipped
- PostgreSQL integration tests executed or not
- Docker/Testcontainers availability

Fix failures caused by your changes.

Never fabricate test results.

## 9. TASK G — DOCUMENTATION

Update only these technical documents if necessary:

- `TEST_PLAN.md`
- `PROJECT_STATUS.md`
- `CHANGELOG.md`

Document actual implementation and actual test results.

Do not modify VINAX.md.

## 10. EXECUTION APPROACH

Follow this sequence:

1. Inspect the actual code and tests.
2. Identify missing requirements.
3. Fix result-persistence ordering.
4. Implement transaction integration tests.
5. Implement PostgreSQL concurrency integration tests.
6. Fix any genuine defects discovered.
7. Run all tests.
8. Review your own changes.
9. Update technical documentation.
10. Provide a detailed final report.

Do not stop after producing a plan.

Do not merely create files containing placeholder tests.

Do not weaken existing tests.

Do not rewrite working features unnecessarily.

## 11. FINAL REPORT

Provide:

1. Actual files inspected.
2. Actual files created.
3. Actual files modified.
4. Persistence-ordering correction.
5. Transaction integration test results.
6. PostgreSQL concurrency test results.
7. Maven test summary.
8. Any blocked or unverified requirements.
9. Confirmation that payment safety behaviour was preserved.
10. Whether Milestone 2 is fully verified or still incomplete.

**IMPORTANT: Milestone 2 cannot be marked complete until the real transaction and PostgreSQL concurrency tests have actually executed successfully.**

Begin implementation now. Do not save this task in VINAX.md. continue  building okay
- RETRYGUARD AI — MILESTONE 2 FINAL COMPLETE IMPLEMENTATION

**Objective: Finish Milestone 2 completely.**

Act as a senior Java Spring Boot engineer, PostgreSQL engineer and integration-test engineer.

You must inspect and modify the existing RetryGuard AI project directly. This is an implementation task, not a planning task.

Do not stop after creating a plan or writing a summary. Implement all outstanding requirements, execute tests, fix failures and provide evidence.

---

# 1. ABSOLUTE RESTRICTION — VINAX.md

DO NOT create, read for task storage, modify, update, append to, or save anything in `VINAX.md`.

Do not save this prompt, progress, implementation details, test results or milestone status in `VINAX.md`.

This restriction is mandatory.

# 2. CURRENT PROJECT CONTEXT

Technology:
- Java 21
- Spring Boot
- Maven
- Spring Data JPA
- PostgreSQL
- PayPal Sandbox
- Groq AI agent workflow

Existing implementation includes:
- AgentWorkflowService
- AgentWorkflowPersistenceService
- StuckOrderDetectionService
- AgentWorkflow and AgentWorkflowStep
- Workflow repositories
- V5 partial unique index
- Existing Mockito tests
- PayPal capture-level verification

Milestone 1 is already implemented.

Milestone 2 production code has been partially corrected, but the latest independent review identified remaining gaps.

Inspect the latest actual code before editing. Do not blindly recreate existing features.

# 3. TASK A — VERIFY AND FIX TRANSACTION ARCHITECTURE

Inspect:
- AgentWorkflowService.java
- AgentWorkflowPersistenceService.java
- StuckOrderDetectionService.java
- All relevant callers
- AgentWorkflow entities and repositories

Requirements:

1. RUNNING workflow must be committed before the Groq call begins.
2. Groq must execute without an active database transaction.
3. All database operations during and after Groq execution must use appropriately scoped transactions.
4. Workflow steps must be persisted through the separate Spring-managed persistence service.
5. ERROR persistence must use `REQUIRES_NEW` through the injected persistence-service bean.
6. Never rely on self-invocation of transactional methods.
7. Scheduled and manual scans must not hold an outer transaction during Groq calls.
8. Do not introduce long-running transactions around external network calls.

Fix any genuine defects found.

# 4. TASK B — FINALIZE persistResults()

Inspect `AgentWorkflowService.persistResults()` and its exception handling.

The latest review confirmed that steps are now saved before COMPLETED, but the implementation must be verified and made robust.

Requirements:

1. Persist every required workflow step before marking the workflow COMPLETED.
2. Only persist COMPLETED after every required step has successfully committed.
3. If any step persistence operation fails, the workflow must not remain COMPLETED.
4. Persist ERROR independently through `AgentWorkflowPersistenceService.persistError()`.
5. Preserve previously committed steps when a later step fails.
6. Handle exceptions thrown by persistence operations, not just Groq exceptions.
7. Ensure timestamps and final results remain consistent.
8. Do not swallow persistence exceptions silently.
9. Do not mark partial results as successful.
10. Do not hold a transaction open around Groq.

Add regression tests for:
- All steps saved successfully before COMPLETED.
- First step persistence failure.
- Later step persistence failure.
- ERROR persistence after a step failure.
- Previously committed steps remaining available.
- No misleading COMPLETED status.

# 5. TASK C — FIX POSTGRESQL CONCURRENCY CONFLICT HANDLING

Inspect:

`V5__concurrent_workflow_prevention.sql`

The existing PostgreSQL partial unique index should enforce one RUNNING workflow per order:

`uq_agent_workflows_one_running_per_order`

Preserve the database-level constraint.

The latest review identified this application-level gap:

Two simultaneous requests can both pass the initial existence check. PostgreSQL rejects one request, but the unique-constraint exception is not safely translated into an application-level conflict response.

Implement safe conflict handling.

Requirements:

1. Keep the PostgreSQL partial unique index.
2. Catch and identify the expected uniqueness conflict safely.
3. Return a meaningful workflow conflict result or existing appropriate application exception.
4. Do not expose raw SQL errors to the client.
5. Do not hide unrelated database errors.
6. Do not accidentally persist an incorrect RUNNING workflow.
7. Do not leave the persistence transaction in a rollback-only state and continue using it.
8. Ensure the failed request does not trigger Groq.
9. Ensure different orders can execute concurrently.
10. Ensure a new workflow can start after the previous workflow reaches a terminal status.

Use appropriate Spring transaction and exception-handling boundaries.

# 6. TASK D — CREATE REAL SPRING TRANSACTION INTEGRATION TESTS

Create:

`AgentWorkflowTransactionIntegrationTest.java`

Use:
- Real Spring application context.
- Real Spring-managed services.
- Real transaction manager.
- Real repositories.
- Real database persistence.

Do not use Mockito-only tests as a substitute.

Verify:

1. RUNNING is committed before Groq is invoked.
2. An independent transaction can read RUNNING while Groq is executing.
3. `TransactionSynchronizationManager.isActualTransactionActive()` is false at the Groq invocation boundary.
4. ERROR persists through REQUIRES_NEW when workflow execution fails.
5. Completed steps survive a later failure.
6. COMPLETED is persisted only after all required steps succeed.
7. Step-persistence failure results in ERROR, not COMPLETED.
8. Final workflow results and timestamps persist correctly.
9. Error summaries are sanitized and do not expose credentials or tokens.

Use deterministic synchronization in tests.

# 7. TASK E — CREATE REAL POSTGRESQL CONCURRENCY INTEGRATION TESTS

Create:

`AgentWorkflowConcurrencyIntegrationTest.java`

Use actual PostgreSQL, preferably through Testcontainers.

Do not use H2 as proof of PostgreSQL concurrency.

Verify:

1. Two simultaneous RUNNING workflow creation attempts for the same order.
2. Exactly one request can successfully create an active workflow.
3. The other request receives a safe, meaningful conflict response.
4. Different orders can have active workflows simultaneously.
5. A new workflow is permitted after the old workflow reaches a terminal state.
6. The V5 partial unique index is actually enforced.
7. The application handles database uniqueness violations correctly.
8. The rejected request does not invoke Groq.

Use latches, barriers or other deterministic coordination rather than relying on sleeps.

If Docker is unavailable:
- Still create both integration test classes.
- Add the required Testcontainers/PostgreSQL dependencies and configuration where appropriate.
- Compile the tests.
- Run all tests that can execute.
- Clearly report PostgreSQL integration tests as BLOCKED if they could not execute.
- Do not fabricate successful PostgreSQL test results.

Docker unavailability is not a reason to skip writing the integration tests.

# 8. TASK F — TEST DEPENDENCIES AND CONFIGURATION

Inspect `pom.xml` and the existing test configuration.

Add only necessary dependencies.

Configure:
- Testcontainers PostgreSQL.
- JUnit integration support.
- PostgreSQL test configuration.
- Flyway migration execution.
- Dedicated integration-test profile if useful.

Avoid unnecessary dependency upgrades or changes to working versions.

Ensure the V5 migration runs in the PostgreSQL integration environment.

# 9. TASK G — PRESERVE ALL PAYMENT SAFETY RULES

Do not change existing working behaviour for:

- PayPal capture-level verification.
- Capture ID validation.
- Amount and currency verification.
- Webhook signature verification.
- Webhook idempotency.
- Deterministic reconciliation.
- Retry eligibility.
- Investigation decisions.
- AI tool allowlist.
- Groq configuration and limits.

AI must remain advisory and read-only.

AI must never:
- Authorize a payment.
- Execute a payment.
- Automatically retry a payment.
- Capture funds.
- Refund a payment.

Do not introduce any automatic payment action.

# 10. TASK H — DOCUMENTATION

Update only the relevant technical documentation:

- TEST_PLAN.md
- PROJECT_STATUS.md
- CHANGELOG.md

Document actual changes and actual test execution results.

Do not modify VINAX.md.

# 11. TASK I — COMPLETE TEST EXECUTION

Run:

`.\mvnw.cmd clean test`

Then run the PostgreSQL integration tests separately if configured.

Verify:
- Compilation.
- Existing unit tests.
- New persistence regression tests.
- Spring transaction integration tests.
- PostgreSQL concurrency integration tests.
- Existing Milestone 1 regression tests.

Fix failures caused by your changes.

Do not delete or weaken existing tests to obtain BUILD SUCCESS.

Report actual results:
- Total tests.
- Passed tests.
- Failed tests.
- Errors.
- Skipped tests.
- Number of integration tests executed.
- Whether tests used real Spring-managed beans.
- Whether tests used actual PostgreSQL.
- Whether Docker/Testcontainers were available.

# 12. FINAL SELF-REVIEW

Before reporting completion:

1. Review every changed production file.
2. Review every new test.
3. Check transaction annotations and Spring proxy behaviour.
4. Check the partial unique index.
5. Check exception handling and rollback behaviour.
6. Check that no payment safety rule was weakened.
7. Check that VINAX.md was not modified.
8. Check that no placeholder or empty test methods remain.

# 13. FINAL REPORT

Provide:

1. Files inspected.
2. Files created.
3. Files modified.
4. Transaction architecture corrections.
5. persistResults() corrections.
6. PostgreSQL concurrency conflict handling.
7. Spring transaction integration test results.
8. PostgreSQL concurrency integration test results.
9. Maven test summary.
10. Docker/Testcontainers status.
11. Remaining limitations.
12. Whether Milestone 2 is FULLY VERIFIED or PARTIALLY VERIFIED.

## FINAL ACCEPTANCE CRITERIA

Milestone 2 can be marked FULLY VERIFIED only when:

- Groq executes outside database transactions.
- RUNNING is committed before Groq.
- REQUIRES_NEW ERROR persistence works through a separate Spring bean.
- Steps are persisted before COMPLETED.
- Step persistence failures produce safe ERROR status.
- PostgreSQL prevents simultaneous RUNNING workflows for the same order.
- The application handles uniqueness conflicts safely.
- Spring transaction integration tests pass.
- PostgreSQL concurrency integration tests pass.
- Existing payment safety functionality remains intact.

Do not claim FULLY VERIFIED if any required integration test was not executed.

Start by inspecting the existing project and implement all outstanding work in this single task. Do not stop after planning.fix this plz
- RETRYGUARD AI — MILESTONE 2 FINAL COMPLETE IMPLEMENTATION

**Objective: Finish Milestone 2 completely.**

Act as a senior Java Spring Boot engineer, PostgreSQL engineer and integration-test engineer.

You must inspect and modify the existing RetryGuard AI project directly. This is an implementation task, not a planning task.

Do not stop after creating a plan or writing a summary. Implement all outstanding requirements, execute tests, fix failures and provide evidence.

---

# 1. ABSOLUTE RESTRICTION — VINAX.md

DO NOT create, read for task storage, modify, update, append to, or save anything in `VINAX.md`.

Do not save this prompt, progress, implementation details, test results or milestone status in `VINAX.md`.

This restriction is mandatory.

# 2. CURRENT PROJECT CONTEXT

Technology:
- Java 21
- Spring Boot
- Maven
- Spring Data JPA
- PostgreSQL
- PayPal Sandbox
- Groq AI agent workflow

Existing implementation includes:
- AgentWorkflowService
- AgentWorkflowPersistenceService
- StuckOrderDetectionService
- AgentWorkflow and AgentWorkflowStep
- Workflow repositories
- V5 partial unique index
- Existing Mockito tests
- PayPal capture-level verification

Milestone 1 is already implemented.

Milestone 2 production code has been partially corrected, but the latest independent review identified remaining gaps.

Inspect the latest actual code before editing. Do not blindly recreate existing features.

# 3. TASK A — VERIFY AND FIX TRANSACTION ARCHITECTURE

Inspect:
- AgentWorkflowService.java
- AgentWorkflowPersistenceService.java
- StuckOrderDetectionService.java
- All relevant callers
- AgentWorkflow entities and repositories

Requirements:

1. RUNNING workflow must be committed before the Groq call begins.
2. Groq must execute without an active database transaction.
3. All database operations during and after Groq execution must use appropriately scoped transactions.
4. Workflow steps must be persisted through the separate Spring-managed persistence service.
5. ERROR persistence must use `REQUIRES_NEW` through the injected persistence-service bean.
6. Never rely on self-invocation of transactional methods.
7. Scheduled and manual scans must not hold an outer transaction during Groq calls.
8. Do not introduce long-running transactions around external network calls.

Fix any genuine defects found.

# 4. TASK B — FINALIZE persistResults()

Inspect `AgentWorkflowService.persistResults()` and its exception handling.

The latest review confirmed that steps are now saved before COMPLETED, but the implementation must be verified and made robust.

Requirements:

1. Persist every required workflow step before marking the workflow COMPLETED.
2. Only persist COMPLETED after every required step has successfully committed.
3. If any step persistence operation fails, the workflow must not remain COMPLETED.
4. Persist ERROR independently through `AgentWorkflowPersistenceService.persistError()`.
5. Preserve previously committed steps when a later step fails.
6. Handle exceptions thrown by persistence operations, not just Groq exceptions.
7. Ensure timestamps and final results remain consistent.
8. Do not swallow persistence exceptions silently.
9. Do not mark partial results as successful.
10. Do not hold a transaction open around Groq.

Add regression tests for:
- All steps saved successfully before COMPLETED.
- First step persistence failure.
- Later step persistence failure.
- ERROR persistence after a step failure.
- Previously committed steps remaining available.
- No misleading COMPLETED status.

# 5. TASK C — FIX POSTGRESQL CONCURRENCY CONFLICT HANDLING

Inspect:

`V5__concurrent_workflow_prevention.sql`

The existing PostgreSQL partial unique index should enforce one RUNNING workflow per order:

`uq_agent_workflows_one_running_per_order`

Preserve the database-level constraint.

The latest review identified this application-level gap:

Two simultaneous requests can both pass the initial existence check. PostgreSQL rejects one request, but the unique-constraint exception is not safely translated into an application-level conflict response.

Implement safe conflict handling.

Requirements:

1. Keep the PostgreSQL partial unique index.
2. Catch and identify the expected uniqueness conflict safely.
3. Return a meaningful workflow conflict result or existing appropriate application exception.
4. Do not expose raw SQL errors to the client.
5. Do not hide unrelated database errors.
6. Do not accidentally persist an incorrect RUNNING workflow.
7. Do not leave the persistence transaction in a rollback-only state and continue using it.
8. Ensure the failed request does not trigger Groq.
9. Ensure different orders can execute concurrently.
10. Ensure a new workflow can start after the previous workflow reaches a terminal status.

Use appropriate Spring transaction and exception-handling boundaries.

# 6. TASK D — CREATE REAL SPRING TRANSACTION INTEGRATION TESTS

Create:

`AgentWorkflowTransactionIntegrationTest.java`

Use:
- Real Spring application context.
- Real Spring-managed services.
- Real transaction manager.
- Real repositories.
- Real database persistence.

Do not use Mockito-only tests as a substitute.

Verify:

1. RUNNING is committed before Groq is invoked.
2. An independent transaction can read RUNNING while Groq is executing.
3. `TransactionSynchronizationManager.isActualTransactionActive()` is false at the Groq invocation boundary.
4. ERROR persists through REQUIRES_NEW when workflow execution fails.
5. Completed steps survive a later failure.
6. COMPLETED is persisted only after all required steps succeed.
7. Step-persistence failure results in ERROR, not COMPLETED.
8. Final workflow results and timestamps persist correctly.
9. Error summaries are sanitized and do not expose credentials or tokens.

Use deterministic synchronization in tests.

# 7. TASK E — CREATE REAL POSTGRESQL CONCURRENCY INTEGRATION TESTS

Create:

`AgentWorkflowConcurrencyIntegrationTest.java`

Use actual PostgreSQL, preferably through Testcontainers.

Do not use H2 as proof of PostgreSQL concurrency.

Verify:

1. Two simultaneous RUNNING workflow creation attempts for the same order.
2. Exactly one request can successfully create an active workflow.
3. The other request receives a safe, meaningful conflict response.
4. Different orders can have active workflows simultaneously.
5. A new workflow is permitted after the old workflow reaches a terminal state.
6. The V5 partial unique index is actually enforced.
7. The application handles database uniqueness violations correctly.
8. The rejected request does not invoke Groq.

Use latches, barriers or other deterministic coordination rather than relying on sleeps.

If Docker is unavailable:
- Still create both integration test classes.
- Add the required Testcontainers/PostgreSQL dependencies and configuration where appropriate.
- Compile the tests.
- Run all tests that can execute.
- Clearly report PostgreSQL integration tests as BLOCKED if they could not execute.
- Do not fabricate successful PostgreSQL test results.

Docker unavailability is not a reason to skip writing the integration tests.

# 8. TASK F — TEST DEPENDENCIES AND CONFIGURATION

Inspect `pom.xml` and the existing test configuration.

Add only necessary dependencies.

Configure:
- Testcontainers PostgreSQL.
- JUnit integration support.
- PostgreSQL test configuration.
- Flyway migration execution.
- Dedicated integration-test profile if useful.

Avoid unnecessary dependency upgrades or changes to working versions.

Ensure the V5 migration runs in the PostgreSQL integration environment.

# 9. TASK G — PRESERVE ALL PAYMENT SAFETY RULES

Do not change existing working behaviour for:

- PayPal capture-level verification.
- Capture ID validation.
- Amount and currency verification.
- Webhook signature verification.
- Webhook idempotency.
- Deterministic reconciliation.
- Retry eligibility.
- Investigation decisions.
- AI tool allowlist.
- Groq configuration and limits.

AI must remain advisory and read-only.

AI must never:
- Authorize a payment.
- Execute a payment.
- Automatically retry a payment.
- Capture funds.
- Refund a payment.

Do not introduce any automatic payment action.

# 10. TASK H — DOCUMENTATION

Update only the relevant technical documentation:

- TEST_PLAN.md
- PROJECT_STATUS.md
- CHANGELOG.md

Document actual changes and actual test execution results.

Do not modify VINAX.md.

# 11. TASK I — COMPLETE TEST EXECUTION

Run:

`.\mvnw.cmd clean test`

Then run the PostgreSQL integration tests separately if configured.

Verify:
- Compilation.
- Existing unit tests.
- New persistence regression tests.
- Spring transaction integration tests.
- PostgreSQL concurrency integration tests.
- Existing Milestone 1 regression tests.

Fix failures caused by your changes.

Do not delete or weaken existing tests to obtain BUILD SUCCESS.

Report actual results:
- Total tests.
- Passed tests.
- Failed tests.
- Errors.
- Skipped tests.
- Number of integration tests executed.
- Whether tests used real Spring-managed beans.
- Whether tests used actual PostgreSQL.
- Whether Docker/Testcontainers were available.

# 12. FINAL SELF-REVIEW

Before reporting completion:

1. Review every changed production file.
2. Review every new test.
3. Check transaction annotations and Spring proxy behaviour.
4. Check the partial unique index.
5. Check exception handling and rollback behaviour.
6. Check that no payment safety rule was weakened.
7. Check that VINAX.md was not modified.
8. Check that no placeholder or empty test methods remain.

# 13. FINAL REPORT

Provide:

1. Files inspected.
2. Files created.
3. Files modified.
4. Transaction architecture corrections.
5. persistResults() corrections.
6. PostgreSQL concurrency conflict handling.
7. Spring transaction integration test results.
8. PostgreSQL concurrency integration test results.
9. Maven test summary.
10. Docker/Testcontainers status.
11. Remaining limitations.
12. Whether Milestone 2 is FULLY VERIFIED or PARTIALLY VERIFIED.

## FINAL ACCEPTANCE CRITERIA

Milestone 2 can be marked FULLY VERIFIED only when:

- Groq executes outside database transactions.
- RUNNING is committed before Groq.
- REQUIRES_NEW ERROR persistence works through a separate Spring bean.
- Steps are persisted before COMPLETED.
- Step persistence failures produce safe ERROR status.
- PostgreSQL prevents simultaneous RUNNING workflows for the same order.
- The application handles uniqueness conflicts safely.
- Spring transaction integration tests pass.
- PostgreSQL concurrency integration tests pass.
- Existing payment safety functionality remains intact.

Do not claim FULLY VERIFIED if any required integration test was not executed.

Start by inspecting the existing project and implement all outstanding work in this single task. Do not stop after planning.fix it plz
- RetryGuard AI — Milestone 4: PayPal End-to-End Validation

We are officially moving to Milestone 4.

Milestone 1, Milestone 2, and Milestone 3 are closed. Do not reopen or refactor them unless a genuine critical payment-safety defect is discovered during validation.

## Objective

Validate the complete RetryGuard AI payment lifecycle using the existing PayPal Sandbox integration and local PostgreSQL database.

The application must correctly handle a payment from order creation through PayPal approval, capture, webhook processing, provider verification, reconciliation, and final investigation.

## Important rules

- Inspect the current implementation before making changes.
- Reuse existing services, APIs, entities, repositories, and dashboard functionality.
- Do not redesign the application.
- Do not introduce unnecessary features.
- Do not modify VINAX.md.
- Do not expose, print, or commit credentials.
- Never use real payments. Use PayPal Sandbox only.
- Never trigger real captures, refunds, or retries.
- AI/Groq/Gemini remains advisory and read-only.
- Deterministic rules remain the authority for payment decisions.
- Never automatically retry, capture, or refund a payment.

## Phase 1 — Environment and integration readiness

Inspect and verify:

1. Spring Boot application starts successfully.
2. PostgreSQL connection works.
3. Required database migrations execute successfully.
4. PayPal Sandbox credentials and API configuration load correctly.
5. PayPal webhook endpoint is correctly configured.
6. Dashboard loads and communicates with the backend.
7. ngrok or the configured public webhook URL can reach the local application.

Do not display secret values in logs or reports.

Report any configuration issue before proceeding.

## Phase 2 — PayPal payment lifecycle

Validate the following sequence:

1. Create a local order.
2. Create a PayPal Sandbox order.
3. Return the PayPal approval URL or approval flow to the dashboard.
4. Approve the payment using a Sandbox buyer account.
5. Capture the approved PayPal order.
6. Store the returned PayPal order ID, capture ID, status, amount, and currency.
7. Receive the corresponding PayPal webhook.
8. Verify the webhook signature using the existing implementation.
9. Process the webhook idempotently.
10. Retrieve and verify the actual capture with PayPal.
11. Reconcile the provider evidence with local PostgreSQL records.
12. Run RetryGuard investigation.
13. Display the investigation result and evidence timeline on the dashboard.

Use the existing project flow. Do not bypass PayPal approval or capture by inserting fake successful records into the database.

## Phase 3 — Required validation scenarios

Test these scenarios in PayPal Sandbox or through appropriately controlled test fixtures:

A. Successful payment:
- Payment approved and captured.
- Webhook received and verified.
- Capture verified with PayPal.
- Local state reconciled correctly.
- Investigation reports verified payment completion.

B. Delayed webhook:
- Capture succeeds but webhook arrives later.
- Investigation must not incorrectly classify the payment as failed.
- Delayed evidence must update the investigation appropriately.

C. Duplicate webhook:
- Submit the same webhook event more than once.
- It must be processed idempotently.
- No duplicate payment or capture should be created.

D. Missing webhook:
- Capture exists but webhook is unavailable.
- Provider verification must determine the actual payment state.
- Missing webhook alone must not imply failure.

E. Conflicting evidence:
- Local database and verified PayPal evidence disagree.
- Investigation must identify the mismatch.
- It must not falsely report successful reconciliation.

F. Pending or uncertain payment:
- Payment requires further action or provider confirmation.
- The application must not treat uncertainty as proof of failure.
- No automatic retry should occur.

G. Invalid webhook:
- Invalid signature or malformed payload.
- The event must be rejected or handled safely.
- No payment state must be incorrectly updated.

## Phase 4 — Database and evidence verification

For each scenario, verify the actual PostgreSQL records:

- Local order ID.
- PayPal order ID.
- PayPal capture reference.
- Payment status.
- Webhook event ID.
- Webhook processing status.
- Provider verification result.
- Investigation ID.
- Investigation classification.
- Timeline entries.
- Deterministic decision and reason.

Ensure webhook event IDs and capture IDs remain distinct.

## Phase 5 — Dashboard verification

Check that the dashboard correctly displays:

- Orders and payment status.
- PayPal provider details.
- Webhook events.
- Capture verification.
- Investigation result.
- Payment-state classifications.
- Chronological evidence timeline.
- Conflicts and reasons.
- Recovery recommendation.

Check browser console and backend logs for errors.

## Phase 6 — Regression and final verification

- Run existing focused integration tests.
- Run the full Maven test suite.
- Verify Milestones 1–3 have not regressed.
- Report test counts, failures, errors, skipped tests, and build status.
- Distinguish automated tests from scenarios actually tested against PayPal Sandbox.
- Do not claim a real Sandbox scenario passed unless it was actually executed and its result verified.

## Deliverables

At completion, provide:

1. Environment readiness report.
2. Payment lifecycle validation results.
3. Scenario-by-scenario pass/fail table.
4. Relevant PostgreSQL verification results with secrets excluded.
5. Dashboard validation results.
6. Full Maven test results.
7. Exact files changed, if any.
8. Remaining blockers and known limitations.
9. A clear Milestone 4 completion decision.

**Important execution approach:**

Start with Phase 1. Inspect the existing application and identify any blockers. Then validate the payment lifecycle step by step. Do not generate fake success results, skip real PayPal Sandbox validation, or modify unrelated modules.

If a scenario cannot be tested because of a Sandbox or environment limitation, report it honestly instead of marking it as passed.

Keep the scope limited to Milestone 4.plz start fixing
- RetryGuard AI — Complete Dashboard Stabilization & M6 Verification

## Objective

Stabilize the existing RetryGuard AI dashboard and make the Groq Agentic AI Workflow executable through the browser.

We have already spent significant time fixing individual frontend issues. Do not continue making isolated patches. Inspect the complete dashboard, identify related problems, fix them together, and validate the complete flow.

**Primary file:** `src/main/resources/static/index.html`

**Backend:** Existing Spring Boot application and existing APIs.

**Database:** Existing PostgreSQL database.

**AI provider:** Existing Groq integration.

## 1. Audit the complete dashboard HTML

Inspect the entire `index.html`, including:

- All HTML sections and element IDs.
- All JavaScript functions.
- Script declaration order and scope.
- Event listeners.
- DOM element lookups.
- API helper.
- State management.
- Workflow rendering and polling.

Check that every JavaScript DOM reference points to an element that actually exists.

Check that every required function is defined before it is called and is accessible from its caller.

Look for:
- Missing HTML sections.
- Missing elements.
- Duplicate element IDs.
- Undefined functions.
- Null DOM references.
- Incorrect function scope.
- Duplicate event listeners.
- Broken JavaScript syntax.
- Incorrect API URLs.
- Incorrect request methods.
- Incorrect response parsing.
- Incorrect state updates.
- Unhandled API errors.

Do not merely suppress errors using optional chaining or try/catch. Fix the underlying causes.

## 2. Fix CSRF and authentication completely

Existing security configuration uses:

`CookieCsrfTokenRepository.withHttpOnlyFalse()`

Expected behavior:

- CSRF cookie: `XSRF-TOKEN`
- CSRF request header: `X-XSRF-TOKEN`
- Basic authentication remains enabled.
- Session handling remains intact.

Inspect the complete implementation of `getCsrfToken()` and `api()`.

Ensure:

1. `getCsrfToken()` is defined in a scope accessible to `api()`.
2. It reads the `XSRF-TOKEN` cookie correctly.
3. It decodes the cookie value correctly.
4. The API helper automatically attaches `X-XSRF-TOKEN` to POST, PUT, PATCH, and DELETE requests.
5. Existing headers are preserved.
6. GET requests do not unnecessarily attach mutation headers.
7. Missing CSRF tokens are handled clearly rather than silently pretending the request is protected.
8. Authentication headers and session cookies continue working.

Do not disable CSRF protection or weaken authentication.

## 3. Verify all dashboard sections

Verify the following existing sections:

- Create merchant order.
- Orders list and refresh.
- Payment attempt creation.
- Payment timeline.
- Explicit PayPal Sandbox actions.
- Payment autopsy.
- Previous investigations.
- Investigation history.
- Agentic AI Workflow.

Ensure existing functionality has not been broken by the recent dashboard changes.

Do not trigger real payment actions during testing.

## 4. Stabilize Agentic AI Workflow

Verify the existing workflow UI and backend integration.

Existing APIs:

`POST /api/agent/workflows/orders/{orderId}`

`GET /api/agent/workflows/{workflowId}`

`GET /api/agent/workflows`

Required behavior:

1. Start button is disabled when no order is selected.
2. Selecting an order enables Start Agent Workflow.
3. Changing orders resets the displayed workflow state.
4. Clicking Start sends exactly one workflow creation request.
5. The CSRF token is included.
6. The returned workflow ID is stored.
7. Workflow status is displayed.
8. Workflow progress is refreshed through the existing status API.
9. Completed workflow displays its summary and steps/tool calls.
10. Failed workflow displays a useful sanitized error.
11. Refresh button works.
12. Workflow history loads for the selected order.
13. Polling stops when the workflow reaches a terminal state.
14. Duplicate workflow submissions are prevented while a request is running.

Do not invent new backend APIs if existing APIs already support these operations.

## 5. Verify Groq configuration and backend execution

Inspect existing configuration and service implementation.

Verify:

- Agent is enabled.
- Groq API key is configured without printing its value.
- Model and base URL are configured.
- Workflow service can invoke Groq.
- Diagnostic tools are registered and executable.
- Workflow steps are persisted.
- Errors are handled and sanitized.
- Existing read-only restrictions are preserved.

The AI agent must remain advisory only.

It must not:
- Capture payments.
- Refund payments.
- Charge buyers.
- Change payment status.
- Override deterministic reconciliation decisions.

Do not modify PayPal, webhook verification, reconciliation, or database behavior unless a directly related defect is discovered. Report any such defect before changing it.

## 6. Testing requirements

Run the available tests and report actual results.

At minimum:

- JavaScript syntax validation.
- Maven compilation.
- Existing unit tests.
- Relevant agent workflow tests.
- Security/CSRF tests, if available.

Do not report browser functionality as verified merely because Maven tests pass.

If browser automation is available, test the dashboard locally. Otherwise clearly distinguish automated test results from manual browser verification.

Do not claim the Groq workflow succeeded without an actual successful execution.

## 7. Change restrictions

- Do not rewrite the application.
- Do not replace existing architecture.
- Do not modify payment business logic.
- Do not disable security.
- Do not weaken webhook signature verification.
- Do not change database schema unnecessarily.
- Do not modify unrelated files.
- Do not introduce unnecessary dependencies.
- Preserve all existing working functionality.

Make the smallest coordinated set of changes needed to stabilize the dashboard.

## 8. Final report — mandatory

After completing the work, provide:

1. All root causes discovered.
2. Every file modified.
3. Exact fixes applied.
4. JavaScript syntax result.
5. Maven compilation result.
6. Unit test results.
7. Integration test results and any environment limitations.
8. Security and CSRF verification.
9. Groq configuration verification (never reveal secrets).
10. Dashboard workflow verification.
11. Any remaining blockers.

**Important:** Do not stop after fixing `getCsrfToken is not defined`. Inspect and validate the complete dashboard and its integration with the existing backend in this single task.again we have got this
