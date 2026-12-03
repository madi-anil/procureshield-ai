package com.procureshield.service.user;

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
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class DepartmentServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private DepartmentRepository departmentRepository;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @InjectMocks
    private DepartmentService departmentService;

    @Test
    void shouldReturnPublicDepartments() {
        Department dept = Department.builder()
                .id(1L)
                .name("Platform Engineering")
                .costCenterCode("CC-ENG-101")
                .annualBudget(new BigDecimal("150000.00"))
                .remainingBudget(new BigDecimal("150000.00"))
                .reservedBudget(BigDecimal.ZERO)
                .spentBudget(BigDecimal.ZERO)
                .build();

        when(departmentRepository.findAll()).thenReturn(List.of(dept));

        List<PublicDepartmentDto> result = departmentService.getPublicDepartments();

        assertEquals(1, result.size());
        assertEquals("CC-ENG-101", result.getFirst().costCenterCode());
    }

    @Test
    void shouldReturnCurrentUserBudgetWhenDepartmentExists() {
        User user = User.builder()
                .id(10L)
                .email("emp@company.com")
                .fullName("Emp One")
                .role(UserRole.ROLE_EMPLOYEE)
                .departmentId(1L)
                .build();

        Department dept = Department.builder()
                .id(1L)
                .name("Platform Engineering")
                .costCenterCode("CC-ENG-101")
                .annualBudget(new BigDecimal("150000.00"))
                .remainingBudget(new BigDecimal("120000.00"))
                .reservedBudget(new BigDecimal("20000.00"))
                .spentBudget(new BigDecimal("10000.00"))
                .build();

        when(userRepository.findByEmail("emp@company.com")).thenReturn(Optional.of(user));
        when(departmentRepository.findById(1L)).thenReturn(Optional.of(dept));

        UserBudgetResponseDto result = departmentService.getMyBudget("EMP@COMPANY.COM");

        assertEquals(10L, result.userId());
        assertNotNull(result.department());
        assertEquals(new BigDecimal("120000.00"), result.department().remainingBudget());
        assertEquals(new BigDecimal("20000.00"), result.department().reservedBudget());
        assertEquals(new BigDecimal("10000.00"), result.department().spentBudget());
    }

    @Test
    void shouldReturnNullDepartmentWhenUserHasNoDepartment() {
        User user = User.builder()
                .id(11L)
                .email("admin@company.com")
                .fullName("Admin User")
                .role(UserRole.ROLE_PROCUREMENT_ADMIN)
                .departmentId(null)
                .build();

        when(userRepository.findByEmail("admin@company.com")).thenReturn(Optional.of(user));

        UserBudgetResponseDto result = departmentService.getMyBudget("admin@company.com");

        assertNull(result.department());
    }

    @Test
    void shouldCreateDepartmentWithNormalizedCostCenterCode() {
        when(departmentRepository.findByCostCenterCode("CC-FIN-303")).thenReturn(Optional.empty());
        when(departmentRepository.save(any(Department.class))).thenAnswer(inv -> {
            Department d = inv.getArgument(0);
            d.setId(5L);
            return d;
        });

        DepartmentBudgetDto created = departmentService.createDepartment(
                new DepartmentCreateDto("  Finance Ops  ", " cc-fin-303 ", new BigDecimal("100000.00"))
        );

        assertEquals(5L, created.id());
        assertEquals("Finance Ops", created.name());
        assertEquals("CC-FIN-303", created.costCenterCode());
        assertEquals(new BigDecimal("100000.00"), created.remainingBudget());
        assertEquals(BigDecimal.ZERO, created.reservedBudget());
        assertEquals(BigDecimal.ZERO, created.spentBudget());
    }

    @Test
    void shouldThrowDuplicateResourceWhenCostCenterAlreadyExists() {
        Department existing = Department.builder().id(1L).costCenterCode("CC-ENG-101").build();
        when(departmentRepository.findByCostCenterCode("CC-ENG-101")).thenReturn(Optional.of(existing));

        assertThrows(
                DuplicateResourceException.class,
                () -> departmentService.createDepartment(
                        new DepartmentCreateDto("Eng", "CC-ENG-101", new BigDecimal("50000.00"))
                )
        );
        verify(departmentRepository, never()).save(any());
    }

    @Test
    void shouldUpdateAnnualBudgetAndPreserveInvariant() {
        Department dept = Department.builder()
                .id(1L)
                .name("Platform Engineering")
                .costCenterCode("CC-ENG-101")
                .annualBudget(new BigDecimal("150000.00"))
                .remainingBudget(new BigDecimal("120000.00"))
                .reservedBudget(new BigDecimal("20000.00"))
                .spentBudget(new BigDecimal("10000.00"))
                .build();

        when(departmentRepository.findByIdWithPessimisticLock(1L)).thenReturn(Optional.of(dept));
        when(departmentRepository.save(any(Department.class))).thenAnswer(inv -> inv.getArgument(0));

        DepartmentBudgetDto updated = departmentService.updateAnnualBudget(
                1L, new DepartmentBudgetUpdateDto(new BigDecimal("180000.00"))
        );

        assertEquals(new BigDecimal("180000.00"), updated.annualBudget());
        assertEquals(new BigDecimal("150000.00"), updated.remainingBudget());
        BigDecimal sum = updated.remainingBudget()
                .add(updated.reservedBudget())
                .add(updated.spentBudget());
        assertEquals(updated.annualBudget(), sum);
    }

    @Test
    void shouldRejectAnnualBudgetBelowReservedPlusSpent() {
        Department dept = Department.builder()
                .id(1L)
                .name("Platform Engineering")
                .costCenterCode("CC-ENG-101")
                .annualBudget(new BigDecimal("150000.00"))
                .remainingBudget(new BigDecimal("120000.00"))
                .reservedBudget(new BigDecimal("20000.00"))
                .spentBudget(new BigDecimal("10000.00"))
                .build();

        when(departmentRepository.findByIdWithPessimisticLock(1L)).thenReturn(Optional.of(dept));

        assertThrows(
                IllegalArgumentException.class,
                () -> departmentService.updateAnnualBudget(
                        1L, new DepartmentBudgetUpdateDto(new BigDecimal("20000.00"))
                )
        );
        verify(departmentRepository, never()).save(any());
    }

    @Test
    void shouldRejectSelfRoleChangeByAdmin() {
        User admin = User.builder()
                .id(1L)
                .email("admin@company.com")
                .role(UserRole.ROLE_PROCUREMENT_ADMIN)
                .build();

        when(userRepository.findByEmail("admin@company.com")).thenReturn(Optional.of(admin));

        assertThrows(
                AccessDeniedException.class,
                () -> departmentService.updateUserRole(
                        1L, new UserRoleUpdateDto(UserRole.ROLE_EMPLOYEE), "admin@company.com"
                )
        );
        verify(refreshTokenRepository, never()).revokeAllActiveTokensByUserId(any());
    }

    @Test
    void shouldUpdateRoleAndRevokeRefreshTokensForTargetUser() {
        User admin = User.builder()
                .id(1L)
                .email("admin@company.com")
                .role(UserRole.ROLE_PROCUREMENT_ADMIN)
                .build();

        User target = User.builder()
                .id(2L)
                .email("user@company.com")
                .role(UserRole.ROLE_EMPLOYEE)
                .build();

        when(userRepository.findByEmail("admin@company.com")).thenReturn(Optional.of(admin));
        when(userRepository.findById(2L)).thenReturn(Optional.of(target));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(refreshTokenRepository.revokeAllActiveTokensByUserId(2L)).thenReturn(2);

        UserRoleResponseDto response = departmentService.updateUserRole(
                2L, new UserRoleUpdateDto(UserRole.ROLE_DEPARTMENT_HEAD), "admin@company.com"
        );

        assertEquals(UserRole.ROLE_DEPARTMENT_HEAD, response.role());
        assertTrue(response.refreshTokensRevoked());
        verify(refreshTokenRepository).revokeAllActiveTokensByUserId(2L);
    }

    @Test
    void shouldReturnFalseWhenNoActiveRefreshTokensRevokedOnRoleChange() {
        User admin = User.builder()
                .id(1L)
                .email("admin@company.com")
                .role(UserRole.ROLE_PROCUREMENT_ADMIN)
                .build();

        User target = User.builder()
                .id(3L)
                .email("auditor@company.com")
                .role(UserRole.ROLE_EMPLOYEE)
                .build();

        when(userRepository.findByEmail("admin@company.com")).thenReturn(Optional.of(admin));
        when(userRepository.findById(3L)).thenReturn(Optional.of(target));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(refreshTokenRepository.revokeAllActiveTokensByUserId(3L)).thenReturn(0);

        UserRoleResponseDto response = departmentService.updateUserRole(
                3L, new UserRoleUpdateDto(UserRole.ROLE_AUDITOR), "admin@company.com"
        );

        assertEquals(UserRole.ROLE_AUDITOR, response.role());
        assertFalse(response.refreshTokensRevoked());
    }

    @Test
    void shouldThrowWhenUserOrDepartmentMissing() {
        when(userRepository.findByEmail("missing@company.com")).thenReturn(Optional.empty());
        assertThrows(ResourceNotFoundException.class, () -> departmentService.getMyBudget("missing@company.com"));
    }

    @Test
    void shouldThrowNotFoundWhenUpdatingBudgetForMissingDepartment() {
        when(departmentRepository.findByIdWithPessimisticLock(99L)).thenReturn(Optional.empty());

        assertThrows(
                ResourceNotFoundException.class,
                () -> departmentService.updateAnnualBudget(
                        99L, new DepartmentBudgetUpdateDto(new BigDecimal("100000.00"))
                )
        );
        verify(departmentRepository, never()).save(any());
    }

    @Test
    void shouldUpdateUserProfileAndRevokeTokensWhenDeactivated() {
        User admin = User.builder()
                .id(1L)
                .email("admin@company.com")
                .role(UserRole.ROLE_PROCUREMENT_ADMIN)
                .isActive(true)
                .build();

        User target = User.builder()
                .id(2L)
                .email("old.user@company.com")
                .role(UserRole.ROLE_EMPLOYEE)
                .departmentId(1L)
                .isActive(true)
                .build();

        when(userRepository.findByEmail("admin@company.com")).thenReturn(Optional.of(admin));
        when(userRepository.findById(2L)).thenReturn(Optional.of(target));
        when(userRepository.findByEmail("new.user@company.com")).thenReturn(Optional.empty());
        when(departmentRepository.findById(2L)).thenReturn(Optional.of(Department.builder().id(2L).build()));
        when(userRepository.save(any(User.class))).thenAnswer(inv -> inv.getArgument(0));
        when(refreshTokenRepository.revokeAllActiveTokensByUserId(2L)).thenReturn(1);

        var request = new UserProfileUpdateDto("  NEW.USER@COMPANY.COM  ", 2L, false);
        departmentService.updateUserProfile(2L, request, "admin@company.com");

        assertFalse(target.getIsActive());
        assertEquals("new.user@company.com", target.getEmail());
        assertEquals(2L, target.getDepartmentId());
        verify(refreshTokenRepository).revokeAllActiveTokensByUserId(2L);
    }

    @Test
    void shouldRejectSelfDeactivationWithAccessDenied() {
        User admin = User.builder()
                .id(1L)
                .email("admin@company.com")
                .role(UserRole.ROLE_PROCUREMENT_ADMIN)
                .isActive(true)
                .build();

        when(userRepository.findByEmail("admin@company.com")).thenReturn(Optional.of(admin));
        when(userRepository.findById(1L)).thenReturn(Optional.of(admin));

        var request = new UserProfileUpdateDto("admin@company.com", null, false);

        assertThrows(
                AccessDeniedException.class,
                () -> departmentService.updateUserProfile(1L, request, "admin@company.com")
        );
        verify(refreshTokenRepository, never()).revokeAllActiveTokensByUserId(any());
    }
}