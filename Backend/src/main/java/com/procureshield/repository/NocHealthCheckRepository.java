package com.procureshield.repository;

import com.procureshield.entity.NocHealthCheck;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface NocHealthCheckRepository extends JpaRepository<NocHealthCheck, Long> {

    List<NocHealthCheck> findTop5ByProductIdOrderByRecordedAtDesc(Long productId);

    List<NocHealthCheck> findByProductIdAndRecordedAtAfterOrderByRecordedAtDesc(
            Long productId,
            Instant since
    );

    List<NocHealthCheck> findTop20ByOrderByRecordedAtDesc();
}