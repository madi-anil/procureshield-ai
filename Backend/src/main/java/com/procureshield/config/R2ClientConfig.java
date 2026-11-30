package com.procureshield.config;

import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

import java.net.URI;

@Configuration
@RequiredArgsConstructor
public class R2ClientConfig {

    private final R2StorageProperties r2Properties;

    @Bean
    public S3Client r2S3Client() {
        String accessKey = (r2Properties.getAccessKey() != null && !r2Properties.getAccessKey().isBlank()) ? r2Properties.getAccessKey() : "placeholder";
        String secretKey = (r2Properties.getSecretKey() != null && !r2Properties.getSecretKey().isBlank()) ? r2Properties.getSecretKey() : "placeholder";
        URI endpoint = URI.create(r2Properties.resolveEndpointUrl());

        return S3Client.builder()
                .endpointOverride(endpoint)
                .region(Region.of("auto"))
                .credentialsProvider(StaticCredentialsProvider.create(
                        AwsBasicCredentials.create(accessKey, secretKey)))
                .serviceConfiguration(S3Configuration.builder()
                        .pathStyleAccessEnabled(true)
                        .build())
                .build();
    }

    @Bean
    public S3Presigner r2S3Presigner() {
        String accessKey = (r2Properties.getAccessKey() != null && !r2Properties.getAccessKey().isBlank()) ? r2Properties.getAccessKey() : "placeholder";
        String secretKey = (r2Properties.getSecretKey() != null && !r2Properties.getSecretKey().isBlank()) ? r2Properties.getSecretKey() : "placeholder";
        URI endpoint = URI.create(r2Properties.resolveEndpointUrl());

        return S3Presigner.builder()
                .endpointOverride(endpoint)
                .region(Region.of("auto"))
                .credentialsProvider(StaticCredentialsProvider.create(
                        AwsBasicCredentials.create(accessKey, secretKey)))
                .serviceConfiguration(S3Configuration.builder()
                        .pathStyleAccessEnabled(true)
                        .build())
                .build();
    }
}