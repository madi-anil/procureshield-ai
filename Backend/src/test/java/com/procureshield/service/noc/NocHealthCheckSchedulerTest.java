package com.procureshield.service.noc;

import com.procureshield.entity.GovernanceAlertState;
import com.procureshield.entity.NocHealthCheck;
import com.procureshield.entity.Product;
import com.procureshield.repository.GovernanceAlertStateRepository;
import com.procureshield.repository.NocHealthCheckRepository;
import com.procureshield.repository.ProductRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.test.util.ReflectionTestUtils;

import java.io.IOException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Instant;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class NocHealthCheckSchedulerTest {

    @Mock
    private ProductRepository productRepository;

    @Mock
    private NocHealthCheckRepository nocHealthCheckRepository;

    @Mock
    private GovernanceAlertStateRepository alertStateRepository;

    @Mock
    private HttpClient httpClient;

    @Mock
    private HttpResponse<Void> httpResponse;

    private NocHealthCheckScheduler scheduler;

    @BeforeEach
    void setUp() {
        scheduler = new NocHealthCheckScheduler(
                productRepository,
                nocHealthCheckRepository,
                alertStateRepository
        );
        ReflectionTestUtils.setField(scheduler, "httpClient", httpClient);
    }

    @Test
    void runHealthChecks_skipsInactiveAndInvalidUrlProducts() {
        Product inactive = Product.builder()
                .id(1L)
                .productName("Inactive Tool")
                .isActive(false)
                .logoR2Url("https://example.com/health")
                .build();
        Product noUrl = Product.builder()
                .id(2L)
                .productName("No URL Tool")
                .isActive(true)
                .logoR2Url("r2://bucket/logo.png")
                .build();

        when(productRepository.findAll()).thenReturn(List.of(inactive, noUrl));

        scheduler.runHealthChecks();

        verifyNoInteractions(httpClient, nocHealthCheckRepository, alertStateRepository);
    }

    @Test
    void runHealthChecks_probesActiveHealthyProduct() throws Exception {
        Product active = Product.builder()
                .id(10L)
                .productName("Healthy AI")
                .isActive(true)
                .logoR2Url("https://status.example.com/ok")
                .build();

        when(productRepository.findAll()).thenReturn(List.of(active));
        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(httpResponse);
        when(httpResponse.statusCode()).thenReturn(200);
        when(nocHealthCheckRepository.save(any(NocHealthCheck.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(nocHealthCheckRepository.findTop5ByProductIdOrderByRecordedAtDesc(10L))
                .thenReturn(List.of());

        scheduler.runHealthChecks();

        verify(nocHealthCheckRepository).save(argThat(check ->
                Boolean.TRUE.equals(check.getIsHealthy())
                        && Integer.valueOf(200).equals(check.getStatusCode())
                        && check.getErrorDetail() == null
        ));
        verifyNoInteractions(alertStateRepository);
    }

    @Test
    void probeEndpoint_nonOkStatus_recordsErrorDetail() throws Exception {
        Product product = Product.builder()
                .id(15L)
                .productName("Degraded AI")
                .isActive(true)
                .logoR2Url("https://status.example.com/503")
                .build();

        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenReturn(httpResponse);
        when(httpResponse.statusCode()).thenReturn(503);
        when(nocHealthCheckRepository.save(any(NocHealthCheck.class)))
                .thenAnswer(inv -> inv.getArgument(0));
        when(nocHealthCheckRepository.findTop5ByProductIdOrderByRecordedAtDesc(15L))
                .thenReturn(List.of());

        NocHealthCheck result = scheduler.probeEndpoint(product, "https://status.example.com/503");

        assertFalse(Boolean.TRUE.equals(result.getIsHealthy()));
        assertEquals(503, result.getStatusCode());
        assertEquals("Unexpected HTTP status: 503", result.getErrorDetail());
    }

    @Test
    void probeEndpoint_threeConsecutiveFailures_createsGovernanceAlertOnce() throws Exception {
        Product product = Product.builder()
                .id(20L)
                .productName("Failing Vendor")
                .isActive(true)
                .logoR2Url("https://down.example.com/health")
                .build();

        when(httpClient.send(any(HttpRequest.class), any(HttpResponse.BodyHandler.class)))
                .thenThrow(new IOException("Connection refused"));
        when(nocHealthCheckRepository.save(any(NocHealthCheck.class)))
                .thenAnswer(inv -> {
                    NocHealthCheck c = inv.getArgument(0);
                    c.setId(501L);
                    return c;
                });

        NocHealthCheck f1 = NocHealthCheck.builder().id(501L).isHealthy(false).recordedAt(Instant.now()).build();
        NocHealthCheck f2 = NocHealthCheck.builder().id(500L).isHealthy(false).recordedAt(Instant.now()).build();
        NocHealthCheck f3 = NocHealthCheck.builder().id(499L).isHealthy(false).recordedAt(Instant.now()).build();

        when(nocHealthCheckRepository.findTop5ByProductIdOrderByRecordedAtDesc(20L))
                .thenReturn(List.of(f1, f2, f3));
        when(alertStateRepository.findByProductIdAndAlertKey(20L, "NOC_DOWN_501"))
                .thenReturn(Optional.empty())
                .thenReturn(Optional.of(GovernanceAlertState.builder().id(9L).build()));

        NocHealthCheck result = scheduler.probeEndpoint(product, "https://down.example.com/health");
        scheduler.probeEndpoint(product, "https://down.example.com/health");

        assertFalse(Boolean.TRUE.equals(result.getIsHealthy()));
        assertEquals("Connection refused", result.getErrorDetail());
        verify(alertStateRepository, times(1)).save(any(GovernanceAlertState.class));
    }
}