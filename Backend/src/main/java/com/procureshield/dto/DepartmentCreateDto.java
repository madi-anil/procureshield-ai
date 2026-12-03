package com.procureshield.dto;

import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.math.BigDecimal;

public record DepartmentCreateDto(
        @NotBlank(message = "Department name is required")
        @Size(max = 100, message = "Department name must not exceed 100 characters")
        String name,

        @NotBlank(message = "Cost center code is required")
        @Size(max = 30, message = "Cost center code must not exceed 30 characters")
        String costCenterCode,

        @NotNull(message = "Annual budget is required")
        @DecimalMin(value = "0.00", inclusive = true, message = "Annual budget must be >= 0")
        BigDecimal annualBudget
) {
}