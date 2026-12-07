package com.procureshield.repository;

import com.procureshield.entity.GovernanceAlertState;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface GovernanceAlertStateRepository extends JpaRepository<GovernanceAlertState, Long> {

    Optional<GovernanceAlertState> findByProductIdAndAlertKey(Long productId, String alertKey);
}