package com.procureshield.dto;

import jakarta.validation.constraints.Email;

public record UserProfileUpdateDto(
        @Email(message = "Must be a valid email address")
        String email,
        Long departmentId,
        Boolean isActive
) {
}