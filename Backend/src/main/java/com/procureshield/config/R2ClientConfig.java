package com.procureshield.config;

import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.client.config.ClientOverrideConfiguration;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import java.net.URI;
import java.time.Duration;

@Configuration
@RequiredArgsConstructor
@Slf4j
public class R2ClientConfig {

    private static final S3Configuration R2_S3_CONFIG = S3Configuration.builder()
            .pathStyleAccessEnabled(true)
            .build();

    private final R2StorageProperties r2Properties;

    @Bean
    public S3Client r2S3Client() {
        URI endpoint = resolveValidatedEndpoint();
        StaticCredentialsProvider credentialsProvider = buildCredentialsProvider();

        ClientOverrideConfiguration overrideConfig = ClientOverrideConfiguration.builder()
                .apiCallTimeout(Duration.ofSeconds(30))
                .apiCallAttemptTimeout(Duration.ofSeconds(10))
                .build();

        return S3Client.builder()
                .endpointOverride(endpoint)
                .region(Region.of("auto"))
                .credentialsProvider(credentialsProvider)
                .serviceConfiguration(R2_S3_CONFIG)
                .overrideConfiguration(overrideConfig)
                .build();
    }

    @Bean
    public S3Presigner r2S3Presigner() {
        URI endpoint = resolveValidatedEndpoint();
        StaticCredentialsProvider credentialsProvider = buildCredentialsProvider();

        return S3Presigner.builder()
                .endpointOverride(endpoint)
                .region(Region.of("auto"))
                .credentialsProvider(credentialsProvider)
                .serviceConfiguration(R2_S3_CONFIG)
                .build();
    }

    private URI resolveValidatedEndpoint() {
        String rawEndpoint = r2Properties.resolveEndpointUrl();
        URI endpoint = URI.create(rawEndpoint);
        if (endpoint.getScheme() == null || endpoint.getHost() == null) {
            throw new IllegalStateException("Invalid Cloudflare R2 endpoint URI: " + rawEndpoint);
        }
        if ("http".equalsIgnoreCase(endpoint.getScheme()) && !isLocalHost(endpoint.getHost())) {
            throw new IllegalStateException("Non-local R2 endpoint must use HTTPS: " + rawEndpoint);
        }
        return endpoint;
    }

    private StaticCredentialsProvider buildCredentialsProvider() {
        String accessKey = r2Properties.getAccessKey();
        String secretKey = r2Properties.getSecretKey();
        boolean hasAccess = accessKey != null && !accessKey.isBlank();
        boolean hasSecret = secretKey != null && !secretKey.isBlank();

        if (!hasAccess || !hasSecret) {
            log.warn("R2 credentials are not fully configured; using local fallback credentials");
            String effectiveAccess = hasAccess ? accessKey.trim() : "local-r2-access-key";
            String effectiveSecret = hasSecret ? secretKey.trim() : "local-r2-secret-key";
            return StaticCredentialsProvider.create(
                    AwsBasicCredentials.create(effectiveAccess, effectiveSecret)
            );
        }

        return StaticCredentialsProvider.create(
                AwsBasicCredentials.create(accessKey.trim(), secretKey.trim())
        );
    }

    private boolean isLocalHost(String host) {
        return "localhost".equalsIgnoreCase(host) || "127.0.0.1".equals(host);
    }
}