package com.procureshield.repository;

import com.procureshield.entity.AiGatewayUsageLog;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;

public interface AiGatewayUsageLogRepository extends JpaRepository<AiGatewayUsageLog, Long> {

    @Query("""
            SELECT COALESCE(SUM(u.costUsd), 0)
            FROM AiGatewayUsageLog u
            WHERE u.product.id = :productId
              AND u.recordedAt >= :monthStart
            """)
    BigDecimal sumMonthlySpendByProductId(
            @Param("productId") Long productId,
            @Param("monthStart") Instant monthStart
    );

    @Query("""
            SELECT COALESCE(SUM(u.costUsd), 0)
            FROM AiGatewayUsageLog u
            WHERE u.recordedAt >= :monthStart
            """)
    BigDecimal sumTotalMonthlySpend(@Param("monthStart") Instant monthStart);

    List<AiGatewayUsageLog> findTop20ByOrderByRecordedAtDesc();
}