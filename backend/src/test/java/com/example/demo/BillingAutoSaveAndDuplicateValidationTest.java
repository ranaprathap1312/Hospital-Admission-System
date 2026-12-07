package com.example.demo;

import com.example.demo.controller.NewBillDetailController;
import com.example.demo.entity.BillForwardingAudit;
import com.example.demo.entity.Company;
import com.example.demo.entity.NewBillDetail;
import com.example.demo.repository.*;
import com.example.demo.service.AssistantDatabaseService;
import com.example.demo.service.DuplicateInvoiceException;
import com.example.demo.service.EmailService;
import com.example.demo.service.NewBillDetailService;
import jakarta.persistence.EntityManager;
import jakarta.persistence.Query;
import jakarta.persistence.TypedQuery;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.test.util.ReflectionTestUtils;

import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;

@ExtendWith(MockitoExtension.class)
class BillingAutoSaveAndDuplicateValidationTest {

    @Mock private NewBillDetailRepository repository;
    @Mock private StockOfficerBillRepository stockOfficerBillRepository;
    @Mock private CompanyRepository companyRepository;
    @Mock private A1Repository a1Repository;
    @Mock private A2Repository a2Repository;
    @Mock private A3Repository a3Repository;
    @Mock private A4Repository a4Repository;
    @Mock private AssistantBillRepository assistantBillRepository;
    @Mock private ApprovalBillRepository approvalBillRepository;
    @Mock private ApprovedBillRepository approvedBillRepository;
    @Mock private RejectedBillRepository rejectedBillRepository;
    @Mock private BillSectionOfficerBillRepository billSectionOfficerBillRepository;
    @Mock private DeletedBillRepository deletedBillRepository;
    @Mock private BillForwardingAuditRepository billForwardingAuditRepository;
    @Mock private AssistantDatabaseService assistantDatabaseService;
    @Mock private EntityManager entityManager;
    @Mock private EmailService emailService;

    @InjectMocks
    private NewBillDetailService service;

    private NewBillDetailController controller;

    private Company c941;
    private Company c953;

    @BeforeEach
    void setUp() {
        ReflectionTestUtils.setField(service, "entityManager", entityManager);
        controller = new NewBillDetailController();
        ReflectionTestUtils.setField(controller, "service", service);
        ReflectionTestUtils.setField(controller, "emailService", emailService);

        c941 = new Company();
        c941.setId(1L);
        c941.setCompanyCode("C941");
        c941.setName("BARANI GAS AND HARDWARES");

        c953 = new Company();
        c953.setId(2L);
        c953.setCompanyCode("C953");
        c953.setName("VIBHA HEALTHCARE");

        lenient().when(companyRepository.findAll()).thenReturn(List.of(c941, c953));
        lenient().when(entityManager.createNativeQuery(anyString())).thenThrow(new RuntimeException("No native lock in unit test"));
        lenient().when(repository.findByBillRegisterNo(anyString())).thenReturn(Optional.empty());
        lenient().when(repository.findTopByOrderByIdDesc()).thenReturn(Optional.empty());
        lenient().when(repository.findAll()).thenReturn(List.of());
    }

    private NewBillDetail makeBill(Long id, String regNo, String companyCode, String companyName, String invoiceNo) {
        NewBillDetail b = new NewBillDetail();
        b.setId(id);
        b.setBillRegisterNo(regNo);
        b.setCompanyCode(companyCode);
        b.setCompanyNameAndAddress(companyName);
        b.setInvoiceNo(invoiceNo);
        b.setInvoiceDate(LocalDate.of(2026, 10, 2));
        b.setReceivedDate(LocalDate.of(2026, 12, 4));
        b.setAmount(2205.0);
        b.setIsLiveDbMaster(true);
        b.setIsDeleted(false);
        b.setIsArchived(false);
        b.setIsHistorical(false);
        b.setIsHidden(false);
        return b;
    }

    @Test
    void test1_newCompanyCodeAndInvoiceNumber_allowsAndAutoSaves() throws Exception {
        NewBillDetail bill = makeBill(null, "2026-461", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        bill.setIdempotencyKey("IDEMP-1");
        when(repository.findByIdempotencyKey("IDEMP-1")).thenReturn(Optional.empty());
        when(repository.findLiveDuplicatesByCompanyCodeAndInvoiceNo("C941", "2026-27")).thenReturn(List.of());
        when(repository.findByInvoiceNoIgnoreCase("2026-27")).thenReturn(List.of());
        when(repository.saveAndFlush(any(NewBillDetail.class))).thenAnswer(inv -> {
            NewBillDetail saved = inv.getArgument(0);
            saved.setId(101L);
            return saved;
        });

        NewBillDetail saved = service.saveBillDetail(bill, null, null);
        assertNotNull(saved.getId());
        assertEquals("C941", saved.getCompanyCode());
        assertEquals("2026-27", saved.getInvoiceNo());
        assertNotNull(saved.getTransactionId());
        assertEquals("IDEMP-1", saved.getIdempotencyKey());
        assertTrue(saved.getIsLiveDbMaster());
    }

    @Test
    void test2_sameCompanyCodeAndInvoiceNumberInLiveDbMaster_rejectsAsDuplicate() {
        NewBillDetail existing = makeBill(101L, "2026-460", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        when(repository.findLiveDuplicatesByCompanyCodeAndInvoiceNo("C941", "2026-27")).thenReturn(List.of(existing));

        ResponseEntity<?> res = controller.createBillDetail(
                "2026-462", "2026-12-04", "C941", "BARANI GAS AND HARDWARES",
                "2026-27", null, "2026-10-02", "2205", null, null, null, null, "WAY_1", null,
                "IDEMP-2", null, null, null
        );

        assertEquals(HttpStatus.CONFLICT, res.getStatusCode());
        Map<?, ?> body = (Map<?, ?>) res.getBody();
        assertNotNull(body);
        assertEquals(true, body.get("duplicate"));
        assertEquals("DUPLICATE", body.get("status"));
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void test3_sameInvoiceNumberWithDifferentCompanyCode_allows() throws Exception {
        NewBillDetail bill = makeBill(null, "2026-463", "C953", "VIBHA HEALTHCARE", "2026-27");
        when(repository.findLiveDuplicatesByCompanyCodeAndInvoiceNo("C953", "2026-27")).thenReturn(List.of());
        when(repository.findByInvoiceNoIgnoreCase("2026-27")).thenReturn(List.of(
                makeBill(101L, "2026-460", "C941", "BARANI GAS AND HARDWARES", "2026-27")
        ));
        when(repository.saveAndFlush(any(NewBillDetail.class))).thenAnswer(inv -> {
            NewBillDetail s = inv.getArgument(0);
            s.setId(102L);
            return s;
        });

        NewBillDetail saved = service.saveBillDetail(bill, null, null);
        assertEquals("C953", saved.getCompanyCode());
        assertEquals("2026-27", saved.getInvoiceNo());
    }

    @Test
    void test4_and_5_duplicateInB1LivePendingOrPaid_rejectsForwardAndRetainsInNewBillDetails() {
        NewBillDetail bill = makeBill(101L, "2026-460", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        when(repository.findAllById(any())).thenReturn(List.of(bill));
        when(billForwardingAuditRepository.findByRequestIdAndBillRegisterNo(anyString(), eq("2026-460")))
                .thenReturn(Optional.empty());
        when(billForwardingAuditRepository.saveAndFlush(any(BillForwardingAudit.class))).thenAnswer(i -> i.getArgument(0));

        @SuppressWarnings("unchecked")
        TypedQuery<Long> mockQuery = mock(TypedQuery.class);
        when(entityManager.createQuery(contains("FROM A1"), eq(Long.class))).thenReturn(mockQuery);
        when(mockQuery.setParameter(anyString(), any())).thenReturn(mockQuery);
        when(mockQuery.getSingleResult()).thenReturn(0L);

        // Case A: Duplicate in B1 LIVE Pending
        when(assistantDatabaseService.forwardBillToAssistantAtomic(eq("B1"), anyMap()))
                .thenReturn(Map.of("success", false, "duplicate", true, "location", "PENDING", "message", "Duplicate in B1 LIVE Pending"));

        Map<String, Object> resPending = service.forwardBillsAtomic(List.of(101L), List.of("2026-460"), "B1", "REQ-B1-1", "Staff");
        assertEquals(false, resPending.get("success"));
        assertEquals(true, resPending.get("duplicate"));
        verify(repository, never()).delete(any());
        verify(repository, never()).deleteById(any());

        // Case B: Duplicate in B1 LIVE Paid
        when(assistantDatabaseService.forwardBillToAssistantAtomic(eq("B1"), anyMap()))
                .thenReturn(Map.of("success", false, "duplicate", true, "location", "PAID", "message", "Duplicate in B1 LIVE Paid"));

        Map<String, Object> resPaid = service.forwardBillsAtomic(List.of(101L), List.of("2026-460"), "B1", "REQ-B1-2", "Staff");
        assertEquals(false, resPaid.get("success"));
        assertEquals(true, resPaid.get("duplicate"));
    }

    @Test
    void test6_and_7_duplicateInCmchisLivePendingOrPaid_rejectsForwardAndIsolatesFromB1() {
        NewBillDetail bill = makeBill(101L, "2026-460", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        when(repository.findAllById(any())).thenReturn(List.of(bill));
        when(billForwardingAuditRepository.findByRequestIdAndBillRegisterNo(anyString(), eq("2026-460")))
                .thenReturn(Optional.empty());
        when(billForwardingAuditRepository.saveAndFlush(any(BillForwardingAudit.class))).thenAnswer(i -> i.getArgument(0));

        @SuppressWarnings("unchecked")
        TypedQuery<Long> mockQuery = mock(TypedQuery.class);
        when(entityManager.createQuery(contains("FROM A4"), eq(Long.class))).thenReturn(mockQuery);
        when(mockQuery.setParameter(anyString(), any())).thenReturn(mockQuery);
        when(mockQuery.getSingleResult()).thenReturn(0L);

        when(assistantDatabaseService.forwardBillToAssistantAtomic(eq("CMCHIS"), anyMap()))
                .thenReturn(Map.of("success", false, "duplicate", true, "location", "PAID", "message", "Duplicate in CMCHIS LIVE Paid"));

        Map<String, Object> res = service.forwardBillsAtomic(List.of(101L), List.of("2026-460"), "CMCHIS", "REQ-CM-1", "Staff");
        assertEquals(false, res.get("success"));
        assertEquals(true, res.get("duplicate"));
        verify(assistantDatabaseService, never()).forwardBillToAssistantAtomic(eq("B1"), anyMap());
    }

    @Test
    void test8_and_9_historicalOrDeletedRecords_allowNewEntry() throws Exception {
        NewBillDetail historical = makeBill(50L, "2025-100", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        historical.setIsHistorical(true);
        NewBillDetail deleted = makeBill(51L, "2025-101", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        deleted.setIsDeleted(true);

        // Live query returns empty because historical/deleted are excluded
        when(repository.findLiveDuplicatesByCompanyCodeAndInvoiceNo("C941", "2026-27")).thenReturn(List.of());
        when(repository.findByInvoiceNoIgnoreCase("2026-27")).thenReturn(List.of(historical, deleted));
        when(repository.saveAndFlush(any(NewBillDetail.class))).thenAnswer(inv -> {
            NewBillDetail s = inv.getArgument(0);
            s.setId(103L);
            return s;
        });

        NewBillDetail fresh = makeBill(null, "2026-465", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        NewBillDetail saved = service.saveBillDetail(fresh, null, null);
        assertEquals(103L, saved.getId());
    }

    @Test
    void test10_and_11_successfulForward_retainsDbMasterPermanentlyAndLogsAudit() {
        NewBillDetail bill = makeBill(101L, "2026-460", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        when(repository.findAllById(any())).thenReturn(List.of(bill));
        when(billForwardingAuditRepository.findByRequestIdAndBillRegisterNo("REQ-OK-1", "2026-460"))
                .thenReturn(Optional.empty());
        when(billForwardingAuditRepository.saveAndFlush(any(BillForwardingAudit.class))).thenAnswer(i -> i.getArgument(0));

        @SuppressWarnings("unchecked")
        TypedQuery<Long> mockQuery = mock(TypedQuery.class);
        when(entityManager.createQuery(contains("FROM A1"), eq(Long.class))).thenReturn(mockQuery);
        when(mockQuery.setParameter(anyString(), any())).thenReturn(mockQuery);
        when(mockQuery.getSingleResult()).thenReturn(0L);

        when(assistantDatabaseService.forwardBillToAssistantAtomic(eq("B1"), anyMap()))
                .thenReturn(Map.of("success", true, "duplicate", false, "assistantType", "B1"));
        when(repository.saveAndFlush(any(NewBillDetail.class))).thenAnswer(i -> i.getArgument(0));

        Map<String, Object> res = service.forwardBillsAtomic(List.of(101L), List.of("2026-460"), "B1", "REQ-OK-1", "Staff");
        assertEquals(true, res.get("success"));
        assertEquals("A1", bill.getCurrentStage());
        assertEquals("FORWARDED_TO_A1", bill.getBillStatus());
        verify(repository, never()).delete(any());
        verify(repository, never()).deleteById(any());
        verify(billForwardingAuditRepository, atLeast(2)).saveAndFlush(argThat(a -> "B1".equals(a.getForwardedTo()) && "REQ-OK-1".equals(a.getRequestId())));
    }

    @Test
    void test12_failedForward_retainsNewBillDetailsRecord() {
        NewBillDetail bill = makeBill(101L, "2026-460", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        when(repository.findAllById(any())).thenReturn(List.of(bill));
        when(billForwardingAuditRepository.findByRequestIdAndBillRegisterNo("REQ-FAIL-1", "2026-460"))
                .thenReturn(Optional.empty());
        when(billForwardingAuditRepository.saveAndFlush(any(BillForwardingAudit.class))).thenAnswer(i -> i.getArgument(0));

        @SuppressWarnings("unchecked")
        TypedQuery<Long> mockQuery = mock(TypedQuery.class);
        when(entityManager.createQuery(contains("FROM A1"), eq(Long.class))).thenReturn(mockQuery);
        when(mockQuery.setParameter(anyString(), any())).thenReturn(mockQuery);
        when(mockQuery.getSingleResult()).thenReturn(0L);

        when(assistantDatabaseService.forwardBillToAssistantAtomic(eq("B1"), anyMap()))
                .thenReturn(Map.of("success", false, "duplicate", false, "message", "Destination DB timeout"));

        Map<String, Object> res = service.forwardBillsAtomic(List.of(101L), List.of("2026-460"), "B1", "REQ-FAIL-1", "Staff");
        assertEquals(false, res.get("success"));
        assertEquals("REGISTERING", bill.getCurrentStage());
        verify(repository, never()).saveAndFlush(bill);
        verify(repository, never()).deleteById(any());
    }

    @Test
    void test13_and_14_networkRetryWithIdempotencyKey_noDuplicateTransaction() throws Exception {
        NewBillDetail existing = makeBill(101L, "2026-460", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        existing.setIdempotencyKey("IDEMP-RETRY-1");
        existing.setTransactionId("TXN-ORIG-1");
        when(repository.findByIdempotencyKey("IDEMP-RETRY-1")).thenReturn(Optional.of(existing));

        NewBillDetail retry = makeBill(null, "2026-460", "C941", "BARANI GAS AND HARDWARES", "2026-27");
        retry.setIdempotencyKey("IDEMP-RETRY-1");

        NewBillDetail result = service.saveBillDetail(retry, null, null);
        assertEquals(101L, result.getId());
        assertEquals("TXN-ORIG-1", result.getTransactionId());
        verify(repository, never()).saveAndFlush(any());
    }

    @Test
    void test15_simultaneousSubmissions_onlyOneSucceeds() throws Exception {
        Object lock = new Object();
        List<NewBillDetail> committed = Collections.synchronizedList(new ArrayList<>());

        when(repository.findLiveDuplicatesByCompanyCodeAndInvoiceNo("C941", "2026-99"))
                .thenAnswer(inv -> new ArrayList<>(committed));
        when(repository.findByInvoiceNoIgnoreCase("2026-99"))
                .thenAnswer(inv -> new ArrayList<>(committed));
        when(repository.saveAndFlush(any(NewBillDetail.class))).thenAnswer(inv -> {
            synchronized (lock) {
                if (!committed.isEmpty()) {
                    throw new org.springframework.dao.DataIntegrityViolationException("uq_new_bill_details_live_company_invoice");
                }
                NewBillDetail b = inv.getArgument(0);
                b.setId(999L);
                committed.add(b);
                return b;
            }
        });

        ExecutorService pool = Executors.newFixedThreadPool(4);
        List<Callable<Boolean>> tasks = new ArrayList<>();
        for (int i = 0; i < 4; i++) {
            final int idx = i;
            tasks.add(() -> {
                try {
                    NewBillDetail b = makeBill(null, "2026-50" + idx, "C941", "BARANI GAS AND HARDWARES", "2026-99");
                    b.setIdempotencyKey("IDEMP-SIM-" + idx);
                    service.saveBillDetail(b, null, null);
                    return true;
                } catch (DuplicateInvoiceException ex) {
                    return false;
                }
            });
        }
        List<Future<Boolean>> futures = pool.invokeAll(tasks);
        pool.shutdown();

        long successCount = 0;
        for (Future<Boolean> f : futures) {
            if (Boolean.TRUE.equals(f.get())) successCount++;
        }
        assertEquals(1, successCount);
        assertEquals(1, committed.size());
    }
}
