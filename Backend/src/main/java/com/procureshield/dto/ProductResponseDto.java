package com.procureshield.dto;

import java.math.BigDecimal;
import java.time.LocalDate;

public class ProductResponseDto {

    private Long id;
    private String vendorName;
    private String productName;
    private String category;
    private String description;
    private BigDecimal pricePerSeat;
    private String billingCycle;
    private String auditStatus;
    private Integer aiRiskScore;
    private String aiRiskLevel;
    private String planTier;
    private BigDecimal monthlySpendCap;
    private LocalDate contractEndDate;

    public boolean isContractExpired() {
        return contractEndDate != null && contractEndDate.isBefore(LocalDate.now());
    }

    public boolean isContractExpiringSoon() {
        if (contractEndDate == null) {
            return false;
        }
        LocalDate today = LocalDate.now();
        return !contractEndDate.isBefore(today) && !contractEndDate.isAfter(today.plusDays(30));
    }

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getVendorName() { return vendorName; }
    public void setVendorName(String vendorName) { this.vendorName = vendorName; }

    public String getProductName() { return productName; }
    public void setProductName(String productName) { this.productName = productName; }

    public String getCategory() { return category; }
    public void setCategory(String category) { this.category = category; }

    public String getDescription() { return description; }
    public void setDescription(String description) { this.description = description; }

    public BigDecimal getPricePerSeat() { return pricePerSeat; }
    public void setPricePerSeat(BigDecimal pricePerSeat) { this.pricePerSeat = pricePerSeat; }

    public String getBillingCycle() { return billingCycle; }
    public void setBillingCycle(String billingCycle) { this.billingCycle = billingCycle; }

    public String getAuditStatus() { return auditStatus; }
    public void setAuditStatus(String auditStatus) { this.auditStatus = auditStatus; }

    public Integer getAiRiskScore() { return aiRiskScore; }
    public void setAiRiskScore(Integer aiRiskScore) { this.aiRiskScore = aiRiskScore; }

    public String getAiRiskLevel() { return aiRiskLevel; }
    public void setAiRiskLevel(String aiRiskLevel) { this.aiRiskLevel = aiRiskLevel; }

    public String getPlanTier() { return planTier; }
    public void setPlanTier(String planTier) { this.planTier = planTier; }

    public BigDecimal getMonthlySpendCap() { return monthlySpendCap; }
    public void setMonthlySpendCap(BigDecimal monthlySpendCap) { this.monthlySpendCap = monthlySpendCap; }

    public LocalDate getContractEndDate() { return contractEndDate; }
    public void setContractEndDate(LocalDate contractEndDate) { this.contractEndDate = contractEndDate; }
}