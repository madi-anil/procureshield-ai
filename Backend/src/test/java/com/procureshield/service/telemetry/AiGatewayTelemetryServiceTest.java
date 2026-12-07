package com.procureshield.service.telemetry;

import com.procureshield.entity.AiGatewayUsageLog;
import com.procureshield.entity.GovernanceAlertState;
import com.procureshield.entity.Product;
import com.procureshield.repository.AiGatewayUsageLogRepository;
import com.procureshield.repository.GovernanceAlertStateRepository;
import com.procureshield.repository.ProductRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AiGatewayTelemetryServiceTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private AiGatewayUsageLogRepository usageLogRepository;

    @Mock
    private GovernanceAlertStateRepository alertStateRepository;

    @InjectMocks
    private AiGatewayTelemetryService telemetryService;

    @Test
    void recordUsage_triggersSpendWarningAt80PercentAndDeduplicates() {
        Product product = Product.builder()
                .id(10L)
                .productName("Enterprise AI Gateway")
                .planTier("ENTERPRISE")
                .monthlySpendCap(new BigDecimal("100.00"))
                .contractEndDate(LocalDate.now().plusMonths(6))
                .build();

        when(productRepository.findById(10L)).thenReturn(Optional.of(product));
        when(usageLogRepository.save(any(AiGatewayUsageLog.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(usageLogRepository.sumMonthlySpendByProductId(eq(10L), any(Instant.class)))
                .thenReturn(new BigDecimal("85.00"));
        when(alertStateRepository.findByProductIdAndAlertKey(eq(10L), any()))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(new GovernanceAlertState()));

        AiGatewayUsageLog first = telemetryService.recordUsage(
                10L, 1L, "gemini-4-hydrogen", 1000, 500, new BigDecimal("85.00")
        );
        AiGatewayUsageLog second = telemetryService.recordUsage(
                10L, 1L, "gemini-4-hydrogen", 1000, 500, new BigDecimal("5.00")
        );

        assertEquals("ALLOWED", first.getPolicyStatus());
        assertEquals("ALLOWED", second.getPolicyStatus());
        verify(alertStateRepository, times(1)).save(any(GovernanceAlertState.class));
    }

    @Test
    void recordUsage_flagsConsumerTierAndThrowsWhenProductMissing() {
        Product shadowProduct = Product.builder()
                .id(16L)
                .productName("ChatGPT Plus (Shadow Team)")
                .planTier("CONSUMER")
                .monthlySpendCap(new BigDecimal("100.00"))
                .contractEndDate(LocalDate.now().plusDays(15))
                .build();

        when(productRepository.findById(16L)).thenReturn(Optional.of(shadowProduct));
        when(usageLogRepository.save(any(AiGatewayUsageLog.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(usageLogRepository.sumMonthlySpendByProductId(eq(16L), any(Instant.class)))
                .thenReturn(new BigDecimal("20.00"));
        when(alertStateRepository.findByProductIdAndAlertKey(eq(16L), any()))
                .thenReturn(Optional.empty());

        AiGatewayUsageLog log = telemetryService.recordUsage(
                16L, 2L, "gpt-4o", 500, 250, new BigDecimal("20.00")
        );

        assertEquals("FLAGGED_POLICY", log.getPolicyStatus());
        verify(alertStateRepository, times(1)).save(any(GovernanceAlertState.class));

        when(productRepository.findById(999L)).thenReturn(Optional.empty());
        assertThrows(IllegalArgumentException.class, () ->
                telemetryService.recordUsage(999L, 2L, "gemini-4-hydrogen", 100, 50, BigDecimal.ONE)
        );
        verify(usageLogRepository, times(1)).save(any(AiGatewayUsageLog.class));
    }
}
