package com.procureshield.service.noc;

import com.procureshield.entity.GovernanceAlertState;
import com.procureshield.entity.NocHealthCheck;
import com.procureshield.entity.Product;
import com.procureshield.repository.GovernanceAlertStateRepository;
import com.procureshield.repository.NocHealthCheckRepository;
import com.procureshield.repository.ProductRepository;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.time.Instant;
import java.util.List;

@Component
@RequiredArgsConstructor
@Slf4j
public class NocHealthCheckScheduler {

    private static final int CONSECUTIVE_FAILURE_LIMIT = 3;

    private final ProductRepository productRepository;
    private final NocHealthCheckRepository nocHealthCheckRepository;
    private final GovernanceAlertStateRepository alertStateRepository;

    private final HttpClient httpClient = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .build();

    @Scheduled(fixedDelayString = "${procureshield.noc.poll-interval-ms:300000}")
    @Transactional
    public void runHealthChecks() {
        List<Product> products = productRepository.findAll();
        for (Product product : products) {
            if (Boolean.FALSE.equals(product.getIsActive())) {
                continue;
            }
            String healthUrl = resolveHealthUrl(product);
            if (healthUrl == null || healthUrl.isBlank()) {
                continue;
            }
            probeEndpoint(product, healthUrl);
        }
    }

    protected NocHealthCheck probeEndpoint(Product product, String targetUrl) {
        long startNs = System.nanoTime();
        Instant now = Instant.now();
        Integer statusCode = null;
        boolean healthy = false;
        String errorDetail = null;

        try {
            HttpRequest request = HttpRequest.newBuilder()
                    .uri(URI.create(targetUrl))
                    .timeout(Duration.ofSeconds(4))
                    .GET()
                    .build();
            HttpResponse<Void> response = httpClient.send(request, HttpResponse.BodyHandlers.discarding());
            statusCode = response.statusCode();
            healthy = statusCode >= 200 && statusCode < 400;
            if (!healthy) {
                errorDetail = "Unexpected HTTP status: " + statusCode;
            }
        } catch (Exception ex) {
            errorDetail = ex.getMessage();
            log.debug("NOC probe failed for productId={} url={}: {}", product.getId(), targetUrl, ex.getMessage());
        }

        long latencyMs = Math.max(0L, (System.nanoTime() - startNs) / 1_000_000L);

        NocHealthCheck saved = nocHealthCheckRepository.save(NocHealthCheck.builder()
                .product(product)
                .targetUrl(targetUrl)
                .statusCode(statusCode)
                .latencyMs(latencyMs)
                .isHealthy(healthy)
                .errorDetail(errorDetail)
                .recordedAt(now)
                .build());

        List<NocHealthCheck> recent = nocHealthCheckRepository.findTop5ByProductIdOrderByRecordedAtDesc(product.getId());
        long consecutiveFailures = recent.stream()
                .limit(CONSECUTIVE_FAILURE_LIMIT)
                .takeWhile(c -> Boolean.FALSE.equals(c.getIsHealthy()))
                .count();

        if (consecutiveFailures >= CONSECUTIVE_FAILURE_LIMIT) {
            String incidentKey = "NOC_DOWN_" + recent.get(0).getId();
            if (alertStateRepository.findByProductIdAndAlertKey(product.getId(), incidentKey).isEmpty()) {
                alertStateRepository.save(GovernanceAlertState.builder()
                        .product(product)
                        .alertKey(incidentKey)
                        .alertType("NOC_SLA_BREACH")
                        .lastTriggeredAt(now)
                        .build());
            }
        }

        return saved;
    }

    private String resolveHealthUrl(Product product) {
        String url = product.getLogoR2Url();
        return (url != null && (url.startsWith("https://") || url.startsWith("http://"))) ? url : null;
    }
}