package com.procureshield.repository;

import com.procureshield.entity.PurchaseOrder;
import com.procureshield.entity.PurchaseOrderStatus;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface PurchaseOrderRepository extends JpaRepository<PurchaseOrder, Long> {

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT p FROM PurchaseOrder p WHERE p.id = :id")
    Optional<PurchaseOrder> findByIdForUpdate(@Param("id") Long id);

    List<PurchaseOrder> findAllByOrderByCreatedAtDesc();

    List<PurchaseOrder> findByRequesterIdOrderByCreatedAtDesc(Long requesterId);

    List<PurchaseOrder> findByDepartmentIdOrderByCreatedAtDesc(Long departmentId);

    Page<PurchaseOrder> findByStatusOrderByCreatedAtDesc(PurchaseOrderStatus status, Pageable pageable);

    long count();
    @Query("SELECT p FROM PurchaseOrder p WHERE p.contractEndDate IN :dates AND p.status <> com.procureshield.entity.PurchaseOrderStatus.REJECTED")
    List<PurchaseOrder> findRenewalCandidates(@Param("dates") Collection<LocalDate> dates);
}