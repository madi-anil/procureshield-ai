package com.procureshield.controller;

import com.procureshield.dto.AuthTokenResponseDto;
import com.procureshield.dto.LoginRequestDto;
import com.procureshield.dto.RefreshTokenRequestDto;
import com.procureshield.dto.RegisterRequestDto;
import com.procureshield.dto.RegisterResponseDto;
import com.procureshield.dto.TokenRefreshResponseDto;
import com.procureshield.service.auth.AuthService;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseCookie;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.CookieValue;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.time.Duration;
import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/v1/auth")
@RequiredArgsConstructor
public class AuthController {

public static final String REFRESH_COOKIE_NAME = "ps_refresh";
private static final String REFRESH_COOKIE_PATH = "/api/v1/auth";

private final AuthService authService;

@Value("${procureshield.auth.cookie-secure:true}")
private boolean cookieSecure;

@Value("${procureshield.jwt.refresh-token-expiration-ms:604800000}")
private long refreshTokenExpirationMs;

@PostMapping("/register")
public ResponseEntity<RegisterResponseDto> register(@Valid @RequestBody RegisterRequestDto request) {
    RegisterResponseDto created = authService.register(request);
    return ResponseEntity.status(HttpStatus.CREATED).body(created);
}

@PostMapping("/login")
public ResponseEntity<AuthTokenResponseDto> login(
        @Valid @RequestBody LoginRequestDto request,
        HttpServletResponse response
) {
    AuthService.LoginSession session = authService.loginWithRefreshCookie(request);
    addRefreshCookie(response, session.refreshToken());
    return ResponseEntity.ok(session.response());
}

    @PostMapping("/forgot-password")
    public ResponseEntity<Map<String, String>> forgotPassword(
            @RequestBody(required = false) Map<String, String> request
    ) {
    String email = (request != null && request.get("email") != null)
            ? request.get("email").trim()
            : "";
    String targetLabel = email.isBlank() ? "your corporate email address" : email;
    return ResponseEntity.ok(
            Map.of(
                    "status", "ACCEPTED",
                    "message",
                    "If an active account exists for " + targetLabel
                            + ", password reset instructions have been queued by your administrator."
            )
    );
}

@PostMapping("/refresh")
public ResponseEntity<TokenRefreshResponseDto> refresh(
        @CookieValue(name = REFRESH_COOKIE_NAME, required = false) String cookieRefreshToken,
        @RequestBody(required = false) RefreshTokenRequestDto request,
        HttpServletResponse response
) {
    String rawToken = (cookieRefreshToken != null && !cookieRefreshToken.isBlank())
            ? cookieRefreshToken
            : (request != null ? request.refreshToken() : null);

    AuthService.RefreshSession session = authService.refreshWithToken(rawToken);
    addRefreshCookie(response, session.refreshToken());
    return ResponseEntity.ok(session.response());
}

@GetMapping("/admin/pending-resets")
public ResponseEntity<List<String>> pendingResets() {
    return ResponseEntity.ok(authService.getPendingPasswordResets());
}

@PostMapping("/admin/approve-reset")
public ResponseEntity<Map<String, String>> approveReset(@RequestBody Map<String, String> body) {
    String email = body != null ? body.get("email") : "";
    String password = body != null ? body.get("newPassword") : "";
    String appliedPassword = authService.approvePasswordReset(email, password);
    return ResponseEntity.ok(
            Map.of(
                    "status", "APPROVED",
                    "email", email == null ? "" : email.trim(),
                    "appliedPassword", appliedPassword
            )
    );
}
@PostMapping("/logout")
public ResponseEntity<Void> logout(
        @CookieValue(name = REFRESH_COOKIE_NAME, required = false) String cookieRefreshToken,
        @RequestBody(required = false) RefreshTokenRequestDto request,
        HttpServletResponse response
) {
    String rawToken = (cookieRefreshToken != null && !cookieRefreshToken.isBlank())
            ? cookieRefreshToken
            : (request != null ? request.refreshToken() : null);

    authService.logout(rawToken);
    clearRefreshCookie(response);
    return ResponseEntity.noContent().build();
}

private void addRefreshCookie(HttpServletResponse response, String refreshToken) {
    ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, refreshToken)
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Strict")
            .path(REFRESH_COOKIE_PATH)
            .maxAge(Duration.ofMillis(Math.max(0L, refreshTokenExpirationMs)))
            .build();
    response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
}

private void clearRefreshCookie(HttpServletResponse response) {
    ResponseCookie cookie = ResponseCookie.from(REFRESH_COOKIE_NAME, "")
            .httpOnly(true)
            .secure(cookieSecure)
            .sameSite("Strict")
            .path(REFRESH_COOKIE_PATH)
            .maxAge(Duration.ZERO)
            .build();
    response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString());
}
}
