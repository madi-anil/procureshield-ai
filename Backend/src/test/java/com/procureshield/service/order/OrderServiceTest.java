package com.procureshield.service.order;

import com.procureshield.dto.OrderDtos.AuditorReviewRequestDto;
import com.procureshield.dto.OrderDtos.CheckoutRequestDto;
import com.procureshield.dto.OrderDtos.CheckoutResponseDto;
import com.procureshield.dto.OrderDtos.ContractTermsUpdateDto;
import com.procureshield.dto.OrderDtos.OrderDetailResponseDto;
import com.procureshield.dto.OrderDtos.OrderStatusResponseDto;
import com.procureshield.dto.OrderDtos.OrderStatusUpdateDto;
import com.procureshield.dto.OrderDtos.OrderTransitionStatus;
import com.procureshield.entity.AuditStatus;
import com.procureshield.entity.CartItem;
import com.procureshield.entity.Department;
import com.procureshield.entity.PoAuditLog;
import com.procureshield.entity.Product;
import com.procureshield.entity.PurchaseOrder;
import com.procureshield.entity.PurchaseOrderStatus;
import com.procureshield.entity.User;
import com.procureshield.entity.UserRole;
//import com.procureshield.exception.ResourceNotFoundException;
import com.procureshield.repository.CartItemRepository;
import com.procureshield.repository.DepartmentRepository;
import com.procureshield.repository.PoAuditLogRepository;
import com.procureshield.repository.PurchaseOrderRepository;
import com.procureshield.repository.UserRepository;
import com.procureshield.service.notification.NotificationService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class OrderServiceTest {

    @Mock
    private PurchaseOrderRepository purchaseOrderRepository;

    @Mock
    private PoAuditLogRepository poAuditLogRepository;

    @Mock
    private CartItemRepository cartItemRepository;

    @Mock
    private UserRepository userRepository;

    @Mock
    private DepartmentRepository departmentRepository;

    @Mock
    private NotificationService notificationService;

    @InjectMocks
    private OrderService orderService;

    private Department engDept;
    private User employee;
    private User deptHead;
    private User admin;
    private User auditor;
    private Product readyProduct;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(orderService, "escalationThreshold", new BigDecimal("10000.00"));

        engDept = Department.builder()
                .id(1L)
                .name("Platform Engineering")
                .costCenterCode("CC-ENG-101")
                .annualBudget(new BigDecimal("100000.00"))
                .remainingBudget(new BigDecimal("80000.00"))
                .reservedBudget(new BigDecimal("10000.00"))
                .spentBudget(new BigDecimal("10000.00"))
                .build();

        employee = User.builder()
                .id(10L)
                .email("emp@procureshield.com")
                .fullName("Employee One")
                .role(UserRole.ROLE_EMPLOYEE)
                .departmentId(1L)
                .build();

        deptHead = User.builder()
                .id(20L)
                .email("head@procureshield.com")
                .fullName("Dept Head")
                .role(UserRole.ROLE_DEPARTMENT_HEAD)
                .departmentId(1L)
                .build();

        admin = User.builder()
                .id(30L)
                .email("admin@procureshield.com")
                .fullName("Admin User")
                .role(UserRole.ROLE_PROCUREMENT_ADMIN)
                .build();

        auditor = User.builder()
                .id(40L)
                .email("auditor@procureshield.com")
                .fullName("Compliance Auditor")
                .role(UserRole.ROLE_AUDITOR)
                .build();

        readyProduct = Product.builder()
                .id(100L)
                .productName("Cloud Guard Pro")
                .pricePerSeat(new BigDecimal("500.00"))
                .isActive(true)
                .auditStatus(AuditStatus.READY)
                .aiRiskScore(72)
                .build();
    }

    private PurchaseOrder sampleOrder(PurchaseOrderStatus status, BigDecimal total, boolean escalated) {
        LocalDateTime now = LocalDateTime.now();
        return PurchaseOrder.builder()
                .id(500L)
                .poNumber("PO-2026-0501")
                .requester(employee)
                .department(engDept)
                .status(status)
                .totalAmount(total)
                .highestAiRiskScore(72)
                .requiresEscalation(escalated)
                .justification("Needed for Q4 security")
                .contractEndDate(LocalDate.now().plusMonths(12))
                .items(new ArrayList<>())
                .auditLogs(new ArrayList<>())
                .createdAt(now)
                .updatedAt(now)
                .build();
    }

    @Test
    void shouldCheckoutCartAndFlagEscalationWhenAboveThreshold() {
        Product highRiskProduct = Product.builder()
                .id(101L)
                .productName("Risky Tool")
                .pricePerSeat(new BigDecimal("1000.00"))
                .isActive(true)
                .auditStatus(AuditStatus.READY)
                .aiRiskScore(45)
                .build();

        CartItem item1 = CartItem.builder().id(1L).user(employee).product(readyProduct).seats(10).build();
        CartItem item2 = CartItem.builder().id(2L).user(employee).product(highRiskProduct).seats(10).build();

        when(userRepository.findByEmail("emp@procureshield.com")).thenReturn(Optional.of(employee));
        when(departmentRepository.findById(1L)).thenReturn(Optional.of(engDept));
        when(cartItemRepository.findByUserIdOrderByCreatedAtAsc(10L)).thenReturn(List.of(item1, item2));
        when(purchaseOrderRepository.count()).thenReturn(0L);
        when(purchaseOrderRepository.save(any(PurchaseOrder.class))).thenAnswer(inv -> {
            PurchaseOrder po = inv.getArgument(0);
            po.setId(501L);
            po.setCreatedAt(LocalDateTime.now());
            return po;
        });

        CheckoutResponseDto resp = orderService.checkout(
                "emp@procureshield.com",
                new CheckoutRequestDto("Expand tooling seats", LocalDate.now().plusMonths(6))
        );

        assertEquals(501L, resp.poId());
        assertEquals(PurchaseOrderStatus.PENDING_APPROVAL, resp.status());
        assertEquals(new BigDecimal("15000.00"), resp.totalAmount());
        assertEquals(45, resp.highestAiRiskScore());
        assertTrue(resp.requiresEscalation());
        verify(cartItemRepository).deleteAll(List.of(item1, item2));
    }

    @Test
    void shouldRejectCheckoutWhenCartEmptyOrProductNotReadyOrInvalidDate() {
        when(userRepository.findByEmail("emp@procureshield.com")).thenReturn(Optional.of(employee));

        assertThrows(
                IllegalArgumentException.class,
                () -> orderService.checkout("emp@procureshield.com", new CheckoutRequestDto("Reason", LocalDate.now().minusDays(1)))
        );
        assertThrows(
                IllegalArgumentException.class,
                () -> orderService.checkout("emp@procureshield.com", new CheckoutRequestDto("  ", LocalDate.now().plusDays(10)))
        );

        when(departmentRepository.findById(1L)).thenReturn(Optional.of(engDept));
        when(cartItemRepository.findByUserIdOrderByCreatedAtAsc(10L)).thenReturn(List.of());
        assertThrows(
                IllegalArgumentException.class,
                () -> orderService.checkout("emp@procureshield.com", new CheckoutRequestDto("Valid reason", LocalDate.now().plusDays(10)))
        );

        Product unready = Product.builder()
                .id(102L)
                .productName("Pending SLA")
                .pricePerSeat(new BigDecimal("100.00"))
                .isActive(true)
                .auditStatus(AuditStatus.AUDITING)
                .build();
        CartItem unreadyItem = CartItem.builder().id(3L).user(employee).product(unready).seats(2).build();
        when(cartItemRepository.findByUserIdOrderByCreatedAtAsc(10L)).thenReturn(List.of(unreadyItem));

        assertThrows(
                IllegalStateException.class,
                () -> orderService.checkout("emp@procureshield.com", new CheckoutRequestDto("Valid reason", LocalDate.now().plusDays(10)))
        );
    }

    @Test
    void shouldApproveOrderAndReserveDepartmentBudget() {
        PurchaseOrder order = sampleOrder(PurchaseOrderStatus.PENDING_APPROVAL, new BigDecimal("5000.00"), false);

        when(userRepository.findByEmail("head@procureshield.com")).thenReturn(Optional.of(deptHead));
        when(purchaseOrderRepository.findByIdForUpdate(500L)).thenReturn(Optional.of(order));
        when(departmentRepository.findByIdWithPessimisticLock(1L)).thenReturn(Optional.of(engDept));
        when(departmentRepository.save(any(Department.class))).thenAnswer(inv -> inv.getArgument(0));
        when(poAuditLogRepository.save(any(PoAuditLog.class))).thenAnswer(inv -> {
            PoAuditLog log = inv.getArgument(0);
            log.setId(900L);
            return log;
        });
        when(purchaseOrderRepository.save(any(PurchaseOrder.class))).thenAnswer(inv -> {
            PurchaseOrder po = inv.getArgument(0);
            po.setUpdatedAt(LocalDateTime.now());
            return po;
        });

        OrderStatusResponseDto res = orderService.updateStatus(
                "head@procureshield.com",
                500L,
                new OrderStatusUpdateDto(OrderTransitionStatus.APPROVED, "Approved within budget")
        );

        assertEquals(PurchaseOrderStatus.APPROVED, res.currentStatus());
        assertEquals(new BigDecimal("75000.00"), engDept.getRemainingBudget());
        assertEquals(new BigDecimal("15000.00"), engDept.getReservedBudget());
        verify(notificationService).recordPoStatusNotification(
                employee, "PO-2026-0501", PurchaseOrderStatus.PENDING_APPROVAL, PurchaseOrderStatus.APPROVED, "Approved within budget"
        );
    }

    @Test
    void shouldEnforceSeparationOfDutiesEscalationAndRejectionRules() {
        PurchaseOrder escalatedOrder = sampleOrder(PurchaseOrderStatus.PENDING_APPROVAL, new BigDecimal("25000.00"), true);

        when(userRepository.findByEmail("emp@procureshield.com")).thenReturn(Optional.of(employee));
        when(purchaseOrderRepository.findByIdForUpdate(500L)).thenReturn(Optional.of(escalatedOrder));

        assertThrows(
                AccessDeniedException.class,
                () -> orderService.updateStatus("emp@procureshield.com", 500L, new OrderStatusUpdateDto(OrderTransitionStatus.APPROVED, "Self"))
        );

        when(userRepository.findByEmail("head@procureshield.com")).thenReturn(Optional.of(deptHead));
        assertThrows(
                AccessDeniedException.class,
                () -> orderService.updateStatus("head@procureshield.com", 500L, new OrderStatusUpdateDto(OrderTransitionStatus.APPROVED, "Need admin"))
        );

        assertThrows(
                IllegalArgumentException.class,
                () -> orderService.updateStatus("head@procureshield.com", 500L, new OrderStatusUpdateDto(OrderTransitionStatus.REJECTED, " "))
        );

        when(poAuditLogRepository.save(any(PoAuditLog.class))).thenAnswer(inv -> {
            PoAuditLog log = inv.getArgument(0);
            log.setId(901L);
            return log;
        });
        when(purchaseOrderRepository.save(any(PurchaseOrder.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderStatusResponseDto rejected = orderService.updateStatus(
                "head@procureshield.com",
                500L,
                new OrderStatusUpdateDto(OrderTransitionStatus.REJECTED, "Exceeds Q4 scope")
        );
        assertEquals(PurchaseOrderStatus.REJECTED, rejected.currentStatus());
    }

    @Test
    void shouldIssueApprovedOrderByAdminAndRejectNonAdminIssuance() {
        PurchaseOrder approvedOrder = sampleOrder(PurchaseOrderStatus.APPROVED, new BigDecimal("4000.00"), false);

        when(userRepository.findByEmail("head@procureshield.com")).thenReturn(Optional.of(deptHead));
        when(purchaseOrderRepository.findByIdForUpdate(500L)).thenReturn(Optional.of(approvedOrder));

        assertThrows(
                AccessDeniedException.class,
                () -> orderService.updateStatus("head@procureshield.com", 500L, new OrderStatusUpdateDto(OrderTransitionStatus.ISSUED, "Issue"))
        );

        when(userRepository.findByEmail("admin@procureshield.com")).thenReturn(Optional.of(admin));
        when(poAuditLogRepository.save(any(PoAuditLog.class))).thenAnswer(inv -> {
            PoAuditLog log = inv.getArgument(0);
            log.setId(902L);
            return log;
        });
        when(purchaseOrderRepository.save(any(PurchaseOrder.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderStatusResponseDto issued = orderService.updateStatus(
                "admin@procureshield.com",
                500L,
                new OrderStatusUpdateDto(OrderTransitionStatus.ISSUED, "Issued to vendor")
        );
        assertEquals(PurchaseOrderStatus.ISSUED, issued.currentStatus());
    }

    @Test
    void shouldHandleAuditReviewContractTermsListAndGetOrderVisibility() {
        PurchaseOrder order = sampleOrder(PurchaseOrderStatus.PENDING_APPROVAL, new BigDecimal("3000.00"), false);

        when(userRepository.findByEmail("emp@procureshield.com")).thenReturn(Optional.of(employee));
        when(purchaseOrderRepository.findByIdForUpdate(500L)).thenReturn(Optional.of(order));
        assertThrows(
                AccessDeniedException.class,
                () -> orderService.submitAuditReview("emp@procureshield.com", 500L, new AuditorReviewRequestDto("RECOMMEND_APPROVE", "Looks good"))
        );

        when(userRepository.findByEmail("auditor@procureshield.com")).thenReturn(Optional.of(auditor));
        when(purchaseOrderRepository.save(any(PurchaseOrder.class))).thenAnswer(inv -> inv.getArgument(0));

        OrderDetailResponseDto reviewed = orderService.submitAuditReview(
                "auditor@procureshield.com",
                500L,
                new AuditorReviewRequestDto("RECOMMEND_APPROVE", "SOC2 verified")
        );
        assertEquals(PurchaseOrderStatus.PENDING_APPROVAL, reviewed.status());

        when(userRepository.findByEmail("head@procureshield.com")).thenReturn(Optional.of(deptHead));
        OrderDetailResponseDto updatedTerms = orderService.updateContractTerms(
                "head@procureshield.com",
                500L,
                new ContractTermsUpdateDto("Updated justification", LocalDate.now().plusMonths(18))
        );
        assertEquals("Updated justification", updatedTerms.justification());

        when(purchaseOrderRepository.findById(500L)).thenReturn(Optional.of(order));
        User outsider = User.builder().id(99L).email("other@procureshield.com").role(UserRole.ROLE_EMPLOYEE).departmentId(2L).build();
        when(userRepository.findByEmail("other@procureshield.com")).thenReturn(Optional.of(outsider));
        assertThrows(AccessDeniedException.class, () -> orderService.getOrderById("other@procureshield.com", 500L));

        when(purchaseOrderRepository.findAllByOrderByCreatedAtDesc()).thenReturn(List.of(order));
        when(userRepository.findByEmail("admin@procureshield.com")).thenReturn(Optional.of(admin));
        List<OrderDetailResponseDto> all = orderService.listOrders("admin@procureshield.com");
        assertEquals(1, all.size());
        assertFalse(all.getFirst().poNumber().isBlank());
    }
}