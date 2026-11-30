package com.procureshield.dto;

import com.procureshield.entity.UserRole;

public record AdminUserSummaryDto(
        Long id,
        String fullName,
        String email,
        UserRole role,
        Long departmentId,
        String departmentName,
        Boolean isActive
) {
}