package com.procureshield.controller;

import com.procureshield.entity.AiGatewayUsageLog;
import com.procureshield.entity.NocHealthCheck;
import com.procureshield.entity.Product;
import com.procureshield.repository.AiGatewayUsageLogRepository;
import com.procureshield.repository.GovernanceAlertStateRepository;
import com.procureshield.repository.NocHealthCheckRepository;
import com.procureshield.repository.ProductRepository;
import com.procureshield.service.telemetry.AiGatewayTelemetryService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/gateway")
@RequiredArgsConstructor
public class GatewayTelemetryController {

    private static final String DEFAULT_SIMULATION_MODEL = "gemini-2.5-flash";

    private final AiGatewayTelemetryService telemetryService;
    private final ProductRepository productRepository;
    private final AiGatewayUsageLogRepository usageLogRepository;
    private final NocHealthCheckRepository nocHealthCheckRepository;
    private final GovernanceAlertStateRepository alertStateRepository;

    public record TelemetryIngestRequest(
            @NotNull Long productId,
            Long userId,
            @NotBlank String modelName,
            @Min(0) int promptTokens,
            @Min(0) int completionTokens,
            @NotNull @DecimalMin("0.00") BigDecimal costUsd
    ) {
    }

    public record GatewaySummaryResponse(
            BigDecimal monthlySpendUsd,
            BigDecimal totalMonthlyCapUsd,
            double vendorSlaUptimePct,
            long activeAlertsCount,
            List<AiGatewayUsageLog> recentLogs,
            List<NocHealthCheck> recentHealthChecks
    ) {
    }

    @GetMapping("/summary")
    @PreAuthorize("hasAnyRole('PROCUREMENT_ADMIN', 'AUDITOR')")
    public ResponseEntity<GatewaySummaryResponse> getSummary() {
        BigDecimal monthlySpend = telemetryService.getCurrentMonthTotalSpend();

        BigDecimal totalCap = productRepository.findAll().stream()
                .filter(p -> !Boolean.FALSE.equals(p.getIsActive()))
                .map(Product::getMonthlySpendCap)
                .filter(cap -> cap != null && cap.compareTo(BigDecimal.ZERO) > 0)
                .reduce(BigDecimal.ZERO, BigDecimal::add)
                .setScale(2, RoundingMode.HALF_UP);

        Instant since24h = Instant.now().minusSeconds(86_400);
        List<NocHealthCheck> checks24h = nocHealthCheckRepository
                .findTop20ByOrderByRecordedAtDesc()
                .stream()
                .filter(c -> c.getRecordedAt() != null && !c.getRecordedAt().isBefore(since24h))
                .toList();

        double uptimePct = checks24h.isEmpty()
                ? 100.0
                : (checks24h.stream().filter(c -> Boolean.TRUE.equals(c.getIsHealthy())).count() * 100.0)
                / checks24h.size();

        long alertCount = alertStateRepository.count();

        return ResponseEntity.ok(new GatewaySummaryResponse(
                monthlySpend,
                totalCap,
                Math.round(uptimePct * 100.0) / 100.0,
                alertCount,
                usageLogRepository.findTop20ByOrderByRecordedAtDesc(),
                nocHealthCheckRepository.findTop20ByOrderByRecordedAtDesc()
        ));
    }

    @PostMapping("/telemetry")
    @PreAuthorize("hasAnyRole('PROCUREMENT_ADMIN', 'AUDITOR')")
    public ResponseEntity<AiGatewayUsageLog> ingest(@Valid @RequestBody TelemetryIngestRequest req) {
        AiGatewayUsageLog saved = telemetryService.recordUsage(
                req.productId(),
                req.userId(),
                req.modelName(),
                req.promptTokens(),
                req.completionTokens(),
                req.costUsd()
        );
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/simulate-burst")
    @PreAuthorize("hasRole('PROCUREMENT_ADMIN')")
    public ResponseEntity<Map<String, Object>> simulateBurst() {
        List<Product> activeProducts = productRepository.findAll().stream()
                .filter(p -> !Boolean.FALSE.equals(p.getIsActive()))
                .toList();

        if (activeProducts.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("message", "No active products available for burst simulation"));
        }

        Product target = activeProducts.stream()
                .filter(p -> p.getMonthlySpendCap() != null && p.getMonthlySpendCap().compareTo(BigDecimal.ZERO) > 0)
                .findFirst()
                .orElse(activeProducts.getFirst());

        BigDecimal burstChunk = target.getMonthlySpendCap() != null && target.getMonthlySpendCap().compareTo(BigDecimal.ZERO) > 0
                ? target.getMonthlySpendCap().multiply(new BigDecimal("0.45")).setScale(2, RoundingMode.HALF_UP)
                : new BigDecimal("60.00");

        telemetryService.recordUsage(target.getId(), 1L, DEFAULT_SIMULATION_MODEL, 4200, 1800, burstChunk);
        telemetryService.recordUsage(target.getId(), 1L, DEFAULT_SIMULATION_MODEL, 5100, 2100, burstChunk);

        return ResponseEntity.ok(Map.of(
                "status", "SIMULATED",
                "productId", target.getId(),
                "productName", target.getProductName(),
                "eventsRecorded", 2
        ));
    }
}
