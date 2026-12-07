package com.procureshield.service.vendor;

import com.procureshield.dto.ProductDtos.ProductResponseDto;
import com.procureshield.entity.Product;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.Locale;

@Service
public class ProductServiceImpl {

    protected void applyGovernanceMetadata(
            Product product,
            String rawPlanTier,
            BigDecimal monthlySpendCap,
            LocalDate contractEndDate
    ) {
        if (product == null) {
            return;
        }
        String normalizedTier = (rawPlanTier == null || rawPlanTier.isBlank())
                ? "ENTERPRISE"
                : rawPlanTier.trim().toUpperCase(Locale.ROOT);
        product.setPlanTier(normalizedTier);
        product.setMonthlySpendCap(monthlySpendCap);
        product.setContractEndDate(contractEndDate);
    }

    protected ProductResponseDto toResponseDto(Product product) {
        return new ProductResponseDto(
                product.getId(),
                product.getVendorName(),
                product.getProductName(),
                product.getCategory(),
                product.getDescription(),
                product.getPricePerSeat(),
                product.getBillingCycle(),
                product.getLogoR2Url(),
                product.getSoc2CertR2Key(),
                product.getSlaPdfR2Key(),
                product.getAuditStatus(),
                product.getAuditFailureReason(),
                product.getAiRiskScore(),
                product.getAiRiskLevel(),
                product.getRenewalNoticeDays(),
                product.getIsActive(),
                product.getCreatedAt(),
                product.getPlanTier(),
                product.getMonthlySpendCap(),
                product.getContractEndDate()
        );
    }
}