package com.procureshield.service.auth;

import com.procureshield.dto.AuthTokenResponseDto;
import com.procureshield.dto.LoginRequestDto;
import com.procureshield.dto.RefreshTokenRequestDto;
import com.procureshield.dto.RegisterRequestDto;
import com.procureshield.dto.RegisterResponseDto;
import com.procureshield.dto.TokenRefreshResponseDto;
import com.procureshield.dto.UserSummaryDto;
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
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Locale;
import java.util.UUID;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

@Service
@RequiredArgsConstructor
@Slf4j
public class AuthService {

    private static final String UNIFORM_AUTH_FAILURE_MESSAGE = "Invalid email or password";
    private static final String DUMMY_BCRYPT_HASH =
            "$2a$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW";
    private static final int MAX_FAILED_LOGIN_ATTEMPTS = 5;
    private static final long LOCK_DURATION_MINUTES = 15L;
    private static final SecureRandom SECURE_RANDOM = new SecureRandom();
    private static final Set<String> PENDING_RESET_EMAILS = ConcurrentHashMap.newKeySet();

    private final UserRepository userRepository;
    private final DepartmentRepository departmentRepository;
    private final RefreshTokenRepository refreshTokenRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtTokenProvider jwtTokenProvider;

    @Value("${procureshield.auth.allowed-email-domains}")
    private String allowedEmailDomainsRaw;

    @Value("${procureshield.auth.require-admin-approval:true}")
    private boolean requireAdminApproval;

    @Value("${procureshield.auth.blocked-email-domains:gmail.com,yahoo.com,outlook.com,hotmail.com,icloud.com,proton.me}")
    private List<String> blockedEmailDomains;

    @Value("${procureshield.jwt.refresh-token-expiration-ms:604800000}")
    private long refreshTokenExpirationMs;

    public record LoginSession(AuthTokenResponseDto response, String refreshToken) {
    }

    public record RefreshSession(TokenRefreshResponseDto response, String refreshToken) {
    }

    @Transactional
    public RegisterResponseDto register(RegisterRequestDto request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);

        validateCorporateEmail(normalizedEmail);

        if (request.departmentId() != null && !departmentRepository.existsById(request.departmentId())) {
            throw new ResourceNotFoundException("Department not found with id: " + request.departmentId());
        }

        if (userRepository.existsByEmail(normalizedEmail)) {
            throw new DuplicateResourceException("An account with this email already exists");
        }

        boolean activeOnRegistration = !requireAdminApproval;

        User user = User.builder()
                .email(normalizedEmail)
                .passwordHash(passwordEncoder.encode(request.password()))
                .fullName(request.fullName().trim())
                .departmentId(request.departmentId())
                .role(UserRole.ROLE_EMPLOYEE)
                .isActive(activeOnRegistration)
                .failedLoginAttempts(0)
                .lockedUntil(null)
                .build();

        User saved = userRepository.save(user);
        log.info(
                "Registered new employee userId={}, requireAdminApproval={}, isActive={}",
                saved.getId(),
                requireAdminApproval,
                saved.getIsActive()
        );

        return new RegisterResponseDto(
                saved.getId(),
                saved.getEmail(),
                saved.getFullName(),
                saved.getRole(),
                saved.getDepartmentId(),
                null,
                saved.getIsActive(),
                saved.getCreatedAt()
        );
    }

    @Transactional(noRollbackFor = InvalidTokenException.class)
    public LoginSession loginWithRefreshCookie(LoginRequestDto request) {
        String normalizedEmail = request.email().trim().toLowerCase(Locale.ROOT);
        LocalDateTime now = LocalDateTime.now();

        User user = userRepository.findByEmail(normalizedEmail).orElse(null);
        if (user == null) {
            passwordEncoder.matches(request.password(), DUMMY_BCRYPT_HASH);
            log.warn("Login failed for unknown email attempt");
            throw new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE);
        }

        if (!Boolean.TRUE.equals(user.getIsActive())) {
            log.warn("Login rejected for inactive account userId={}", user.getId());
            throw new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE);
        }

        if (user.getLockedUntil() != null && user.getLockedUntil().isAfter(now)) {
            log.warn("Login rejected for locked account userId={}, lockedUntil={}", user.getId(), user.getLockedUntil());
            throw new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE);
        }

        if (!passwordEncoder.matches(request.password(), user.getPasswordHash())) {
            int attempts = (user.getFailedLoginAttempts() == null ? 0 : user.getFailedLoginAttempts()) + 1;
            user.setFailedLoginAttempts(attempts);
            if (attempts >= MAX_FAILED_LOGIN_ATTEMPTS) {
                user.setLockedUntil(now.plusMinutes(LOCK_DURATION_MINUTES));
                log.warn(
                        "Account locked after {} failed attempts for userId={}, lockedUntil={}",
                        attempts,
                        user.getId(),
                        user.getLockedUntil()
                );
            } else {
                log.warn("Failed login attempt {} for userId={}", attempts, user.getId());
            }
            userRepository.save(user);
            throw new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE);
        }

        if ((user.getFailedLoginAttempts() != null && user.getFailedLoginAttempts() > 0) || user.getLockedUntil() != null) {
            user.setFailedLoginAttempts(0);
            user.setLockedUntil(null);
            userRepository.save(user);
        }

        String accessToken = jwtTokenProvider.generateAccessToken(user);
        UUID familyId = UUID.randomUUID();
        String rawRefreshToken = issueRefreshToken(user.getId(), familyId, now);

        UserSummaryDto summary = new UserSummaryDto(
                user.getId(),
                user.getEmail(),
                user.getFullName(),
                user.getRole(),
                user.getDepartmentId(),
                null
        );

        AuthTokenResponseDto dto = new AuthTokenResponseDto(
                "Bearer",
                accessToken,
                null,
                jwtTokenProvider.getAccessTokenExpirationSeconds(),
                summary
        );
        return new LoginSession(dto, rawRefreshToken);
    }

    @Transactional(noRollbackFor = InvalidTokenException.class)
    public AuthTokenResponseDto login(LoginRequestDto request) {
        return loginWithRefreshCookie(request).response();
    }

    @Transactional(noRollbackFor = InvalidTokenException.class)
    public RefreshSession refreshWithToken(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            throw new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE);
        }

        String providedHash = hashToken(rawRefreshToken.trim());
        LocalDateTime now = LocalDateTime.now();

        RefreshToken storedToken = refreshTokenRepository.findByTokenHashForUpdate(providedHash)
                .orElseThrow(() -> new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE));

        if (Boolean.TRUE.equals(storedToken.getRevoked())) {
            int revokedCount = refreshTokenRepository.revokeFamily(storedToken.getFamilyId());
            log.warn(
                    "Refresh token reuse detected for tokenId={}, familyId={}, userId={}; revoked {} tokens in family",
                    storedToken.getId(),
                    storedToken.getFamilyId(),
                    storedToken.getUserId(),
                    revokedCount
            );
            throw new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE);
        }

        if (storedToken.getExpiresAt().isBefore(now)) {
            storedToken.setRevoked(true);
            refreshTokenRepository.save(storedToken);
            refreshTokenRepository.revokeFamily(storedToken.getFamilyId());
            log.warn("Expired refresh token presented for tokenId={}, familyId={}", storedToken.getId(), storedToken.getFamilyId());
            throw new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE);
        }

        User user = userRepository.findById(storedToken.getUserId()).orElse(null);
        if (user == null || !Boolean.TRUE.equals(user.getIsActive())) {
            refreshTokenRepository.revokeFamily(storedToken.getFamilyId());
            log.warn(
                    "Refresh rejected for missing or inactive userId={}, familyId={}",
                    storedToken.getUserId(),
                    storedToken.getFamilyId()
            );
            throw new InvalidTokenException(UNIFORM_AUTH_FAILURE_MESSAGE);
        }

        storedToken.setRevoked(true);
        refreshTokenRepository.save(storedToken);

        String newAccessToken = jwtTokenProvider.generateAccessToken(user);
        String newRefreshToken = issueRefreshToken(user.getId(), storedToken.getFamilyId(), now);

        TokenRefreshResponseDto dto = new TokenRefreshResponseDto(
                newAccessToken,
                null,
                jwtTokenProvider.getAccessTokenExpirationSeconds()
        );
        return new RefreshSession(dto, newRefreshToken);
    }

    @Transactional(noRollbackFor = InvalidTokenException.class)
    public TokenRefreshResponseDto refresh(RefreshTokenRequestDto request) {
        return refreshWithToken(request != null ? request.refreshToken() : null).response();
    }

    @Transactional
    public void logout(String rawRefreshToken) {
        if (rawRefreshToken == null || rawRefreshToken.isBlank()) {
            return;
        }
        String tokenHash = hashToken(rawRefreshToken.trim());
        refreshTokenRepository.findByTokenHash(tokenHash)
                .ifPresent(token -> refreshTokenRepository.revokeFamily(token.getFamilyId()));
    }

    @Transactional
    public void unlockUser(Long userId) {
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id: " + userId));
        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepository.save(user);
        log.info("Unlocked account for userId={}", userId);
    }

    @Scheduled(cron = "0 30 3 * * *")
    @Transactional
    public void purgeExpiredRefreshTokens() {
        LocalDateTime cutoff = LocalDateTime.now().minusDays(1);
        int deleted = refreshTokenRepository.deleteExpiredBefore(cutoff);
        if (deleted > 0) {
            log.info("Purged {} expired refresh tokens older than {}", deleted, cutoff);
        }
    }

    private void validateCorporateEmail(String normalizedEmail) {
        int atIndex = normalizedEmail.indexOf('@');
        if (atIndex <= 0 || atIndex == normalizedEmail.length() - 1) {
            throw new IllegalArgumentException("Invalid email address");
        }
        String domain = normalizedEmail.substring(atIndex + 1).trim().toLowerCase(Locale.ROOT);

        List<String> allowedDomains = Arrays.stream(allowedEmailDomainsRaw.split(","))
                .map(String::trim)
                .map(s -> s.toLowerCase(Locale.ROOT))
                .filter(s -> !s.isEmpty())
                .toList();

        if (allowedDomains.isEmpty()) {
            throw new IllegalStateException("procureshield.auth.allowed-email-domains must contain at least one domain");
        }

        if (!allowedDomains.contains(domain)) {
            throw new IllegalArgumentException("Registration is restricted to approved corporate email domains");
        }

        if (blockedEmailDomains != null && blockedEmailDomains.stream()
                .map(String::trim)
                .map(s -> s.toLowerCase(Locale.ROOT))
                .anyMatch(domain::equals)) {
            throw new IllegalArgumentException("Personal email domains are not allowed; use a corporate email address");
        }
    }

    private String issueRefreshToken(Long userId, UUID familyId, LocalDateTime now) {
        byte[] randomBytes = new byte[32];
        SECURE_RANDOM.nextBytes(randomBytes);
        String rawToken = Base64.getUrlEncoder().withoutPadding().encodeToString(randomBytes);
        long expirationSeconds = Math.max(1L, refreshTokenExpirationMs / 1000L);

        RefreshToken tokenEntity = RefreshToken.builder()
                .userId(userId)
                .familyId(familyId)
                .tokenHash(hashToken(rawToken))
                .expiresAt(now.plusSeconds(expirationSeconds))
                .revoked(false)
                .build();

        refreshTokenRepository.save(tokenEntity);
        return rawToken;
    }

    private String hashToken(String rawToken) {
        try {
            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            byte[] hashBytes = digest.digest(rawToken.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(hashBytes);
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException("SHA-256 algorithm not available", ex);
        }
    }

public String requestPasswordReset(String rawEmail) {
    String normalizedEmail = rawEmail == null ? "" : rawEmail.trim().toLowerCase(Locale.ROOT);
    if (!normalizedEmail.isBlank()) {
        if (!normalizedEmail.isBlank()) {
        PENDING_RESET_EMAILS.add(normalizedEmail);
        userRepository.findByEmail(normalizedEmail)
                .ifPresentOrElse(
                        u -> log.info("Password reset queued for userId={} ({})", u.getId(), normalizedEmail),
                        () -> log.info("Password reset queued for email={}", normalizedEmail)
                );
    }
    }
    String targetLabel = normalizedEmail.isBlank() ? "your corporate email address" : normalizedEmail;
    return "If an active account exists for " + targetLabel
            + ", password reset instructions have been queued by your administrator.";
}

public List<String> getPendingPasswordResets() {
    return List.copyOf(PENDING_RESET_EMAILS);
}

@Transactional
public String approvePasswordReset(String rawEmail, String rawNewPassword) {
    String normalizedEmail = rawEmail == null ? "" : rawEmail.trim().toLowerCase(Locale.ROOT);
    String effectivePassword = (rawNewPassword == null || rawNewPassword.isBlank())
            ? "ProcureShield@123"
            : rawNewPassword.trim();
    userRepository.findByEmail(normalizedEmail).ifPresent(user -> {
        user.setPasswordHash(passwordEncoder.encode(effectivePassword));
        user.setFailedLoginAttempts(0);
        user.setLockedUntil(null);
        userRepository.save(user);
    });
    PENDING_RESET_EMAILS.remove(normalizedEmail);
    return effectivePassword;
}
}