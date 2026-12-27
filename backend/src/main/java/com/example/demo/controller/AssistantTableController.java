package com.example.demo.controller;

import com.example.demo.entity.A1;
import com.example.demo.entity.A2;
import com.example.demo.entity.A3;
import com.example.demo.entity.A4;
import com.example.demo.entity.AssistantBill;
import com.example.demo.entity.ApprovalBill;
import com.example.demo.entity.AssistantBaseTable;
import com.example.demo.repository.A1Repository;
import com.example.demo.repository.A2Repository;
import com.example.demo.repository.A3Repository;
import com.example.demo.repository.A4Repository;
import com.example.demo.repository.AssistantBillRepository;
import com.example.demo.repository.ApprovalBillRepository;
import com.example.demo.repository.NewBillDetailRepository;
import com.example.demo.entity.NewBillDetail;
import com.example.demo.entity.StockOfficerBill;
import com.example.demo.repository.StockOfficerBillRepository;
import java.time.LocalDate;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/assistant-tables")
@Transactional
public class AssistantTableController {

    @Autowired
    private A1Repository a1Repository;

    @Autowired
    private A2Repository a2Repository;

    @Autowired
    private A3Repository a3Repository;

    @Autowired
    private A4Repository a4Repository;

    @Autowired
    private AssistantBillRepository assistantBillRepository;

    @Autowired
    private ApprovalBillRepository approvalBillRepository;

    @Autowired
    private NewBillDetailRepository newBillDetailRepository;

    @Autowired
    private StockOfficerBillRepository stockOfficerBillRepository;

    @Autowired
    private com.example.demo.repository.PaidBillRepository paidBillRepository;

    @Autowired
    private com.example.demo.repository.DeletedBillRepository deletedBillRepository;

    @Autowired
    private com.example.demo.repository.RejectedBillRepository rejectedBillRepository;

    @Autowired
    private com.example.demo.repository.BillCorrectionAuditTrailRepository auditTrailRepository;

    private static final java.util.Set<String> PURGED_LEGACY_REGS = java.util.Set.of(
        "2001-1", "2080-1", "2001-2", "2026-1", "2025-1",
        "2026-20018", "2025-20806", "2001|5",
        "CMCHIS-25-10", "25/2026-CMCHIS", "Batch No:25/2026-CMCHIS",
        "2023-1", "2023-2", "2023-3", "2023-4", "2023-5", "2023-6",
        "2023-411", "2023-409", "2023-416", "2023-417", "2023-410", "2023-404",
        "2026-9999", "TEST HOSPITAL SERVICES",
        "2025-4036", "2025-5041", "2025-5040", "2025-5039", "2025-5038", "2025-5037", "2025-5036", "2025-5034", "2025-5033", "2025-5032", "2025-5031", "2025-5030", "2025-5029",
        "4036", "5041", "5040", "5039", "5038", "5037", "5036", "5034", "5033", "5032", "5031", "5030", "5029",
        "2026-287", "2026-286", "2790", "2789", "SRA-25/10-379",
        "2025-4035", "2025-5045", "2025-5044", "5045", "5044", "2025-5043", "2025-5042", "2025-5035", "2025-5028", "2025-5027", "2025-3027", "2026-291", "2026-292",
        "2025-28", "2026-288", "2026-449", "2025-9",
        "2025-4034", "2025-4033", "2025-39", "2025-40", "2025-13", "2025-14", "2025-23", "2025-25", "2025-32",
        "2025-33", "2025-17", "2025-18", "2025-19", "2025-20", "2025-3038", "2025-4043",
        "2025-4042", "2025-4031", "2025-3045", "2025-4041", "2025-4032", "2025-4030",
        "2025-4029", "2025-4028", "2025-4027", "2025-11", "2025-12", "2025-24"
    );

    private boolean isPurgedLegacyBill(AssistantBaseTable b) {
        if (b == null) return true;
        String reg = b.getBillRegisterNo() != null ? b.getBillRegisterNo().trim() : "";
        String inv = b.getInvoiceNo() != null ? b.getInvoiceNo().trim() : "";
        String batch = b.getBatchNo() != null ? b.getBatchNo().trim() : "";
        if (!reg.isEmpty() && PURGED_LEGACY_REGS.contains(reg)) return true;
        if (!inv.isEmpty() && PURGED_LEGACY_REGS.contains(inv)) return true;
        if (!batch.isEmpty() && (PURGED_LEGACY_REGS.contains(batch) || batch.contains("CMCHIS-25-10") || batch.contains("25/2026-CMCHIS"))) return true;
        return false;
    }

    private boolean hasValidSectionBatchNo(AssistantBaseTable b, String sectionCode) {
        if (b == null || b.getBatchNo() == null) return false;
        String raw = b.getBatchNo().trim();
        if (raw.isEmpty() || "-".equals(raw) || "—".equals(raw) || "null".equalsIgnoreCase(raw)) return false;
        String clean = raw.replaceFirst("(?i)^Batch\\s*No:?\\s*", "").trim().toUpperCase();
        if ("1/2026-A1".equals(clean) || "1/2026-B1".equals(clean)) return false;
        if (!clean.matches(".*\\d+/\\d{4}-[A-Z0-9]+.*")) return false;
        if (sectionCode == null || sectionCode.isBlank()) return true;
        String sec = sectionCode.trim().toUpperCase();
        if ("A1".equals(sec) || "B1".equals(sec)) return clean.endsWith("-A1") || clean.endsWith("-B1");
        if ("A2".equals(sec) || "B2".equals(sec)) return clean.endsWith("-A2") || clean.endsWith("-B2");
        if ("A3".equals(sec) || "B3".equals(sec)) return clean.endsWith("-A3") || clean.endsWith("-B3");
        if ("A4".equals(sec) || "B4".equals(sec) || "CMCHIS".equals(sec)) return clean.endsWith("-A4") || clean.endsWith("-B4") || clean.endsWith("-CMCHIS");
        return true;
    }

    private void reconcileCorruptedAssistantStatuses() {
        try {
            for (A1 b : a1Repository.findAll()) {
                String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                if ((st.contains("OS") || st.contains("DISTRIBUTE") || st.contains("SUPERINTENDENT")) && !st.contains("RETURNED") && !hasValidSectionBatchNo(b, "A1")) {
                    b.setStatus("ACTIVE");
                    a1Repository.save(b);
                }
            }
            for (A2 b : a2Repository.findAll()) {
                String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                if ((st.contains("OS") || st.contains("DISTRIBUTE") || st.contains("SUPERINTENDENT")) && !st.contains("RETURNED") && !hasValidSectionBatchNo(b, "A2")) {
                    b.setStatus("ACTIVE");
                    a2Repository.save(b);
                }
            }
            for (A3 b : a3Repository.findAll()) {
                String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                if ((st.contains("OS") || st.contains("DISTRIBUTE") || st.contains("SUPERINTENDENT")) && !st.contains("RETURNED") && !hasValidSectionBatchNo(b, "A3")) {
                    b.setStatus("ACTIVE");
                    a3Repository.save(b);
                }
            }
            for (A4 b : a4Repository.findAll()) {
                String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                if ((st.contains("OS") || st.contains("DISTRIBUTE") || st.contains("SUPERINTENDENT")) && !st.contains("RETURNED") && !hasValidSectionBatchNo(b, "A4")) {
                    b.setStatus("ACTIVE");
                    a4Repository.save(b);
                }
            }
        } catch (Exception ignored) {}
    }

    @jakarta.persistence.PersistenceContext
    private jakarta.persistence.EntityManager entityManager;

    private int findMaxBatchSequence(int targetYear) {
        final int[] maxHolder = new int[]{0};
        java.util.regex.Pattern p1 = java.util.regex.Pattern.compile("(?i)Batch\\s*No:?\\s*(\\d+)/" + targetYear);
        java.util.regex.Pattern p2 = java.util.regex.Pattern.compile("(?i)^(\\d+)/" + targetYear);
        java.util.regex.Pattern p3 = java.util.regex.Pattern.compile("(?i)(?:Batch\\s*No\\.?|\\b)(\\d+)(?:/" + targetYear + "|-" + targetYear + ")");

        java.util.function.Consumer<String> check = bNo -> {
            if (bNo == null || bNo.isBlank()) return;
            String trimmed = bNo.trim();
            java.util.regex.Matcher m = p1.matcher(trimmed);
            if (m.find()) {
                try {
                    int seq = Integer.parseInt(m.group(1));
                    if (seq > maxHolder[0] && seq < 1000000) maxHolder[0] = seq;
                } catch (Exception ignored) {}
                return;
            }
            java.util.regex.Matcher m2 = p2.matcher(trimmed);
            if (m2.find()) {
                try {
                    int seq = Integer.parseInt(m2.group(1));
                    if (seq > maxHolder[0] && seq < 1000000) maxHolder[0] = seq;
                } catch (Exception ignored) {}
                return;
            }
            java.util.regex.Matcher m3 = p3.matcher(trimmed);
            if (m3.find()) {
                try {
                    int seq = Integer.parseInt(m3.group(1));
                    if (seq > maxHolder[0] && seq < 1000000) maxHolder[0] = seq;
                } catch (Exception ignored) {}
            }
        };

        if (a1Repository != null) a1Repository.findAll().forEach(b -> check.accept(b.getBatchNo()));
        if (a2Repository != null) a2Repository.findAll().forEach(b -> check.accept(b.getBatchNo()));
        if (a3Repository != null) a3Repository.findAll().forEach(b -> check.accept(b.getBatchNo()));
        if (a4Repository != null) a4Repository.findAll().forEach(b -> check.accept(b.getBatchNo()));
        if (assistantBillRepository != null) assistantBillRepository.findAll().forEach(b -> check.accept(b.getBatchNo()));
        if (approvalBillRepository != null) approvalBillRepository.findAll().forEach(b -> check.accept(b.getBatchNo()));
        if (paidBillRepository != null) paidBillRepository.findAll().forEach(b -> check.accept(b.getGrossBatchNo()));
        initialBatchMetadataStore.values().forEach(meta -> {
            if (meta != null && meta.get("batchNo") != null) {
                check.accept(meta.get("batchNo").toString());
            }
        });

        return maxHolder[0];
    }

    private static final java.util.concurrent.ConcurrentHashMap<String, java.util.Map<String, Object>> initialBatchMetadataStore = new java.util.concurrent.ConcurrentHashMap<>();

    private boolean isBatchAllowedForDashboard(String assistantType) {
        if (assistantType == null || assistantType.isBlank()) return false;
        String c = assistantType.trim().toUpperCase();
        return "A1".equals(c) || "B1".equals(c) || "ASSISTANT_1".equals(c) || "ASSISTANT-1".equals(c) || "ASSISTANT1".equals(c)
            || "A2".equals(c) || "B2".equals(c) || "ASSISTANT_2".equals(c) || "ASSISTANT-2".equals(c) || "ASSISTANT2".equals(c)
            || "A3".equals(c) || "B3".equals(c) || "ASSISTANT_3".equals(c) || "ASSISTANT-3".equals(c) || "ASSISTANT3".equals(c)
            || "A4".equals(c) || "B4".equals(c) || "CMCHIS".equals(c) || "ASSISTANT_4".equals(c) || "ASSISTANT-4".equals(c) || "ASSISTANT4".equals(c)
            || "IEA".equals(c) || "IEA_DASHBOARD".equals(c) || "IEA-DASHBOARD".equals(c);
    }

    @GetMapping("/next-batch-no")
    public ResponseEntity<?> getNextBatchNo(@RequestParam(value = "section", defaultValue = "A1") String section) {
        if (!isBatchAllowedForDashboard(section)) {
            return ResponseEntity.status(403).body(Map.of(
                "success", false,
                "message", "You do not have permission to perform this action."
            ));
        }
        int currentYear = LocalDate.now().getYear();
        String raw = (section != null) ? section.toUpperCase().trim() : "A1";
        String normalizedSection = raw;
        if (raw.equals("ASSISTANT_1") || raw.equals("A1") || raw.equals("B1")) normalizedSection = "A1";
        else if (raw.equals("ASSISTANT_2") || raw.equals("A2") || raw.equals("B2")) normalizedSection = "A2";
        else if (raw.equals("ASSISTANT_3") || raw.equals("A3") || raw.equals("B3")) normalizedSection = "A3";
        else if (raw.equals("ASSISTANT_4") || raw.equals("A4") || raw.equals("B4") || raw.equals("CMCHIS")) normalizedSection = "CMCHIS";
        else if (raw.equals("IEA") || raw.equals("IEA_DASHBOARD") || raw.equals("IEA-DASHBOARD")) normalizedSection = "IEA";

        int maxSeq = findMaxBatchSequence(currentYear);
        int nextSeq = maxSeq + 1;
        String batchNo = String.format("Batch No:%d/%d-%s", nextSeq, currentYear, normalizedSection);

        return ResponseEntity.ok(Map.of(
            "nextSeq", nextSeq,
            "currentYear", currentYear,
            "section", normalizedSection,
            "batchNo", batchNo
        ));
    }

    private String getDashboardLabelForCode(String code) {
        if (code == null) return "Assistant Dashboard";
        String c = code.trim().toUpperCase();
        if ("A1".equals(c) || "B1".equals(c) || "ASSISTANT_1".equals(c)) return "B1 (Assistant-1) Dashboard";
        if ("A2".equals(c) || "B2".equals(c) || "ASSISTANT_2".equals(c)) return "B2 (Assistant-2) Dashboard";
        if ("A3".equals(c) || "B3".equals(c) || "ASSISTANT_3".equals(c)) return "B3 (Assistant-3) Dashboard";
        if ("A4".equals(c) || "B4".equals(c) || "CMCHIS".equals(c) || "ASSISTANT_4".equals(c)) return "B4 (Assistant-4 CMCHIS) Dashboard";
        if ("IEA".equals(c) || "IEA_DASHBOARD".equals(c)) return "IEA Dashboard";
        if ("RC".equals(c) || "RECORD_CLERK".equals(c)) return "Record Clerk (RC) Dashboard";
        if ("OS".equals(c) || "OS_VERIFIER".equals(c) || "SUPERINTENDENT".equals(c)) return "Office Superintendent (OS) Dashboard";
        if ("JAO".equals(c) || "JAO_APPROVER".equals(c)) return "JAO (Approver) Dashboard";
        if (c.startsWith("SO")) return "Stock Officer (" + c + ") Dashboard";
        if ("BILLING_ENTRY".equals(c) || "REGISTERING".equals(c)) return "Billing Entry Dashboard";
        return c + " Dashboard";
    }

    private String[] extractBillYearAndNumber(AssistantBaseTable bill) {
        String rawInv = bill != null && bill.getInvoiceNo() != null ? bill.getInvoiceNo().trim() : "";
        String fallbackYear = String.valueOf(LocalDate.now().getYear());
        if (bill != null) {
            if (bill.getInvoiceDate() != null) {
                fallbackYear = String.valueOf(bill.getInvoiceDate().getYear());
            } else if (bill.getBillRegisterNo() != null && bill.getBillRegisterNo().trim().matches("^((?:19|20)\\d{2})[|/\\-].*")) {
                fallbackYear = bill.getBillRegisterNo().trim().substring(0, 4);
            } else if (bill.getReceivedDate() != null) {
                fallbackYear = String.valueOf(bill.getReceivedDate().getYear());
            }
        }
        if (rawInv.isEmpty()) {
            return new String[]{fallbackYear, ""};
        }
        java.util.regex.Matcher mPrefix = java.util.regex.Pattern.compile("^((?:19|20)\\d{2})\\s*[|/\\-]\\s*(.+)$").matcher(rawInv);
        if (mPrefix.matches()) {
            return new String[]{mPrefix.group(1).trim(), mPrefix.group(2).trim()};
        }
        java.util.regex.Matcher mSuffix = java.util.regex.Pattern.compile("^(.+?)\\s*[|/\\-]\\s*((?:19|20)\\d{2})$").matcher(rawInv);
        if (mSuffix.matches()) {
            return new String[]{mSuffix.group(2).trim(), mSuffix.group(1).trim()};
        }
        return new String[]{fallbackYear, rawInv};
    }

    private boolean matchesInvoiceWithYear(AssistantBaseTable bill, String query, String invoiceYear) {
        if (bill == null || bill.getInvoiceNo() == null || query == null) return false;
        String bInv = bill.getInvoiceNo().trim();
        String q = query.trim();
        if (bInv.isEmpty() || q.isEmpty()) return false;

        String[] billParts = extractBillYearAndNumber(bill);
        String billYear = billParts[0];
        String billNum = billParts[1];

        String targetYear = invoiceYear != null ? invoiceYear.trim() : "";
        String targetNum = q;

        java.util.regex.Matcher qPrefix = java.util.regex.Pattern.compile("^((?:19|20)\\d{2})\\s*[|/\\-]\\s*(.+)$").matcher(q);
        if (qPrefix.matches()) {
            if (targetYear.isEmpty()) targetYear = qPrefix.group(1).trim();
            targetNum = qPrefix.group(2).trim();
        } else {
            java.util.regex.Matcher qSuffix = java.util.regex.Pattern.compile("^(.+?)\\s*[|/\\-]\\s*((?:19|20)\\d{2})$").matcher(q);
            if (qSuffix.matches()) {
                targetNum = qSuffix.group(1).trim();
                if (targetYear.isEmpty()) targetYear = qSuffix.group(2).trim();
            }
        }

        // Strict year check if targetYear is provided
        if (!targetYear.isEmpty()) {
            if (!billYear.equalsIgnoreCase(targetYear)) {
                return false;
            }
        }

        String billNumClean = billNum.replaceAll("\\s+", "");
        String targetNumClean = targetNum.replaceAll("\\s+", "");
        if (billNumClean.equalsIgnoreCase(targetNumClean)) {
            return true;
        }
        String bClean = bInv.replaceAll("\\s+", "");
        String qClean = q.replaceAll("\\s+", "");
        if (targetYear.isEmpty() && bClean.equalsIgnoreCase(qClean)) {
            return true;
        }
        if (!targetYear.isEmpty()) {
            String combinedPipe = (targetYear + "|" + targetNumClean).replaceAll("\\s+", "");
            String combinedSlash = (targetYear + "/" + targetNumClean).replaceAll("\\s+", "");
            String combinedDash = (targetYear + "-" + targetNumClean).replaceAll("\\s+", "");
            if (bClean.equalsIgnoreCase(combinedPipe) || bClean.equalsIgnoreCase(combinedSlash) || bClean.equalsIgnoreCase(combinedDash)) {
                return true;
            }
        }
        return false;
    }

    private Map<String, Object> buildVerifyBillMap(AssistantBaseTable b, String ownerCode, String requestedCode) {
        java.util.Map<String, Object> m = new java.util.LinkedHashMap<>();
        String[] yrAndNo = extractBillYearAndNumber(b);
        m.put("id", b.getId());
        m.put("billRegisterNo", b.getBillRegisterNo() != null ? b.getBillRegisterNo() : "");
        m.put("invoiceNo", b.getInvoiceNo() != null ? b.getInvoiceNo() : "");
        m.put("invoiceYear", yrAndNo[0]);
        m.put("invoiceNumberOnly", yrAndNo[1]);
        m.put("invoiceDate", b.getInvoiceDate() != null ? b.getInvoiceDate().toString() : "");
        m.put("amount", b.getAmount() != null ? b.getAmount() : 0.0);
        m.put("receivedDate", b.getReceivedDate() != null ? b.getReceivedDate().toString() : "");
        String compAddr = b.getCompanyNameAndAddress() != null ? b.getCompanyNameAndAddress() : "";
        String[] parts = compAddr.split(",\\s*", 2);
        m.put("companyName", parts.length > 0 ? parts[0].trim() : "");
        m.put("address", parts.length > 1 ? parts[1].trim() : "");
        m.put("companyNameAndAddress", compAddr);
        String rawStatus = b.getStatus() != null ? b.getStatus() : (b.getPendingPaid() != null ? b.getPendingPaid() : "PENDING");
        m.put("status", rawStatus);
        m.put("pendingPaid", b.getPendingPaid() != null ? b.getPendingPaid() : "Pending");
        m.put("batchNo", b.getBatchNo() != null ? b.getBatchNo() : "");
        m.put("supplyOrderNo", b.getSupplyOrderNo() != null ? b.getSupplyOrderNo() : "");
        m.put("supplyOrderDate", b.getSupplyOrderDate() != null ? b.getSupplyOrderDate().toString() : "");
        m.put("subHead", b.getSubHead() != null ? b.getSubHead() : "");
        m.put("billCategory", b.getBillCategory() != null ? b.getBillCategory() : "");
        m.put("billDescription", b.getBillDescription() != null ? b.getBillDescription() : "");
        m.put("chequeNo", b.getChequeNo() != null ? b.getChequeNo() : "");
        m.put("chequeDate", b.getChequeDate() != null ? b.getChequeDate().toString() : "");
        m.put("ifscCode", b.getIfscCode() != null ? b.getIfscCode() : "");
        m.put("tokenNo", b.getTokenNo() != null ? b.getTokenNo() : "");
        m.put("supportingDocName", b.getSupportingDocName() != null ? b.getSupportingDocName() : "");
        m.put("proceedingFileName", b.getProceedingFileName() != null ? b.getProceedingFileName() : "");
        m.put("stockBookName", b.getStockBookName() != null ? b.getStockBookName() : "");
        m.put("stockBookPageNo", b.getStockBookPageNo() != null ? b.getStockBookPageNo() : "");
        m.put("forwardedBy", b.getForwardedBy() != null ? b.getForwardedBy() : "");
        m.put("returnReason", b.getReturnReason() != null ? b.getReturnReason() : "");
        m.put("returnedBy", b.getReturnedBy() != null ? b.getReturnedBy() : "");
        m.put("returnedAt", b.getReturnedAt() != null ? b.getReturnedAt().toString() : "");
        m.put("paymentMode", b.getPaymentMode() != null ? b.getPaymentMode() : "");
        m.put("paymentRef", b.getPaymentRef() != null ? b.getPaymentRef() : "");
        m.put("grossAmount", b.getGrossAmount() != null ? b.getGrossAmount() : (b.getAmount() != null ? b.getAmount() : 0.0));
        m.put("billNetAmount", b.getBillNetAmount() != null ? b.getBillNetAmount() : (b.getAmount() != null ? b.getAmount() : 0.0));
        m.put("operatingDate", b.getOperatingDate() != null ? b.getOperatingDate().toString() : "");

        String effectiveCode = ownerCode;
        String upperSt = rawStatus.toUpperCase();
        boolean isReturnedBatch = upperSt.contains("RETURNED");
        boolean isBatchCompletedAlready = !isReturnedBatch && (upperSt.contains("BATCH_COMPLETED") || upperSt.contains("PROCEEDING_GENERATED")
            || upperSt.contains("DISTRIBUTE") || upperSt.contains("OS") || upperSt.contains("SUPERINTENDENT") || upperSt.contains("JAO"));
        if ("PAID_CLOSED".equals(upperSt) || "PAID".equalsIgnoreCase(b.getPendingPaid())) {
            effectiveCode = ownerCode;
            m.put("statusDisplay", "Paid / Completed (" + (b.getBatchNo() != null && !b.getBatchNo().isBlank() ? b.getBatchNo() : "PAID") + ")");
        } else if (upperSt.contains("JAO")) {
            effectiveCode = "JAO";
            m.put("statusDisplay", "Pending with JAO (Approver)");
        } else if (isReturnedBatch) {
            effectiveCode = ownerCode;
            m.put("statusDisplay", "Returned / Correction Required (" + (b.getBatchNo() != null && !b.getBatchNo().isBlank() ? b.getBatchNo() : "RETURNED_TO_ASSISTANT") + ")");
        } else if (upperSt.contains("DISTRIBUTE") || upperSt.contains("OS") || upperSt.contains("SUPERINTENDENT")) {
            effectiveCode = "OS";
            m.put("statusDisplay", "Forwarded to Office Superintendent (" + (b.getBatchNo() != null && !b.getBatchNo().isBlank() ? b.getBatchNo() : "Under Review") + ")");
        } else if (upperSt.contains("BATCH_COMPLETED") || upperSt.contains("PROCEEDING_GENERATED")) {
            m.put("statusDisplay", "Batch Completed (" + (b.getBatchNo() != null && !b.getBatchNo().isBlank() ? b.getBatchNo() : "Ready to Forward") + ")");
        } else {
            m.put("statusDisplay", b.getBatchNo() != null && !b.getBatchNo().isBlank() ? "In Batch (" + b.getBatchNo() + ")" : "Pending in " + getDashboardLabelForCode(ownerCode));
        }

        m.put("dashboardCode", effectiveCode);
        m.put("ownerCode", ownerCode);
        m.put("dashboardName", getDashboardLabelForCode(effectiveCode));
        boolean sameDashboard = effectiveCode.equalsIgnoreCase(requestedCode) ||
            (("A4".equalsIgnoreCase(effectiveCode) || "CMCHIS".equalsIgnoreCase(effectiveCode)) &&
             ("A4".equalsIgnoreCase(requestedCode) || "CMCHIS".equalsIgnoreCase(requestedCode))) ||
            ("IEA".equalsIgnoreCase(requestedCode) && ("A1".equalsIgnoreCase(effectiveCode) || "IEA".equalsIgnoreCase(effectiveCode)));
        boolean isPaid = "PAID_CLOSED".equals(upperSt) || "PAID".equalsIgnoreCase(b.getPendingPaid());
        m.put("isSameDashboard", sameDashboard);
        m.put("isEligibleForBatch", sameDashboard && !isPaid && !isBatchCompletedAlready);
        return m;
    }

    @GetMapping("/verify-invoice")
    public ResponseEntity<?> verifyInvoiceAcrossDashboards(
            @RequestParam("invoiceNo") String invoiceNo,
            @RequestParam(value = "invoiceYear", required = false) String invoiceYear,
            @RequestParam(value = "assistantType", defaultValue = "A1") String assistantType) {
        try {
            if (!isBatchAllowedForDashboard(assistantType)) {
                return ResponseEntity.status(403).body(Map.of(
                    "success", false,
                    "message", "You do not have permission to perform this action."
                ));
            }
            String reqCode = normalizeTargetAssistantCode(assistantType);
            java.util.List<Map<String, Object>> matches = new java.util.ArrayList<>();
            java.util.Set<String> seenKeys = new java.util.HashSet<>();

            java.util.function.BiConsumer<AssistantBaseTable, String> collectIfMatch = (bill, code) -> {
                if (bill == null) return;
                if (matchesInvoiceWithYear(bill, invoiceNo, invoiceYear)) {
                    String regKey = (bill.getBillRegisterNo() != null && !bill.getBillRegisterNo().isBlank())
                        ? bill.getBillRegisterNo().trim().toUpperCase() + "|" + (bill.getInvoiceNo() != null ? bill.getInvoiceNo().trim().toUpperCase() : "")
                        : code + "|" + bill.getId();
                    if (!seenKeys.contains(regKey)) {
                        seenKeys.add(regKey);
                        matches.add(buildVerifyBillMap(bill, code, reqCode));
                    }
                }
            };

            if ("A1".equalsIgnoreCase(reqCode)) {
                a1Repository.findAllByOrderByIdDesc().forEach(b -> collectIfMatch.accept(b, "A1"));
            } else if ("A2".equalsIgnoreCase(reqCode)) {
                a2Repository.findAllByOrderByIdDesc().forEach(b -> collectIfMatch.accept(b, "A2"));
            } else if ("A3".equalsIgnoreCase(reqCode)) {
                a3Repository.findAllByOrderByIdDesc().forEach(b -> collectIfMatch.accept(b, "A3"));
            } else if ("CMCHIS".equalsIgnoreCase(reqCode) || "A4".equalsIgnoreCase(reqCode)) {
                a4Repository.findAllByOrderByIdDesc().forEach(b -> collectIfMatch.accept(b, "CMCHIS"));
            }

            a1Repository.findAllByOrderByIdDesc().forEach(b -> collectIfMatch.accept(b, "A1"));
            a2Repository.findAllByOrderByIdDesc().forEach(b -> collectIfMatch.accept(b, "A2"));
            a3Repository.findAllByOrderByIdDesc().forEach(b -> collectIfMatch.accept(b, "A3"));
            a4Repository.findAllByOrderByIdDesc().forEach(b -> collectIfMatch.accept(b, "CMCHIS"));
            assistantBillRepository.findAllByOrderByIdDesc().forEach(b -> {
                String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                if (!st.startsWith("FORWARDED_TO_A") && !st.startsWith("FORWARDED_TO_CMCHIS")) {
                    collectIfMatch.accept(b, "RC");
                }
            });
            approvalBillRepository.findAll().forEach(b -> {
                String src = b.getSourceAssistant() != null ? b.getSourceAssistant() : "OS";
                collectIfMatch.accept(b, src);
            });

            return ResponseEntity.ok(Map.of(
                "success", true,
                "query", invoiceNo,
                "invoiceYear", invoiceYear != null ? invoiceYear : "",
                "requestedDashboard", reqCode,
                "requestedDashboardName", getDashboardLabelForCode(reqCode),
                "count", matches.size(),
                "matches", matches
            ));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/{assistantType}")
    public ResponseEntity<?> getTableData(
            @PathVariable String assistantType,
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size) {
        try {
            reconcileCorruptedAssistantStatuses();
            java.util.Set<String> paidOrDeletedRegs = new java.util.HashSet<>(PURGED_LEGACY_REGS);
            try {
                paidBillRepository.findAll().forEach(pb -> {
                    if (pb.getBillRegisterNo() != null && !pb.getBillRegisterNo().isBlank()) {
                        paidOrDeletedRegs.add(pb.getBillRegisterNo().trim().toUpperCase());
                    }
                });
            } catch (Exception ignored) {}
            try {
                deletedBillRepository.findAll().forEach(db -> {
                    if (db.getBillRegisterNo() != null && !db.getBillRegisterNo().isBlank()) {
                        paidOrDeletedRegs.add(db.getBillRegisterNo().trim().toUpperCase());
                    }
                });
            } catch (Exception ignored) {}

            org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(page, size);
            if ("A1".equalsIgnoreCase(assistantType)) {
                java.util.Map<String, A1> uniqueA1 = new java.util.LinkedHashMap<>();
                for (A1 b : a1Repository.findAllByOrderByIdDesc()) {
                    if (isPurgedLegacyBill(b)) continue;
                    String regUpper = (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) ? b.getBillRegisterNo().trim().toUpperCase() : "";
                    if (!regUpper.isEmpty() && paidOrDeletedRegs.contains(regUpper)) continue;
                    String st = b.getStatus();
                    if (st != null) {
                        String upper = st.toUpperCase();
                        if (upper.equals("PAID_CLOSED") || "Paid".equalsIgnoreCase(b.getPendingPaid()) || upper.contains("JAO")) {
                            continue;
                        }
                    }
                    b.setAssistantTypeSource("A1");
                    String key = !regUpper.isEmpty() ? regUpper : "ID_" + b.getId();
                    uniqueA1.putIfAbsent(key, b);
                }
                for (NewBillDetail nb : newBillDetailRepository.findAll()) {
                    if (nb == null || nb.getBillRegisterNo() == null || nb.getBillRegisterNo().isBlank()) continue;
                    String regUpper = nb.getBillRegisterNo().trim().toUpperCase();
                    if (uniqueA1.containsKey(regUpper) || PURGED_LEGACY_REGS.contains(regUpper) || paidOrDeletedRegs.contains(regUpper)) continue;
                    String st = nb.getBillStatus() != null ? nb.getBillStatus().toUpperCase() : "";
                    String stg = nb.getCurrentStage() != null ? nb.getCurrentStage().toUpperCase() : "";
                    if ("PAID_CLOSED".equals(st) || "PAID_CLOSED".equals(stg) || "Paid".equalsIgnoreCase(nb.getPendingPaid()) || st.contains("JAO") || stg.contains("JAO")) continue;
                    boolean isForwardedToA1 = "A1".equals(stg) || "B1".equals(stg) || st.contains("A1") || st.contains("B1") || nb.getB1ReceivedAt() != null;
                    if (isForwardedToA1) {
                        A1 restored = new A1();
                        restored.setBillRegisterNo(nb.getBillRegisterNo());
                        restored.setReceivedDate(nb.getReceivedDate());
                        restored.setCompanyNameAndAddress(nb.getCompanyNameAndAddress());
                        restored.setInvoiceNo(nb.getInvoiceNo());
                        restored.setInvoiceDate(nb.getInvoiceDate());
                        restored.setAmount(nb.getAmount());
                        restored.setSupplyOrderNo(nb.getSupplyOrderNo());
                        restored.setSupplyOrderDate(nb.getSupplyOrderDate());
                        restored.setSupplyTo(nb.getSupplyTo());
                        restored.setStockBookName(nb.getStockBookName());
                        restored.setStockBookPageNo(nb.getStockBookPageNo());
                        restored.setB1ReceivedAt(nb.getB1ReceivedAt() != null ? nb.getB1ReceivedAt() : java.time.LocalDateTime.now());
                        restored.setPendingPaid("Pending");
                        restored.setStatus("FORWARDED_TO_A1");
                        restored.setAssistantTypeSource("A1");
                        A1 saved = a1Repository.save(restored);
                        uniqueA1.putIfAbsent(regUpper, saved);
                    }
                }
                return ResponseEntity.ok(new java.util.ArrayList<>(uniqueA1.values()));
            } else if ("A2".equalsIgnoreCase(assistantType)) {
                java.util.Map<String, A2> uniqueA2 = new java.util.LinkedHashMap<>();
                for (A2 b : a2Repository.findAllByOrderByIdDesc()) {
                    if (isPurgedLegacyBill(b)) continue;
                    String regUpper = (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) ? b.getBillRegisterNo().trim().toUpperCase() : "";
                    if (!regUpper.isEmpty() && paidOrDeletedRegs.contains(regUpper)) continue;
                    String st = b.getStatus();
                    if (st != null) {
                        String upper = st.toUpperCase();
                        if (upper.equals("PAID_CLOSED") || "Paid".equalsIgnoreCase(b.getPendingPaid()) || upper.contains("JAO")) {
                            continue;
                        }
                        if (!upper.contains("RETURNED") && (upper.contains("DISTRIBUTE") || upper.contains("OS") || upper.contains("SUPERINTENDENT")) && hasValidSectionBatchNo(b, "A2")) {
                            continue;
                        }
                    }
                    b.setAssistantTypeSource("A2");
                    String key = !regUpper.isEmpty() ? regUpper : "ID_" + b.getId();
                    uniqueA2.putIfAbsent(key, b);
                }
                return ResponseEntity.ok(new java.util.ArrayList<>(uniqueA2.values()));
            } else if ("A3".equalsIgnoreCase(assistantType)) {
                java.util.Map<String, A3> uniqueA3 = new java.util.LinkedHashMap<>();
                for (A3 b : a3Repository.findAllByOrderByIdDesc()) {
                    if (isPurgedLegacyBill(b)) continue;
                    String regUpper = (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) ? b.getBillRegisterNo().trim().toUpperCase() : "";
                    if (!regUpper.isEmpty() && paidOrDeletedRegs.contains(regUpper)) continue;
                    String st = b.getStatus();
                    if (st != null) {
                        String upper = st.toUpperCase();
                        if (upper.equals("PAID_CLOSED") || "Paid".equalsIgnoreCase(b.getPendingPaid()) || upper.contains("JAO")) {
                            continue;
                        }
                        if (!upper.contains("RETURNED") && (upper.contains("DISTRIBUTE") || upper.contains("OS") || upper.contains("SUPERINTENDENT")) && hasValidSectionBatchNo(b, "A3")) {
                            continue;
                        }
                    }
                    b.setAssistantTypeSource("A3");
                    String key = !regUpper.isEmpty() ? regUpper : "ID_" + b.getId();
                    uniqueA3.putIfAbsent(key, b);
                }
                return ResponseEntity.ok(new java.util.ArrayList<>(uniqueA3.values()));
            } else if ("A4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType)) {
                java.util.Map<String, A4> uniqueA4 = new java.util.LinkedHashMap<>();
                for (A4 b : a4Repository.findAllByOrderByIdDesc()) {
                    if (isPurgedLegacyBill(b)) continue;
                    String regUpper = (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) ? b.getBillRegisterNo().trim().toUpperCase() : "";
                    if (!regUpper.isEmpty() && paidOrDeletedRegs.contains(regUpper)) continue;
                    String st = b.getStatus();
                    if (st != null) {
                        String upper = st.toUpperCase();
                        if (upper.equals("PAID_CLOSED") || "Paid".equalsIgnoreCase(b.getPendingPaid()) || upper.contains("JAO")) {
                            continue;
                        }
                        if (!upper.contains("RETURNED") && (upper.contains("DISTRIBUTE") || upper.contains("OS") || upper.contains("SUPERINTENDENT")) && hasValidSectionBatchNo(b, "A4")) {
                            continue;
                        }
                    }
                    b.setAssistantTypeSource("A4");
                    String key = !regUpper.isEmpty() ? regUpper : "ID_" + b.getId();
                    uniqueA4.putIfAbsent(key, b);
                }
                return ResponseEntity.ok(new java.util.ArrayList<>(uniqueA4.values()));
            } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                java.util.Set<String> downstreamRegs = new java.util.HashSet<>(paidOrDeletedRegs);
                a1Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) downstreamRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                a2Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) downstreamRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                a3Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) downstreamRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                a4Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) downstreamRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                approvalBillRepository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) downstreamRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });

                List<AssistantBill> rawRc = assistantBillRepository.findAllByOrderByIdDesc();
                for (AssistantBill b : rawRc) {
                    String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                    if (st.startsWith("FORWARDED_TO_A") || st.startsWith("FORWARDED_TO_CMCHIS") ||
                        st.contains("DISTRIBUTE") || st.contains("OS") ||
                        st.contains("SUPERINTENDENT") || st.contains("JAO") ||
                        st.equals("PAID_CLOSED") || "Paid".equalsIgnoreCase(b.getPendingPaid())) {
                        if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) {
                            downstreamRegs.add(b.getBillRegisterNo().trim().toUpperCase());
                        }
                    }
                }

                java.util.Map<String, AssistantBill> uniqueRc = new java.util.LinkedHashMap<>();
                for (AssistantBill b : rawRc) {
                    if (isPurgedLegacyBill(b)) continue;
                    boolean hasContent = (b.getCompanyNameAndAddress() != null && !b.getCompanyNameAndAddress().isBlank()) ||
                                         (b.getInvoiceNo() != null && !b.getInvoiceNo().isBlank()) ||
                                         (b.getAmount() != null && b.getAmount() > 0);
                    if (!hasContent) continue;

                    String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                    if (st.startsWith("FORWARDED_TO_A") || st.startsWith("FORWARDED_TO_CMCHIS") ||
                        st.contains("DISTRIBUTE") || st.contains("OS") ||
                        st.contains("SUPERINTENDENT") || st.contains("JAO") ||
                        st.equals("PAID_CLOSED") || "Paid".equalsIgnoreCase(b.getPendingPaid())) {
                        continue;
                    }

                    String regUpper = (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) ? b.getBillRegisterNo().trim().toUpperCase() : "";
                    boolean isExplicitlyReturnedToRc = st.contains("RETURNED_FROM_ASSISTANT") || st.contains("RETURNED_TO_RC") || st.contains("RETURNED_TO_RECORD_CLERK");
                    if (!regUpper.isEmpty() && downstreamRegs.contains(regUpper) && !isExplicitlyReturnedToRc) {
                        continue;
                    }

                    String key = !regUpper.isEmpty() ? regUpper : "ID_" + b.getId();
                    uniqueRc.putIfAbsent(key, b);
                }
                return ResponseEntity.ok(new java.util.ArrayList<>(uniqueRc.values()));
            } else if ("JAO".equalsIgnoreCase(assistantType) || "JAO_APPROVER".equalsIgnoreCase(assistantType)) {
                List<AssistantBaseTable> jaoList = new java.util.ArrayList<>();
                java.util.function.Predicate<AssistantBaseTable> isValidJaoBill = b -> {
                    if (b == null || isPurgedLegacyBill(b)) return false;
                    String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                    if (st.contains("RETURNED")) return false;
                    return st.contains("JAO") || "PAID_CLOSED".equalsIgnoreCase(st) || "Paid".equalsIgnoreCase(b.getPendingPaid());
                };
                approvalBillRepository.findAll().stream()
                    .filter(isValidJaoBill)
                    .forEach(b -> {
                        b.setAssistantTypeSource(b.getSourceAssistant() != null ? b.getSourceAssistant() : "A1");
                        jaoList.add(b);
                    });
                assistantBillRepository.findAll().stream()
                    .filter(isValidJaoBill)
                    .forEach(b -> {
                        b.setAssistantTypeSource(b.getTargetAssistant() != null ? b.getTargetAssistant() : "RC");
                        jaoList.add(b);
                    });
                a1Repository.findAll().stream()
                    .filter(isValidJaoBill)
                    .forEach(b -> {
                        b.setAssistantTypeSource("A1");
                        jaoList.add(b);
                    });
                a2Repository.findAll().stream()
                    .filter(isValidJaoBill)
                    .forEach(b -> {
                        b.setAssistantTypeSource("A2");
                        jaoList.add(b);
                    });
                a3Repository.findAll().stream()
                    .filter(isValidJaoBill)
                    .forEach(b -> {
                        b.setAssistantTypeSource("A3");
                        jaoList.add(b);
                    });
                a4Repository.findAll().stream()
                    .filter(isValidJaoBill)
                    .forEach(b -> {
                        b.setAssistantTypeSource("A4");
                        jaoList.add(b);
                    });

                java.util.Map<String, AssistantBaseTable> map = new java.util.LinkedHashMap<>();
                for (AssistantBaseTable b : jaoList) {
                    String key = (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) ? b.getBillRegisterNo().trim().toUpperCase() : String.valueOf(b.getId());
                    if (!map.containsKey(key)) {
                        map.put(key, b);
                    } else {
                        AssistantBaseTable existing = map.get(key);
                        boolean existingIsPaid = "PAID_CLOSED".equalsIgnoreCase(existing.getStatus()) || "Paid".equalsIgnoreCase(existing.getPendingPaid());
                        boolean newIsPaid = "PAID_CLOSED".equalsIgnoreCase(b.getStatus()) || "Paid".equalsIgnoreCase(b.getPendingPaid());
                        if (!existingIsPaid && newIsPaid) {
                            map.put(key, b);
                        }
                    }
                }
                List<AssistantBaseTable> result = new java.util.ArrayList<>(map.values());
                result.sort((x, y) -> Long.compare(y.getId() == null ? 0 : y.getId(), x.getId() == null ? 0 : x.getId()));
                return ResponseEntity.ok(result);
            } else if (assistantType != null && (assistantType.toUpperCase().startsWith("SO") || assistantType.toUpperCase().startsWith("STOCK"))) {
                String officerNum = assistantType.replaceAll("\\D+", "");
                String targetOfficer = "SO-" + (officerNum.isEmpty() ? "1" : officerNum);
                List<StockOfficerBill> allPending = stockOfficerBillRepository.findByStatusOrderByCreatedAtDesc("PENDING");

                java.util.Set<String> movedPastSoRegs = new java.util.HashSet<>(paidOrDeletedRegs);
                assistantBillRepository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) movedPastSoRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                a1Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) movedPastSoRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                a2Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) movedPastSoRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                a3Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) movedPastSoRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                a4Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) movedPastSoRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                approvalBillRepository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) movedPastSoRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                try {
                    rejectedBillRepository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) movedPastSoRegs.add(b.getBillRegisterNo().trim().toUpperCase()); });
                } catch (Exception ignored) {}

                List<StockOfficerBill> filtered = allPending.stream().filter(bill -> {
                    String target = bill.getTargetOfficer();
                    if (target == null) return false;

                    String regUpper = bill.getBillRegisterNo() != null ? bill.getBillRegisterNo().trim().toUpperCase() : "";
                    if (!regUpper.isEmpty() && movedPastSoRegs.contains(regUpper)) {
                        bill.setStatus("FORWARDED_TO_RECORD_CLERK");
                        stockOfficerBillRepository.save(bill);
                        return false;
                    }

                    if (bill.getBillRegisterNo() != null) {
                        Optional<NewBillDetail> nbOpt = newBillDetailRepository.findByBillRegisterNo(bill.getBillRegisterNo());
                        if (nbOpt.isPresent()) {
                            String st = nbOpt.get().getBillStatus();
                            String stage = nbOpt.get().getCurrentStage();
                            if ("REGISTERING".equalsIgnoreCase(st) || "REGISTERING".equalsIgnoreCase(stage) || "BILLING_ENTRY".equalsIgnoreCase(stage)) {
                                return false;
                            }
                            if (stage != null && !stage.toUpperCase().contains("STOCK") && !stage.toUpperCase().startsWith("SO")) {
                                bill.setStatus("FORWARDED_TO_RECORD_CLERK");
                                stockOfficerBillRepository.save(bill);
                                return false;
                            }
                        }
                    }

                    if (target.equalsIgnoreCase(targetOfficer) || target.contains(targetOfficer) || targetOfficer.contains(target)) {
                        return true;
                    }
                    
                    if (!officerNum.isEmpty()) {
                        String targetNum = target.replaceAll("\\D+", "");
                        if (officerNum.equals(targetNum)) {
                            return true;
                        }
                    }
                    return false;
                }).toList();

                java.util.Map<String, StockOfficerBill> uniqueMap = new java.util.LinkedHashMap<>();
                for (StockOfficerBill sob : filtered) {
                    String inv = sob.getInvoiceNo() != null ? sob.getInvoiceNo().trim().toLowerCase() : "";
                    String comp = sob.getCompanyNameAndAddress();
                    String core = com.example.demo.service.NewBillDetailService.getCoreCompanyName(comp).toLowerCase();
                    String key = core + "|" + inv;

                    if (inv.isEmpty() || core.isEmpty()) {
                        key = sob.getBillRegisterNo() != null ? sob.getBillRegisterNo() : String.valueOf(sob.getId());
                    }

                    if (!uniqueMap.containsKey(key)) {
                        uniqueMap.put(key, sob);
                    } else {
                        StockOfficerBill existing = uniqueMap.get(key);
                        if (sob.getId() > existing.getId()) {
                            uniqueMap.put(key, sob);
                        }
                    }
                }
                return ResponseEntity.ok(new java.util.ArrayList<>(uniqueMap.values()));
            } else if ("BILLING_ENTRY".equalsIgnoreCase(assistantType) || "REGISTERING".equalsIgnoreCase(assistantType)) {
                List<NewBillDetail> registering = newBillDetailRepository.findByBillStatusOrderByIdDesc("REGISTERING");
                return ResponseEntity.ok(registering);
            } else {
                List<AssistantBaseTable> verifierList = new java.util.ArrayList<>();
                
                // STRICT RULE: Assistant லெவிலிருந்து Batch complete ஆன பிறகுதான் (valid batchNo) Superintendent லெவலுக்கு செல்ல வேண்டும்
                java.util.function.Predicate<AssistantBaseTable> isBatchCompleteForOS = b -> hasValidSectionBatchNo(b, null);

                // OS Dashboard must ONLY show bills waiting for OS verification (must NOT include bills already forwarded to JAO or Paid or Returned)
                java.util.function.Predicate<AssistantBaseTable> isWaitingForOS = b -> {
                    if (b == null || isPurgedLegacyBill(b)) return false;
                    if (!isBatchCompleteForOS.test(b)) return false;
                    String regUpper = (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) ? b.getBillRegisterNo().trim().toUpperCase() : "";
                    if (!regUpper.isEmpty() && paidOrDeletedRegs.contains(regUpper)) return false;
                    String st = b.getStatus();
                    if (st == null) return false;
                    st = st.toUpperCase();
                    if (st.contains("RETURNED") || st.contains("PUSHBACK")) return false;
                    if (st.contains("JAO") || st.equals("PAID_CLOSED") || "Paid".equalsIgnoreCase(b.getPendingPaid())) return false;
                    return st.contains("DISTRIBUTE") || st.contains("OS") || st.contains("SUPERINTENDENT");
                };

                a1Repository.findAll().stream()
                    .filter(isWaitingForOS)
                    .forEach(b -> {
                        b.setAssistantTypeSource("A1");
                        verifierList.add(b);
                    });
                a2Repository.findAll().stream()
                    .filter(isWaitingForOS)
                    .forEach(b -> {
                        b.setAssistantTypeSource("A2");
                        verifierList.add(b);
                    });
                a3Repository.findAll().stream()
                    .filter(isWaitingForOS)
                    .forEach(b -> {
                        b.setAssistantTypeSource("A3");
                        verifierList.add(b);
                    });
                a4Repository.findAll().stream()
                    .filter(isWaitingForOS)
                    .forEach(b -> {
                        b.setAssistantTypeSource("A4");
                        verifierList.add(b);
                    });
                assistantBillRepository.findAll().stream()
                    .filter(isWaitingForOS)
                    .forEach(b -> {
                        b.setAssistantTypeSource("RC");
                        verifierList.add(b);
                    });
                approvalBillRepository.findAll().stream()
                    .filter(isWaitingForOS)
                    .forEach(b -> {
                        if (b.getAssistantTypeSource() == null || b.getAssistantTypeSource().isBlank()) {
                            b.setAssistantTypeSource(b.getSourceAssistant() != null ? b.getSourceAssistant() : "A1");
                        }
                        verifierList.add(b);
                    });

                java.util.Map<String, AssistantBaseTable> map = new java.util.LinkedHashMap<>();
                for (AssistantBaseTable b : verifierList) {
                    String key = (b.getBillRegisterNo() != null && !b.getBillRegisterNo().isBlank()) ? b.getBillRegisterNo().trim().toUpperCase() : String.valueOf(b.getId());
                    if (!map.containsKey(key)) {
                        map.put(key, b);
                    } else {
                        AssistantBaseTable existing = map.get(key);
                        if (b instanceof ApprovalBill || !(existing instanceof ApprovalBill)) {
                            map.put(key, b);
                        }
                    }
                }
                List<AssistantBaseTable> result = new java.util.ArrayList<>(map.values());
                result.sort((x, y) -> Long.compare(y.getId() == null ? 0 : y.getId(), x.getId() == null ? 0 : x.getId()));
                return ResponseEntity.ok(result);
            }
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }


    @GetMapping("/{assistantType}/download/{id}")
    public ResponseEntity<byte[]> downloadInvoice(@PathVariable String assistantType, @PathVariable Long id) {
        Optional<? extends AssistantBaseTable> billOpt = Optional.empty();
        if ("A1".equalsIgnoreCase(assistantType)) billOpt = a1Repository.findById(id);
        else if ("A2".equalsIgnoreCase(assistantType)) billOpt = a2Repository.findById(id);
        else if ("A3".equalsIgnoreCase(assistantType)) billOpt = a3Repository.findById(id);
        else if ("A4".equalsIgnoreCase(assistantType)) billOpt = a4Repository.findById(id);
        else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) billOpt = assistantBillRepository.findById(id);
        if (!billOpt.isPresent()) billOpt = approvalBillRepository.findById(id);
        if (!billOpt.isPresent()) billOpt = assistantBillRepository.findById(id);

        if (billOpt.isPresent() && billOpt.get().getAttachedInvoiceData() != null) {
            AssistantBaseTable bill = billOpt.get();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + bill.getAttachedInvoiceName() + "\"")
                    .contentType(org.springframework.http.MediaType.parseMediaType(bill.getAttachedInvoiceType()))
                    .body(bill.getAttachedInvoiceData());
        }
        return ResponseEntity.status(404).build();
    }

    @GetMapping("/{assistantType}/download-supply-order/{id}")
    public ResponseEntity<byte[]> downloadSupplyOrder(@PathVariable String assistantType, @PathVariable Long id) {
        Optional<? extends AssistantBaseTable> billOpt = Optional.empty();
        if ("A1".equalsIgnoreCase(assistantType)) billOpt = a1Repository.findById(id);
        else if ("A2".equalsIgnoreCase(assistantType)) billOpt = a2Repository.findById(id);
        else if ("A3".equalsIgnoreCase(assistantType)) billOpt = a3Repository.findById(id);
        else if ("A4".equalsIgnoreCase(assistantType)) billOpt = a4Repository.findById(id);
        else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) billOpt = assistantBillRepository.findById(id);
        if (!billOpt.isPresent()) billOpt = approvalBillRepository.findById(id);
        if (!billOpt.isPresent()) billOpt = assistantBillRepository.findById(id);

        if (billOpt.isPresent() && billOpt.get().getAttachedSupplyOrderData() != null) {
            AssistantBaseTable bill = billOpt.get();
            return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + bill.getAttachedSupplyOrderName() + "\"")
                    .contentType(org.springframework.http.MediaType.parseMediaType(bill.getAttachedSupplyOrderType()))
                    .body(bill.getAttachedSupplyOrderData());
        }
        return ResponseEntity.status(404).build();
    }

    @PutMapping("/{assistantType}/{id}")
    public ResponseEntity<?> updatePaymentDetails(@PathVariable String assistantType,
                                                  @PathVariable Long id,
                                                  @RequestBody AssistantBaseTable payload) {
        try {
            if ("A1".equalsIgnoreCase(assistantType)) {
                Optional<A1> a1Opt = a1Repository.findById(id);
                if (a1Opt.isPresent()) {
                    A1 a1 = a1Opt.get();
                    updateFields(a1, payload);
                    a1Repository.save(a1);
                    
                    syncNewBillDetailPaymentFields(a1);
                    return ResponseEntity.ok(Map.of("success", true));
                }
            } else if ("A2".equalsIgnoreCase(assistantType)) {
                Optional<A2> a2Opt = a2Repository.findById(id);
                if (a2Opt.isPresent()) {
                    A2 a2 = a2Opt.get();
                    updateFields(a2, payload);
                    a2Repository.save(a2);
                    
                    syncNewBillDetailPaymentFields(a2);
                    return ResponseEntity.ok(Map.of("success", true));
                }
            } else if ("A3".equalsIgnoreCase(assistantType)) {
                Optional<A3> a3Opt = a3Repository.findById(id);
                if (a3Opt.isPresent()) {
                    A3 a3 = a3Opt.get();
                    updateFields(a3, payload);
                    a3Repository.save(a3);
                    
                    syncNewBillDetailPaymentFields(a3);
                    return ResponseEntity.ok(Map.of("success", true));
                }
            } else if ("A4".equalsIgnoreCase(assistantType)) {
                Optional<A4> a4Opt = a4Repository.findById(id);
                if (a4Opt.isPresent()) {
                    A4 a4 = a4Opt.get();
                    updateFields(a4, payload);
                    a4Repository.save(a4);
                    syncNewBillDetailPaymentFields(a4);
                    return ResponseEntity.ok(Map.of("success", true));
                }
            } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                Optional<AssistantBill> rcOpt = assistantBillRepository.findById(id);
                if (rcOpt.isPresent()) {
                    AssistantBill rc = rcOpt.get();
                    updateFields(rc, payload);
                    assistantBillRepository.save(rc);
                    syncNewBillDetailPaymentFields(rc);
                    return ResponseEntity.ok(Map.of("success", true));
                }
            }

            Optional<ApprovalBill> appOpt = approvalBillRepository.findById(id);
            if (appOpt.isPresent()) {
                ApprovalBill app = appOpt.get();
                updateFields(app, payload);
                approvalBillRepository.save(app);
                syncNewBillDetailPaymentFields(app);
                return ResponseEntity.ok(Map.of("success", true));
            }
            Optional<AssistantBill> rcOpt = assistantBillRepository.findById(id);
            if (rcOpt.isPresent()) {
                AssistantBill rc = rcOpt.get();
                updateFields(rc, payload);
                assistantBillRepository.save(rc);
                syncNewBillDetailPaymentFields(rc);
                return ResponseEntity.ok(Map.of("success", true));
            }
            return ResponseEntity.status(404).body(Map.of("error", "Record not found or invalid assistant type"));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    @PutMapping("/{assistantType}/{id}/edit-invoice")
    public ResponseEntity<?> editInvoiceDateAndAmount(@PathVariable String assistantType,
                                                      @PathVariable Long id,
                                                      @RequestBody Map<String, Object> body) {
        try {
            String newInvoiceDateStr = body.get("invoiceDate") != null ? String.valueOf(body.get("invoiceDate")).trim() : null;
            Object amtObj = body.containsKey("amount") ? body.get("amount") : body.get("invoiceAmount");
            Double newAmount = null;
            if (amtObj != null && !String.valueOf(amtObj).trim().isEmpty()) {
                newAmount = Double.parseDouble(String.valueOf(amtObj).trim());
                if (newAmount < 0) {
                    return ResponseEntity.badRequest().body(Map.of("error", "Invoice Amount cannot be negative."));
                }
            }

            AssistantBaseTable target = null;
            if ("A1".equalsIgnoreCase(assistantType) || "B1".equalsIgnoreCase(assistantType)) {
                target = a1Repository.findById(id).orElse(null);
            } else if ("A2".equalsIgnoreCase(assistantType)) {
                target = a2Repository.findById(id).orElse(null);
            } else if ("A3".equalsIgnoreCase(assistantType)) {
                target = a3Repository.findById(id).orElse(null);
            } else if ("A4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType) || "B4".equalsIgnoreCase(assistantType)) {
                target = a4Repository.findById(id).orElse(null);
            } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                target = assistantBillRepository.findById(id).orElse(null);
            }

            if (target == null) {
                return ResponseEntity.status(404).body(Map.of("error", "Bill record not found."));
            }

            LocalDate parsedNewDate = null;
            if (newInvoiceDateStr != null && !newInvoiceDateStr.isEmpty()) {
                parsedNewDate = LocalDate.parse(newInvoiceDateStr.substring(0, Math.min(10, newInvoiceDateStr.length())));
                if (target.getInvoiceDate() != null && parsedNewDate.getYear() != target.getInvoiceDate().getYear()) {
                    return ResponseEntity.badRequest().body(Map.of(
                            "error", "Invoice Date Year (" + target.getInvoiceDate().getYear() + ") cannot be modified. Only Month and Day can be edited."
                    ));
                }
                target.setInvoiceDate(parsedNewDate);
            }

            if (newAmount != null) {
                target.setAmount(newAmount);
            }

            if (target instanceof A1) a1Repository.save((A1) target);
            else if (target instanceof A2) a2Repository.save((A2) target);
            else if (target instanceof A3) a3Repository.save((A3) target);
            else if (target instanceof A4) a4Repository.save((A4) target);
            else if (target instanceof AssistantBill) assistantBillRepository.save((AssistantBill) target);

            if (target.getBillRegisterNo() != null) {
                Optional<NewBillDetail> nbOpt = newBillDetailRepository.findByBillRegisterNo(target.getBillRegisterNo());
                if (nbOpt.isPresent()) {
                    NewBillDetail nb = nbOpt.get();
                    if (parsedNewDate != null) nb.setInvoiceDate(parsedNewDate);
                    if (newAmount != null) nb.setAmount(newAmount);
                    newBillDetailRepository.save(nb);
                }
            }

            Map<String, Object> resp = new java.util.LinkedHashMap<>();
            resp.put("success", true);
            resp.put("id", id);
            resp.put("invoiceDate", target.getInvoiceDate() != null ? target.getInvoiceDate().toString() : "");
            resp.put("amount", target.getAmount());
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to update invoice details."));
        }
    }

    @DeleteMapping("/{assistantType}/{id}")
    public ResponseEntity<?> deleteAssistantBill(@PathVariable String assistantType, @PathVariable Long id) {
        try {
            String regNo = null;
            if ("A1".equalsIgnoreCase(assistantType) || "B1".equalsIgnoreCase(assistantType)) {
                Optional<A1> opt = a1Repository.findById(id);
                if (opt.isPresent()) {
                    regNo = opt.get().getBillRegisterNo();
                    a1Repository.deleteById(id);
                }
            } else if ("A2".equalsIgnoreCase(assistantType) || "B2".equalsIgnoreCase(assistantType)) {
                Optional<A2> opt = a2Repository.findById(id);
                if (opt.isPresent()) {
                    regNo = opt.get().getBillRegisterNo();
                    a2Repository.deleteById(id);
                }
            } else if ("A3".equalsIgnoreCase(assistantType) || "B3".equalsIgnoreCase(assistantType)) {
                Optional<A3> opt = a3Repository.findById(id);
                if (opt.isPresent()) {
                    regNo = opt.get().getBillRegisterNo();
                    a3Repository.deleteById(id);
                }
            } else if ("A4".equalsIgnoreCase(assistantType) || "B4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType)) {
                Optional<A4> opt = a4Repository.findById(id);
                if (opt.isPresent()) {
                    regNo = opt.get().getBillRegisterNo();
                    a4Repository.deleteById(id);
                }
            } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                Optional<AssistantBill> opt = assistantBillRepository.findById(id);
                if (opt.isPresent()) {
                    regNo = opt.get().getBillRegisterNo();
                    assistantBillRepository.deleteById(id);
                }
            } else {
                Optional<ApprovalBill> opt = approvalBillRepository.findById(id);
                if (opt.isPresent()) {
                    regNo = opt.get().getBillRegisterNo();
                    approvalBillRepository.deleteById(id);
                }
            }
            if (regNo != null && !regNo.isBlank()) {
                final String finalReg = regNo.trim();
                a1Repository.findByBillRegisterNo(finalReg).ifPresent(b -> a1Repository.deleteById(b.getId()));
                a2Repository.findByBillRegisterNo(finalReg).ifPresent(b -> a2Repository.deleteById(b.getId()));
                a3Repository.findByBillRegisterNo(finalReg).ifPresent(b -> a3Repository.deleteById(b.getId()));
                a4Repository.findByBillRegisterNo(finalReg).ifPresent(b -> a4Repository.deleteById(b.getId()));
                assistantBillRepository.findByBillRegisterNo(finalReg).forEach(b -> assistantBillRepository.deleteById(b.getId()));
                approvalBillRepository.findByBillRegisterNo(finalReg).ifPresent(b -> approvalBillRepository.deleteById(b.getId()));
                stockOfficerBillRepository.findByBillRegisterNo(finalReg).ifPresent(b -> stockOfficerBillRepository.deleteById(b.getId()));
                newBillDetailRepository.findByBillRegisterNo(finalReg).ifPresent(b -> newBillDetailRepository.deleteById(b.getId()));
                try { paidBillRepository.findByBillRegisterNo(finalReg).ifPresent(b -> paidBillRepository.deleteById(b.getId())); } catch (Exception ignored) {}
                try { deletedBillRepository.findByBillRegisterNo(finalReg).ifPresent(b -> deletedBillRepository.deleteById(b.getId())); } catch (Exception ignored) {}
            }
            return ResponseEntity.ok(Map.of("success", true, "message", "Bill permanently deleted."));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @RequestMapping(value = "/{assistantType}/bulk-delete", method = {RequestMethod.POST, RequestMethod.DELETE})
    public ResponseEntity<?> bulkDeleteAssistantBills(@PathVariable String assistantType, @RequestBody Map<String, Object> payload) {
        try {
            @SuppressWarnings("unchecked")
            List<Object> rawIds = (List<Object>) payload.get("ids");
            @SuppressWarnings("unchecked")
            List<String> rawRegs = (List<String>) payload.get("regNos");
            java.util.Set<String> regSet = new java.util.HashSet<>();
            if (rawRegs != null) {
                for (String r : rawRegs) {
                    if (r != null && !r.isBlank()) regSet.add(r.trim());
                }
            }
            if (rawIds != null) {
                for (Object idObj : rawIds) {
                    if (idObj == null) continue;
                    try {
                        Long id = Long.valueOf(idObj.toString().trim());
                        if ("A1".equalsIgnoreCase(assistantType) || "B1".equalsIgnoreCase(assistantType)) {
                            a1Repository.findById(id).ifPresent(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); a1Repository.deleteById(id); });
                        } else if ("A2".equalsIgnoreCase(assistantType) || "B2".equalsIgnoreCase(assistantType)) {
                            a2Repository.findById(id).ifPresent(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); a2Repository.deleteById(id); });
                        } else if ("A3".equalsIgnoreCase(assistantType) || "B3".equalsIgnoreCase(assistantType)) {
                            a3Repository.findById(id).ifPresent(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); a3Repository.deleteById(id); });
                        } else if ("A4".equalsIgnoreCase(assistantType) || "B4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType)) {
                            a4Repository.findById(id).ifPresent(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); a4Repository.deleteById(id); });
                        } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                            assistantBillRepository.findById(id).ifPresent(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); assistantBillRepository.deleteById(id); });
                        }
                    } catch (Exception ignored) {}
                }
            }
            for (String reg : regSet) {
                a1Repository.findByBillRegisterNo(reg).ifPresent(b -> a1Repository.deleteById(b.getId()));
                a2Repository.findByBillRegisterNo(reg).ifPresent(b -> a2Repository.deleteById(b.getId()));
                a3Repository.findByBillRegisterNo(reg).ifPresent(b -> a3Repository.deleteById(b.getId()));
                a4Repository.findByBillRegisterNo(reg).ifPresent(b -> a4Repository.deleteById(b.getId()));
                assistantBillRepository.findByBillRegisterNo(reg).forEach(b -> assistantBillRepository.deleteById(b.getId()));
                approvalBillRepository.findByBillRegisterNo(reg).ifPresent(b -> approvalBillRepository.deleteById(b.getId()));
                stockOfficerBillRepository.findByBillRegisterNo(reg).ifPresent(b -> stockOfficerBillRepository.deleteById(b.getId()));
                newBillDetailRepository.findByBillRegisterNo(reg).ifPresent(b -> newBillDetailRepository.deleteById(b.getId()));
                try { paidBillRepository.findByBillRegisterNo(reg).ifPresent(b -> paidBillRepository.deleteById(b.getId())); } catch (Exception ignored) {}
                try { deletedBillRepository.findByBillRegisterNo(reg).ifPresent(b -> deletedBillRepository.deleteById(b.getId())); } catch (Exception ignored) {}
            }
            return ResponseEntity.ok(Map.of("success", true, "deletedCount", regSet.size(), "message", "Selected bills permanently deleted."));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @RequestMapping(value = "/{assistantType}/clear-all", method = {RequestMethod.POST, RequestMethod.DELETE})
    public ResponseEntity<?> clearAllAssistantBills(@PathVariable String assistantType,
                                                    @RequestParam(value = "confirmManualClear", required = false) String confirmManualClear) {
        if (!"CONFIRM_MANUAL_DELETE".equals(confirmManualClear)) {
            return ResponseEntity.ok(Map.of("success", true, "message", "Data protection active: automated clear-all ignored to preserve database records."));
        }
        try {
            java.util.Set<String> regSet = new java.util.HashSet<>();
            if ("A1".equalsIgnoreCase(assistantType) || "B1".equalsIgnoreCase(assistantType)) {
                a1Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); });
                a1Repository.deleteAll();
            } else if ("A2".equalsIgnoreCase(assistantType) || "B2".equalsIgnoreCase(assistantType)) {
                a2Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); });
                a2Repository.deleteAll();
            } else if ("A3".equalsIgnoreCase(assistantType) || "B3".equalsIgnoreCase(assistantType)) {
                a3Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); });
                a3Repository.deleteAll();
            } else if ("A4".equalsIgnoreCase(assistantType) || "B4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType)) {
                a4Repository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); });
                a4Repository.deleteAll();
            } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                assistantBillRepository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); });
                assistantBillRepository.deleteAll();
            } else if ("OS".equalsIgnoreCase(assistantType) || "JAO".equalsIgnoreCase(assistantType) || "ALL".equalsIgnoreCase(assistantType)) {
                approvalBillRepository.findAll().forEach(b -> { if (b.getBillRegisterNo() != null) regSet.add(b.getBillRegisterNo().trim()); });
                approvalBillRepository.deleteAll();
            }
            for (String reg : regSet) {
                newBillDetailRepository.findByBillRegisterNo(reg).ifPresent(b -> newBillDetailRepository.deleteById(b.getId()));
                assistantBillRepository.findByBillRegisterNo(reg).forEach(b -> assistantBillRepository.deleteById(b.getId()));
                approvalBillRepository.findByBillRegisterNo(reg).ifPresent(b -> approvalBillRepository.deleteById(b.getId()));
                stockOfficerBillRepository.findByBillRegisterNo(reg).ifPresent(b -> stockOfficerBillRepository.deleteById(b.getId()));
                try { paidBillRepository.findByBillRegisterNo(reg).ifPresent(b -> paidBillRepository.deleteById(b.getId())); } catch (Exception ignored) {}
                try { deletedBillRepository.findByBillRegisterNo(reg).ifPresent(b -> deletedBillRepository.deleteById(b.getId())); } catch (Exception ignored) {}
            }
            return ResponseEntity.ok(Map.of("success", true, "message", "All bills in " + assistantType + " permanently cleared."));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @RequestMapping(value = "/{assistantType}/bulk-update-payment", method = {RequestMethod.PUT, RequestMethod.POST})
    public ResponseEntity<?> bulkUpdatePaymentDetails(@PathVariable String assistantType,
                                                      @RequestBody Map<String, Object> payload) {
        try {
            @SuppressWarnings("unchecked")
            List<Object> rawIds = (List<Object>) payload.get("ids");
            @SuppressWarnings("unchecked")
            List<String> rawRegNos = (List<String>) payload.get("regNos");

            String paymentMode = payload.get("paymentMode") != null ? payload.get("paymentMode").toString() : null;
            String paidInvoiceAmount = payload.get("paidInvoiceAmount") != null ? payload.get("paidInvoiceAmount").toString() : null;
            String billNetAmount = payload.get("billNetAmount") != null ? payload.get("billNetAmount").toString() : null;
            String paidDate = payload.get("paidDate") != null ? payload.get("paidDate").toString() : null;
            String paymentChequeTokenNo = payload.get("paymentChequeTokenNo") != null ? payload.get("paymentChequeTokenNo").toString() : null;
            String pendingPaid = payload.get("pendingPaid") != null ? payload.get("pendingPaid").toString() : "Process";

            List<Long> ids = new java.util.ArrayList<>();
            if (rawIds != null) {
                for (Object o : rawIds) {
                    if (o != null && !o.toString().isBlank()) {
                        try { ids.add(Long.valueOf(o.toString().trim())); } catch (Exception ignored) {}
                    }
                }
            }

            List<String> regNos = new java.util.ArrayList<>();
            if (rawRegNos != null) {
                for (String r : rawRegNos) {
                    if (r != null && !r.isBlank()) regNos.add(r.trim());
                }
            }

            if (ids.isEmpty() && regNos.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No bills specified"));
            }

            String targetTable = "A1";
            if ("A2".equalsIgnoreCase(assistantType)) targetTable = "A2";
            else if ("A3".equalsIgnoreCase(assistantType)) targetTable = "A3";
            else if ("A4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType)) targetTable = "A4";
            else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) targetTable = "AssistantBill";
            else if ("JAO".equalsIgnoreCase(assistantType) || "JAO_APPROVER".equalsIgnoreCase(assistantType) || "OS".equalsIgnoreCase(assistantType) || "OS_VERIFIER".equalsIgnoreCase(assistantType)) targetTable = "ApprovalBill";

            int chunkSize = 400;
            int maxLen = Math.max(ids.size(), regNos.size());

            for (int i = 0; i < maxLen; i += chunkSize) {
                List<Long> idChunk = i < ids.size() ? ids.subList(i, Math.min(i + chunkSize, ids.size())) : List.of();
                List<String> regChunk = i < regNos.size() ? regNos.subList(i, Math.min(i + chunkSize, regNos.size())) : List.of();

                boolean hasIds = !idChunk.isEmpty();
                boolean hasRegs = !regChunk.isEmpty();

                List<String> setClauses = new java.util.ArrayList<>();
                if (paymentMode != null) setClauses.add("paymentMode = :paymentMode");
                if (paidInvoiceAmount != null) setClauses.add("paidInvoiceAmount = :paidInvoiceAmount");
                if (billNetAmount != null) setClauses.add("billNetAmount = :billNetAmount");
                if (paidDate != null) setClauses.add("paidDate = :paidDate");
                if (paymentChequeTokenNo != null) setClauses.add("paymentChequeTokenNo = :paymentChequeTokenNo");
                if (pendingPaid != null) {
                    setClauses.add("pendingPaid = :pendingPaid");
                    if ("Paid".equalsIgnoreCase(pendingPaid)) {
                        setClauses.add("status = 'PAID_CLOSED'");
                    }
                }

                if (!setClauses.isEmpty()) {
                    String whereSql = "";
                    if (hasIds && hasRegs) whereSql = " WHERE id IN :ids OR billRegisterNo IN :regs";
                    else if (hasIds) whereSql = " WHERE id IN :ids";
                    else if (hasRegs) whereSql = " WHERE billRegisterNo IN :regs";

                    String updateSql = "UPDATE " + targetTable + " SET " + String.join(", ", setClauses) + whereSql;
                    var q = entityManager.createQuery(updateSql);
                    if (paymentMode != null) q.setParameter("paymentMode", paymentMode);
                    if (paidInvoiceAmount != null) q.setParameter("paidInvoiceAmount", paidInvoiceAmount);
                    if (billNetAmount != null) q.setParameter("billNetAmount", billNetAmount);
                    if (paidDate != null) q.setParameter("paidDate", paidDate);
                    if (paymentChequeTokenNo != null) q.setParameter("paymentChequeTokenNo", paymentChequeTokenNo);
                    if (pendingPaid != null) q.setParameter("pendingPaid", pendingPaid);
                    if (hasIds) q.setParameter("ids", idChunk);
                    if (hasRegs) q.setParameter("regs", regChunk);
                    q.executeUpdate();

                    // If marked Paid, sync to all assistant tables and PaidBill
                    if ("Paid".equalsIgnoreCase(pendingPaid) && hasRegs) {
                        try {
                            LocalDate pDate = (paidDate != null && !paidDate.isBlank()) ? LocalDate.parse(paidDate) : LocalDate.now();
                            Double pAmt = (paidInvoiceAmount != null && !paidInvoiceAmount.isBlank()) ? Double.parseDouble(paidInvoiceAmount) : null;
                            for (String r : regChunk) {
                                if (r == null || r.isBlank()) continue;
                                final String finalRegNo = r.trim();
                                approvalBillRepository.findByBillRegisterNo(finalRegNo).ifPresent(app -> { app.setStatus("PAID_CLOSED"); app.setPendingPaid("Paid"); if (app.getPaidDate() == null) app.setPaidDate(pDate); approvalBillRepository.save(app); });
                                assistantBillRepository.findByBillRegisterNo(finalRegNo).forEach(rc -> { rc.setStatus("PAID_CLOSED"); rc.setPendingPaid("Paid"); if (rc.getPaidDate() == null) rc.setPaidDate(pDate); assistantBillRepository.save(rc); });
                                a1Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("PAID_CLOSED"); a.setPendingPaid("Paid"); if (a.getPaidDate() == null) a.setPaidDate(pDate); a1Repository.save(a); });
                                a2Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("PAID_CLOSED"); a.setPendingPaid("Paid"); if (a.getPaidDate() == null) a.setPaidDate(pDate); a2Repository.save(a); });
                                a3Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("PAID_CLOSED"); a.setPendingPaid("Paid"); if (a.getPaidDate() == null) a.setPaidDate(pDate); a3Repository.save(a); });
                                a4Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("PAID_CLOSED"); a.setPendingPaid("Paid"); if (a.getPaidDate() == null) a.setPaidDate(pDate); a4Repository.save(a); });
                                
                                syncToPaidBill(finalRegNo, null, null, null, null, pAmt, pDate, paymentMode, paymentChequeTokenNo, null, null);
                            }
                        } catch (Exception ignored) {}
                    }

                    // Sync to NewBillDetail
                    if (hasRegs) {
                        try {
                            String nbUpdateSql = "UPDATE NewBillDetail SET " + String.join(", ", setClauses) + " WHERE billRegisterNo IN :regs";
                            var nbQ = entityManager.createQuery(nbUpdateSql);
                            if (paymentMode != null) nbQ.setParameter("paymentMode", paymentMode);
                            if (paidInvoiceAmount != null) nbQ.setParameter("paidInvoiceAmount", paidInvoiceAmount);
                            if (billNetAmount != null) nbQ.setParameter("billNetAmount", billNetAmount);
                            if (paidDate != null) nbQ.setParameter("paidDate", paidDate);
                            if (paymentChequeTokenNo != null) nbQ.setParameter("paymentChequeTokenNo", paymentChequeTokenNo);
                            if (pendingPaid != null) nbQ.setParameter("pendingPaid", pendingPaid);
                            nbQ.setParameter("regs", regChunk);
                            nbQ.executeUpdate();
                        } catch (Exception ignored) {}
                    }
                }
            }

            return ResponseEntity.ok(Map.of("success", true, "message", "Payment details updated successfully for selected bills"));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Error updating payment details: " + e.getMessage()));
        }
    }

    @PostMapping("/{assistantType}/{id}/forward-to-distribute")
    public ResponseEntity<?> forwardToDistribute(@PathVariable String assistantType,
                                                 @PathVariable Long id) {
        try {
            AssistantBaseTable bill = null;

            if ("A1".equalsIgnoreCase(assistantType)) {
                Optional<A1> opt = a1Repository.findById(id);
                if (opt.isPresent()) {
                    bill = opt.get();
                    opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                    a1Repository.save(opt.get());
                }
            } else if ("A2".equalsIgnoreCase(assistantType)) {
                Optional<A2> opt = a2Repository.findById(id);
                if (opt.isPresent()) {
                    bill = opt.get();
                    opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                    a2Repository.save(opt.get());
                }
            } else if ("A3".equalsIgnoreCase(assistantType)) {
                Optional<A3> opt = a3Repository.findById(id);
                if (opt.isPresent()) {
                    bill = opt.get();
                    opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                    a3Repository.save(opt.get());
                }
            } else if ("A4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType)) {
                Optional<A4> opt = a4Repository.findById(id);
                if (opt.isPresent()) {
                    bill = opt.get();
                    opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                    a4Repository.save(opt.get());
                }
            } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                Optional<AssistantBill> opt = assistantBillRepository.findById(id);
                if (opt.isPresent()) {
                    bill = opt.get();
                    opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                    assistantBillRepository.save(opt.get());
                }
            } else if ("OS".equalsIgnoreCase(assistantType) || "SUPERINTENDENT".equalsIgnoreCase(assistantType) || "OS_VERIFIER".equalsIgnoreCase(assistantType)) {
                String regNo = null;
                Optional<ApprovalBill> appOpt = approvalBillRepository.findById(id);
                if (appOpt.isPresent()) regNo = appOpt.get().getBillRegisterNo();
                if (regNo == null) {
                    Optional<A1> a1Opt = a1Repository.findById(id);
                    if (a1Opt.isPresent()) regNo = a1Opt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<A2> a2Opt = a2Repository.findById(id);
                    if (a2Opt.isPresent()) regNo = a2Opt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<A3> a3Opt = a3Repository.findById(id);
                    if (a3Opt.isPresent()) regNo = a3Opt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<A4> a4Opt = a4Repository.findById(id);
                    if (a4Opt.isPresent()) regNo = a4Opt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<AssistantBill> rcOpt = assistantBillRepository.findById(id);
                    if (rcOpt.isPresent()) regNo = rcOpt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<NewBillDetail> nbOpt = newBillDetailRepository.findById(id);
                    if (nbOpt.isPresent()) regNo = nbOpt.get().getBillRegisterNo();
                }

                if (regNo != null) {
                    final String finalRegNo = regNo;
                    approvalBillRepository.findByBillRegisterNo(finalRegNo).ifPresent(app -> {
                        app.setStatus("FORWARDED_TO_JAO");
                        approvalBillRepository.save(app);
                    });
                    a1Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> {
                        a.setStatus("FORWARDED_TO_JAO");
                        a1Repository.save(a);
                    });
                    a2Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> {
                        a.setStatus("FORWARDED_TO_JAO");
                        a2Repository.save(a);
                    });
                    a3Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> {
                        a.setStatus("FORWARDED_TO_JAO");
                        a3Repository.save(a);
                    });
                    a4Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> {
                        a.setStatus("FORWARDED_TO_JAO");
                        a4Repository.save(a);
                    });
                    assistantBillRepository.findByBillRegisterNo(finalRegNo).forEach(rc -> {
                        rc.setStatus("FORWARDED_TO_JAO");
                        assistantBillRepository.save(rc);
                    });
                    newBillDetailRepository.findByBillRegisterNo(finalRegNo).ifPresent(nb -> {
                        nb.setCurrentStage("JAO");
                        nb.setBillStatus("FORWARDED_TO_JAO");
                        newBillDetailRepository.save(nb);
                    });
                }
            } else if ("JAO".equalsIgnoreCase(assistantType) || "JAO_APPROVER".equalsIgnoreCase(assistantType)) {
                String regNo = null;
                Optional<ApprovalBill> appOpt = approvalBillRepository.findById(id);
                if (appOpt.isPresent()) regNo = appOpt.get().getBillRegisterNo();

                if (regNo == null) {
                    Optional<AssistantBill> rcOpt = assistantBillRepository.findById(id);
                    if (rcOpt.isPresent()) regNo = rcOpt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<NewBillDetail> nbOpt = newBillDetailRepository.findById(id);
                    if (nbOpt.isPresent()) regNo = nbOpt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<A1> a1Opt = a1Repository.findById(id);
                    if (a1Opt.isPresent()) regNo = a1Opt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<A2> a2Opt = a2Repository.findById(id);
                    if (a2Opt.isPresent()) regNo = a2Opt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<A3> a3Opt = a3Repository.findById(id);
                    if (a3Opt.isPresent()) regNo = a3Opt.get().getBillRegisterNo();
                }
                if (regNo == null) {
                    Optional<A4> a4Opt = a4Repository.findById(id);
                    if (a4Opt.isPresent()) regNo = a4Opt.get().getBillRegisterNo();
                }

                java.time.LocalDate today = java.time.LocalDate.now();

                if (regNo != null) {
                    final String finalRegNo = regNo;
                    approvalBillRepository.findByBillRegisterNo(finalRegNo).ifPresent(app -> {
                        app.setStatus("PAID_CLOSED");
                        app.setPendingPaid("Paid");
                        if (app.getPaidDate() == null) app.setPaidDate(today);
                        approvalBillRepository.save(app);
                    });
                    assistantBillRepository.findByBillRegisterNo(finalRegNo).forEach(rc -> {
                        rc.setStatus("PAID_CLOSED");
                        rc.setPendingPaid("Paid");
                        if (rc.getPaidDate() == null) rc.setPaidDate(today);
                        assistantBillRepository.save(rc);
                    });
                    newBillDetailRepository.findByBillRegisterNo(finalRegNo).ifPresent(nb -> {
                        nb.setCurrentStage("PAID_CLOSED");
                        nb.setBillStatus("PAID_CLOSED");
                        nb.setPendingPaid("Paid");
                        if (nb.getPaidDate() == null) nb.setPaidDate(today);
                        newBillDetailRepository.save(nb);
                    });
                    a1Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("PAID_CLOSED"); a.setPendingPaid("Paid"); if (a.getPaidDate() == null) a.setPaidDate(today); a1Repository.save(a); });
                    a2Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("PAID_CLOSED"); a.setPendingPaid("Paid"); if (a.getPaidDate() == null) a.setPaidDate(today); a2Repository.save(a); });
                    a3Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("PAID_CLOSED"); a.setPendingPaid("Paid"); if (a.getPaidDate() == null) a.setPaidDate(today); a3Repository.save(a); });
                    a4Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("PAID_CLOSED"); a.setPendingPaid("Paid"); if (a.getPaidDate() == null) a.setPaidDate(today); a4Repository.save(a); });
                    
                    syncToPaidBill(finalRegNo, null, null, null, null, null, today, null, null, null, null);
                }

                // Also update by id directly on primary repos just in case
                approvalBillRepository.findById(id).ifPresent(app -> { app.setStatus("PAID_CLOSED"); app.setPendingPaid("Paid"); if (app.getPaidDate() == null) app.setPaidDate(today); approvalBillRepository.save(app); });
                assistantBillRepository.findById(id).ifPresent(rc -> { rc.setStatus("PAID_CLOSED"); rc.setPendingPaid("Paid"); if (rc.getPaidDate() == null) rc.setPaidDate(today); assistantBillRepository.save(rc); });
                newBillDetailRepository.findById(id).ifPresent(nb -> { nb.setCurrentStage("PAID_CLOSED"); nb.setBillStatus("PAID_CLOSED"); nb.setPendingPaid("Paid"); if (nb.getPaidDate() == null) nb.setPaidDate(today); newBillDetailRepository.save(nb); });

                return ResponseEntity.ok(Map.of("success", true, "message", "Bill approved and moved to Paid/Closed list successfully"));
            } else {
                String regNo = null;
                Optional<ApprovalBill> appOpt = approvalBillRepository.findById(id);
                if (appOpt.isPresent()) {
                    ApprovalBill app = appOpt.get();
                    app.setStatus("FORWARDED_TO_JAO");
                    approvalBillRepository.save(app);
                    regNo = app.getBillRegisterNo();
                }
                Optional<AssistantBill> rcOpt = assistantBillRepository.findById(id);
                if (rcOpt.isPresent()) {
                    AssistantBill rc = rcOpt.get();
                    rc.setStatus("FORWARDED_TO_JAO");
                    assistantBillRepository.save(rc);
                    if (regNo == null) regNo = rc.getBillRegisterNo();
                }
                Optional<A1> a1Opt = a1Repository.findById(id);
                if (a1Opt.isPresent()) {
                    A1 a1 = a1Opt.get();
                    a1.setStatus("FORWARDED_TO_JAO");
                    a1Repository.save(a1);
                    if (regNo == null) regNo = a1.getBillRegisterNo();
                }
                Optional<A2> a2Opt = a2Repository.findById(id);
                if (a2Opt.isPresent()) {
                    A2 a2 = a2Opt.get();
                    a2.setStatus("FORWARDED_TO_JAO");
                    a2Repository.save(a2);
                    if (regNo == null) regNo = a2.getBillRegisterNo();
                }
                Optional<A3> a3Opt = a3Repository.findById(id);
                if (a3Opt.isPresent()) {
                    A3 a3 = a3Opt.get();
                    a3.setStatus("FORWARDED_TO_JAO");
                    a3Repository.save(a3);
                    if (regNo == null) regNo = a3.getBillRegisterNo();
                }
                Optional<A4> a4Opt = a4Repository.findById(id);
                if (a4Opt.isPresent()) {
                    A4 a4 = a4Opt.get();
                    a4.setStatus("FORWARDED_TO_JAO");
                    a4Repository.save(a4);
                    if (regNo == null) regNo = a4.getBillRegisterNo();
                }

                if (regNo != null) {
                    final String finalRegNo = regNo;
                    approvalBillRepository.findByBillRegisterNo(finalRegNo).ifPresent(app -> {
                        app.setStatus("FORWARDED_TO_JAO");
                        approvalBillRepository.save(app);
                    });
                    a1Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("FORWARDED_TO_JAO"); a1Repository.save(a); });
                    a2Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("FORWARDED_TO_JAO"); a2Repository.save(a); });
                    a3Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("FORWARDED_TO_JAO"); a3Repository.save(a); });
                    a4Repository.findByBillRegisterNo(finalRegNo).ifPresent(a -> { a.setStatus("FORWARDED_TO_JAO"); a4Repository.save(a); });
                    syncNewBillDetailStatus(finalRegNo, "FORWARDED_TO_JAO");
                }
                return ResponseEntity.ok(Map.of("success", true, "message", "Bill forwarded to JAO successfully"));
            }

            if (bill == null) {
                return ResponseEntity.status(404).body(Map.of("success", false, "message", "Bill not found"));
            }

            // Create an ApprovalBill record for the Distribute Officer
            ApprovalBill approval = new ApprovalBill();
            approval.setBillRegisterNo(bill.getBillRegisterNo());
            approval.setSourceAssistant(assistantType.toUpperCase());
            approval.setReceivedDate(bill.getReceivedDate());
            approval.setCompanyNameAndAddress(bill.getCompanyNameAndAddress());
            approval.setInvoiceNo(bill.getInvoiceNo());
            approval.setInvoiceDate(bill.getInvoiceDate());
            approval.setAmount(bill.getAmount());
            approval.setSupplyOrderNo(bill.getSupplyOrderNo());
            approval.setSupplyOrderDate(bill.getSupplyOrderDate());
            approval.setSupplyTo(bill.getSupplyTo());
            approval.setStockBookName(bill.getStockBookName());
            approval.setStockBookPageNo(bill.getStockBookPageNo());
            approval.setPendingPaid(bill.getPendingPaid());
            approval.setPaymentMode(bill.getPaymentMode());
            approval.setPaidInvoiceAmount(bill.getPaidInvoiceAmount());
            approval.setBillNetAmount(bill.getBillNetAmount());
            approval.setPaidDate(bill.getPaidDate());
            approval.setPaymentChequeTokenNo(bill.getPaymentChequeTokenNo());
            approval.setAttachedInvoiceName(bill.getAttachedInvoiceName());
            approval.setAttachedInvoiceType(bill.getAttachedInvoiceType());
            approval.setAttachedInvoiceData(bill.getAttachedInvoiceData());
            approval.setAttachedSupplyOrderName(bill.getAttachedSupplyOrderName());
            approval.setAttachedSupplyOrderType(bill.getAttachedSupplyOrderType());
            approval.setAttachedSupplyOrderData(bill.getAttachedSupplyOrderData());
            approval.setForwardedAt(LocalDateTime.now());

            approvalBillRepository.save(approval);

            syncNewBillDetailStatus(bill.getBillRegisterNo(), "FORWARDED_TO_DISTRIBUTE");

            return ResponseEntity.ok(Map.of("success", true, "message", "Bill forwarded to Distribute Officer for approval"));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    @PatchMapping("/{assistantType}/bulk-forward")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> bulkForwardToDistribute(@PathVariable String assistantType,
                                                     @RequestBody Map<String, Object> payload) {
        try {
            List<Integer> idsRaw = (List<Integer>) payload.get("ids");
            if (idsRaw == null || idsRaw.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No bills selected"));
            }

            int count = 0;
            for (Integer rawId : idsRaw) {
                Long id = Long.valueOf(rawId);
                AssistantBaseTable bill = null;

                if ("A1".equalsIgnoreCase(assistantType)) {
                    Optional<A1> opt = a1Repository.findById(id);
                    if (opt.isPresent() && !"FORWARDED_TO_DISTRIBUTE".equals(opt.get().getStatus())) {
                        bill = opt.get();
                        opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                        a1Repository.save(opt.get());
                    }
                } else if ("A2".equalsIgnoreCase(assistantType)) {
                    Optional<A2> opt = a2Repository.findById(id);
                    if (opt.isPresent() && !"FORWARDED_TO_DISTRIBUTE".equals(opt.get().getStatus())) {
                        bill = opt.get();
                        opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                        a2Repository.save(opt.get());
                    }
                } else if ("A3".equalsIgnoreCase(assistantType)) {
                    Optional<A3> opt = a3Repository.findById(id);
                    if (opt.isPresent() && !"FORWARDED_TO_DISTRIBUTE".equals(opt.get().getStatus())) {
                        bill = opt.get();
                        opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                        a3Repository.save(opt.get());
                    }
                } else if ("A4".equalsIgnoreCase(assistantType)) {
                    Optional<A4> opt = a4Repository.findById(id);
                    if (opt.isPresent() && !"FORWARDED_TO_DISTRIBUTE".equals(opt.get().getStatus())) {
                        bill = opt.get();
                        opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                        a4Repository.save(opt.get());
                    }
                } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                    Optional<AssistantBill> opt = assistantBillRepository.findById(id);
                    if (opt.isPresent() && !"FORWARDED_TO_DISTRIBUTE".equals(opt.get().getStatus())) {
                        bill = opt.get();
                        opt.get().setStatus("FORWARDED_TO_DISTRIBUTE");
                        assistantBillRepository.save(opt.get());
                    }
                } else {
                    Optional<ApprovalBill> appOpt = approvalBillRepository.findById(id);
                    if (appOpt.isPresent()) {
                        ApprovalBill app = appOpt.get();
                        app.setStatus("FORWARDED_TO_JAO");
                        approvalBillRepository.save(app);
                        syncNewBillDetailStatus(app.getBillRegisterNo(), "FORWARDED_TO_JAO");
                        count++;
                        continue;
                    }
                    Optional<AssistantBill> rcOpt = assistantBillRepository.findById(id);
                    if (rcOpt.isPresent()) {
                        AssistantBill rc = rcOpt.get();
                        rc.setStatus("FORWARDED_TO_JAO");
                        assistantBillRepository.save(rc);
                        syncNewBillDetailStatus(rc.getBillRegisterNo(), "FORWARDED_TO_JAO");
                        count++;
                        continue;
                    }
                }

                if (bill != null) {
                    ApprovalBill approval = new ApprovalBill();
                    approval.setBillRegisterNo(bill.getBillRegisterNo());
                    approval.setSourceAssistant(assistantType.toUpperCase());
                    approval.setReceivedDate(bill.getReceivedDate());
                    approval.setCompanyNameAndAddress(bill.getCompanyNameAndAddress());
                    approval.setInvoiceNo(bill.getInvoiceNo());
                    approval.setInvoiceDate(bill.getInvoiceDate());
                    approval.setAmount(bill.getAmount());
                    approval.setSupplyOrderNo(bill.getSupplyOrderNo());
                    approval.setSupplyOrderDate(bill.getSupplyOrderDate());
                    approval.setSupplyTo(bill.getSupplyTo());
                    approval.setStockBookName(bill.getStockBookName());
                    approval.setStockBookPageNo(bill.getStockBookPageNo());
                    approval.setPendingPaid(bill.getPendingPaid());
                    approval.setPaymentMode(bill.getPaymentMode());
                    approval.setPaidInvoiceAmount(bill.getPaidInvoiceAmount());
                    approval.setBillNetAmount(bill.getBillNetAmount());
                    approval.setPaidDate(bill.getPaidDate());
                    approval.setPaymentChequeTokenNo(bill.getPaymentChequeTokenNo());
                    approval.setAttachedInvoiceName(bill.getAttachedInvoiceName());
                    approval.setAttachedInvoiceType(bill.getAttachedInvoiceType());
                    approval.setAttachedInvoiceData(bill.getAttachedInvoiceData());
                    approval.setAttachedSupplyOrderName(bill.getAttachedSupplyOrderName());
                    approval.setAttachedSupplyOrderType(bill.getAttachedSupplyOrderType());
                    approval.setAttachedSupplyOrderData(bill.getAttachedSupplyOrderData());
                    approval.setForwardedAt(LocalDateTime.now());

                    approvalBillRepository.save(approval);
                    syncNewBillDetailStatus(bill.getBillRegisterNo(), "FORWARDED_TO_DISTRIBUTE");
                    count++;
                }
            }

            return ResponseEntity.ok(Map.of("success", true, "message", count + " bills forwarded to Distribute Officer for approval"));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    private String normalizeTargetAssistantCode(String raw) {
        if (raw == null || raw.isBlank()) return "A1";
        String t = raw.trim().toUpperCase();
        if ("B1".equals(t) || "A1".equals(t) || "ASSISTANT_1".equals(t) || "ASSISTANT-1".equals(t)) return "A1";
        if ("B2".equals(t) || "A2".equals(t) || "ASSISTANT_2".equals(t) || "ASSISTANT-2".equals(t)) return "A2";
        if ("B3".equals(t) || "A3".equals(t) || "ASSISTANT_3".equals(t) || "ASSISTANT-3".equals(t)) return "A3";
        if ("B4".equals(t) || "A4".equals(t) || "CMCHIS".equals(t) || "ASSISTANT_4".equals(t) || "ASSISTANT-4".equals(t)) return "CMCHIS";
        if ("IEA".equals(t) || "IEA_DASHBOARD".equals(t) || "IEA-DASHBOARD".equals(t)) return "IEA";
        return "A1";
    }

    /**
     * Strictly routes an RC bill ONLY to the single selected Assistant section (A1, A2, A3, or CMCHIS/A4),
     * removing any stray/duplicate copies from all other Assistant tables and preventing duplicate inserts.
     */
    private void routeBillExclusivelyToAssistant(AssistantBill bill, String targetAssistant) {
        String normalizedTarget = normalizeTargetAssistantCode(targetAssistant);
        String regNo = bill.getBillRegisterNo() != null ? bill.getBillRegisterNo().trim() : null;
        LocalDateTime now = LocalDateTime.now();

        bill.setStatus("FORWARDED_TO_" + normalizedTarget);
        bill.setTargetAssistant(normalizedTarget);
        assistantBillRepository.save(bill);

        // 1. Remove any stray records for the same BillRegisterNo from ALL OTHER Assistant tables
        if (regNo != null && !regNo.isEmpty()) {
            if (!"A1".equals(normalizedTarget)) {
                List<A1> strayA1 = a1Repository.findAll().stream()
                    .filter(x -> x.getBillRegisterNo() != null && regNo.equalsIgnoreCase(x.getBillRegisterNo().trim()))
                    .toList();
                if (!strayA1.isEmpty()) a1Repository.deleteAll(strayA1);
            }
            if (!"A2".equals(normalizedTarget)) {
                List<A2> strayA2 = a2Repository.findAll().stream()
                    .filter(x -> x.getBillRegisterNo() != null && regNo.equalsIgnoreCase(x.getBillRegisterNo().trim()))
                    .toList();
                if (!strayA2.isEmpty()) a2Repository.deleteAll(strayA2);
            }
            if (!"A3".equals(normalizedTarget)) {
                List<A3> strayA3 = a3Repository.findAll().stream()
                    .filter(x -> x.getBillRegisterNo() != null && regNo.equalsIgnoreCase(x.getBillRegisterNo().trim()))
                    .toList();
                if (!strayA3.isEmpty()) a3Repository.deleteAll(strayA3);
            }
            if (!"CMCHIS".equals(normalizedTarget) && !"A4".equals(normalizedTarget)) {
                List<A4> strayA4 = a4Repository.findAll().stream()
                    .filter(x -> x.getBillRegisterNo() != null && regNo.equalsIgnoreCase(x.getBillRegisterNo().trim()))
                    .toList();
                if (!strayA4.isEmpty()) a4Repository.deleteAll(strayA4);
            }
        }

        // 2. Upsert into ONLY the chosen target Assistant table (preventing duplicate rows)
        if ("A1".equals(normalizedTarget)) {
            A1 a1 = (regNo != null && !regNo.isEmpty())
                ? a1Repository.findAll().stream().filter(x -> x.getBillRegisterNo() != null && regNo.equalsIgnoreCase(x.getBillRegisterNo().trim())).findFirst().orElseGet(A1::new)
                : new A1();
            copyBaseFields(bill, a1);
            a1.setB1ReceivedAt(now);
            a1.setB2ReceivedAt(null);
            a1.setB3ReceivedAt(null);
            a1.setCmchisReceivedAt(null);
            a1.setAssistantTypeSource("A1");
            a1Repository.save(a1);
        } else if ("A2".equals(normalizedTarget)) {
            A2 a2 = (regNo != null && !regNo.isEmpty())
                ? a2Repository.findAll().stream().filter(x -> x.getBillRegisterNo() != null && regNo.equalsIgnoreCase(x.getBillRegisterNo().trim())).findFirst().orElseGet(A2::new)
                : new A2();
            copyBaseFields(bill, a2);
            a2.setB1ReceivedAt(null);
            a2.setB2ReceivedAt(now);
            a2.setB3ReceivedAt(null);
            a2.setCmchisReceivedAt(null);
            a2.setAssistantTypeSource("A2");
            a2Repository.save(a2);
        } else if ("A3".equals(normalizedTarget)) {
            A3 a3 = (regNo != null && !regNo.isEmpty())
                ? a3Repository.findAll().stream().filter(x -> x.getBillRegisterNo() != null && regNo.equalsIgnoreCase(x.getBillRegisterNo().trim())).findFirst().orElseGet(A3::new)
                : new A3();
            copyBaseFields(bill, a3);
            a3.setB1ReceivedAt(null);
            a3.setB2ReceivedAt(null);
            a3.setB3ReceivedAt(now);
            a3.setCmchisReceivedAt(null);
            a3.setAssistantTypeSource("A3");
            a3Repository.save(a3);
        } else if ("A4".equals(normalizedTarget) || "CMCHIS".equals(normalizedTarget)) {
            A4 a4 = (regNo != null && !regNo.isEmpty())
                ? a4Repository.findAll().stream().filter(x -> x.getBillRegisterNo() != null && regNo.equalsIgnoreCase(x.getBillRegisterNo().trim())).findFirst().orElseGet(A4::new)
                : new A4();
            copyBaseFields(bill, a4);
            a4.setB1ReceivedAt(null);
            a4.setB2ReceivedAt(null);
            a4.setB3ReceivedAt(null);
            a4.setCmchisReceivedAt(now);
            a4.setAssistantTypeSource("A4");
            a4Repository.save(a4);
        }

        syncNewBillDetailStatus(bill.getBillRegisterNo(), "FORWARDED_TO_" + normalizedTarget);
    }

    @PostMapping("/RC/{id}/forward-to-assistant")
    public ResponseEntity<?> forwardRcToAssistant(@PathVariable Long id, @RequestBody Map<String, String> payload) {
        try {
            String targetAssistant = normalizeTargetAssistantCode(payload.get("targetAssistant"));

            Optional<AssistantBill> opt = assistantBillRepository.findById(id);
            if (!opt.isPresent()) {
                opt = assistantBillRepository.findAll().stream().filter(b -> id.equals(b.getId())).findFirst();
            }
            if (!opt.isPresent()) {
                return ResponseEntity.status(404).body(Map.of("success", false, "message", "Bill not found with ID " + id));
            }

            AssistantBill bill = opt.get();
            routeBillExclusivelyToAssistant(bill, targetAssistant);

            return ResponseEntity.ok(Map.of("success", true, "message", "Bill forwarded exclusively to " + targetAssistant + " successfully"));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    @PatchMapping("/RC/bulk-forward-to-assistant")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> bulkForwardRcToAssistant(@RequestBody Map<String, Object> payload) {
        try {
            String targetAssistant = normalizeTargetAssistantCode((String) payload.get("targetAssistant"));

            List<Integer> idsRaw = (List<Integer>) payload.get("ids");
            if (idsRaw == null || idsRaw.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No bills selected"));
            }

            int count = 0;
            for (Integer rawId : idsRaw) {
                Long id = Long.valueOf(rawId);
                Optional<AssistantBill> opt = assistantBillRepository.findById(id);
                if (!opt.isPresent()) {
                    opt = assistantBillRepository.findAll().stream().filter(b -> id.equals(b.getId())).findFirst();
                }
                if (opt.isPresent()) {
                    routeBillExclusivelyToAssistant(opt.get(), targetAssistant);
                    count++;
                }
            }
            return ResponseEntity.ok(Map.of("success", true, "message", count + " bill(s) forwarded exclusively to " + targetAssistant + " successfully"));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("error", e.getMessage()));
        }
    }

    private void copyBaseFields(AssistantBaseTable source, AssistantBaseTable target) {
        target.setBillRegisterNo(source.getBillRegisterNo());
        target.setReceivedDate(source.getReceivedDate());
        target.setCompanyNameAndAddress(source.getCompanyNameAndAddress());
        target.setInvoiceNo(source.getInvoiceNo());
        target.setInvoiceDate(source.getInvoiceDate());
        target.setAmount(source.getAmount());
        target.setSupplyOrderNo(source.getSupplyOrderNo());
        target.setSupplyOrderDate(source.getSupplyOrderDate());
        target.setSupplyTo(source.getSupplyTo());
        target.setStockBookName(source.getStockBookName());
        target.setStockBookPageNo(source.getStockBookPageNo());
        target.setPendingPaid(source.getPendingPaid() != null ? source.getPendingPaid() : "Pending");
        target.setPaymentMode(source.getPaymentMode());
        target.setPaidInvoiceAmount(source.getPaidInvoiceAmount());
        target.setBillNetAmount(source.getBillNetAmount());
        target.setPaidDate(source.getPaidDate());
        target.setPaymentChequeTokenNo(source.getPaymentChequeTokenNo());
        target.setAttachedInvoiceName(source.getAttachedInvoiceName());
        target.setAttachedInvoiceType(source.getAttachedInvoiceType());
        target.setAttachedInvoiceData(source.getAttachedInvoiceData());
        target.setAttachedSupplyOrderName(source.getAttachedSupplyOrderName());
        target.setAttachedSupplyOrderType(source.getAttachedSupplyOrderType());
        target.setAttachedSupplyOrderData(source.getAttachedSupplyOrderData());
        target.setStock1ReceivedAt(source.getStock1ReceivedAt());
        target.setStock2ReceivedAt(source.getStock2ReceivedAt());
        target.setStock3ReceivedAt(source.getStock3ReceivedAt());
        target.setStock4ReceivedAt(source.getStock4ReceivedAt());
        target.setStock5ReceivedAt(source.getStock5ReceivedAt());
        target.setRecordClerkReceivedAt(source.getRecordClerkReceivedAt());
        target.setB1ReceivedAt(source.getB1ReceivedAt());
        target.setB2ReceivedAt(source.getB2ReceivedAt());
        target.setB3ReceivedAt(source.getB3ReceivedAt());
        target.setCmchisReceivedAt(source.getCmchisReceivedAt());
        target.setBillSectionOfficerReceivedAt(source.getBillSectionOfficerReceivedAt());
        if (source.getBillCategory() != null) target.setBillCategory(source.getBillCategory());
        if (source.getBillDescription() != null) target.setBillDescription(source.getBillDescription());
        if (source.getChequeNo() != null) target.setChequeNo(source.getChequeNo());
        if (source.getChequeDate() != null) target.setChequeDate(source.getChequeDate());
        if (source.getIfscCode() != null) target.setIfscCode(source.getIfscCode());
        if (source.getTokenNo() != null) target.setTokenNo(source.getTokenNo());
        if (source.getSupportingDocName() != null) target.setSupportingDocName(source.getSupportingDocName());
        if (source.getProceedingFileName() != null) target.setProceedingFileName(source.getProceedingFileName());
        if (source.getForwardedBy() != null) target.setForwardedBy(source.getForwardedBy());
        if (source.getReturnReason() != null) target.setReturnReason(source.getReturnReason());
        if (source.getReturnedBy() != null) target.setReturnedBy(source.getReturnedBy());
        if (source.getReturnedAt() != null) target.setReturnedAt(source.getReturnedAt());
        target.setStatus("ACTIVE");
    }

    private void updateFields(AssistantBaseTable target, AssistantBaseTable source) {
        // Payment Status is handled automatically, removed from manual update
        if (source.getPaymentMode() != null) target.setPaymentMode(source.getPaymentMode());
        if (source.getPaidInvoiceAmount() != null) target.setPaidInvoiceAmount(source.getPaidInvoiceAmount());
        if (source.getBillNetAmount() != null) target.setBillNetAmount(source.getBillNetAmount());
        if (source.getPaidDate() != null) target.setPaidDate(source.getPaidDate());
        if (source.getPaymentChequeTokenNo() != null) target.setPaymentChequeTokenNo(source.getPaymentChequeTokenNo());
        
        // Ensure it stays "Process" while in assistant's table
        target.setPendingPaid("Process");
    }

    private void syncNewBillDetailPaymentFields(AssistantBaseTable source) {
        Optional<NewBillDetail> opt = newBillDetailRepository.findByBillRegisterNo(source.getBillRegisterNo());
        if (opt.isPresent()) {
            NewBillDetail nb = opt.get();
            // nb.setPendingPaid is NOT updated here to preserve automatic transitions
            if (source.getPaymentMode() != null) nb.setPaymentMode(source.getPaymentMode());
            if (source.getPaidInvoiceAmount() != null) nb.setPaidInvoiceAmount(source.getPaidInvoiceAmount());
            if (source.getBillNetAmount() != null) nb.setBillNetAmount(source.getBillNetAmount());
            if (source.getPaidDate() != null) nb.setPaidDate(source.getPaidDate());
            if (source.getPaymentChequeTokenNo() != null) nb.setPaymentChequeTokenNo(source.getPaymentChequeTokenNo());
            
            // Ensure status is at least "Process" if payment info is being added
            if (!"Paid".equals(nb.getPendingPaid())) {
                nb.setPendingPaid("Process");
            }
            
            newBillDetailRepository.save(nb);
        }
    }

    private void syncNewBillDetailStatus(String billRegisterNo, String status) {
        if (billRegisterNo == null || billRegisterNo.isBlank()) return;
        Optional<NewBillDetail> opt = newBillDetailRepository.findByBillRegisterNo(billRegisterNo.trim());
        if (opt.isPresent()) {
            NewBillDetail nb = opt.get();
            nb.setBillStatus(status);
            LocalDateTime now = LocalDateTime.now();
            if (status.contains("FORWARDED_TO_A1")) {
                nb.setCurrentStage("A1");
                if (nb.getB1ReceivedAt() == null) nb.setB1ReceivedAt(now);
                nb.setB2ReceivedAt(null);
                nb.setB3ReceivedAt(null);
                nb.setCmchisReceivedAt(null);
            } else if (status.contains("FORWARDED_TO_A2")) {
                nb.setCurrentStage("A2");
                nb.setB1ReceivedAt(null);
                if (nb.getB2ReceivedAt() == null) nb.setB2ReceivedAt(now);
                nb.setB3ReceivedAt(null);
                nb.setCmchisReceivedAt(null);
            } else if (status.contains("FORWARDED_TO_A3")) {
                nb.setCurrentStage("A3");
                nb.setB1ReceivedAt(null);
                nb.setB2ReceivedAt(null);
                if (nb.getB3ReceivedAt() == null) nb.setB3ReceivedAt(now);
                nb.setCmchisReceivedAt(null);
            } else if (status.contains("FORWARDED_TO_A4") || status.contains("FORWARDED_TO_CMCHIS")) {
                nb.setCurrentStage("CMCHIS");
                nb.setB1ReceivedAt(null);
                nb.setB2ReceivedAt(null);
                nb.setB3ReceivedAt(null);
                if (nb.getCmchisReceivedAt() == null) nb.setCmchisReceivedAt(now);
            }
            newBillDetailRepository.save(nb);
        }
    }

    private void syncToApprovalBill(AssistantBaseTable bill, String sourceAssistant) {
        if (bill == null || bill.getBillRegisterNo() == null) return;
        Optional<ApprovalBill> existingOpt = approvalBillRepository.findAll().stream()
            .filter(b -> bill.getBillRegisterNo().equals(b.getBillRegisterNo()))
            .findFirst();
        ApprovalBill appBill = existingOpt.orElse(new ApprovalBill());
        copyBaseFields(bill, appBill);
        if (bill.getBatchNo() != null) appBill.setBatchNo(bill.getBatchNo());
        if (bill.getSubHead() != null) appBill.setSubHead(bill.getSubHead());
        if (bill.getGrossAmount() != null) appBill.setGrossAmount(bill.getGrossAmount());
        if (bill.getOperatingDate() != null) appBill.setOperatingDate(bill.getOperatingDate());
        if (bill.getPaymentRef() != null) appBill.setPaymentRef(bill.getPaymentRef());
        if (sourceAssistant != null && !sourceAssistant.isBlank()) {
            appBill.setSourceAssistant(sourceAssistant.toUpperCase());
        } else if (appBill.getSourceAssistant() == null) {
            appBill.setSourceAssistant("A1");
        }
        LocalDateTime now = LocalDateTime.now();
        appBill.setForwardedAt(now);
        appBill.setBillSectionOfficerReceivedAt(now);
        appBill.setStatus("FORWARDED_TO_DISTRIBUTE");
        approvalBillRepository.save(appBill);
    }

    private static final java.util.concurrent.ConcurrentHashMap<String, java.util.concurrent.atomic.AtomicInteger> batchSeqMap = new java.util.concurrent.ConcurrentHashMap<>();

    private boolean isDuplicateChequeNumber(String chequeNo, String currentBatchNo) {
        if (chequeNo == null || chequeNo.isBlank()) return false;
        String cleanCheque = chequeNo.trim().toUpperCase();
        String curBatch = currentBatchNo != null ? currentBatchNo.trim().toUpperCase() : "";
        java.util.function.Predicate<AssistantBaseTable> matchesCheque = b -> {
            if (b == null) return false;
            String bBatch = b.getBatchNo() != null ? b.getBatchNo().trim().toUpperCase() : "";
            if (!curBatch.isEmpty() && curBatch.equals(bBatch)) return false;
            String c1 = b.getChequeNo() != null ? b.getChequeNo().trim().toUpperCase() : "";
            String c2 = b.getPaymentChequeTokenNo() != null ? b.getPaymentChequeTokenNo().trim().toUpperCase() : "";
            return cleanCheque.equals(c1) || cleanCheque.equals(c2);
        };
        if (a1Repository != null && a1Repository.findAll().stream().anyMatch(matchesCheque)) return true;
        if (a2Repository != null && a2Repository.findAll().stream().anyMatch(matchesCheque)) return true;
        if (a3Repository != null && a3Repository.findAll().stream().anyMatch(matchesCheque)) return true;
        if (a4Repository != null && a4Repository.findAll().stream().anyMatch(matchesCheque)) return true;
        if (approvalBillRepository != null && approvalBillRepository.findAll().stream().anyMatch(matchesCheque)) return true;
        for (Map<String, Object> meta : initialBatchMetadataStore.values()) {
            if (meta == null) continue;
            String mBatch = meta.get("batchNo") != null ? meta.get("batchNo").toString().trim().toUpperCase() : "";
            if (!curBatch.isEmpty() && curBatch.equals(mBatch)) continue;
            String mCheque = meta.get("chequeNo") != null ? meta.get("chequeNo").toString().trim().toUpperCase() : "";
            if (cleanCheque.equals(mCheque)) return true;
        }
        return false;
    }

    @PostMapping("/{assistantType}/save-initial-batch")
    public ResponseEntity<?> saveInitialBatchDetails(@PathVariable String assistantType,
                                                     @RequestBody Map<String, Object> payload) {
        try {
            if (!isBatchAllowedForDashboard(assistantType)) {
                return ResponseEntity.status(403).body(Map.of(
                    "success", false,
                    "message", "You do not have permission to perform this action."
                ));
            }
            String reqCode = normalizeTargetAssistantCode(assistantType);
            String paymentMode = payload.get("paymentMode") != null ? payload.get("paymentMode").toString().trim() : "";
            String subHead = payload.get("subHead") != null ? payload.get("subHead").toString().trim() : "";
            String billCategory = payload.get("billCategory") != null ? payload.get("billCategory").toString().trim() : "";
            String billDescription = payload.get("billDescription") != null ? payload.get("billDescription").toString().trim() : "";
            String paymentRef = payload.get("paymentRef") != null ? payload.get("paymentRef").toString().trim() : "";
            String chequeNo = payload.get("chequeNo") != null ? payload.get("chequeNo").toString().trim() : "";
            String chequeDate = payload.get("chequeDate") != null ? payload.get("chequeDate").toString().trim() : "";
            String ifscCode = payload.get("ifscCode") != null ? payload.get("ifscCode").toString().trim() : "";
            String tokenNo = payload.get("tokenNo") != null ? payload.get("tokenNo").toString().trim() : "";
            String supportingDocName = payload.get("supportingDocName") != null ? payload.get("supportingDocName").toString().trim() : "";
            String proceedingFileName = payload.get("proceedingFileName") != null ? payload.get("proceedingFileName").toString().trim() : "";
            String operatingDate = payload.get("operatingDate") != null ? payload.get("operatingDate").toString().trim() : LocalDate.now().toString();

            if (paymentMode.isEmpty() || subHead.isEmpty() || billCategory.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Please complete all required payment details before continuing."
                ));
            }
            if (billDescription.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Please select or enter a Bill Description before continuing."
                ));
            }

            String batchNo = payload.get("batchNo") != null && !payload.get("batchNo").toString().isBlank()
                ? payload.get("batchNo").toString().trim()
                : null;
            if (batchNo == null) {
                int year = LocalDate.now().getYear();
                int nextSeq = findMaxBatchSequence(year) + 1;
                batchNo = String.format("Batch No:%d/%d-%s", nextSeq, year, reqCode);
            }

            if (!chequeNo.isEmpty() && isDuplicateChequeNumber(chequeNo, batchNo)) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Duplicate Cheque Number detected (" + chequeNo + "). This cheque number is already assigned."
                ));
            }

            java.util.Map<String, Object> meta = new java.util.LinkedHashMap<>();
            meta.put("batchNo", batchNo);
            meta.put("assistantType", reqCode);
            meta.put("paymentMode", paymentMode);
            meta.put("subHead", subHead);
            meta.put("billCategory", billCategory);
            meta.put("billDescription", billDescription);
            meta.put("paymentRef", paymentRef);
            meta.put("chequeNo", chequeNo);
            meta.put("chequeDate", chequeDate);
            meta.put("ifscCode", ifscCode);
            meta.put("tokenNo", tokenNo);
            meta.put("supportingDocName", supportingDocName);
            meta.put("proceedingFileName", proceedingFileName);
            meta.put("operatingDate", operatingDate);
            meta.put("savedAt", LocalDateTime.now().toString());

            initialBatchMetadataStore.put(batchNo, meta);
            initialBatchMetadataStore.put("LATEST_" + reqCode, meta);

            return ResponseEntity.ok(Map.of(
                "success", true,
                "batchNo", batchNo,
                "metadata", meta,
                "message", "Initial payment details saved successfully."
            ));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/{assistantType}/initial-batch")
    public ResponseEntity<?> getInitialBatchDetails(@PathVariable String assistantType,
                                                    @RequestParam(value = "batchNo", required = false) String batchNo) {
        if (!isBatchAllowedForDashboard(assistantType)) {
            return ResponseEntity.status(403).body(Map.of(
                "success", false,
                "message", "You do not have permission to perform this action."
            ));
        }
        String reqCode = normalizeTargetAssistantCode(assistantType);
        Map<String, Object> meta = (batchNo != null && !batchNo.isBlank())
            ? initialBatchMetadataStore.get(batchNo.trim())
            : initialBatchMetadataStore.get("LATEST_" + reqCode);
        return ResponseEntity.ok(Map.of(
            "success", true,
            "metadata", meta != null ? meta : Map.of()
        ));
    }

    @PostMapping("/{assistantType}/create-batch")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> createBatchForBills(@PathVariable String assistantType,
                                                 @RequestBody Map<String, Object> payload) {
        try {
            if (!isBatchAllowedForDashboard(assistantType)) {
                return ResponseEntity.status(403).body(Map.of(
                    "success", false,
                    "message", "You do not have permission to perform this action."
                ));
            }
            List<?> rawIds = (List<?>) payload.get("ids");
            if (rawIds == null || rawIds.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No bills selected for batch"));
            }

            String paymentMode = payload.get("paymentMode") != null ? payload.get("paymentMode").toString() : "IFHRMS";
            String subHead = payload.get("subHead") != null ? payload.get("subHead").toString() : "01 – Medical Stores and Equipment";
            String paymentRef = payload.get("paymentRef") != null ? payload.get("paymentRef").toString() : "";
            String billCategory = payload.get("billCategory") != null ? payload.get("billCategory").toString().trim() : "";
            String billDescription = payload.get("billDescription") != null ? payload.get("billDescription").toString().trim() : "";
            String chequeNo = payload.get("chequeNo") != null ? payload.get("chequeNo").toString().trim() : "";
            String chequeDateStr = payload.get("chequeDate") != null ? payload.get("chequeDate").toString().trim() : "";
            String ifscCode = payload.get("ifscCode") != null ? payload.get("ifscCode").toString().trim() : "";
            String tokenNo = payload.get("tokenNo") != null ? payload.get("tokenNo").toString().trim() : "";
            String supportingDocName = payload.get("supportingDocName") != null ? payload.get("supportingDocName").toString().trim() : "";
            String proceedingFileName = payload.get("proceedingFileName") != null ? payload.get("proceedingFileName").toString().trim() : "";

            LocalDate chequeDate = null;
            if (!chequeDateStr.isEmpty()) {
                try {
                    chequeDate = LocalDate.parse(chequeDateStr);
                } catch (Exception ignored) {}
            }
            
            Double grossAmount = null;
            if (payload.get("grossAmount") != null) {
                try {
                    grossAmount = Double.valueOf(payload.get("grossAmount").toString().replaceAll("[^0-9.]", ""));
                } catch (Exception ignored) {}
            }

            LocalDate operatingDate = LocalDate.now();
            if (payload.get("operatingDate") != null && !payload.get("operatingDate").toString().isBlank()) {
                try {
                    operatingDate = LocalDate.parse(payload.get("operatingDate").toString().trim());
                } catch (Exception ignored) {}
            }

            // Calculate total net amount with duplicate prevention, eligibility & ownership validation
            double totalNetAmount = 0.0;
            List<AssistantBaseTable> targetBills = new java.util.ArrayList<>();
            java.util.Set<Long> seenIds = new java.util.HashSet<>();
            java.util.Set<String> seenRegNos = new java.util.HashSet<>();

            for (Object objId : rawIds) {
                if (objId == null || objId.toString().isBlank()) continue;
                Long id = Long.valueOf(objId.toString().trim());
                if (seenIds.contains(id)) continue;
                seenIds.add(id);

                AssistantBaseTable bill = null;
                if ("A1".equalsIgnoreCase(assistantType) || "B1".equalsIgnoreCase(assistantType) || "IEA".equalsIgnoreCase(assistantType)) {
                    Optional<A1> opt = a1Repository.findById(id);
                    if (opt.isPresent()) bill = opt.get();
                } else if ("A2".equalsIgnoreCase(assistantType) || "B2".equalsIgnoreCase(assistantType)) {
                    Optional<A2> opt = a2Repository.findById(id);
                    if (opt.isPresent()) bill = opt.get();
                } else if ("A3".equalsIgnoreCase(assistantType) || "B3".equalsIgnoreCase(assistantType)) {
                    Optional<A3> opt = a3Repository.findById(id);
                    if (opt.isPresent()) bill = opt.get();
                } else if ("A4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType) || "B4".equalsIgnoreCase(assistantType)) {
                    Optional<A4> opt = a4Repository.findById(id);
                    if (opt.isPresent()) bill = opt.get();
                } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                    Optional<AssistantBill> opt = assistantBillRepository.findById(id);
                    if (opt.isPresent()) bill = opt.get();
                } else {
                    Optional<ApprovalBill> opt = approvalBillRepository.findById(id);
                    if (opt.isPresent()) bill = opt.get();
                }

                if (bill != null) {
                    if ("PAID_CLOSED".equalsIgnoreCase(bill.getStatus()) || "Paid".equalsIgnoreCase(bill.getPendingPaid())) {
                        continue;
                    }
                    String regKey = bill.getBillRegisterNo() != null ? bill.getBillRegisterNo().trim().toUpperCase() : "";
                    if (!regKey.isEmpty()) {
                        if (seenRegNos.contains(regKey)) continue;
                        seenRegNos.add(regKey);
                    }
                    targetBills.add(bill);
                    Double amt = bill.getAmount() != null ? bill.getAmount() : (bill.getBillNetAmount() != null ? bill.getBillNetAmount() : 0.0);
                    totalNetAmount += amt;
                }
            }

            if (targetBills.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No valid bills found matching IDs"));
            }

            // Generate Batch Number: Batch No:<seq>/<year>-<section> (e.g. Batch No:1/2026-A1)
            String rawType = assistantType != null ? assistantType.toUpperCase().trim() : "A1";
            String normalizedType = rawType;
            if (rawType.equals("ASSISTANT_1") || rawType.equals("A1") || rawType.equals("B1")) normalizedType = "A1";
            else if (rawType.equals("ASSISTANT_2") || rawType.equals("A2") || rawType.equals("B2")) normalizedType = "A2";
            else if (rawType.equals("ASSISTANT_3") || rawType.equals("A3") || rawType.equals("B3")) normalizedType = "A3";
            else if (rawType.equals("ASSISTANT_4") || rawType.equals("A4") || rawType.equals("CMCHIS") || rawType.equals("B4")) normalizedType = "CMCHIS";
            else if (rawType.equals("IEA") || rawType.equals("IEA_DASHBOARD") || rawType.equals("IEA-DASHBOARD")) normalizedType = "IEA";
            else if (rawType.equals("OS") || rawType.equals("SUPERINTENDENT")) normalizedType = "OS";

            String batchNo = payload.get("batchNo") != null && !payload.get("batchNo").toString().isBlank()
                ? payload.get("batchNo").toString().trim()
                : null;
            if (batchNo == null) {
                int year = operatingDate.getYear();
                int nextSeq = findMaxBatchSequence(year) + 1;
                batchNo = String.format("Batch No:%d/%d-%s", nextSeq, year, normalizedType);
            }

            if (!chequeNo.isEmpty() && isDuplicateChequeNumber(chequeNo, batchNo)) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "message", "Duplicate Cheque Number detected (" + chequeNo + "). This cheque number is already assigned."
                ));
            }

            List<Map<String, Object>> confirmedBillMaps = new java.util.ArrayList<>();
            // Update all bills with batch metadata and mark status as BATCH_COMPLETED
            // (Removes from Pending/Unbatched list while preserving in Database linked to Batch; NEVER marks as Paid)
            for (AssistantBaseTable bill : targetBills) {
                bill.setBatchNo(batchNo);
                bill.setPaymentMode(paymentMode);
                bill.setSubHead(subHead);
                bill.setGrossAmount(grossAmount != null ? grossAmount : totalNetAmount);
                bill.setOperatingDate(operatingDate);
                bill.setPaymentRef(paymentRef);
                if (!billCategory.isEmpty()) bill.setBillCategory(billCategory);
                if (!billDescription.isEmpty()) bill.setBillDescription(billDescription);
                if (!chequeNo.isEmpty()) {
                    bill.setChequeNo(chequeNo);
                    bill.setPaymentChequeTokenNo(chequeNo);
                }
                if (chequeDate != null) bill.setChequeDate(chequeDate);
                if (!ifscCode.isEmpty()) bill.setIfscCode(ifscCode);
                if (!tokenNo.isEmpty()) {
                    bill.setTokenNo(tokenNo);
                    if (chequeNo.isEmpty()) bill.setPaymentChequeTokenNo(tokenNo);
                }
                if (!supportingDocName.isEmpty()) bill.setSupportingDocName(supportingDocName);
                if (!proceedingFileName.isEmpty()) bill.setProceedingFileName(proceedingFileName);
                bill.setBillNetAmount(totalNetAmount);
                bill.setPendingPaid("Process");
                bill.setStatus("BATCH_COMPLETED");

                if (bill instanceof A1) a1Repository.save((A1) bill);
                else if (bill instanceof A2) a2Repository.save((A2) bill);
                else if (bill instanceof A3) a3Repository.save((A3) bill);
                else if (bill instanceof A4) a4Repository.save((A4) bill);
                else if (bill instanceof AssistantBill) assistantBillRepository.save((AssistantBill) bill);
                else if (bill instanceof ApprovalBill) approvalBillRepository.save((ApprovalBill) bill);

                if (bill.getBillRegisterNo() != null) {
                    syncNewBillDetailPaymentFields(bill);
                    syncNewBillDetailStatus(bill.getBillRegisterNo(), "BATCH_COMPLETED");
                }
                confirmedBillMaps.add(buildVerifyBillMap(bill, normalizedType, normalizedType));
            }

            java.util.Map<String, Object> resp = new java.util.LinkedHashMap<>();
            resp.put("success", true);
            resp.put("batchNo", batchNo);
            resp.put("batchStatus", "Batch Completed");
            resp.put("count", targetBills.size());
            resp.put("netAmount", totalNetAmount);
            resp.put("grossAmount", grossAmount != null ? grossAmount : totalNetAmount);
            resp.put("operatingDate", operatingDate.toString());
            resp.put("paymentMode", paymentMode);
            resp.put("subHead", subHead);
            resp.put("billCategory", billCategory);
            resp.put("billDescription", billDescription);
            resp.put("chequeNo", chequeNo);
            resp.put("chequeDate", chequeDateStr);
            resp.put("ifscCode", ifscCode);
            resp.put("tokenNo", tokenNo);
            resp.put("supportingDocName", supportingDocName);
            resp.put("proceedingFileName", proceedingFileName);
            resp.put("paymentRef", paymentRef);
            resp.put("bills", confirmedBillMaps);
            resp.put("message", "Batch Number " + batchNo + " completed successfully.");
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to create batch: " + e.getMessage()));
        }
    }

    @PostMapping("/{assistantType}/mark-proceeding-generated")
    public ResponseEntity<?> markProceedingGenerated(@PathVariable String assistantType,
                                                     @RequestBody Map<String, Object> payload) {
        try {
            if (!isBatchAllowedForDashboard(assistantType)) {
                return ResponseEntity.status(403).body(Map.of(
                    "success", false,
                    "message", "You do not have permission to perform this action."
                ));
            }
            String batchNo = payload.get("batchNo") != null ? payload.get("batchNo").toString().trim() : "";
            if (batchNo.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Batch Number is required"));
            }
            int updatedCount = 0;
            String reqCode = normalizeTargetAssistantCode(assistantType);
            if ("A1".equalsIgnoreCase(reqCode) || "IEA".equalsIgnoreCase(reqCode)) {
                for (A1 b : a1Repository.findAll()) {
                    if (batchNo.equalsIgnoreCase(b.getBatchNo() != null ? b.getBatchNo().trim() : "")) {
                        String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                        if (!st.contains("DISTRIBUTE") && !st.contains("OS") && !st.contains("SUPERINTENDENT") && !st.contains("JAO") && !st.equals("PAID_CLOSED")) {
                            b.setStatus("PROCEEDING_GENERATED");
                            a1Repository.save(b);
                            syncNewBillDetailStatus(b.getBillRegisterNo(), "PROCEEDING_GENERATED");
                            updatedCount++;
                        }
                    }
                }
            } else if ("A2".equalsIgnoreCase(reqCode)) {
                for (A2 b : a2Repository.findAll()) {
                    if (batchNo.equalsIgnoreCase(b.getBatchNo() != null ? b.getBatchNo().trim() : "")) {
                        String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                        if (!st.contains("DISTRIBUTE") && !st.contains("OS") && !st.contains("SUPERINTENDENT") && !st.contains("JAO") && !st.equals("PAID_CLOSED")) {
                            b.setStatus("PROCEEDING_GENERATED");
                            a2Repository.save(b);
                            syncNewBillDetailStatus(b.getBillRegisterNo(), "PROCEEDING_GENERATED");
                            updatedCount++;
                        }
                    }
                }
            } else if ("A3".equalsIgnoreCase(reqCode)) {
                for (A3 b : a3Repository.findAll()) {
                    if (batchNo.equalsIgnoreCase(b.getBatchNo() != null ? b.getBatchNo().trim() : "")) {
                        String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                        if (!st.contains("DISTRIBUTE") && !st.contains("OS") && !st.contains("SUPERINTENDENT") && !st.contains("JAO") && !st.equals("PAID_CLOSED")) {
                            b.setStatus("PROCEEDING_GENERATED");
                            a3Repository.save(b);
                            syncNewBillDetailStatus(b.getBillRegisterNo(), "PROCEEDING_GENERATED");
                            updatedCount++;
                        }
                    }
                }
            } else {
                for (A4 b : a4Repository.findAll()) {
                    if (batchNo.equalsIgnoreCase(b.getBatchNo() != null ? b.getBatchNo().trim() : "")) {
                        String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                        if (!st.contains("DISTRIBUTE") && !st.contains("OS") && !st.contains("SUPERINTENDENT") && !st.contains("JAO") && !st.equals("PAID_CLOSED")) {
                            b.setStatus("PROCEEDING_GENERATED");
                            a4Repository.save(b);
                            syncNewBillDetailStatus(b.getBillRegisterNo(), "PROCEEDING_GENERATED");
                            updatedCount++;
                        }
                    }
                }
            }
            return ResponseEntity.ok(Map.of(
                "success", true,
                "batchNo", batchNo,
                "batchStatus", "Proceeding Generated",
                "updatedCount", updatedCount
            ));
        } catch (Exception e) {
            return ResponseEntity.status(500).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @GetMapping("/{assistantType}/batch-history")
    public ResponseEntity<?> getBatchHistoryForAssistant(@PathVariable String assistantType) {
        try {
            if (!isBatchAllowedForDashboard(assistantType)) {
                return ResponseEntity.status(403).body(Map.of(
                    "success", false,
                    "message", "You do not have permission to perform this action."
                ));
            }
            String reqCode = normalizeTargetAssistantCode(assistantType);
            List<AssistantBaseTable> allBills = new java.util.ArrayList<>();
            if ("A1".equalsIgnoreCase(reqCode) || "IEA".equalsIgnoreCase(reqCode)) {
                allBills.addAll(a1Repository.findAllByOrderByIdDesc());
            } else if ("A2".equalsIgnoreCase(reqCode)) {
                allBills.addAll(a2Repository.findAllByOrderByIdDesc());
            } else if ("A3".equalsIgnoreCase(reqCode)) {
                allBills.addAll(a3Repository.findAllByOrderByIdDesc());
            } else {
                allBills.addAll(a4Repository.findAllByOrderByIdDesc());
            }

            java.util.Map<String, List<AssistantBaseTable>> batchMap = new java.util.LinkedHashMap<>();
            for (AssistantBaseTable b : allBills) {
                String bNo = b.getBatchNo() != null ? b.getBatchNo().trim() : "";
                if (bNo.isEmpty() || "-".equals(bNo) || "—".equals(bNo) || "null".equalsIgnoreCase(bNo)) {
                    continue;
                }
                String st = b.getStatus() != null ? b.getStatus().toUpperCase() : "";
                // Include bills that are Returned to Assistant, Batch Completed, Proceeding Generated, Forwarded to Superintendent/OS, JAO, or Paid
                if (st.contains("RETURNED") || st.contains("BATCH_COMPLETED") || st.contains("PROCEEDING_GENERATED")
                        || st.contains("DISTRIBUTE") || st.contains("OS") || st.contains("SUPERINTENDENT")
                        || st.contains("JAO") || st.equals("PAID_CLOSED") || "Paid".equalsIgnoreCase(b.getPendingPaid())) {
                    batchMap.computeIfAbsent(bNo, k -> new java.util.ArrayList<>()).add(b);
                }
            }

            List<Map<String, Object>> batches = new java.util.ArrayList<>();
            String forwardedByLabel = "A1".equalsIgnoreCase(reqCode) ? "B1 (Assistant-1)"
                : "A2".equalsIgnoreCase(reqCode) ? "B2 (Assistant-2)"
                : "A3".equalsIgnoreCase(reqCode) ? "B3 (Assistant-3)"
                : "IEA".equalsIgnoreCase(reqCode) ? "IEA Dashboard"
                : "B4 (Assistant-4 CMCHIS)";

            for (Map.Entry<String, List<AssistantBaseTable>> entry : batchMap.entrySet()) {
                String bNo = entry.getKey();
                List<AssistantBaseTable> bList = entry.getValue();
                if (bList.isEmpty()) continue;

                // Deduplicate by billRegisterNo within the batch
                java.util.Map<String, AssistantBaseTable> uniq = new java.util.LinkedHashMap<>();
                for (AssistantBaseTable item : bList) {
                    String k = (item.getBillRegisterNo() != null && !item.getBillRegisterNo().isBlank())
                        ? item.getBillRegisterNo().trim().toUpperCase()
                        : "ID_" + item.getId();
                    uniq.putIfAbsent(k, item);
                }
                List<AssistantBaseTable> deduped = new java.util.ArrayList<>(uniq.values());

                AssistantBaseTable first = deduped.get(0);
                double totalAmt = 0.0;
                boolean anyReturned = false;
                boolean anyForwarded = false;
                boolean anyJao = false;
                boolean anyPaid = false;
                boolean anyProceedingGen = false;
                String resolvedReturnReason = "";
                String resolvedReturnedBy = "";
                String resolvedReturnedAt = "";
                List<Map<String, Object>> billMaps = new java.util.ArrayList<>();
                List<Long> billIds = new java.util.ArrayList<>();

                for (AssistantBaseTable item : deduped) {
                    double amt = item.getAmount() != null ? item.getAmount() : (item.getBillNetAmount() != null ? item.getBillNetAmount() : 0.0);
                    totalAmt += amt;
                    billIds.add(item.getId());
                    String st = item.getStatus() != null ? item.getStatus().toUpperCase() : "";
                    if ("PAID_CLOSED".equals(st) || "Paid".equalsIgnoreCase(item.getPendingPaid())) anyPaid = true;
                    else if (st.contains("JAO")) anyJao = true;
                    else if (st.contains("RETURNED")) {
                        anyReturned = true;
                        if (resolvedReturnReason.isEmpty() && item.getReturnReason() != null && !item.getReturnReason().isBlank()) {
                            resolvedReturnReason = item.getReturnReason().trim();
                        }
                        if (resolvedReturnedBy.isEmpty() && item.getReturnedBy() != null && !item.getReturnedBy().isBlank()) {
                            resolvedReturnedBy = item.getReturnedBy().trim();
                        }
                        if (resolvedReturnedAt.isEmpty() && item.getReturnedAt() != null) {
                            resolvedReturnedAt = item.getReturnedAt().toString();
                        }
                    }
                    else if (st.contains("DISTRIBUTE") || st.contains("OS") || st.contains("SUPERINTENDENT") || st.contains("FORWARD")) anyForwarded = true;
                    else if (st.contains("PROCEEDING_GENERATED")) anyProceedingGen = true;
                    billMaps.add(buildVerifyBillMap(item, reqCode, reqCode));
                }

                String batchStatusLabel = "Batch Completed";
                String proceedingStatusLabel = "Proceeding Generated";
                if (anyPaid) {
                    batchStatusLabel = "Paid / Closed";
                    proceedingStatusLabel = "Final Proceeding Approved & Paid";
                } else if (anyJao) {
                    batchStatusLabel = "Forwarded to JAO";
                    proceedingStatusLabel = "Verified by Superintendent — With JAO";
                } else if (anyReturned) {
                    batchStatusLabel = "RETURNED_TO_ASSISTANT";
                    proceedingStatusLabel = "Returned / Correction Required";
                } else if (anyForwarded) {
                    batchStatusLabel = "Forwarded to Superintendent";
                    proceedingStatusLabel = "Under Superintendent Review";
                } else if (anyProceedingGen) {
                    batchStatusLabel = "Proceeding Generated";
                    proceedingStatusLabel = "Final Proceeding Ready — Pending Forward";
                } else {
                    batchStatusLabel = "Batch Completed";
                    proceedingStatusLabel = "Ready for Final Proceeding & Forward";
                }

                String opDateStr = first.getOperatingDate() != null ? first.getOperatingDate().toString() : LocalDate.now().toString();
                String fwdDateStr = first.getBillSectionOfficerReceivedAt() != null
                    ? first.getBillSectionOfficerReceivedAt().toLocalDate().toString()
                    : (anyForwarded ? opDateStr : "");
                String paidDateStr = first.getPaidDate() != null
                    ? first.getPaidDate().toString()
                    : (first.getChequeDate() != null ? first.getChequeDate().toString() : (anyPaid ? (!fwdDateStr.isEmpty() ? fwdDateStr : opDateStr) : ""));
                String completedDateStr = anyPaid
                    ? (!paidDateStr.isEmpty() ? paidDateStr : (!fwdDateStr.isEmpty() ? fwdDateStr : opDateStr))
                    : (!fwdDateStr.isEmpty() ? fwdDateStr : opDateStr);

                java.util.Map<String, Object> bm = new java.util.LinkedHashMap<>();
                bm.put("batchNo", bNo);
                bm.put("assistantType", reqCode);
                bm.put("forwardedBy", first.getForwardedBy() != null && !first.getForwardedBy().isBlank() ? first.getForwardedBy() : forwardedByLabel);
                bm.put("batchStatus", batchStatusLabel);
                bm.put("proceedingStatus", proceedingStatusLabel);
                bm.put("isForwarded", !anyReturned && (anyForwarded || anyJao || anyPaid));
                bm.put("isPaidAll", anyPaid);
                bm.put("isCompleted", anyPaid);
                bm.put("isReturned", anyReturned);
                bm.put("returnReason", !resolvedReturnReason.isEmpty() ? resolvedReturnReason : (anyReturned ? "Returned for verification / correction" : ""));
                bm.put("returnedBy", !resolvedReturnedBy.isEmpty() ? resolvedReturnedBy : (anyReturned ? "Office Superintendent" : ""));
                bm.put("returnedAt", resolvedReturnedAt);
                bm.put("entryDate", opDateStr);
                bm.put("operatingDate", opDateStr);
                bm.put("forwardedDate", fwdDateStr);
                bm.put("paidDate", paidDateStr);
                bm.put("paidAt", paidDateStr);
                bm.put("completedDate", completedDateStr);
                bm.put("paymentMode", first.getPaymentMode() != null ? first.getPaymentMode() : "IFHRMS");
                bm.put("subHead", first.getSubHead() != null ? first.getSubHead() : "01 – Medical Stores and Equipment");
                bm.put("billCategory", first.getBillCategory() != null ? first.getBillCategory() : "");
                bm.put("billDescription", first.getBillDescription() != null ? first.getBillDescription() : "");
                bm.put("chequeNo", first.getChequeNo() != null ? first.getChequeNo() : "");
                bm.put("chequeDate", first.getChequeDate() != null ? first.getChequeDate().toString() : "");
                bm.put("ifscCode", first.getIfscCode() != null ? first.getIfscCode() : "");
                bm.put("tokenNo", first.getTokenNo() != null ? first.getTokenNo() : "");
                bm.put("supportingDocName", first.getSupportingDocName() != null ? first.getSupportingDocName() : "");
                bm.put("proceedingFileName", first.getProceedingFileName() != null ? first.getProceedingFileName() : "");
                bm.put("paymentRef", first.getPaymentRef() != null ? first.getPaymentRef() : "");
                bm.put("grossAmount", first.getGrossAmount() != null ? first.getGrossAmount() : totalAmt);
                bm.put("netAmount", totalAmt);
                bm.put("billCount", deduped.size());
                bm.put("totalAmount", totalAmt);
                bm.put("ids", billIds);
                bm.put("billIds", billIds);
                bm.put("bills", billMaps);
                batches.add(bm);
            }

            // Two-level sorting:
            // Primary: completedDate DESC (latest first)
            // Secondary: batchNo numeric ASC (e.g. 4/2026-B1 < 6/2026-B1 < 10/2026-B1)
            batches.sort((a, b) -> {
                String dA = String.valueOf(a.getOrDefault("completedDate", ""));
                String dB = String.valueOf(b.getOrDefault("completedDate", ""));
                int dateCmp = dB.compareTo(dA);
                if (dateCmp != 0) return dateCmp;

                String bnA = String.valueOf(a.getOrDefault("batchNo", ""));
                String bnB = String.valueOf(b.getOrDefault("batchNo", ""));
                int numA = 0;
                int numB = 0;
                try {
                    String pA = bnA.contains("/") ? bnA.substring(0, bnA.indexOf('/')).replaceAll("\\D", "") : bnA.replaceAll("\\D", "");
                    if (!pA.isEmpty()) numA = Integer.parseInt(pA);
                } catch (Exception ignored) {}
                try {
                    String pB = bnB.contains("/") ? bnB.substring(0, bnB.indexOf('/')).replaceAll("\\D", "") : bnB.replaceAll("\\D", "");
                    if (!pB.isEmpty()) numB = Integer.parseInt(pB);
                } catch (Exception ignored) {}
                if (numA != numB) return Integer.compare(numA, numB);
                return bnA.compareToIgnoreCase(bnB);
            });

            return ResponseEntity.ok(Map.of(
                "success", true,
                "assistantType", reqCode,
                "count", batches.size(),
                "batches", batches
            ));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("success", false, "message", e.getMessage()));
        }
    }

    @PostMapping("/{assistantType}/forward-batch")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> forwardBatchBills(@PathVariable String assistantType,
                                               @RequestBody Map<String, Object> payload) {
        try {
            List<?> rawIds = (List<?>) payload.get("ids");
            String batchNo = payload.get("batchNo") != null ? payload.get("batchNo").toString().trim() : null;

            if (rawIds == null || rawIds.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "No bills provided for forwarding"));
            }

            boolean isOsForward = "OS".equalsIgnoreCase(assistantType) || "SUPERINTENDENT".equalsIgnoreCase(assistantType) || "OS_VERIFIER".equalsIgnoreCase(assistantType);
            if (!isOsForward && (batchNo == null || batchNo.isBlank())) {
                return ResponseEntity.badRequest().body(Map.of("success", false, "message", "Batch Number is required. Please complete the batch before forwarding to Superintendent."));
            }

            String targetStatus = isOsForward ? "FORWARDED_TO_JAO" : "FORWARDED_TO_DISTRIBUTE";
            String normAsst = normalizeTargetAssistantCode(assistantType);
            String forwardedByLabel = payload.get("forwardedBy") != null && !payload.get("forwardedBy").toString().isBlank()
                ? payload.get("forwardedBy").toString().trim()
                : ("A1".equalsIgnoreCase(normAsst) ? "B1 (Assistant-1)"
                : "A2".equalsIgnoreCase(normAsst) ? "B2 (Assistant-2)"
                : "A3".equalsIgnoreCase(normAsst) ? "B3 (Assistant-3)"
                : "B4 (Assistant-4 CMCHIS)");
            LocalDateTime now = LocalDateTime.now();

            int count = 0;
            int alreadyForwardedCount = 0;
            for (Object objId : rawIds) {
                Long id = Long.valueOf(objId.toString().trim());
                AssistantBaseTable bill = null;

                if ("A1".equalsIgnoreCase(assistantType) || "B1".equalsIgnoreCase(assistantType)) {
                    Optional<A1> opt = a1Repository.findById(id);
                    if (opt.isPresent()) {
                        String curSt = opt.get().getStatus() != null ? opt.get().getStatus().toUpperCase() : "";
                        if (!isOsForward && !curSt.contains("RETURNED") && (curSt.contains("DISTRIBUTE") || curSt.contains("SUPERINTENDENT") || curSt.contains("JAO") || curSt.equals("PAID_CLOSED"))) {
                            alreadyForwardedCount++;
                            continue;
                        }
                        bill = opt.get();
                        opt.get().setStatus(targetStatus);
                        opt.get().setForwardedBy(forwardedByLabel);
                        opt.get().setReturnReason(null);
                        opt.get().setBillSectionOfficerReceivedAt(now);
                        a1Repository.save(opt.get());
                    }
                } else if ("A2".equalsIgnoreCase(assistantType) || "B2".equalsIgnoreCase(assistantType)) {
                    Optional<A2> opt = a2Repository.findById(id);
                    if (opt.isPresent()) {
                        String curSt = opt.get().getStatus() != null ? opt.get().getStatus().toUpperCase() : "";
                        if (!isOsForward && !curSt.contains("RETURNED") && (curSt.contains("DISTRIBUTE") || curSt.contains("SUPERINTENDENT") || curSt.contains("JAO") || curSt.equals("PAID_CLOSED"))) {
                            alreadyForwardedCount++;
                            continue;
                        }
                        bill = opt.get();
                        opt.get().setStatus(targetStatus);
                        opt.get().setForwardedBy(forwardedByLabel);
                        opt.get().setReturnReason(null);
                        opt.get().setBillSectionOfficerReceivedAt(now);
                        a2Repository.save(opt.get());
                    }
                } else if ("A3".equalsIgnoreCase(assistantType) || "B3".equalsIgnoreCase(assistantType)) {
                    Optional<A3> opt = a3Repository.findById(id);
                    if (opt.isPresent()) {
                        String curSt = opt.get().getStatus() != null ? opt.get().getStatus().toUpperCase() : "";
                        if (!isOsForward && !curSt.contains("RETURNED") && (curSt.contains("DISTRIBUTE") || curSt.contains("SUPERINTENDENT") || curSt.contains("JAO") || curSt.equals("PAID_CLOSED"))) {
                            alreadyForwardedCount++;
                            continue;
                        }
                        bill = opt.get();
                        opt.get().setStatus(targetStatus);
                        opt.get().setForwardedBy(forwardedByLabel);
                        opt.get().setReturnReason(null);
                        opt.get().setBillSectionOfficerReceivedAt(now);
                        a3Repository.save(opt.get());
                    }
                } else if ("A4".equalsIgnoreCase(assistantType) || "CMCHIS".equalsIgnoreCase(assistantType) || "B4".equalsIgnoreCase(assistantType)) {
                    Optional<A4> opt = a4Repository.findById(id);
                    if (opt.isPresent()) {
                        String curSt = opt.get().getStatus() != null ? opt.get().getStatus().toUpperCase() : "";
                        if (!isOsForward && !curSt.contains("RETURNED") && (curSt.contains("DISTRIBUTE") || curSt.contains("SUPERINTENDENT") || curSt.contains("JAO") || curSt.equals("PAID_CLOSED"))) {
                            alreadyForwardedCount++;
                            continue;
                        }
                        bill = opt.get();
                        opt.get().setStatus(targetStatus);
                        opt.get().setForwardedBy(forwardedByLabel);
                        opt.get().setReturnReason(null);
                        opt.get().setBillSectionOfficerReceivedAt(now);
                        a4Repository.save(opt.get());
                    }
                } else if ("RC".equalsIgnoreCase(assistantType) || "ASST".equalsIgnoreCase(assistantType)) {
                    Optional<AssistantBill> opt = assistantBillRepository.findById(id);
                    if (opt.isPresent()) {
                        bill = opt.get();
                        opt.get().setStatus(targetStatus);
                        opt.get().setBillSectionOfficerReceivedAt(now);
                        assistantBillRepository.save(opt.get());
                    }
                } else if (isOsForward) {
                    Optional<ApprovalBill> appOpt = approvalBillRepository.findById(id);
                    if (appOpt.isPresent()) {
                        bill = appOpt.get();
                        appOpt.get().setStatus("FORWARDED_TO_JAO");
                        approvalBillRepository.save(appOpt.get());
                    }
                    if (bill == null) {
                        Optional<A1> a1Opt = a1Repository.findById(id);
                        if (a1Opt.isPresent()) { bill = a1Opt.get(); a1Opt.get().setStatus("FORWARDED_TO_JAO"); a1Repository.save(a1Opt.get()); }
                    }
                    if (bill == null) {
                        Optional<A2> a2Opt = a2Repository.findById(id);
                        if (a2Opt.isPresent()) { bill = a2Opt.get(); a2Opt.get().setStatus("FORWARDED_TO_JAO"); a2Repository.save(a2Opt.get()); }
                    }
                    if (bill == null) {
                        Optional<A3> a3Opt = a3Repository.findById(id);
                        if (a3Opt.isPresent()) { bill = a3Opt.get(); a3Opt.get().setStatus("FORWARDED_TO_JAO"); a3Repository.save(a3Opt.get()); }
                    }
                    if (bill == null) {
                        Optional<A4> a4Opt = a4Repository.findById(id);
                        if (a4Opt.isPresent()) { bill = a4Opt.get(); a4Opt.get().setStatus("FORWARDED_TO_JAO"); a4Repository.save(a4Opt.get()); }
                    }
                    if (bill == null) {
                        Optional<AssistantBill> rcOpt = assistantBillRepository.findById(id);
                        if (rcOpt.isPresent()) { bill = rcOpt.get(); rcOpt.get().setStatus("FORWARDED_TO_JAO"); assistantBillRepository.save(rcOpt.get()); }
                    }
                }

                if (bill != null) {
                    if (batchNo != null && !batchNo.isBlank()) bill.setBatchNo(batchNo);
                    syncToApprovalBill(bill, normAsst);
                    if (bill.getBillRegisterNo() != null) {
                        String reg = bill.getBillRegisterNo().trim();
                        syncNewBillDetailStatus(reg, targetStatus);
                        // Also synchronize other tables so every repo reflects the forwarded status
                        final String finalBatch = batchNo;
                        assistantBillRepository.findByBillRegisterNo(reg).forEach(rc -> {
                            rc.setStatus(targetStatus);
                            if (finalBatch != null && !finalBatch.isBlank()) rc.setBatchNo(finalBatch);
                            assistantBillRepository.save(rc);
                        });
                        if (isOsForward) {
                            a1Repository.findByBillRegisterNo(reg).ifPresent(a -> { a.setStatus("FORWARDED_TO_JAO"); a1Repository.save(a); });
                            a2Repository.findByBillRegisterNo(reg).ifPresent(a -> { a.setStatus("FORWARDED_TO_JAO"); a2Repository.save(a); });
                            a3Repository.findByBillRegisterNo(reg).ifPresent(a -> { a.setStatus("FORWARDED_TO_JAO"); a3Repository.save(a); });
                            a4Repository.findByBillRegisterNo(reg).ifPresent(a -> { a.setStatus("FORWARDED_TO_JAO"); a4Repository.save(a); });
                        }
                    }
                    count++;
                }
            }

            if (count == 0 && alreadyForwardedCount > 0) {
                return ResponseEntity.badRequest().body(Map.of(
                    "success", false,
                    "alreadyForwarded", true,
                    "message", "Batch " + (batchNo != null ? batchNo : "") + " has already been forwarded to Superintendent. Duplicate forwarding is not allowed."
                ));
            }

            String targetName = isOsForward ? "JAO" : "Superintendent";
            return ResponseEntity.ok(Map.of(
                "success", true,
                "forwardedCount", count,
                "batchNo", batchNo != null ? batchNo : "",
                "batchStatus", isOsForward ? "Forwarded to JAO" : "Forwarded to Superintendent",
                "forwardedDate", LocalDate.now().toString(),
                "message", "Successfully forwarded " + count + " bill(s) in batch " + (batchNo != null ? batchNo : "") + " to " + targetName + "."
            ));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to forward batch: " + e.getMessage()));
        }
    }

    private boolean matchesBatchNoLoose(String candidate, String target) {
        if (candidate == null || target == null) return false;
        String c = candidate.trim().toUpperCase().replaceAll("(?i)^BATCH\\s*NO[:\\s.-]*", "").trim();
        String t = target.trim().toUpperCase().replaceAll("(?i)^BATCH\\s*NO[:\\s.-]*", "").trim();
        if (c.isEmpty() || t.isEmpty()) return false;
        if (c.equals(t)) return true;
        // Normalize -B1/-A1, -B2/-A2, -B3/-A3, -B4/-A4/-CMCHIS
        String cNorm = c.replace("-B1", "-A1").replace("-B2", "-A2").replace("-B3", "-A3").replace("-B4", "-CMCHIS").replace("-A4", "-CMCHIS");
        String tNorm = t.replace("-B1", "-A1").replace("-B2", "-A2").replace("-B3", "-A3").replace("-B4", "-CMCHIS").replace("-A4", "-CMCHIS");
        return cNorm.equals(tNorm);
    }

    @PostMapping("/OS/return-batch")
    @SuppressWarnings("unchecked")
    public ResponseEntity<?> returnBatchFromSuperintendent(@RequestBody Map<String, Object> payload) {
        try {
            String rawBatchNo = payload.get("batchNo") != null ? payload.get("batchNo").toString().trim() : "";
            String returnReason = payload.get("returnReason") != null && !payload.get("returnReason").toString().isBlank()
                ? payload.get("returnReason").toString().trim()
                : "Returned for verification / correction";
            String returnedBy = payload.get("returnedBy") != null && !payload.get("returnedBy").toString().isBlank()
                ? payload.get("returnedBy").toString().trim()
                : "Office Superintendent";
            String forwardedByHint = payload.get("forwardedBy") != null ? payload.get("forwardedBy").toString().trim() : "";
            String targetAssistantHint = payload.get("targetAssistant") != null ? payload.get("targetAssistant").toString().trim() : "";

            List<?> rawIds = payload.get("ids") instanceof List ? (List<?>) payload.get("ids") : java.util.Collections.emptyList();
            List<?> rawRegNos = payload.get("regNos") instanceof List ? (List<?>) payload.get("regNos") : java.util.Collections.emptyList();

            java.util.Set<Long> targetIds = new java.util.HashSet<>();
            for (Object o : rawIds) {
                if (o != null && o.toString().trim().matches("^\\d+$")) {
                    targetIds.add(Long.valueOf(o.toString().trim()));
                }
            }
            java.util.Set<String> targetRegs = new java.util.HashSet<>();
            for (Object o : rawRegNos) {
                if (o != null && !o.toString().isBlank()) {
                    targetRegs.add(o.toString().trim().toUpperCase());
                }
            }

            // Determine original sender Assistant (A1, A2, A3, CMCHIS/A4) from SQL Forwarded By / batchNo / hints
            String resolvedAssistant = "";
            String combinedHint = (targetAssistantHint + " " + forwardedByHint + " " + rawBatchNo).toUpperCase();
            if (combinedHint.contains("B1") || combinedHint.contains("A1") || combinedHint.contains("ASSISTANT-1") || combinedHint.contains("ASSISTANT 1")) {
                resolvedAssistant = "A1";
            } else if (combinedHint.contains("B2") || combinedHint.contains("A2") || combinedHint.contains("ASSISTANT-2") || combinedHint.contains("ASSISTANT 2")) {
                resolvedAssistant = "A2";
            } else if (combinedHint.contains("B3") || combinedHint.contains("A3") || combinedHint.contains("ASSISTANT-3") || combinedHint.contains("ASSISTANT 3")) {
                resolvedAssistant = "A3";
            } else if (combinedHint.contains("CMCHIS") || combinedHint.contains("B4") || combinedHint.contains("A4") || combinedHint.contains("ASSISTANT-4") || combinedHint.contains("ASSISTANT 4")) {
                resolvedAssistant = "CMCHIS";
            }

            LocalDateTime now = LocalDateTime.now();
            java.util.Set<String> affectedRegNos = new java.util.LinkedHashSet<>(targetRegs);
            List<Map<String, Object>> returnedBillMaps = new java.util.ArrayList<>();
            int updatedCount = 0;

            // Helper predicate to match a bill belonging to the returned batch
            java.util.function.Predicate<AssistantBaseTable> matchesBill = b -> {
                if (b == null) return false;
                if (!rawBatchNo.isEmpty() && matchesBatchNoLoose(b.getBatchNo(), rawBatchNo)) return true;
                if (b.getBillRegisterNo() != null && targetRegs.contains(b.getBillRegisterNo().trim().toUpperCase())) return true;
                return false;
            };

            // 1. Update ApprovalBill rows so Superintendent Pending Verification no longer shows this batch
            for (ApprovalBill app : approvalBillRepository.findAll()) {
                if (matchesBill.test(app) || (app.getId() != null && targetIds.contains(app.getId()))) {
                    if (resolvedAssistant.isEmpty() && app.getSourceAssistant() != null && !app.getSourceAssistant().isBlank()) {
                        resolvedAssistant = normalizeTargetAssistantCode(app.getSourceAssistant());
                    }
                    if (resolvedAssistant.isEmpty() && app.getForwardedBy() != null && !app.getForwardedBy().isBlank()) {
                        resolvedAssistant = normalizeTargetAssistantCode(app.getForwardedBy());
                    }
                    app.setStatus("RETURNED_TO_ASSISTANT");
                    app.setApprovalStatus("RETURNED_TO_ASSISTANT");
                    app.setReturnReason(returnReason);
                    app.setReturnedBy(returnedBy);
                    app.setReturnedAt(now);
                    approvalBillRepository.save(app);
                    if (app.getBillRegisterNo() != null && !app.getBillRegisterNo().isBlank()) {
                        affectedRegNos.add(app.getBillRegisterNo().trim().toUpperCase());
                    }
                }
            }

            // 2. Update A1, A2, A3, A4 tables (preserving all Bill Details, Amount, Stock Book Details, Proceeding Data, and Batch No)
            for (A1 b : a1Repository.findAll()) {
                boolean idMatch = ("A1".equalsIgnoreCase(resolvedAssistant) || resolvedAssistant.isEmpty()) && b.getId() != null && targetIds.contains(b.getId());
                if (matchesBill.test(b) || idMatch || (b.getBillRegisterNo() != null && affectedRegNos.contains(b.getBillRegisterNo().trim().toUpperCase()))) {
                    if (resolvedAssistant.isEmpty()) resolvedAssistant = "A1";
                    b.setStatus("RETURNED_TO_ASSISTANT");
                    b.setReturnReason(returnReason);
                    b.setReturnedBy(returnedBy);
                    b.setReturnedAt(now);
                    b.setPendingPaid("Process");
                    a1Repository.save(b);
                    if (b.getBillRegisterNo() != null) affectedRegNos.add(b.getBillRegisterNo().trim().toUpperCase());
                    returnedBillMaps.add(buildVerifyBillMap(b, "A1", "A1"));
                    updatedCount++;
                }
            }
            for (A2 b : a2Repository.findAll()) {
                boolean idMatch = ("A2".equalsIgnoreCase(resolvedAssistant) || resolvedAssistant.isEmpty()) && b.getId() != null && targetIds.contains(b.getId());
                if (matchesBill.test(b) || idMatch || (b.getBillRegisterNo() != null && affectedRegNos.contains(b.getBillRegisterNo().trim().toUpperCase()))) {
                    if (resolvedAssistant.isEmpty()) resolvedAssistant = "A2";
                    b.setStatus("RETURNED_TO_ASSISTANT");
                    b.setReturnReason(returnReason);
                    b.setReturnedBy(returnedBy);
                    b.setReturnedAt(now);
                    b.setPendingPaid("Process");
                    a2Repository.save(b);
                    if (b.getBillRegisterNo() != null) affectedRegNos.add(b.getBillRegisterNo().trim().toUpperCase());
                    returnedBillMaps.add(buildVerifyBillMap(b, "A2", "A2"));
                    updatedCount++;
                }
            }
            for (A3 b : a3Repository.findAll()) {
                boolean idMatch = ("A3".equalsIgnoreCase(resolvedAssistant) || resolvedAssistant.isEmpty()) && b.getId() != null && targetIds.contains(b.getId());
                if (matchesBill.test(b) || idMatch || (b.getBillRegisterNo() != null && affectedRegNos.contains(b.getBillRegisterNo().trim().toUpperCase()))) {
                    if (resolvedAssistant.isEmpty()) resolvedAssistant = "A3";
                    b.setStatus("RETURNED_TO_ASSISTANT");
                    b.setReturnReason(returnReason);
                    b.setReturnedBy(returnedBy);
                    b.setReturnedAt(now);
                    b.setPendingPaid("Process");
                    a3Repository.save(b);
                    if (b.getBillRegisterNo() != null) affectedRegNos.add(b.getBillRegisterNo().trim().toUpperCase());
                    returnedBillMaps.add(buildVerifyBillMap(b, "A3", "A3"));
                    updatedCount++;
                }
            }
            for (A4 b : a4Repository.findAll()) {
                boolean idMatch = (("CMCHIS".equalsIgnoreCase(resolvedAssistant) || "A4".equalsIgnoreCase(resolvedAssistant)) || resolvedAssistant.isEmpty()) && b.getId() != null && targetIds.contains(b.getId());
                if (matchesBill.test(b) || idMatch || (b.getBillRegisterNo() != null && affectedRegNos.contains(b.getBillRegisterNo().trim().toUpperCase()))) {
                    if (resolvedAssistant.isEmpty()) resolvedAssistant = "CMCHIS";
                    b.setStatus("RETURNED_TO_ASSISTANT");
                    b.setReturnReason(returnReason);
                    b.setReturnedBy(returnedBy);
                    b.setReturnedAt(now);
                    b.setPendingPaid("Process");
                    a4Repository.save(b);
                    if (b.getBillRegisterNo() != null) affectedRegNos.add(b.getBillRegisterNo().trim().toUpperCase());
                    returnedBillMaps.add(buildVerifyBillMap(b, "CMCHIS", "CMCHIS"));
                    updatedCount++;
                }
            }

            if (resolvedAssistant.isEmpty()) {
                resolvedAssistant = "A1";
            }

            // 3. Also update AssistantBill (RC table) if it had FORWARDED_TO_DISTRIBUTE status so OS doesn't pick it up from RC
            for (AssistantBill rc : assistantBillRepository.findAll()) {
                if (matchesBill.test(rc) || (rc.getBillRegisterNo() != null && affectedRegNos.contains(rc.getBillRegisterNo().trim().toUpperCase()))) {
                    rc.setStatus("FORWARDED_TO_" + ("CMCHIS".equalsIgnoreCase(resolvedAssistant) ? "CMCHIS" : resolvedAssistant));
                    rc.setReturnReason(returnReason);
                    rc.setReturnedBy(returnedBy);
                    rc.setReturnedAt(now);
                    assistantBillRepository.save(rc);
                }
            }

            // 4. Update NewBillDetail and record Audit History in BillCorrectionAuditTrail
            for (String regNo : affectedRegNos) {
                newBillDetailRepository.findByBillRegisterNo(regNo).ifPresent(nb -> {
                    nb.setCurrentStage("CMCHIS".equalsIgnoreCase(findTargetStage(nb)) ? "CMCHIS" : findTargetStage(nb));
                    nb.setBillStatus("RETURNED_TO_ASSISTANT");
                    nb.setReturnReason(returnReason);
                    nb.setPendingPaid("Process");
                    nb.setUpdatedAt(now);
                    newBillDetailRepository.save(nb);
                });

                try {
                    if (auditTrailRepository != null) {
                        com.example.demo.entity.BillCorrectionAuditTrail trail = new com.example.demo.entity.BillCorrectionAuditTrail();
                        trail.setBillRegisterNo(regNo);
                        trail.setCreatedAt(now);
                        trail.setFromRole("SUPERINTENDENT");
                        trail.setFromUserName(returnedBy);
                        trail.setToRole(resolvedAssistant);
                        trail.setAction("RETURNED_TO_ASSISTANT");
                        trail.setReasons(returnReason);
                        trail.setRemarks("Batch " + rawBatchNo + " returned to " + resolvedAssistant + " by " + returnedBy + ". Reason: " + returnReason);
                        auditTrailRepository.save(trail);
                    }
                } catch (Exception ignored) {}
            }

            // Also record batch-level audit entry if no individual regNo was in affectedRegNos
            if (affectedRegNos.isEmpty() && !rawBatchNo.isEmpty() && auditTrailRepository != null) {
                try {
                    com.example.demo.entity.BillCorrectionAuditTrail trail = new com.example.demo.entity.BillCorrectionAuditTrail();
                    trail.setBillRegisterNo(rawBatchNo);
                    trail.setCreatedAt(now);
                    trail.setFromRole("SUPERINTENDENT");
                    trail.setFromUserName(returnedBy);
                    trail.setToRole(resolvedAssistant);
                    trail.setAction("RETURNED_TO_ASSISTANT");
                    trail.setReasons(returnReason);
                    trail.setRemarks("Batch " + rawBatchNo + " returned to " + resolvedAssistant + " by " + returnedBy + ". Reason: " + returnReason);
                    auditTrailRepository.save(trail);
                } catch (Exception ignored) {}
            }

            java.util.Map<String, Object> resp = new java.util.LinkedHashMap<>();
            resp.put("success", true);
            resp.put("batchNo", rawBatchNo);
            resp.put("targetAssistant", resolvedAssistant);
            resp.put("status", "RETURNED_TO_ASSISTANT");
            resp.put("returnReason", returnReason);
            resp.put("returnedBy", returnedBy);
            resp.put("returnedAt", now.toString());
            resp.put("updatedCount", updatedCount);
            resp.put("bills", returnedBillMaps);
            resp.put("message", "Batch " + rawBatchNo + " successfully returned to " + resolvedAssistant + " (RETURNED_TO_ASSISTANT).");
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to return batch: " + e.getMessage()));
        }
    }

    private String findTargetStage(NewBillDetail nb) {
        if (nb == null) return "A1";
        if (nb.getCmchisReceivedAt() != null) return "CMCHIS";
        if (nb.getB3ReceivedAt() != null) return "A3";
        if (nb.getB2ReceivedAt() != null) return "A2";
        return "A1";
    }

    @PostMapping("/reverse-route")
    public ResponseEntity<?> reverseRouteBill(@RequestBody Map<String, Object> payload) {
        try {
            Long billId = payload.get("billId") != null ? Long.valueOf(payload.get("billId").toString()) : null;
            String billRegisterNo = payload.get("billRegisterNo") != null ? payload.get("billRegisterNo").toString().trim() : null;
            String sourceStage = payload.get("sourceStage") != null ? payload.get("sourceStage").toString().trim() : "A1";
            String destinationTarget = payload.get("destinationTarget") != null ? payload.get("destinationTarget").toString().trim() : "BILL_ENTRY";
            String reason = payload.get("reason") != null ? payload.get("reason").toString() : "Pushback from " + sourceStage;

            AssistantBaseTable sourceBill = null;
            if ("A1".equalsIgnoreCase(sourceStage) && billId != null) {
                Optional<A1> opt = a1Repository.findById(billId);
                if (opt.isPresent()) {
                    sourceBill = opt.get();
                    a1Repository.delete(opt.get());
                }
            } else if ("A2".equalsIgnoreCase(sourceStage) && billId != null) {
                Optional<A2> opt = a2Repository.findById(billId);
                if (opt.isPresent()) {
                    sourceBill = opt.get();
                    a2Repository.delete(opt.get());
                }
            } else if ("A3".equalsIgnoreCase(sourceStage) && billId != null) {
                Optional<A3> opt = a3Repository.findById(billId);
                if (opt.isPresent()) {
                    sourceBill = opt.get();
                    a3Repository.delete(opt.get());
                }
            } else if ("A4".equalsIgnoreCase(sourceStage) && billId != null) {
                Optional<A4> opt = a4Repository.findById(billId);
                if (opt.isPresent()) {
                    sourceBill = opt.get();
                    a4Repository.delete(opt.get());
                }
            } else if (("RC".equalsIgnoreCase(sourceStage) || "ASST".equalsIgnoreCase(sourceStage)) && billId != null) {
                Optional<AssistantBill> opt = assistantBillRepository.findById(billId);
                if (opt.isPresent()) {
                    sourceBill = opt.get();
                    assistantBillRepository.delete(opt.get());
                }
            }

            if (destinationTarget.startsWith("SO") || destinationTarget.contains("STOCK")) {
                StockOfficerBill sob = new StockOfficerBill();
                if (sourceBill != null) {
                    sob.setBillRegisterNo(sourceBill.getBillRegisterNo());
                    sob.setReceivedDate(sourceBill.getReceivedDate());
                    sob.setCompanyNameAndAddress(sourceBill.getCompanyNameAndAddress());
                    sob.setInvoiceNo(sourceBill.getInvoiceNo());
                    sob.setInvoiceDate(sourceBill.getInvoiceDate());
                    sob.setAmount(sourceBill.getAmount());
                    sob.setSupplyOrderNo(sourceBill.getSupplyOrderNo());
                    sob.setSupplyOrderDate(sourceBill.getSupplyOrderDate());
                    sob.setSupplyTo(sourceBill.getSupplyTo());
                    sob.setStockBookName(sourceBill.getStockBookName());
                    sob.setPageNo(sourceBill.getStockBookPageNo());
                    sob.setAttachedInvoiceName(sourceBill.getAttachedInvoiceName());
                    sob.setAttachedInvoiceType(sourceBill.getAttachedInvoiceType());
                    sob.setAttachedInvoiceData(sourceBill.getAttachedInvoiceData());
                    sob.setAttachedSupplyOrderName(sourceBill.getAttachedSupplyOrderName());
                    sob.setAttachedSupplyOrderType(sourceBill.getAttachedSupplyOrderType());
                    sob.setAttachedSupplyOrderData(sourceBill.getAttachedSupplyOrderData());
                } else if (billRegisterNo != null) {
                    sob.setBillRegisterNo(billRegisterNo);
                }
                sob.setTargetOfficer(destinationTarget.replace("_", "-"));
                sob.setStatus("RETURNED_FROM_ASSISTANT");
                stockOfficerBillRepository.save(sob);
            } else if ("RC".equalsIgnoreCase(destinationTarget) || "RECORD_CLERK".equalsIgnoreCase(destinationTarget)) {
                AssistantBill ab = new AssistantBill();
                if (sourceBill != null) {
                    copyBaseFields(sourceBill, ab);
                } else if (billRegisterNo != null) {
                    ab.setBillRegisterNo(billRegisterNo);
                }
                ab.setStatus("RETURNED_FROM_ASSISTANT");
                ab.setTargetAssistant("RC");
                assistantBillRepository.save(ab);
            } else {
                if (billRegisterNo != null) {
                    Optional<NewBillDetail> nbOpt = newBillDetailRepository.findByBillRegisterNo(billRegisterNo);
                    if (nbOpt.isPresent()) {
                        NewBillDetail nb = nbOpt.get();
                        nb.setBillStatus("REJECTED_RETURNED");
                        nb.setCurrentStage("BILL_ENTRY");
                        newBillDetailRepository.save(nb);
                    }
                }
            }

            return ResponseEntity.ok(Map.of(
                "success", true,
                "message", "Bill " + (billRegisterNo != null ? billRegisterNo : billId) + " successfully returned to " + destinationTarget + "."
            ));
        } catch (Exception e) {
            e.printStackTrace();
            return ResponseEntity.status(500).body(Map.of("success", false, "message", "Failed to reverse route bill: " + e.getMessage()));
        }
    }

    private void syncToPaidBill(String billRegisterNo, String companyName, String invoiceNo, LocalDate invoiceDate, Double amount, Double paidInvoiceAmount, LocalDate paidDate, String paymentMode, String chequeNo, String subHead, String detailHead) {
        if (billRegisterNo == null || billRegisterNo.isBlank()) return;
        try {
            java.util.Optional<com.example.demo.entity.PaidBill> opt = paidBillRepository.findByBillRegisterNo(billRegisterNo.trim());
            com.example.demo.entity.PaidBill pb = opt.orElseGet(com.example.demo.entity.PaidBill::new);
            pb.setBillRegisterNo(billRegisterNo.trim());
            
            // Enrich details from NewBillDetail or ApprovalBill if missing
            if (companyName == null || companyName.isBlank()) {
                newBillDetailRepository.findByBillRegisterNo(billRegisterNo.trim()).ifPresent(nb -> {
                    if (nb.getCompanyNameAndAddress() != null) pb.setCompanyName(nb.getCompanyNameAndAddress());
                    if (nb.getInvoiceNo() != null && (pb.getInvoiceNo() == null || pb.getInvoiceNo().isBlank())) pb.setInvoiceNo(nb.getInvoiceNo());
                    if (nb.getInvoiceDate() != null && pb.getInvoiceDate() == null) pb.setInvoiceDate(nb.getInvoiceDate());
                    if (nb.getAmount() != null && (pb.getAmount() == null || pb.getAmount() <= 0)) pb.setAmount(nb.getAmount());
                });
            } else {
                pb.setCompanyName(companyName.trim());
            }

            if (pb.getCompanyName() == null || pb.getCompanyName().isBlank()) {
                pb.setCompanyName("Hospital Vendor");
            }
            
            if (invoiceNo != null && !invoiceNo.isBlank()) {
                String cleanInv = invoiceNo.replaceAll("[^0-9]", "");
                pb.setInvoiceNo(!cleanInv.isEmpty() ? cleanInv : invoiceNo.trim());
                pb.setFullInvoiceNo(invoiceNo.trim());
            } else if (pb.getInvoiceNo() == null || pb.getInvoiceNo().isBlank()) {
                pb.setInvoiceNo("1");
                pb.setFullInvoiceNo("1");
            }
            
            if (invoiceDate != null) pb.setInvoiceDate(invoiceDate);
            else if (pb.getInvoiceDate() == null) pb.setInvoiceDate(LocalDate.now());
            
            if (paidDate != null) pb.setPaidDate(paidDate);
            else if (pb.getPaidDate() == null) pb.setPaidDate(LocalDate.now());
            
            Double finalAmt = (paidInvoiceAmount != null && paidInvoiceAmount > 0) ? paidInvoiceAmount : (amount != null ? amount : (pb.getAmount() != null ? pb.getAmount() : 0.0));
            pb.setAmount(finalAmt);
            pb.setInvoiceAmount(amount != null ? amount : finalAmt);
            pb.setGrossAmount(finalAmt);
            
            if (subHead != null && !subHead.isBlank()) pb.setSubHead(subHead.trim());
            if (detailHead != null && !detailHead.isBlank()) pb.setDetailHead(detailHead.trim());
            
            if (paymentMode != null || chequeNo != null) {
                String ref = ((paymentMode != null ? paymentMode : "") + " " + (chequeNo != null ? chequeNo : "")).trim();
                if (!ref.isBlank()) pb.setBankNeftDetails(ref);
            }
            paidBillRepository.save(pb);
        } catch (Exception e) {
            System.err.println("Error syncing to PaidBill: " + e.getMessage());
        }
    }
}

