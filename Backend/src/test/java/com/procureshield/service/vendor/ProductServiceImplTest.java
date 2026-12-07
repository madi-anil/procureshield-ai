package com.procureshield.service.vendor;

import com.procureshield.dto.ProductDtos.ProductResponseDto;
import com.procureshield.entity.Product;
import org.junit.jupiter.api.Test;

import java.math.BigDecimal;
import java.time.LocalDate;

import static org.junit.jupiter.api.Assertions.*;

class ProductServiceImplTest {

private final ProductServiceImpl service = new ProductServiceImpl();

@Test
void applyGovernanceMetadata_handlesNullProductAndNormalizesTier() {
    service.applyGovernanceMetadata(null, "pro", BigDecimal.TEN, LocalDate.now());

    Product product = new Product();
    service.applyGovernanceMetadata(product, "  ", new BigDecimal("500.00"), LocalDate.of(2027, 12, 31));
    assertEquals("ENTERPRISE", product.getPlanTier());
    assertEquals(new BigDecimal("500.00"), product.getMonthlySpendCap());
    assertEquals(LocalDate.of(2027, 12, 31), product.getContractEndDate());

    service.applyGovernanceMetadata(product, " growth ", null, null);
    assertEquals("GROWTH", product.getPlanTier());
}

@Test
void toResponseDto_mapsProductFields() {
    Product product = Product.builder()
            .id(42L)
            .vendorName("Acme Corp")
            .productName("Acme Shield")
            .category("SECURITY")
            .description("SLA scanner")
            .pricePerSeat(new BigDecimal("29.00"))
            .billingCycle("MONTHLY")
            .planTier("PRO")
            .monthlySpendCap(new BigDecimal("1000.00"))
            .contractEndDate(LocalDate.of(2027, 6, 30))
            .isActive(true)
            .build();

    ProductResponseDto dto = service.toResponseDto(product);
    assertEquals(42L, dto.id());
    assertEquals("Acme Corp", dto.vendorName());
    assertEquals("PRO", dto.planTier());
    assertEquals(new BigDecimal("1000.00"), dto.monthlySpendCap());
}
}