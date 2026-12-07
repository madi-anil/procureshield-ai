package com.procureshield.service.telemetry;

import com.procureshield.entity.AiGatewayUsageLog;
import com.procureshield.entity.GovernanceAlertState;
import com.procureshield.entity.Product;
import com.procureshield.repository.AiGatewayUsageLogRepository;
import com.procureshield.repository.GovernanceAlertStateRepository;
import com.procureshield.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.Locale;

@Service
@RequiredArgsConstructor
public class AiGatewayTelemetryService {

    private static final BigDecimal WARN_THRESHOLD = new BigDecimal("0.80");
    private static final BigDecimal BREACH_THRESHOLD = new BigDecimal("1.00");

    private final ProductRepository productRepository;
    private final AiGatewayUsageLogRepository usageLogRepository;
    private final GovernanceAlertStateRepository alertStateRepository;

    @Transactional
    public AiGatewayUsageLog recordUsage(
            Long productId,
            Long userId,
            String modelName,
            int promptTokens,
            int completionTokens,
            BigDecimal costUsd
    ) {
        Product product = productRepository.findById(productId)
                .orElseThrow(() -> new IllegalArgumentException("Product not found: " + productId));

        Instant now = Instant.now();
        String tier = product.getPlanTier() == null ? "ENTERPRISE" : product.getPlanTier().trim().toUpperCase(Locale.ROOT);
        boolean shadowTier = "CONSUMER".equals(tier) || "TRIAL".equals(tier);
        boolean expiredContract = product.getContractEndDate() != null
                && product.getContractEndDate().isBefore(LocalDate.now(ZoneOffset.UTC));

        String policyStatus = (shadowTier || expiredContract) ? "FLAGGED_POLICY" : "ALLOWED";

        AiGatewayUsageLog saved = usageLogRepository.save(AiGatewayUsageLog.builder()
                .product(product)
                .userId(userId)
                .modelName(modelName)
                .promptTokens(Math.max(0, promptTokens))
                .completionTokens(Math.max(0, completionTokens))
                .costUsd(costUsd == null ? BigDecimal.ZERO : costUsd)
                .policyStatus(policyStatus)
                .recordedAt(now)
                .build());

        String billingMonth = now.atZone(ZoneOffset.UTC).toLocalDate().toString().substring(0, 7);

        if (shadowTier || expiredContract) {
            recordAlertOnce(product, "POLICY_" + tier + "_" + billingMonth, "SHADOW_OR_CONTRACT_POLICY", now);
        }

        BigDecimal cap = product.getMonthlySpendCap();
        if (cap != null && cap.compareTo(BigDecimal.ZERO) > 0) {
            Instant monthStart = LocalDate.now(ZoneOffset.UTC)
                    .withDayOfMonth(1)
                    .atStartOfDay(ZoneOffset.UTC)
                    .toInstant();
            BigDecimal monthSpend = usageLogRepository.sumMonthlySpendByProductId(productId, monthStart);

            if (monthSpend.compareTo(cap.multiply(BREACH_THRESHOLD)) >= 0) {
                recordAlertOnce(product, "SPEND_BREACH_" + billingMonth, "SPEND_CAP_BREACH", now);
            } else if (monthSpend.compareTo(cap.multiply(WARN_THRESHOLD)) >= 0) {
                recordAlertOnce(product, "SPEND_WARN_" + billingMonth, "SPEND_CAP_WARNING", now);
            }
        }

        return saved;
    }

    public BigDecimal getCurrentMonthTotalSpend() {
        Instant monthStart = LocalDate.now(ZoneOffset.UTC)
                .withDayOfMonth(1)
                .atStartOfDay(ZoneOffset.UTC)
                .toInstant();
        return usageLogRepository.sumTotalMonthlySpend(monthStart).setScale(2, RoundingMode.HALF_UP);
    }

    private void recordAlertOnce(Product product, String alertKey, String alertType, Instant now) {
        if (alertStateRepository.findByProductIdAndAlertKey(product.getId(), alertKey).isEmpty()) {
            alertStateRepository.save(GovernanceAlertState.builder()
                    .product(product)
                    .alertKey(alertKey)
                    .alertType(alertType)
                    .lastTriggeredAt(now)
                    .build());
        }
    }
}