package com.procureshield.service.cart;

import com.procureshield.entity.Product;
import org.springframework.stereotype.Service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

@Service
public class CartServiceImpl {

    protected List<String> buildGovernanceWarnings(Product product, BigDecimal estimatedItemCost) {
        List<String> warnings = new ArrayList<>();
        if (product == null) {
            return warnings;
        }

        String tier = product.getPlanTier();
        if ("CONSUMER".equalsIgnoreCase(tier) || "TRIAL".equalsIgnoreCase(tier)) {
            warnings.add(product.getProductName() + " uses a " + tier.toUpperCase()
                    + " tier rather than an enterprise agreement.");
        }

        LocalDate endDate = product.getContractEndDate();
        if (endDate != null) {
            LocalDate today = LocalDate.now();
            if (endDate.isBefore(today)) {
                warnings.add(product.getProductName() + " contract/trial expired on " + endDate + ".");
            } else if (!endDate.isAfter(today.plusDays(30))) {
                warnings.add(product.getProductName() + " contract/trial expires soon on " + endDate + ".");
            }
        }

        BigDecimal cap = product.getMonthlySpendCap();
        if (cap != null && estimatedItemCost != null && estimatedItemCost.compareTo(cap) > 0) {
            warnings.add(product.getProductName() + " estimated spend (" + estimatedItemCost
                    + ") exceeds monthly cap (" + cap + ").");
        }

        return warnings;
    }
}