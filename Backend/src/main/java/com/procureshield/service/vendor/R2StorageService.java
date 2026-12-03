package com.procureshield.service.vendor;

import com.procureshield.config.R2StorageProperties;
import jakarta.annotation.PostConstruct;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import software.amazon.awssdk.core.ResponseBytes;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectResponse;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedGetObjectRequest;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.Duration;
import java.time.Instant;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;

@Service
@RequiredArgsConstructor
@Slf4j
public class R2StorageService {

    private static final long MAX_PDF_BYTES = 10L * 1024 * 1024;   // 10 MB
    private static final long MAX_LOGO_BYTES = 2L * 1024 * 1024;   // 2 MB
    private static final Set<String> ALLOWED_LOGO_TYPES = Set.of("image/png", "image/jpeg");
    private static final byte[] PNG_MAGIC = new byte[]{
            (byte) 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A
    };
    private static final Duration PRESIGNED_TTL = Duration.ofMinutes(15);
    private static final String LOCAL_KEY_PREFIX = "local://";

    private final S3Client s3Client;
    private final S3Presigner s3Presigner;
    private final R2StorageProperties r2Properties;

    private Path localFallbackRoot;

    @PostConstruct
    void initLocalFallback() {
        this.localFallbackRoot = Paths.get(System.getProperty("java.io.tmpdir"), "procureshield-local-storage")
                .toAbsolutePath()
                .normalize();
    }

    public String uploadCompliancePdf(Long productId, String docType, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Uploaded PDF file must not be empty.");
        }
        if (file.getSize() > MAX_PDF_BYTES) {
            throw new IllegalArgumentException("Compliance PDF exceeds maximum size of 10 MB.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to read uploaded PDF bytes.", ex);
        }

        validatePdfBytes(bytes);

        String sanitizedType = docType == null
                ? "sla"
                : docType.toLowerCase(Locale.ROOT).replaceAll("[^a-z0-9_-]", "");
        if (sanitizedType.isBlank()) {
            sanitizedType = "sla";
        }
        String objectKey = String.format("products/%d/%s-%s.pdf", productId, sanitizedType, UUID.randomUUID());

        if (!isR2Configured()) {
            return writeLocalFallback(objectKey, bytes);
        }

        try {
            PutObjectRequest request = PutObjectRequest.builder()
                    .bucket(r2Properties.getBucketName())
                    .key(objectKey)
                    .contentType("application/pdf")
                    .contentDisposition("attachment")
                    .build();

            s3Client.putObject(request, RequestBody.fromBytes(bytes));
            log.info("Uploaded compliance PDF to R2: productId={}, docType={}, key={}",
                    productId, sanitizedType, objectKey);
            return objectKey;
        } catch (SdkClientException ex) {
            log.warn("R2 upload failed for productId={}, falling back to local storage: {}",
                    productId, ex.getMessage());
            return writeLocalFallback(objectKey, bytes);
        }
    }

    public String uploadLogo(Long productId, MultipartFile file) {
        if (file == null || file.isEmpty()) {
            throw new IllegalArgumentException("Logo file must not be empty.");
        }
        if (file.getSize() > MAX_LOGO_BYTES) {
            throw new IllegalArgumentException("Logo image exceeds maximum size of 2 MB.");
        }
        String contentType = file.getContentType();
        if (contentType == null || !ALLOWED_LOGO_TYPES.contains(contentType.toLowerCase(Locale.ROOT))) {
            throw new IllegalArgumentException("Logo must be PNG or JPEG.");
        }

        byte[] bytes;
        try {
            bytes = file.getBytes();
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to read uploaded logo bytes.", ex);
        }

        String normalizedType = contentType.toLowerCase(Locale.ROOT);
        validateLogoBytes(bytes, normalizedType);

        String ext = "image/png".equals(normalizedType) ? "png" : "jpg";
        String objectKey = String.format("products/%d/logo-%s.%s", productId, UUID.randomUUID(), ext);

        if (!isR2Configured()) {
            return writeLocalFallback(objectKey, bytes);
        }

        try {
            PutObjectRequest request = PutObjectRequest.builder()
                    .bucket(r2Properties.getBucketName())
                    .key(objectKey)
                    .contentType(normalizedType)
                    .contentDisposition("attachment")
                    .build();

            s3Client.putObject(request, RequestBody.fromBytes(bytes));
            return objectKey;
        } catch (SdkClientException ex) {
            log.warn("R2 logo upload failed for productId={}, falling back to local storage: {}",
                    productId, ex.getMessage());
            return writeLocalFallback(objectKey, bytes);
        }
    }

    public byte[] downloadObjectBytes(String objectKey) {
        if (objectKey != null && objectKey.startsWith(LOCAL_KEY_PREFIX)) {
            return readLocalFallback(objectKey);
        }

        if (!isR2Configured()) {
            throw new IllegalStateException("Cloudflare R2 credentials are not configured.");
        }

        try {
            GetObjectRequest getRequest = GetObjectRequest.builder()
                    .bucket(r2Properties.getBucketName())
                    .key(objectKey)
                    .build();

            ResponseBytes<GetObjectResponse> objectBytes = s3Client.getObjectAsBytes(getRequest);
            return objectBytes.asByteArray();
        } catch (SdkClientException ex) {
            if (existsLocally(objectKey)) {
                return readLocalFallback(LOCAL_KEY_PREFIX + objectKey);
            }
            throw ex;
        }
    }

    public PresignedUrlResult generatePresignedGetUrl(String objectKey) {
        if (objectKey != null && objectKey.startsWith(LOCAL_KEY_PREFIX)) {
            resolveLocalPath(objectKey);
            return new PresignedUrlResult("/api/v1/products/assets/local-fallback", Instant.now().plus(PRESIGNED_TTL));
        }

        if (!isR2Configured()) {
            throw new IllegalStateException("Cloudflare R2 credentials are not configured.");
        }

        GetObjectRequest getObjectRequest = GetObjectRequest.builder()
                .bucket(r2Properties.getBucketName())
                .key(objectKey)
                .build();

        GetObjectPresignRequest presignRequest = GetObjectPresignRequest.builder()
                .signatureDuration(PRESIGNED_TTL)
                .getObjectRequest(getObjectRequest)
                .build();

        PresignedGetObjectRequest presigned = s3Presigner.presignGetObject(presignRequest);
        return new PresignedUrlResult(presigned.url().toString(), Instant.now().plus(PRESIGNED_TTL));
    }

    private void validatePdfBytes(byte[] bytes) {
        if (!hasPdfMagicHeader(bytes)) {
            throw new IllegalArgumentException("Invalid file format: file must be a valid PDF.");
        }
        try (PDDocument document = Loader.loadPDF(bytes)) {
            if (document.isEncrypted()) {
                throw new IllegalArgumentException("Encrypted PDFs are not supported for compliance upload.");
            }
        } catch (IOException ex) {
            throw new IllegalArgumentException("Invalid or corrupted PDF file.", ex);
        }
    }

    private void validateLogoBytes(byte[] bytes, String contentType) {
        boolean headerValid = "image/png".equals(contentType) ? hasPngMagicHeader(bytes) : hasJpegMagicHeader(bytes);
        if (!headerValid) {
            throw new IllegalArgumentException("Invalid image signature: file content does not match declared image type.");
        }

        try {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(bytes));
            if (image == null || image.getWidth() <= 0 || image.getHeight() <= 0) {
                throw new IllegalArgumentException("Invalid or corrupted image content.");
            }
        } catch (IOException ex) {
            throw new IllegalArgumentException("Unable to decode image content.", ex);
        }
    }

    private boolean hasPngMagicHeader(byte[] bytes) {
        if (bytes.length < PNG_MAGIC.length) {
            return false;
        }
        for (int i = 0; i < PNG_MAGIC.length; i++) {
            if (bytes[i] != PNG_MAGIC[i]) {
                return false;
            }
        }
        return true;
    }

    private boolean hasJpegMagicHeader(byte[] bytes) {
        return bytes.length >= 3
                && (bytes[0] & 0xFF) == 0xFF
                && (bytes[1] & 0xFF) == 0xD8
                && (bytes[2] & 0xFF) == 0xFF;
    }

    private boolean isR2Configured() {
        return hasText(r2Properties.getAccessKey())
                && hasText(r2Properties.getSecretKey())
                && hasText(r2Properties.getBucketName())
                && (hasText(r2Properties.getEndpointUrl()) || hasText(r2Properties.getAccountId()));
    }

    private boolean hasText(String value) {
        if (value == null || value.isBlank()) {
            return false;
        }
        String lower = value.trim().toLowerCase(Locale.ROOT);
        return !lower.contains("your-") && !lower.contains("placeholder") && !lower.contains("change-me");
    }

    private String writeLocalFallback(String objectKey, byte[] bytes) {
        try {
            Path target = resolveLocalPath(objectKey);
            Files.createDirectories(target.getParent());
            Files.write(target, bytes);
            log.info("Stored SLA/asset locally in fallback storage: key={}, path={}", objectKey, target);
            return LOCAL_KEY_PREFIX + objectKey;
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to write file to local fallback storage.", ex);
        }
    }

    private byte[] readLocalFallback(String keyWithOrWithoutPrefix) {
        try {
            Path target = resolveLocalPath(keyWithOrWithoutPrefix);
            return Files.readAllBytes(target);
        } catch (IOException ex) {
            throw new IllegalStateException("Failed to read file from local fallback storage.", ex);
        }
    }

    private boolean existsLocally(String objectKey) {
        if (objectKey == null || objectKey.isBlank()) {
            return false;
        }
        return Files.exists(resolveLocalPath(objectKey));
    }

    private Path resolveLocalPath(String keyWithOrWithoutPrefix) {
        Path root = this.localFallbackRoot;
        if (root == null) {
            root = Paths.get(System.getProperty("java.io.tmpdir"), "procureshield-local-storage")
                    .toAbsolutePath()
                    .normalize();
        }
        String stripped = keyWithOrWithoutPrefix.startsWith(LOCAL_KEY_PREFIX)
                ? keyWithOrWithoutPrefix.substring(LOCAL_KEY_PREFIX.length())
                : keyWithOrWithoutPrefix;
        String normalizedRelative = stripped.replace('\\', '/').replaceAll("^/+", "");
        Path resolved = root.resolve(normalizedRelative).normalize();
        if (!resolved.startsWith(root)) {
            throw new IllegalArgumentException("Invalid storage key path.");
        }
        return resolved;
    }

    private boolean hasPdfMagicHeader(byte[] bytes) {
        if (bytes.length < 5) {
            return false;
        }
        String header = new String(bytes, 0, 5, StandardCharsets.US_ASCII);
        return "%PDF-".equals(header);
    }

    public record PresignedUrlResult(String url, Instant expiresAt) {
    }
}