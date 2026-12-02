package com.procureshield.service.user;

import com.procureshield.dto.AdminUserSummaryDto;
import com.procureshield.dto.DepartmentBudgetDto;
import com.procureshield.dto.DepartmentBudgetUpdateDto;
import com.procureshield.dto.DepartmentCreateDto;
import com.procureshield.dto.PublicDepartmentDto;
import com.procureshield.dto.UserBudgetResponseDto;
import com.procureshield.dto.UserProfileUpdateDto;
import com.procureshield.dto.UserRoleResponseDto;
import com.procureshield.dto.UserRoleUpdateDto;
import com.procureshield.entity.Department;
import com.procureshield.entity.User;
import com.procureshield.entity.UserRole;
import com.procureshield.exception.DuplicateResourceException;
import com.procureshield.exception.ResourceNotFoundException;
import com.procureshield.repository.DepartmentRepository;
import com.procureshield.repository.RefreshTokenRepository;
import com.procureshield.repository.UserRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
@Slf4j
public class DepartmentService {

    private final UserRepository userRepository;
    private final DepartmentRepository departmentRepository;
    private final RefreshTokenRepository refreshTokenRepository;

    @Transactional(readOnly = true)
    public List<PublicDepartmentDto> getPublicDepartments() {
        return departmentRepository.findAll().stream()
                .map(dept -> new PublicDepartmentDto(
                        dept.getId(),
                        dept.getName(),
                        dept.getCostCenterCode()
                ))
                .toList();
    }

    @Transactional(readOnly = true)
    public UserBudgetResponseDto getMyBudget(String authenticatedEmail) {
        String normalizedEmail = normalizeEmail(authenticatedEmail);
        User user = userRepository.findByEmail(normalizedEmail)
                .orElseThrow(() -> new ResourceNotFoundException("User not found: " + normalizedEmail));

        DepartmentBudgetDto departmentDto = null;
        if (user.getDepartmentId() != null) {
            Department dept = departmentRepository.findById(user.getDepartmentId())
                    .orElseThrow(() -> new ResourceNotFoundException("Department not found: " + user.getDepartmentId()));
            departmentDto = toDepartmentDto(dept);
        }

        return new UserBudgetResponseDto(
                user.getId(),
                user.getEmail(),
                user.getFullName(),
                user.getRole(),
                departmentDto
        );
    }

    @Transactional(readOnly = true)
    public List<DepartmentBudgetDto> getAllDepartments() {
        return departmentRepository.findAll().stream()
                .map(this::toDepartmentDto)
                .toList();
    }

    @Transactional
    public DepartmentBudgetDto createDepartment(DepartmentCreateDto request) {
        String trimmedName = request.name().trim();
        String normalizedCode = request.costCenterCode().trim().toUpperCase(Locale.ROOT);

        if (departmentRepository.findByCostCenterCode(normalizedCode).isPresent()) {
            throw new DuplicateResourceException("Cost center code already exists: " + normalizedCode);
        }

        BigDecimal annual = request.annualBudget() != null ? request.annualBudget() : BigDecimal.ZERO;
        Department dept = Department.builder()
                .name(trimmedName)
                .costCenterCode(normalizedCode)
                .annualBudget(annual)
                .remainingBudget(annual)
                .reservedBudget(BigDecimal.ZERO)
                .spentBudget(BigDecimal.ZERO)
                .build();

        Department saved = departmentRepository.save(dept);
        log.info("Created department id={}, name={}, costCenterCode={}", saved.getId(), saved.getName(), saved.getCostCenterCode());
        return toDepartmentDto(saved);
    }

    @Transactional
    public DepartmentBudgetDto updateAnnualBudget(Long departmentId, DepartmentBudgetUpdateDto request) {
        Department dept = departmentRepository.findByIdWithPessimisticLock(departmentId)
                .orElseThrow(() -> new ResourceNotFoundException("Department not found: " + departmentId));

        BigDecimal currentAnnual = dept.getAnnualBudget() != null ? dept.getAnnualBudget() : BigDecimal.ZERO;
        BigDecimal currentRemaining = dept.getRemainingBudget() != null ? dept.getRemainingBudget() : BigDecimal.ZERO;
        BigDecimal newAnnual = request.annualBudget() != null ? request.annualBudget() : BigDecimal.ZERO;
        BigDecimal delta = newAnnual.subtract(currentAnnual);
        BigDecimal updatedRemaining = currentRemaining.add(delta);

        if (updatedRemaining.compareTo(BigDecimal.ZERO) < 0) {
            throw new IllegalArgumentException(
                    "INSUFFICIENT_BUDGET: New annual budget (" + newAnnual
                            + ") cannot be lower than reserved + spent budget"
            );
        }

        dept.setAnnualBudget(newAnnual);
        dept.setRemainingBudget(updatedRemaining);

        Department saved = departmentRepository.save(dept);
        return toDepartmentDto(saved);
    }

    @Transactional(readOnly = true)
    public List<AdminUserSummaryDto> getAllUsersForAdmin() {
        Map<Long, String> departmentNames = departmentRepository.findAll().stream()
                .collect(Collectors.toMap(Department::getId, Department::getName, (first, second) -> first));

        return userRepository.findAll().stream()
                .map(user -> new AdminUserSummaryDto(
                        user.getId(),
                        user.getFullName(),
                        user.getEmail(),
                        user.getRole(),
                        user.getDepartmentId(),
                        user.getDepartmentId() != null ? departmentNames.get(user.getDepartmentId()) : null,
                        user.getIsActive()
                ))
                .toList();
    }

    @Transactional
    public UserRoleResponseDto updateUserRole(Long targetUserId, UserRoleUpdateDto request, String actorEmail) {
        String normalizedActorEmail = normalizeEmail(actorEmail);
        User actor = userRepository.findByEmail(normalizedActorEmail)
                .orElseThrow(() -> new ResourceNotFoundException("Authenticated user not found: " + normalizedActorEmail));

        if (actor.getId().equals(targetUserId)) {
            throw new AccessDeniedException("Admins cannot change their own role");
        }

        User targetUser = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Target user not found: " + targetUserId));

        UserRole previousRole = targetUser.getRole();
        UserRole newRole = request.role();

        targetUser.setRole(newRole);
        userRepository.save(targetUser);

        int revokedCount = refreshTokenRepository.revokeAllActiveTokensByUserId(targetUserId);

        log.info(
                "User role updated: actorId={}, targetUserId={}, oldRole={}, newRole={}, revokedTokens={}",
                actor.getId(), targetUserId, previousRole, newRole, revokedCount
        );

        return new UserRoleResponseDto(
                targetUser.getId(),
                targetUser.getEmail(),
                targetUser.getRole(),
                revokedCount > 0
        );
    }

    @Transactional
    public AdminUserSummaryDto updateUserProfile(
            Long targetUserId,
            UserProfileUpdateDto request,
            String actorEmail
    ) {
        String normalizedActorEmail = normalizeEmail(actorEmail);
        User actor = userRepository.findByEmail(normalizedActorEmail)
                .orElseThrow(() -> new ResourceNotFoundException("Authenticated user not found: " + normalizedActorEmail));

        User targetUser = userRepository.findById(targetUserId)
                .orElseThrow(() -> new ResourceNotFoundException("Target user not found: " + targetUserId));

        if (Boolean.FALSE.equals(request.isActive()) && actor.getId().equals(targetUserId)) {
            throw new AccessDeniedException("Admins cannot deactivate their own account");
        }

        boolean revokeTokens = false;

        if (request.email() != null && !request.email().isBlank()) {
            String normalizedEmail = normalizeEmail(request.email());
            if (!normalizedEmail.equalsIgnoreCase(targetUser.getEmail())) {
                userRepository.findByEmail(normalizedEmail)
                        .filter(existing -> !existing.getId().equals(targetUserId))
                        .ifPresent(existing -> {
                            throw new DuplicateResourceException("Email already in use: " + normalizedEmail);
                        });
                targetUser.setEmail(normalizedEmail);
                revokeTokens = true;
            }
        }

        if (request.departmentId() != null) {
            departmentRepository.findById(request.departmentId())
                    .orElseThrow(() -> new ResourceNotFoundException("Department not found: " + request.departmentId()));
            targetUser.setDepartmentId(request.departmentId());
        }

        if (request.isActive() != null) {
            boolean previousActive = Boolean.TRUE.equals(targetUser.getIsActive());
            boolean nextActive = request.isActive();
            targetUser.setIsActive(nextActive);
            if (previousActive && !nextActive) {
                revokeTokens = true;
            }
        }

        userRepository.save(targetUser);

        if (revokeTokens) {
            refreshTokenRepository.revokeAllActiveTokensByUserId(targetUserId);
        }

        String departmentName = null;
        if (targetUser.getDepartmentId() != null) {
            departmentName = departmentRepository.findById(targetUser.getDepartmentId())
                    .map(Department::getName)
                    .orElse(null);
        }

        return new AdminUserSummaryDto(
                targetUser.getId(),
                targetUser.getFullName(),
                targetUser.getEmail(),
                targetUser.getRole(),
                targetUser.getDepartmentId(),
                departmentName,
                targetUser.getIsActive()
        );
    }

    private String normalizeEmail(String email) {
        return email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
    }

    private DepartmentBudgetDto toDepartmentDto(Department dept) {
        return new DepartmentBudgetDto(
                dept.getId(),
                dept.getName(),
                dept.getCostCenterCode(),
                dept.getAnnualBudget(),
                dept.getRemainingBudget(),
                dept.getReservedBudget(),
                dept.getSpentBudget()
        );
    }
}