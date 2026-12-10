package com.procureshield.service.auth;

import com.procureshield.dto.LoginRequestDto;
import com.procureshield.dto.RefreshTokenRequestDto;
import com.procureshield.dto.RegisterRequestDto;
import com.procureshield.dto.RegisterResponseDto;
import com.procureshield.entity.RefreshToken;
import com.procureshield.entity.User;
import com.procureshield.entity.UserRole;
import com.procureshield.exception.DuplicateResourceException;
import com.procureshield.exception.InvalidTokenException;
import com.procureshield.exception.ResourceNotFoundException;
import com.procureshield.repository.DepartmentRepository;
import com.procureshield.repository.RefreshTokenRepository;
import com.procureshield.repository.UserRepository;
import com.procureshield.security.JwtTokenProvider;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.test.util.ReflectionTestUtils;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.LocalDateTime;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.lenient;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class AuthServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private DepartmentRepository departmentRepository;

    @Mock
    private RefreshTokenRepository refreshTokenRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @Mock
    private JwtTokenProvider jwtTokenProvider;

    @InjectMocks
    private AuthService authService;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(authService, "allowedEmailDomainsRaw", "procureshield.com,example.com");
        ReflectionTestUtils.setField(authService, "requireAdminApproval", false);
        ReflectionTestUtils.setField(
                authService,
                "blockedEmailDomains",
                List.of("gmail.com", "yahoo.com", "outlook.com", "hotmail.com")
        );
        ReflectionTestUtils.setField(authService, "refreshTokenExpirationMs", 604_800_000L);
    }

    @Test
    void shouldRegisterUserWithEmployeeRoleWhenRequestIsValid() {
        RegisterRequestDto request = new RegisterRequestDto(
                "Alex.Doe@ProcureShield.com",
                "StrongPass123!",
                "Alex Doe",
                1L
        );

        when(departmentRepository.existsById(1L)).thenReturn(true);
        when(userRepository.existsByEmail("alex.doe@procureshield.com")).thenReturn(false);
        when(passwordEncoder.encode("StrongPass123!")).thenReturn("$2a$12$encodedHash");
        when(userRepository.save(any(User.class))).thenAnswer(invocation -> {
            User u = invocation.getArgument(0);
            u.setId(42L);
            u.setCreatedAt(LocalDateTime.now());
            return u;
        });

        RegisterResponseDto response = authService.register(request);

        assertEquals(42L, response.userId());
        assertEquals("alex.doe@procureshield.com", response.email());
        assertEquals("Alex Doe", response.fullName());
        assertEquals(UserRole.ROLE_EMPLOYEE, response.role());
        assertTrue(response.isActive());
    }

    @Test
    void shouldThrowDuplicateExceptionWhenEmailAlreadyExists() {
        RegisterRequestDto request = new RegisterRequestDto(
                "existing@procureshield.com",
                "StrongPass123!",
                "Existing User",
                1L
        );

        when(departmentRepository.existsById(1L)).thenReturn(true);
        when(userRepository.existsByEmail("existing@procureshield.com")).thenReturn(true);

        assertThrows(DuplicateResourceException.class, () -> authService.register(request));
        verify(userRepository, never()).save(any());
    }

    @Test
    void shouldThrowNotFoundWhenDepartmentDoesNotExistOnRegister() {
        RegisterRequestDto request = new RegisterRequestDto(
                "user@procureshield.com",
                "StrongPass123!",
                "User",
                999L
        );

        when(departmentRepository.existsById(999L)).thenReturn(false);

        assertThrows(ResourceNotFoundException.class, () -> authService.register(request));
        verify(userRepository, never()).save(any());
    }

    @Test
    void shouldRejectBlockedPersonalEmailDomainOnRegister() {
        RegisterRequestDto request = new RegisterRequestDto(
                "user@gmail.com",
                "StrongPass123!",
                "User",
                1L
        );

        assertThrows(IllegalArgumentException.class, () -> authService.register(request));
        verify(userRepository, never()).save(any());
    }

    @Test
    void shouldLoginSuccessfullyWhenCredentialsAreValidAndResetLockoutState() {
        User user = User.builder()
                .id(10L)
                .email("buyer@procureshield.com")
                .passwordHash("$2a$12$storedHash")
                .fullName("Buyer One")
                .role(UserRole.ROLE_EMPLOYEE)
                .departmentId(1L)
                .isActive(true)
                .failedLoginAttempts(3)
                .lockedUntil(null)
                .build();

        when(userRepository.findByEmail("buyer@procureshield.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("CorrectPass123!", "$2a$12$storedHash")).thenReturn(true);
        when(jwtTokenProvider.generateAccessToken(user)).thenReturn("jwt-access-token");
        when(jwtTokenProvider.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(refreshTokenRepository.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));

        AuthService.LoginSession session = authService.loginWithRefreshCookie(
                new LoginRequestDto("buyer@procureshield.com", "CorrectPass123!")
        );

        assertNotNull(session.response());
        assertEquals("jwt-access-token", session.response().accessToken());
        assertNull(session.response().refreshToken());
        assertNotNull(session.refreshToken());
        assertEquals(0, user.getFailedLoginAttempts());
        assertNull(user.getLockedUntil());
        verify(userRepository, times(1)).save(user);
    }

    @Test
    void shouldLockAccountAfterFiveFailedLoginsAndThrowUniformAuthException() {
        User user = User.builder()
                .id(10L)
                .email("buyer@procureshield.com")
                .passwordHash("$2a$12$storedHash")
                .fullName("Buyer One")
                .role(UserRole.ROLE_EMPLOYEE)
                .departmentId(1L)
                .isActive(true)
                .failedLoginAttempts(4)
                .lockedUntil(null)
                .build();

        when(userRepository.findByEmail("buyer@procureshield.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.matches("WrongPass", "$2a$12$storedHash")).thenReturn(false);

        InvalidTokenException ex = assertThrows(
                InvalidTokenException.class,
                () -> authService.login(new LoginRequestDto("buyer@procureshield.com", "WrongPass"))
        );

        assertEquals("Invalid email or password", ex.getMessage());
        assertEquals(5, user.getFailedLoginAttempts());
        assertNotNull(user.getLockedUntil());
        verify(userRepository, times(1)).save(user);
    }

    @Test
    void shouldRotateRefreshTokenWhenValidAndNotExpired() throws Exception {
        String rawToken = "valid-raw-refresh-token";
        String tokenHash = sha256Hex(rawToken);
        UUID familyId = UUID.randomUUID();

        RefreshToken storedToken = RefreshToken.builder()
                .id(77L)
                .userId(10L)
                .familyId(familyId)
                .tokenHash(tokenHash)
                .expiresAt(LocalDateTime.now().plusHours(2))
                .revoked(false)
                .build();

        User user = User.builder()
                .id(10L)
                .email("buyer@procureshield.com")
                .fullName("Buyer One")
                .role(UserRole.ROLE_EMPLOYEE)
                .departmentId(1L)
                .isActive(true)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(storedToken));
        when(userRepository.findById(10L)).thenReturn(Optional.of(user));
        when(jwtTokenProvider.generateAccessToken(user)).thenReturn("rotated-access-token");
        when(jwtTokenProvider.getAccessTokenExpirationSeconds()).thenReturn(900L);
        when(refreshTokenRepository.save(any(RefreshToken.class))).thenAnswer(inv -> inv.getArgument(0));

        AuthService.RefreshSession session = authService.refreshWithToken(rawToken);

        assertTrue(storedToken.getRevoked());
        assertEquals("rotated-access-token", session.response().accessToken());
        assertNull(session.response().refreshToken());
        assertNotNull(session.refreshToken());
        verify(refreshTokenRepository, times(2)).save(any(RefreshToken.class));
    }

    @Test
    void shouldRevokeTokenFamilyAndThrowWhenRefreshTokenIsReused() throws Exception {
        String rawToken = "reused-refresh-token";
        String tokenHash = sha256Hex(rawToken);
        UUID familyId = UUID.randomUUID();

        RefreshToken revokedToken = RefreshToken.builder()
                .id(88L)
                .userId(10L)
                .familyId(familyId)
                .tokenHash(tokenHash)
                .expiresAt(LocalDateTime.now().plusHours(2))
                .revoked(true)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(revokedToken));
        lenient().when(refreshTokenRepository.revokeFamily(eq(familyId))).thenReturn(2);

        assertThrows(
                InvalidTokenException.class,
                () -> authService.refresh(new RefreshTokenRequestDto(rawToken))
        );
        verify(refreshTokenRepository, times(1)).revokeFamily(familyId);
        verify(jwtTokenProvider, never()).generateAccessToken(any());
    }

    private String sha256Hex(String value) throws Exception {
        MessageDigest digest = MessageDigest.getInstance("SHA-256");
        return HexFormat.of().formatHex(digest.digest(value.getBytes(StandardCharsets.UTF_8)));
    }
    @Test
    void shouldRejectExpiredRefreshToken() throws Exception {
        String rawToken = "expired-refresh-token";
        String tokenHash = sha256Hex(rawToken);
        RefreshToken expiredToken = RefreshToken.builder()
                .id(78L)
                .userId(10L)
                .familyId(UUID.randomUUID())
                .tokenHash(tokenHash)
                .expiresAt(LocalDateTime.now().minusMinutes(5))
                .revoked(false)
                .build();

        when(refreshTokenRepository.findByTokenHashForUpdate(tokenHash)).thenReturn(Optional.of(expiredToken));

        assertThrows(
                InvalidTokenException.class,
                () -> authService.refresh(new RefreshTokenRequestDto(rawToken))
        );
        verify(jwtTokenProvider, never()).generateAccessToken(any());
    }

    @Test
    void shouldRejectLoginWhenUserIsInactive() {
        User inactiveUser = User.builder()
                .id(11L)
                .email("inactive@procureshield.com")
                .passwordHash("$2a$12$storedHash")
                .fullName("Inactive User")
                .role(UserRole.ROLE_EMPLOYEE)
                .departmentId(1L)
                .isActive(false)
                .build();

        when(userRepository.findByEmail("inactive@procureshield.com")).thenReturn(Optional.of(inactiveUser));

        assertThrows(
                InvalidTokenException.class,
                () -> authService.login(new LoginRequestDto("inactive@procureshield.com", "CorrectPass123!"))
        );
    }
}