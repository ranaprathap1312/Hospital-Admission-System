package com.example.demo.controller;

import com.example.demo.entity.*;
import com.example.demo.repository.*;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.util.*;

@RestController
@RequestMapping("/api/tenders")
@CrossOrigin(origins = "*")
public class QuotationDateAndAuditController {

    private static final ZoneOffset IST_OFFSET = ZoneOffset.ofHoursMinutes(5, 30);
    private static final DateTimeFormatter DD_MM_YYYY = DateTimeFormatter.ofPattern("dd-MM-yyyy");
    private static final DateTimeFormatter TS_FMT = DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm:ss");

    private final QuotationDateSettingsRepository dateSettingsRepo;
    private final QuotationDateSettingsBackupRepository dateBackupRepo;
    private final TenderAuditHistoryRepository auditHistoryRepo;
    private final WardMedicalOfficerRequisitionRepository wmoRepo;
    private final ChiefPharmacistVerificationRepository cpRepo;
    private final TenderAssistantFileRepository taFileRepo;
    private final QuotationCompanyEntryRepository quotationCompanyRepo;
    private final ETenderRequirementRepository etenderRequirementRepo;
    private final ObjectMapper objectMapper;

    @Value("${spring.datasource.url:}")
    private String datasourceUrl;

    @Autowired(required = false)
    private JdbcTemplate jdbcTemplate;

    // One-time idempotent data correction STRICTLY for E-Tender Reference No. "02":
    // Replace C944 (KARPAGA GANAPATHY MEDICALS) -> C907 (SRI KARPAGAVINAYAGA AGENCY, GH ROAD VIRUDHACHALAM, srikarpaka@gmail.com)
    // Does NOT modify Company Master (company_details) or any other E-Tender records.
    @PostConstruct
    public void migrateRef02CompanyC944ToC907() {
        if (jdbcTemplate == null) return;
        final String NEW_NAME = "SRI KARPAGAVINAYAGA AGENCY";
        final String NEW_ADDR = "GH ROAD VIRUDHACHALAM";
        final String NEW_EMAIL = "srikarpaka@gmail.com";
        final String NEW_CODE = "C907";
        try {
            jdbcTemplate.update(
                "UPDATE quotation_company_list "
                + "SET company_name = ?, company_address = ?, company_email = ? "
                + "WHERE reference_no = '02' AND (UPPER(company_name) LIKE '%KARPAGA GANAPATHY%' OR UPPER(company_id) = 'C944')",
                NEW_NAME, NEW_ADDR, NEW_EMAIL
            );
        } catch (Exception ignored) {}

        // Update optional snapshot / pdf columns on quotation_company_list for Ref 02 if present
        String[] qcExtraSqls = new String[] {
            "UPDATE quotation_company_list SET enclosure_snapshot_json = REPLACE(REPLACE(enclosure_snapshot_json, 'KARPAGA GANAPATHY MEDICALS', '" + NEW_NAME + "'), 'C944', '" + NEW_CODE + "') WHERE reference_no = '02' AND enclosure_snapshot_json LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE quotation_company_list SET pdf_file_path = REPLACE(pdf_file_path, 'KARPAGA_GANAPATHY_MEDICALS', 'SRI_KARPAGAVINAYAGA_AGENCY') WHERE reference_no = '02' AND pdf_file_path LIKE '%KARPAGA_GANAPATHY%'",
            "UPDATE quotation_company_list SET gstin = '' WHERE reference_no = '02' AND UPPER(company_name) = '" + NEW_NAME + "' AND gstin LIKE '%ABDFK5484%'",
            "UPDATE tender_assistant_files SET eligible_companies_json = REPLACE(REPLACE(REPLACE(eligible_companies_json, 'KARPAGA GANAPATHY MEDICALS', '" + NEW_NAME + "'), 'C944', '" + NEW_CODE + "'), '\"companyAddress\":\"VRIDHACHALAM\"', '\"companyAddress\":\"" + NEW_ADDR + "\"') WHERE reference_no = '02' AND eligible_companies_json LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE tender_assistant_files SET quotation_rates_json = REPLACE(REPLACE(quotation_rates_json, 'KARPAGA GANAPATHY MEDICALS', '" + NEW_NAME + "'), 'C944', '" + NEW_CODE + "') WHERE reference_no = '02' AND quotation_rates_json LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE tender_assistant_files SET comparative_statement_json = REPLACE(REPLACE(comparative_statement_json, 'KARPAGA GANAPATHY MEDICALS', '" + NEW_NAME + "'), 'C944', '" + NEW_CODE + "') WHERE reference_no = '02' AND comparative_statement_json LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE tender_assistant_files SET supply_order_json = REPLACE(REPLACE(supply_order_json, 'KARPAGA GANAPATHY MEDICALS', '" + NEW_NAME + "'), 'C944', '" + NEW_CODE + "') WHERE reference_no = '02' AND supply_order_json LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE e_tender_requirements SET selected_companies_json = REPLACE(REPLACE(selected_companies_json, 'KARPAGA GANAPATHY MEDICALS', '" + NEW_NAME + "'), 'C944', '" + NEW_CODE + "') WHERE reference_no = '02' AND selected_companies_json LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE approved_rate_master SET selected_company = '" + NEW_NAME + "' WHERE reference_no = '02' AND UPPER(selected_company) LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE approved_rate_master SET company_name = '" + NEW_NAME + "' WHERE reference_no = '02' AND UPPER(company_name) LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE supply_orders SET vendor_name = '" + NEW_NAME + "' WHERE reference_no = '02' AND UPPER(vendor_name) LIKE '%KARPAGA GANAPATHY%'",
            "UPDATE quotation_received SET vendor_name = '" + NEW_NAME + "' WHERE reference_no = '02' AND UPPER(vendor_name) LIKE '%KARPAGA GANAPATHY%'"
        };
        for (String sql : qcExtraSqls) {
            try {
                jdbcTemplate.update(sql);
            } catch (Exception ignored) {}
        }

        // One-time restoration for R.No:069/Quotation/DU/2026 (only if currently corrupted with MEDI GLOBE test values 2, 3, 4)
        restoreRef069IfCorrupted();
    }

    @SuppressWarnings("unchecked")
    private void restoreRef069IfCorrupted() {
        final String REF069 = "R.No:069/Quotation/DU/2026";
        try {
            Optional<TenderAssistantFile> tfOpt = taFileRepo.findByReferenceNo(REF069);
            if (tfOpt.isEmpty()) return;
            TenderAssistantFile tf = tfOpt.get();
            String curItems = tf.getItemsAndRatesJson() != null ? tf.getItemsAndRatesJson() : "";
            String curComps = tf.getEligibleCompaniesJson() != null ? tf.getEligibleCompaniesJson() : "";
            boolean isCorrupted = curComps.contains("MEDI GLOBE")
                    || (tf.getRemarks() != null && tf.getRemarks().contains("Quick Save (MEDI GLOBE SYSTEMS)"));
            if (!isCorrupted) return;

            // 1. Remove extra MEDI GLOBE SYSTEMS (COMP-001) from quotation_company_list for Ref 069 ONLY
            try {
                jdbcTemplate.update(
                    "DELETE FROM quotation_company_list WHERE reference_no = ? AND UPPER(company_name) LIKE '%MEDI GLOBE%'",
                    REF069
                );
            } catch (Exception ignored) {}

            // 2. Keep the exact 4 original companies in order (Company 1..4)
            List<Map<String, Object>> restoredComps = new ArrayList<>();
            List<Map<String, Object>> existingComps = Collections.emptyList();
            try {
                if (!curComps.isBlank()) {
                    existingComps = objectMapper.readValue(curComps, List.class);
                }
            } catch (Exception ignored) {}

            int slot = 1;
            for (Map<String, Object> c : existingComps) {
                String nm = String.valueOf(c.getOrDefault("companyName", c.getOrDefault("name", ""))).toUpperCase();
                if (nm.contains("MEDI GLOBE")) continue;
                Map<String, Object> copy = new LinkedHashMap<>(c);
                copy.put("label", "Company " + slot);
                copy.put("companySlotLabel", "Company " + slot);
                restoredComps.add(copy);
                slot++;
            }

            // 3. Verified original 4-company rates from saved Comparative Statement (Screenshot 2)
            // Columns: [MEDI SAGAR (COMP-002), SRI RAJAIYAN (COMP-003), Visrutha (COMP-004), MEDI SEARCH (COMP-011)]
            Object[][] verifiedRows = new Object[][] {
                { 1,  "Dialyzer F7",               "955",  "966",   "274",  "954",  274.0,   "COMP-004", "Visrutha Health Care Pvt Ltd" },
                { 2,  "Blood Line Set",            "113",  "108",   "96",   "112",  96.0,    "COMP-004", "Visrutha Health Care Pvt Ltd" },
                { 3,  "Acid Concentrate for HD",   "381",  "21.60", "",     "379",  21.60,   "COMP-003", "SRI RAJAIYAN AGENCIES, TRICHY" },
                { 4,  "Bicarbonate Powder for HD", "44",   "45.60", "",     "42",   42.0,    "COMP-011", "MEDI SEARCH" },
                { 5,  "Transducer Protector",      "13",   "6.60",  "",     "11",   6.60,    "COMP-003", "SRI RAJAIYAN AGENCIES, TRICHY" },
                { 6,  "Citrosterile Solution",     "3989", "3480",  "1550", "3988", 1550.0,  "COMP-004", "Visrutha Health Care Pvt Ltd" },
                { 7,  "Bleach Solution 5%",        "351",  "204",   "",     "349",  204.0,   "COMP-003", "SRI RAJAIYAN AGENCIES, TRICHY" },
                { 8,  "Diasafe Filter",            "5282", "5340",  "",     "5280", 5280.0,  "COMP-011", "MEDI SEARCH" },
                { 9,  "Formalin Solution",         "492",  "348",   "",     "490",  348.0,   "COMP-003", "SRI RAJAIYAN AGENCIES, TRICHY" },
                { 10, "H₂O₂ Solution",             "493",  "348",   "",     "490",  348.0,   "COMP-003", "SRI RAJAIYAN AGENCIES, TRICHY" },
                { 11, "Puristeril Solution",       "9902", "",      "",     "",     9902.0,  "COMP-002", "MEDI SAGAR" },
                { 12, "Renacid Disinfectant",      "6901", "",      "",     "",     6901.0,  "COMP-002", "MEDI SAGAR" },
                { 13, "AV Fistula Needle 16G",     "13.99","",      "",     "",     13.99,   "COMP-002", "MEDI SAGAR" },
                { 14, "AV Fistula Needle 17G",     "1",    "",      "",     "",     1.0,     "COMP-002", "MEDI SAGAR" }
            };

            List<Map<String, Object>> restoredItems = new ArrayList<>();
            for (Object[] r : verifiedRows) {
                int slNo = (Integer) r[0];
                String itemName = (String) r[1];
                Map<String, Object> rates = new LinkedHashMap<>();
                rates.put("COMP-002", r[2]);
                rates.put("COMP-003", r[3]);
                rates.put("COMP-004", r[4]);
                rates.put("COMP-011", r[5]);

                Map<String, Object> item = new LinkedHashMap<>();
                item.put("id", "ti-ref069-" + slNo);
                item.put("slNo", slNo);
                item.put("itemName", itemName);
                item.put("unit", "No");
                item.put("requiredQty", 1);
                item.put("tnmscRate", 0);
                item.put("oldRate", 0);
                item.put("companyRates", rates);
                item.put("lowestRate", r[6]);
                item.put("selectedCompanyId", r[7]);
                item.put("selectedCompanyName", r[8]);
                item.put("lineLowestTotal", r[6]);
                restoredItems.add(item);

                // Update approved_rate_master row for this item & Ref 069
                try {
                    jdbcTemplate.update(
                        "UPDATE approved_rate_master SET approved_rate = ?, company_name = ? WHERE reference_no = ? AND item_name = ?",
                        r[6], r[8], REF069, itemName
                    );
                } catch (Exception ignored) {}
            }

            tf.setEligibleCompaniesJson(objectMapper.writeValueAsString(restoredComps));
            tf.setItemsAndRatesJson(objectMapper.writeValueAsString(restoredItems));
            tf.setRemarks("Restored verified 4-company Comparative Statement rates for " + REF069);
            taFileRepo.save(tf);
        } catch (Exception e) {
            System.err.println("Ref 069 restore warning: " + e.getMessage());
        }
    }

    public QuotationDateAndAuditController(
            QuotationDateSettingsRepository dateSettingsRepo,
            QuotationDateSettingsBackupRepository dateBackupRepo,
            TenderAuditHistoryRepository auditHistoryRepo,
            WardMedicalOfficerRequisitionRepository wmoRepo,
            ChiefPharmacistVerificationRepository cpRepo,
            TenderAssistantFileRepository taFileRepo,
            QuotationCompanyEntryRepository quotationCompanyRepo,
            ETenderRequirementRepository etenderRequirementRepo,
            ObjectMapper objectMapper) {
        this.dateSettingsRepo = dateSettingsRepo;
        this.dateBackupRepo = dateBackupRepo;
        this.auditHistoryRepo = auditHistoryRepo;
        this.wmoRepo = wmoRepo;
        this.cpRepo = cpRepo;
        this.taFileRepo = taFileRepo;
        this.quotationCompanyRepo = quotationCompanyRepo;
        this.etenderRequirementRepo = etenderRequirementRepo;
        this.objectMapper = objectMapper;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // HELPER METHODS
    // ─────────────────────────────────────────────────────────────────────────

    private String resolveClientIp(HttpServletRequest request, Map<String, Object> body) {
        if (body != null && body.get("ipAddress") != null && !String.valueOf(body.get("ipAddress")).isBlank()) {
            return String.valueOf(body.get("ipAddress")).trim();
        }
        if (request == null) return "127.0.0.1";
        String xff = request.getHeader("X-Forwarded-For");
        if (xff != null && !xff.isBlank()) {
            return xff.split(",")[0].trim();
        }
        String realIp = request.getHeader("X-Real-IP");
        if (realIp != null && !realIp.isBlank()) {
            return realIp.trim();
        }
        return request.getRemoteAddr() != null ? request.getRemoteAddr() : "127.0.0.1";
    }

    private LocalDate parseFlexibleDate(Object raw) {
        if (raw == null) return null;
        String s = String.valueOf(raw).trim();
        if (s.isEmpty() || "—".equals(s)) return null;
        s = s.replace('/', '-').replace('.', '-');
        String[] parts = s.split("-");
        try {
            if (parts.length == 3) {
                if (parts[0].length() == 4) {
                    return LocalDate.of(Integer.parseInt(parts[0]), Integer.parseInt(parts[1]), Integer.parseInt(parts[2]));
                } else {
                    return LocalDate.of(Integer.parseInt(parts[2]), Integer.parseInt(parts[1]), Integer.parseInt(parts[0]));
                }
            }
        } catch (Exception ignored) {}
        return null;
    }

    private String formatDdMmYyyy(LocalDate date) {
        if (date == null) return "";
        return date.format(DD_MM_YYYY);
    }

    private String formatTimestamp(OffsetDateTime dt) {
        if (dt == null) return "";
        return dt.withOffsetSameInstant(IST_OFFSET).format(TS_FMT);
    }

    private LocalDate[] computePeriodRange(String financialYear, String periodCode) {
        int startYear = LocalDate.now().getYear();
        if (financialYear != null) {
            java.util.regex.Matcher m = java.util.regex.Pattern.compile("(\\d{4})").matcher(financialYear);
            if (m.find()) {
                startYear = Integer.parseInt(m.group(1));
            }
        }
        int endYear = startYear + 1;
        String code = normalizePeriodCode(periodCode);
        switch (code) {
            case "H1":
                return new LocalDate[]{LocalDate.of(startYear, 4, 1), LocalDate.of(startYear, 9, 30)};
            case "H2":
                return new LocalDate[]{LocalDate.of(startYear, 10, 1), LocalDate.of(endYear, 3, 31)};
            case "Q1":
                return new LocalDate[]{LocalDate.of(startYear, 4, 1), LocalDate.of(startYear, 6, 30)};
            case "Q2":
                return new LocalDate[]{LocalDate.of(startYear, 7, 1), LocalDate.of(startYear, 9, 30)};
            case "Q3":
                return new LocalDate[]{LocalDate.of(startYear, 10, 1), LocalDate.of(startYear, 12, 31)};
            case "Q4":
            default:
                return new LocalDate[]{LocalDate.of(endYear, 1, 1), LocalDate.of(endYear, 3, 31)};
        }
    }

    private String normalizePeriodCode(String rawPeriod) {
        if (rawPeriod == null) return "Q1";
        String u = rawPeriod.trim().toUpperCase();
        if (u.startsWith("H1")) return "H1";
        if (u.startsWith("H2")) return "H2";
        if (u.startsWith("Q1") || u.contains("APR") && u.contains("JUN")) return "Q1";
        if (u.startsWith("Q2") || u.contains("JUL") && u.contains("SEP")) return "Q2";
        if (u.startsWith("Q3") || u.contains("OCT") && u.contains("DEC")) return "Q3";
        if (u.startsWith("Q4") || u.contains("JAN") && u.contains("MAR")) return "Q4";
        return "Q1";
    }

    private Map<String, Object> toSettingsDto(QuotationDateSettings s) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", s.getId());
        m.put("referenceNo", s.getReferenceNo());
        m.put("wardId", s.getWardId());
        m.put("wardName", s.getWardName());
        m.put("financialYear", s.getFinancialYear());
        m.put("quotationPeriod", s.getQuotationPeriod());
        m.put("periodFromDate", formatDdMmYyyy(s.getPeriodFromDate()));
        m.put("periodToDate", formatDdMmYyyy(s.getPeriodToDate()));
        m.put("quotationCallDate", formatDdMmYyyy(s.getQuotationCallDate()));
        m.put("lastDateForReceipt", formatDdMmYyyy(s.getLastDateForReceipt()));
        m.put("comparativeStatementDate", formatDdMmYyyy(s.getComparativeStatementDate()));
        m.put("tenderOpenDate", formatDdMmYyyy(s.getTenderOpenDate()));
        m.put("saveStatus", s.getSaveStatus());
        m.put("lockStatus", Boolean.TRUE.equals(s.getLockStatus()));
        m.put("hiddenStatus", Boolean.TRUE.equals(s.getHiddenStatus()));
        m.put("savedBy", s.getSavedBy());
        m.put("savedDateTime", formatTimestamp(s.getSavedDateTime()));
        m.put("savedDateTimeIso", s.getSavedDateTime() != null ? s.getSavedDateTime().toString() : "");
        m.put("remarks", s.getRemarks() != null ? s.getRemarks() : "");
        return m;
    }

    private QuotationDateSettingsBackup createBackupSnapshot(
            QuotationDateSettings existing, String backupUser, String backupAction) {
        if (existing == null) return null;
        QuotationDateSettingsBackup b = new QuotationDateSettingsBackup();
        b.setOriginalRecordId(existing.getId());
        b.setBackupDateTime(OffsetDateTime.now(IST_OFFSET));
        b.setBackupUser(backupUser != null && !backupUser.isBlank() ? backupUser : "System Auto-Backup");
        b.setBackupAction(backupAction);
        b.setReferenceNo(existing.getReferenceNo());
        b.setWardId(existing.getWardId());
        b.setWardName(existing.getWardName());
        b.setFinancialYear(existing.getFinancialYear());
        b.setQuotationPeriod(existing.getQuotationPeriod());
        b.setPeriodFromDate(existing.getPeriodFromDate());
        b.setPeriodToDate(existing.getPeriodToDate());
        b.setQuotationCallDate(existing.getQuotationCallDate());
        b.setLastDateForReceipt(existing.getLastDateForReceipt());
        b.setComparativeStatementDate(existing.getComparativeStatementDate());
        b.setTenderOpenDate(existing.getTenderOpenDate());
        b.setSaveStatus(existing.getSaveStatus());
        b.setLockStatus(existing.getLockStatus());
        b.setHiddenStatus(existing.getHiddenStatus());
        b.setSavedBy(existing.getSavedBy());
        b.setSavedDateTime(existing.getSavedDateTime());
        b.setRemarks(existing.getRemarks());
        try {
            b.setOriginalRecordJson(objectMapper.writeValueAsString(toSettingsDto(existing)));
        } catch (Exception ignored) {}
        return dateBackupRepo.save(b);
    }

    private String deriveAuditStatus(String action, String explicitStatus) {
        if (explicitStatus != null && !explicitStatus.isBlank()) {
            return explicitStatus.trim();
        }
        if (action == null || action.isBlank()) return "Recorded";
        String a = action.toLowerCase();
        if (a.contains("forward")) return "Forwarded";
        if (a.contains("approv")) return "Approved";
        if (a.contains("reject") || a.contains("delet")) return "Rejected";
        if (a.contains("return")) return "Returned";
        if (a.contains("lock")) return "Saved & Locked";
        if (a.contains("draft")) return "Draft Saved";
        if (a.contains("upload")) return "File Uploaded";
        if (a.contains("view")) return "Viewed";
        if (a.contains("new") || a.contains("creat")) return "Created";
        if (a.contains("updat") || a.contains("modif") || a.contains("add") || a.contains("remov")) return "Updated";
        if (a.contains("save")) return "Saved";
        return "Completed";
    }

    private TenderAuditHistory appendAuditRecord(
            String referenceNo,
            String userName,
            String userRole,
            String action,
            String previousData,
            String updatedData,
            String remarks,
            String ipAddress) {
        return appendAuditRecord(referenceNo, userName, userRole, action, previousData, updatedData, remarks, null, ipAddress);
    }

    private TenderAuditHistory appendAuditRecord(
            String referenceNo,
            String userName,
            String userRole,
            String action,
            String previousData,
            String updatedData,
            String remarks,
            String status,
            String ipAddress) {
        TenderAuditHistory audit = new TenderAuditHistory();
        audit.setReferenceNo(referenceNo != null && !referenceNo.isBlank() ? referenceNo : "N/A");
        audit.setUserName(userName != null && !userName.isBlank() ? userName : "Authorised Officer");
        audit.setUserRole(userRole != null && !userRole.isBlank() ? userRole : "Tender Assistant");
        String resolvedAction = action != null && !action.isBlank() ? action : "Save / Update";
        audit.setAction(resolvedAction);
        audit.setPreviousData(previousData != null ? previousData : "");
        audit.setUpdatedData(updatedData != null ? updatedData : "");
        audit.setDateTime(OffsetDateTime.now(IST_OFFSET));
        audit.setRemarks(remarks != null ? remarks : "");
        audit.setStatus(deriveAuditStatus(resolvedAction, status));
        audit.setIpAddress(ipAddress != null && !ipAddress.isBlank() ? ipAddress : "127.0.0.1");
        return auditHistoryRepo.save(audit);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 1. QUOTATION DATE SETTINGS ENDPOINTS
    // ─────────────────────────────────────────────────────────────────────────

    @GetMapping("/quotation-date-settings")
    public ResponseEntity<List<Map<String, Object>>> listQuotationDateSettings(
            @RequestParam(required = false) String referenceNo,
            @RequestParam(required = false) String financialYear) {
        List<QuotationDateSettings> list = (referenceNo != null && !referenceNo.isBlank())
                ? dateSettingsRepo.findByReferenceNoOrderBySavedDateTimeDesc(referenceNo.trim())
                : dateSettingsRepo.findAllByOrderBySavedDateTimeDesc();
        List<Map<String, Object>> result = new ArrayList<>();
        for (QuotationDateSettings s : list) {
            if (financialYear != null && !financialYear.isBlank()
                    && !financialYear.trim().equalsIgnoreCase(s.getFinancialYear())) {
                continue;
            }
            result.add(toSettingsDto(s));
        }
        return ResponseEntity.ok(result);
    }

    @PostMapping("/quotation-date-settings/save")
    @Transactional
    public ResponseEntity<?> saveQuotationDateSettings(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String referenceNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        if (referenceNo.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Reference No. is required"));
        }
        String wardId = String.valueOf(body.getOrDefault("wardId", body.getOrDefault("wardCode", "M1"))).trim();
        String wardName = String.valueOf(body.getOrDefault("wardName", body.getOrDefault("ward", "Female Ward - 1"))).trim();
        String financialYear = String.valueOf(body.getOrDefault("financialYear", "2026-2027")).trim();
        String quotationPeriod = String.valueOf(body.getOrDefault("quotationPeriod", "Q1 – April to June")).trim();
        String savedBy = String.valueOf(body.getOrDefault("savedBy", "Tender Assistant")).trim();
        String userRole = String.valueOf(body.getOrDefault("userRole", "Tender Assistant")).trim();
        String remarks = String.valueOf(body.getOrDefault("remarks", "Quotation Date Settings Saved")).trim();

        Optional<QuotationDateSettings> existingOpt =
                dateSettingsRepo.findFirstByReferenceNoAndFinancialYearAndQuotationPeriodOrderByIdDesc(
                        referenceNo, financialYear, quotationPeriod);
        if (existingOpt.isEmpty()) {
            existingOpt = dateSettingsRepo.findFirstByReferenceNoOrderBySavedDateTimeDesc(referenceNo)
                    .filter(r -> financialYear.equalsIgnoreCase(r.getFinancialYear()));
        }

        String previousJson = "";
        QuotationDateSettings record;
        if (existingOpt.isPresent()) {
            QuotationDateSettings existing = existingOpt.get();
            if (Boolean.TRUE.equals(existing.getLockStatus()) && !Boolean.TRUE.equals(body.get("authorisedOverride"))) {
                return ResponseEntity.status(HttpStatus.LOCKED).body(Map.of(
                        "error", "Quotation Date Settings are locked for Reference No. " + referenceNo + ". Only authorised users can unlock and edit."
                ));
            }
            try {
                previousJson = objectMapper.writeValueAsString(toSettingsDto(existing));
            } catch (Exception ignored) {}
            // Automatically create a backup copy in quotation_date_settings_backup before update
            createBackupSnapshot(existing, savedBy, "BEFORE_UPDATE");
            record = existing;
        } else {
            record = new QuotationDateSettings();
        }

        LocalDate[] autoRange = computePeriodRange(financialYear, quotationPeriod);
        LocalDate fromDate = parseFlexibleDate(body.get("periodFromDate"));
        LocalDate toDate = parseFlexibleDate(body.get("periodToDate"));
        if (fromDate == null) fromDate = autoRange[0];
        if (toDate == null) toDate = autoRange[1];

        LocalDate callDate = parseFlexibleDate(body.getOrDefault("quotationCallDate", body.get("quotationDate")));
        LocalDate lastReceiptDate = parseFlexibleDate(body.get("lastDateForReceipt"));
        LocalDate compDate = parseFlexibleDate(body.getOrDefault("comparativeStatementDate", body.get("comparativeDate")));
        LocalDate openDate = parseFlexibleDate(body.getOrDefault("tenderOpenDate", compDate != null ? formatDdMmYyyy(compDate) : null));

        record.setReferenceNo(referenceNo);
        record.setWardId(wardId);
        record.setWardName(wardName);
        record.setFinancialYear(financialYear);
        record.setQuotationPeriod(quotationPeriod);
        record.setPeriodFromDate(fromDate);
        record.setPeriodToDate(toDate);
        record.setQuotationCallDate(callDate);
        record.setLastDateForReceipt(lastReceiptDate);
        record.setComparativeStatementDate(compDate);
        record.setTenderOpenDate(openDate);
        record.setSaveStatus("Saved");
        if (body.containsKey("lockStatus")) {
            record.setLockStatus(Boolean.TRUE.equals(body.get("lockStatus")));
        }
        if (body.containsKey("hiddenStatus")) {
            record.setHiddenStatus(Boolean.TRUE.equals(body.get("hiddenStatus")));
        }
        record.setSavedBy(savedBy);
        record.setSavedDateTime(OffsetDateTime.now(IST_OFFSET));
        record.setRemarks(remarks);

        QuotationDateSettings saved = dateSettingsRepo.save(record);
        Map<String, Object> savedDto = toSettingsDto(saved);
        String updatedJson = "";
        try {
            updatedJson = objectMapper.writeValueAsString(savedDto);
        } catch (Exception ignored) {}

        // Also sync with tender_assistant_files table
        TenderAssistantFile taFile = taFileRepo.findByReferenceNo(referenceNo).orElseGet(TenderAssistantFile::new);
        taFile.setReferenceNo(referenceNo);
        taFile.setWardName(wardName);
        taFile.setFinancialYear(financialYear);
        taFile.setQuotationPeriod(quotationPeriod);
        taFile.setPeriodFromDate(fromDate);
        taFile.setPeriodToDate(toDate);
        taFile.setQuotationCallDate(callDate);
        taFile.setLastDateForReceipt(lastReceiptDate);
        taFile.setComparativeStatementDate(compDate);
        taFile.setTenderOpenDate(openDate);
        taFile.setLockStatus(saved.getLockStatus());
        taFile.setHiddenStatus(saved.getHiddenStatus());
        taFile.setSavedBy(savedBy);
        taFile.setRemarks(remarks);
        taFileRepo.save(taFile);

        appendAuditRecord(
                referenceNo,
                savedBy,
                userRole,
                existingOpt.isPresent() ? "Saved (Quotation Dates Updated)" : "Created & Saved (Quotation Dates)",
                previousJson,
                updatedJson,
                remarks,
                resolveClientIp(request, body)
        );

        return ResponseEntity.ok(savedDto);
    }

    @PostMapping("/quotation-date-settings/lock")
    @Transactional
    public ResponseEntity<?> updateLockStatus(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String referenceNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        boolean lockStatus = Boolean.TRUE.equals(body.get("lockStatus"));
        String userName = String.valueOf(body.getOrDefault("savedBy", "Authorised Officer")).trim();
        String userRole = String.valueOf(body.getOrDefault("userRole", "Tender Assistant")).trim();
        String remarks = String.valueOf(body.getOrDefault("remarks", lockStatus ? "Locked Quotation Date Settings" : "Authorised Unlock")).trim();

        Optional<QuotationDateSettings> opt = dateSettingsRepo.findFirstByReferenceNoOrderBySavedDateTimeDesc(referenceNo);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Record not found for Reference No.: " + referenceNo));
        }

        QuotationDateSettings record = opt.get();
        String prevJson = "";
        try { prevJson = objectMapper.writeValueAsString(toSettingsDto(record)); } catch (Exception ignored) {}

        createBackupSnapshot(record, userName, lockStatus ? "BEFORE_LOCK" : "BEFORE_UNLOCK");

        record.setLockStatus(lockStatus);
        record.setSavedBy(userName);
        record.setSavedDateTime(OffsetDateTime.now(IST_OFFSET));
        record.setRemarks(remarks);
        QuotationDateSettings saved = dateSettingsRepo.save(record);

        taFileRepo.findByReferenceNo(referenceNo).ifPresent(tf -> {
            tf.setLockStatus(lockStatus);
            taFileRepo.save(tf);
        });

        String nextJson = "";
        try { nextJson = objectMapper.writeValueAsString(toSettingsDto(saved)); } catch (Exception ignored) {}

        appendAuditRecord(
                referenceNo,
                userName,
                userRole,
                lockStatus ? "Locked" : "Unlocked",
                prevJson,
                nextJson,
                remarks,
                resolveClientIp(request, body)
        );

        return ResponseEntity.ok(toSettingsDto(saved));
    }

    @PostMapping("/quotation-date-settings/hide")
    @Transactional
    public ResponseEntity<?> updateHiddenStatus(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String referenceNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        boolean hiddenStatus = Boolean.TRUE.equals(body.get("hiddenStatus"));
        String userName = String.valueOf(body.getOrDefault("savedBy", "Authorised Officer")).trim();
        String userRole = String.valueOf(body.getOrDefault("userRole", "Tender Assistant")).trim();
        String remarks = String.valueOf(body.getOrDefault("remarks", hiddenStatus ? "Date Section Hidden from UI" : "Date Section Restored by Authorised User")).trim();

        Optional<QuotationDateSettings> opt = dateSettingsRepo.findFirstByReferenceNoOrderBySavedDateTimeDesc(referenceNo);
        if (opt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Record not found for Reference No.: " + referenceNo));
        }

        QuotationDateSettings record = opt.get();
        String prevJson = "";
        try { prevJson = objectMapper.writeValueAsString(toSettingsDto(record)); } catch (Exception ignored) {}

        createBackupSnapshot(record, userName, hiddenStatus ? "BEFORE_HIDE" : "BEFORE_RESTORE");

        record.setHiddenStatus(hiddenStatus);
        record.setSavedBy(userName);
        record.setSavedDateTime(OffsetDateTime.now(IST_OFFSET));
        record.setRemarks(remarks);
        QuotationDateSettings saved = dateSettingsRepo.save(record);

        taFileRepo.findByReferenceNo(referenceNo).ifPresent(tf -> {
            tf.setHiddenStatus(hiddenStatus);
            taFileRepo.save(tf);
        });

        String nextJson = "";
        try { nextJson = objectMapper.writeValueAsString(toSettingsDto(saved)); } catch (Exception ignored) {}

        appendAuditRecord(
                referenceNo,
                userName,
                userRole,
                hiddenStatus ? "Hidden (Dates Hidden in UI)" : "Restored (Dates Unhidden)",
                prevJson,
                nextJson,
                remarks,
                resolveClientIp(request, body)
        );

        return ResponseEntity.ok(toSettingsDto(saved));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 2. SQL BACKUP (pg_dump & quotation_date_settings_backup) & AUTHORISED RESTORE
    // ─────────────────────────────────────────────────────────────────────────

    @GetMapping("/quotation-date-settings/backups")
    public ResponseEntity<Map<String, Object>> listBackups(@RequestParam(required = false) String referenceNo) {
        List<QuotationDateSettingsBackup> backups = (referenceNo != null && !referenceNo.isBlank())
                ? dateBackupRepo.findByReferenceNoOrderByBackupDateTimeDesc(referenceNo.trim())
                : dateBackupRepo.findAllByOrderByBackupDateTimeDesc();

        List<Map<String, Object>> backupRows = new ArrayList<>();
        for (QuotationDateSettingsBackup b : backups) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("backupId", b.getBackupId());
            m.put("originalRecordId", b.getOriginalRecordId());
            m.put("backupDateTime", formatTimestamp(b.getBackupDateTime()));
            m.put("backupUser", b.getBackupUser());
            m.put("backupAction", b.getBackupAction());
            m.put("referenceNo", b.getReferenceNo());
            m.put("wardName", b.getWardName());
            m.put("financialYear", b.getFinancialYear());
            m.put("quotationPeriod", b.getQuotationPeriod());
            m.put("periodFromDate", formatDdMmYyyy(b.getPeriodFromDate()));
            m.put("periodToDate", formatDdMmYyyy(b.getPeriodToDate()));
            m.put("quotationCallDate", formatDdMmYyyy(b.getQuotationCallDate()));
            m.put("lastDateForReceipt", formatDdMmYyyy(b.getLastDateForReceipt()));
            m.put("comparativeStatementDate", formatDdMmYyyy(b.getComparativeStatementDate()));
            m.put("tenderOpenDate", formatDdMmYyyy(b.getTenderOpenDate()));
            m.put("saveStatus", b.getSaveStatus());
            m.put("lockStatus", b.getLockStatus());
            m.put("hiddenStatus", b.getHiddenStatus());
            m.put("savedBy", b.getSavedBy());
            m.put("remarks", b.getRemarks());
            backupRows.add(m);
        }

        List<String> dumpFiles = new ArrayList<>();
        try {
            Path dir = Paths.get("backups", "quotation_date_settings");
            if (Files.exists(dir)) {
                try (var stream = Files.list(dir)) {
                    stream.filter(p -> p.toString().endsWith(".sql"))
                            .sorted(Comparator.reverseOrder())
                            .forEach(p -> dumpFiles.add(p.getFileName().toString()));
                }
            }
        } catch (Exception ignored) {}

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("backups", backupRows);
        resp.put("sqlDumpFiles", dumpFiles);
        return ResponseEntity.ok(resp);
    }

    @PostMapping("/quotation-date-settings/restore/{backupId}")
    @Transactional
    public ResponseEntity<?> restoreFromBackup(
            @PathVariable Long backupId,
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        Map<String, Object> payload = body != null ? body : Collections.emptyMap();
        String restoredBy = String.valueOf(payload.getOrDefault("restoredBy", "Authorised Administrator")).trim();
        String userRole = String.valueOf(payload.getOrDefault("userRole", "JAO / Hospital Superintendent")).trim();

        Optional<QuotationDateSettingsBackup> bOpt = dateBackupRepo.findById(backupId);
        if (bOpt.isEmpty()) {
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Backup ID not found: " + backupId));
        }
        QuotationDateSettingsBackup b = bOpt.get();

        Optional<QuotationDateSettings> currentOpt = Optional.empty();
        if (b.getOriginalRecordId() != null) {
            currentOpt = dateSettingsRepo.findById(b.getOriginalRecordId());
        }
        if (currentOpt.isEmpty() && b.getReferenceNo() != null) {
            currentOpt = dateSettingsRepo.findFirstByReferenceNoOrderBySavedDateTimeDesc(b.getReferenceNo());
        }

        String prevJson = "";
        QuotationDateSettings target;
        if (currentOpt.isPresent()) {
            target = currentOpt.get();
            try { prevJson = objectMapper.writeValueAsString(toSettingsDto(target)); } catch (Exception ignored) {}
            createBackupSnapshot(target, restoredBy, "BEFORE_RESTORE_FROM_BACKUP_" + backupId);
        } else {
            target = new QuotationDateSettings();
        }

        target.setReferenceNo(b.getReferenceNo());
        target.setWardId(b.getWardId());
        target.setWardName(b.getWardName());
        target.setFinancialYear(b.getFinancialYear());
        target.setQuotationPeriod(b.getQuotationPeriod());
        target.setPeriodFromDate(b.getPeriodFromDate());
        target.setPeriodToDate(b.getPeriodToDate());
        target.setQuotationCallDate(b.getQuotationCallDate());
        target.setLastDateForReceipt(b.getLastDateForReceipt());
        target.setComparativeStatementDate(b.getComparativeStatementDate());
        target.setTenderOpenDate(b.getTenderOpenDate());
        target.setSaveStatus("Restored");
        target.setLockStatus(b.getLockStatus() != null ? b.getLockStatus() : false);
        target.setHiddenStatus(b.getHiddenStatus() != null ? b.getHiddenStatus() : false);
        target.setSavedBy(restoredBy);
        target.setSavedDateTime(OffsetDateTime.now(IST_OFFSET));
        target.setRemarks("Restored from Backup #" + backupId + " (" + formatTimestamp(b.getBackupDateTime()) + ")");

        QuotationDateSettings restored = dateSettingsRepo.save(target);
        String nextJson = "";
        try { nextJson = objectMapper.writeValueAsString(toSettingsDto(restored)); } catch (Exception ignored) {}

        appendAuditRecord(
                restored.getReferenceNo(),
                restoredBy,
                userRole,
                "Restored from SQL Backup #" + backupId,
                prevJson,
                nextJson,
                target.getRemarks(),
                resolveClientIp(request, payload)
        );

        return ResponseEntity.ok(toSettingsDto(restored));
    }

    /**
     * Daily Automatic PostgreSQL Database Backup at 02:00 AM IST + on-demand pg_dump endpoint.
     */
    @Scheduled(cron = "0 0 2 * * *")
    public void runDailyAutomaticDatabaseBackup() {
        try {
            generatePgDumpSqlBackupFile("DAILY_AUTO_BACKUP");
        } catch (Exception ignored) {}
    }

    @PostMapping("/quotation-date-settings/pg-dump")
    public ResponseEntity<byte[]> triggerPgDumpBackup(
            @RequestBody(required = false) Map<String, Object> body,
            HttpServletRequest request) {
        Map<String, Object> payload = body != null ? body : Collections.emptyMap();
        String user = String.valueOf(payload.getOrDefault("userName", "Authorised Administrator")).trim();
        String role = String.valueOf(payload.getOrDefault("userRole", "Tender Assistant")).trim();
        String sqlDump = generatePgDumpSqlBackupFile("MANUAL_PG_DUMP_BY_" + user.replaceAll("\\s+", "_"));

        appendAuditRecord(
                "ALL_REFERENCES",
                user,
                role,
                "PostgreSQL Backup (pg_dump) Generated",
                "",
                "Tables: quotation_date_settings, quotation_date_settings_backup, tender_audit_history",
                "PostgreSQL pg_dump SQL backup executed and retained securely",
                resolveClientIp(request, payload)
        );

        String fileName = "ghvdm_quotation_date_settings_pg_dump_"
                + OffsetDateTime.now(IST_OFFSET).format(DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss")) + ".sql";
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=\"" + fileName + "\"")
                .contentType(MediaType.TEXT_PLAIN)
                .body(sqlDump.getBytes(StandardCharsets.UTF_8));
    }

    private String escapeSqlLiteral(Object val) {
        if (val == null) return "NULL";
        if (val instanceof Boolean) return ((Boolean) val) ? "TRUE" : "FALSE";
        if (val instanceof Number) return String.valueOf(val);
        return "'" + String.valueOf(val).replace("'", "''") + "'";
    }

    private String generatePgDumpSqlBackupFile(String triggerLabel) {
        StringBuilder sb = new StringBuilder();
        OffsetDateTime now = OffsetDateTime.now(IST_OFFSET);
        String tsFile = now.format(DateTimeFormatter.ofPattern("yyyyMMdd_HHmmss"));

        // 1. Attempt native PostgreSQL pg_dump CLI if available on host
        try {
            Path dir = Paths.get("backups", "quotation_date_settings");
            Files.createDirectories(dir);
            File outFile = dir.resolve("pg_dump_" + tsFile + ".sql").toFile();
            ProcessBuilder pb = new ProcessBuilder(
                    "pg_dump",
                    "--table=quotation_date_settings",
                    "--table=quotation_date_settings_backup",
                    "--table=tender_audit_history",
                    "--table=ward_medical_officer_requisitions",
                    "--table=chief_pharmacist_verifications",
                    "--table=tender_assistant_files",
                    "--column-inserts"
            );
            Process p = pb.start();
            byte[] stdout = p.getInputStream().readAllBytes();
            int exit = p.waitFor();
            if (exit == 0 && stdout.length > 0) {
                String dumpOut = new String(stdout, StandardCharsets.UTF_8);
                Files.writeString(outFile.toPath(), dumpOut, StandardCharsets.UTF_8);
                return dumpOut;
            }
        } catch (Exception ignored) {
            // Fall through to complete PostgreSQL pg_dump-compatible SQL DDL + INSERT script
        }

        sb.append("-- ============================================================================\n");
        sb.append("-- PostgreSQL database dump (pg_dump compatible)\n");
        sb.append("-- Government Hospital, Virudhachalam – Tender Management System\n");
        sb.append("-- Trigger: ").append(triggerLabel).append("\n");
        sb.append("-- Generated At: ").append(now.toString()).append("\n");
        sb.append("-- ============================================================================\n\n");
        sb.append("SET statement_timeout = 0;\n");
        sb.append("SET client_encoding = 'UTF8';\n");
        sb.append("SET standard_conforming_strings = on;\n\n");

        sb.append("CREATE TABLE IF NOT EXISTS quotation_date_settings (\n");
        sb.append("    id BIGSERIAL PRIMARY KEY,\n");
        sb.append("    reference_no VARCHAR(255) NOT NULL,\n");
        sb.append("    ward_id VARCHAR(100),\n");
        sb.append("    ward_name VARCHAR(255),\n");
        sb.append("    financial_year VARCHAR(50) NOT NULL,\n");
        sb.append("    quotation_period VARCHAR(100) NOT NULL,\n");
        sb.append("    period_from_date DATE,\n");
        sb.append("    period_to_date DATE,\n");
        sb.append("    quotation_call_date DATE,\n");
        sb.append("    last_date_for_receipt DATE,\n");
        sb.append("    comparative_statement_date DATE,\n");
        sb.append("    tender_open_date DATE,\n");
        sb.append("    save_status VARCHAR(50),\n");
        sb.append("    lock_status BOOLEAN NOT NULL DEFAULT FALSE,\n");
        sb.append("    hidden_status BOOLEAN NOT NULL DEFAULT FALSE,\n");
        sb.append("    saved_by VARCHAR(255),\n");
        sb.append("    saved_date_time TIMESTAMP WITH TIME ZONE,\n");
        sb.append("    remarks TEXT\n");
        sb.append(");\n\n");

        sb.append("CREATE TABLE IF NOT EXISTS quotation_date_settings_backup (\n");
        sb.append("    backup_id BIGSERIAL PRIMARY KEY,\n");
        sb.append("    original_record_id BIGINT,\n");
        sb.append("    backup_date_time TIMESTAMP WITH TIME ZONE,\n");
        sb.append("    backup_user VARCHAR(255),\n");
        sb.append("    backup_action VARCHAR(100),\n");
        sb.append("    reference_no VARCHAR(255),\n");
        sb.append("    ward_id VARCHAR(100),\n");
        sb.append("    ward_name VARCHAR(255),\n");
        sb.append("    financial_year VARCHAR(50),\n");
        sb.append("    quotation_period VARCHAR(100),\n");
        sb.append("    period_from_date DATE,\n");
        sb.append("    period_to_date DATE,\n");
        sb.append("    quotation_call_date DATE,\n");
        sb.append("    last_date_for_receipt DATE,\n");
        sb.append("    comparative_statement_date DATE,\n");
        sb.append("    tender_open_date DATE,\n");
        sb.append("    save_status VARCHAR(50),\n");
        sb.append("    lock_status BOOLEAN,\n");
        sb.append("    hidden_status BOOLEAN,\n");
        sb.append("    saved_by VARCHAR(255),\n");
        sb.append("    saved_date_time TIMESTAMP WITH TIME ZONE,\n");
        sb.append("    remarks TEXT,\n");
        sb.append("    original_record_json TEXT\n");
        sb.append(");\n\n");

        sb.append("CREATE TABLE IF NOT EXISTS tender_audit_history (\n");
        sb.append("    audit_id BIGSERIAL PRIMARY KEY,\n");
        sb.append("    reference_no VARCHAR(255) NOT NULL,\n");
        sb.append("    user_name VARCHAR(255) NOT NULL,\n");
        sb.append("    user_role VARCHAR(255) NOT NULL,\n");
        sb.append("    action VARCHAR(255) NOT NULL,\n");
        sb.append("    previous_data TEXT,\n");
        sb.append("    updated_data TEXT,\n");
        sb.append("    date_time TIMESTAMP WITH TIME ZONE NOT NULL,\n");
        sb.append("    remarks TEXT,\n");
        sb.append("    ip_address VARCHAR(100)\n");
        sb.append(");\n\n");

        List<QuotationDateSettings> allSettings = dateSettingsRepo.findAllByOrderBySavedDateTimeDesc();
        for (QuotationDateSettings s : allSettings) {
            sb.append("INSERT INTO quotation_date_settings (id, reference_no, ward_id, ward_name, financial_year, quotation_period, ")
              .append("period_from_date, period_to_date, quotation_call_date, last_date_for_receipt, comparative_statement_date, tender_open_date, ")
              .append("save_status, lock_status, hidden_status, saved_by, saved_date_time, remarks) VALUES (")
              .append(escapeSqlLiteral(s.getId())).append(", ")
              .append(escapeSqlLiteral(s.getReferenceNo())).append(", ")
              .append(escapeSqlLiteral(s.getWardId())).append(", ")
              .append(escapeSqlLiteral(s.getWardName())).append(", ")
              .append(escapeSqlLiteral(s.getFinancialYear())).append(", ")
              .append(escapeSqlLiteral(s.getQuotationPeriod())).append(", ")
              .append(escapeSqlLiteral(s.getPeriodFromDate())).append(", ")
              .append(escapeSqlLiteral(s.getPeriodToDate())).append(", ")
              .append(escapeSqlLiteral(s.getQuotationCallDate())).append(", ")
              .append(escapeSqlLiteral(s.getLastDateForReceipt())).append(", ")
              .append(escapeSqlLiteral(s.getComparativeStatementDate())).append(", ")
              .append(escapeSqlLiteral(s.getTenderOpenDate())).append(", ")
              .append(escapeSqlLiteral(s.getSaveStatus())).append(", ")
              .append(escapeSqlLiteral(s.getLockStatus())).append(", ")
              .append(escapeSqlLiteral(s.getHiddenStatus())).append(", ")
              .append(escapeSqlLiteral(s.getSavedBy())).append(", ")
              .append(escapeSqlLiteral(s.getSavedDateTime())).append(", ")
              .append(escapeSqlLiteral(s.getRemarks())).append(");\n");
        }

        String content = sb.toString();
        try {
            Path dir = Paths.get("backups", "quotation_date_settings");
            Files.createDirectories(dir);
            Path file = dir.resolve("ghvdm_quotation_date_settings_" + tsFile + ".sql");
            Files.writeString(file, content, StandardCharsets.UTF_8);
        } catch (Exception ignored) {}
        return content;
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 3. MANDATORY APPEND-ONLY AUDIT HISTORY ENDPOINTS (tender_audit_history)
    // ─────────────────────────────────────────────────────────────────────────

    @GetMapping("/audit-history")
    public ResponseEntity<List<Map<String, Object>>> listAuditHistory(
            @RequestParam(required = false) String referenceNo,
            @RequestParam(required = false) String userRole,
            @RequestParam(required = false) String userName,
            @RequestParam(required = false) String action) {
        List<TenderAuditHistory> list = (referenceNo != null && !referenceNo.isBlank())
                ? auditHistoryRepo.findByReferenceNoOrderByDateTimeDesc(referenceNo.trim())
                : auditHistoryRepo.findAllByOrderByDateTimeDesc();

        List<Map<String, Object>> result = new ArrayList<>();
        for (TenderAuditHistory a : list) {
            if (userRole != null && !userRole.isBlank() && !"ALL".equalsIgnoreCase(userRole)
                    && !a.getUserRole().toLowerCase().contains(userRole.trim().toLowerCase())) {
                continue;
            }
            if (userName != null && !userName.isBlank()
                    && !a.getUserName().toLowerCase().contains(userName.trim().toLowerCase())) {
                continue;
            }
            if (action != null && !action.isBlank() && !"ALL".equalsIgnoreCase(action)
                    && !a.getAction().toLowerCase().contains(action.trim().toLowerCase())) {
                continue;
            }
            Map<String, Object> row = new LinkedHashMap<>();
            row.put("auditId", a.getAuditId());
            row.put("referenceNo", a.getReferenceNo());
            row.put("userName", a.getUserName());
            row.put("userRole", a.getUserRole());
            row.put("action", a.getAction());
            row.put("actionType", a.getAction());
            row.put("previousData", a.getPreviousData());
            row.put("updatedData", a.getUpdatedData());
            row.put("dateTime", formatTimestamp(a.getDateTime()));
            row.put("dateTimeIso", a.getDateTime() != null ? a.getDateTime().toString() : "");
            row.put("status", a.getStatus() != null && !a.getStatus().isBlank() ? a.getStatus() : deriveAuditStatus(a.getAction(), null));
            row.put("remarks", a.getRemarks());
            row.put("ipAddress", a.getIpAddress());
            result.add(row);
        }
        return ResponseEntity.ok(result);
    }

    @PostMapping("/audit-history")
    @Transactional
    public ResponseEntity<Map<String, Object>> recordAuditEntry(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String referenceNo = String.valueOf(body.getOrDefault("referenceNo", "N/A")).trim();
        String userName = String.valueOf(body.getOrDefault("userName", "Authorised User")).trim();
        String userRole = String.valueOf(body.getOrDefault("userRole", "Ward Medical Officer")).trim();
        String action = String.valueOf(body.getOrDefault("action", body.getOrDefault("actionType", "Save / Update"))).trim();
        String previousData = String.valueOf(body.getOrDefault("previousData", ""));
        String updatedData = String.valueOf(body.getOrDefault("updatedData", ""));
        String remarks = String.valueOf(body.getOrDefault("remarks", ""));
        String status = body.get("status") != null ? String.valueOf(body.get("status")).trim() : null;
        String ipAddress = resolveClientIp(request, body);

        TenderAuditHistory saved = appendAuditRecord(
                referenceNo, userName, userRole, action, previousData, updatedData, remarks, status, ipAddress);

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("auditId", saved.getAuditId());
        resp.put("referenceNo", saved.getReferenceNo());
        resp.put("userName", saved.getUserName());
        resp.put("userRole", saved.getUserRole());
        resp.put("action", saved.getAction());
        resp.put("actionType", saved.getAction());
        resp.put("previousData", saved.getPreviousData());
        resp.put("updatedData", saved.getUpdatedData());
        resp.put("dateTime", formatTimestamp(saved.getDateTime()));
        resp.put("dateTimeIso", saved.getDateTime() != null ? saved.getDateTime().toString() : "");
        resp.put("status", saved.getStatus());
        resp.put("remarks", saved.getRemarks());
        resp.put("ipAddress", saved.getIpAddress());
        return ResponseEntity.ok(resp);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 4. DEDICATED WORKFLOW TABLES (WMO, CHIEF PHARMACIST, TENDER ASSISTANT)
    // ─────────────────────────────────────────────────────────────────────────

    private Map<String, Object> toWmoRequisitionDto(WardMedicalOfficerRequisition w) {
        Map<String, Object> dto = new LinkedHashMap<>();
        dto.put("id", w.getId());
        dto.put("referenceNo", w.getReferenceNo());
        dto.put("requirementType", w.getRequirementType());
        dto.put("wardName", w.getWardName());
        dto.put("doctorName", w.getDoctorName());
        dto.put("category", w.getCategory());
        dto.put("itemsJson", w.getItemsJson());
        Object parsedItems = Collections.emptyList();
        if (w.getItemsJson() != null && !w.getItemsJson().isBlank()) {
            try {
                parsedItems = objectMapper.readValue(w.getItemsJson(), Object.class);
            } catch (Exception ignored) {}
        }
        dto.put("items", parsedItems);
        dto.put("uploadedFileName", w.getUploadedFileName());
        dto.put("uploadedFileData", w.getUploadedFileData());
        dto.put("requirementDate", w.getRequirementDate());
        dto.put("isLocked", Boolean.TRUE.equals(w.getIsLocked()));
        dto.put("fullPayloadJson", w.getFullPayloadJson());
        dto.put("remarks", w.getRemarks());
        dto.put("workflowStatus", w.getWorkflowStatus());
        dto.put("forwardedToPharmacist", Boolean.TRUE.equals(w.getForwardedToPharmacist()));
        dto.put("createdAt", formatTimestamp(w.getCreatedAt()));
        dto.put("updatedAt", formatTimestamp(w.getUpdatedAt()));
        dto.put("updatedAtIso", w.getUpdatedAt() != null ? w.getUpdatedAt().toString() : "");
        return dto;
    }

    @GetMapping("/workflow/wmo-requisition")
    public ResponseEntity<List<Map<String, Object>>> listWmoRequisitions(
            @RequestParam(required = false) String referenceNo) {
        List<WardMedicalOfficerRequisition> list;
        if (referenceNo != null && !referenceNo.isBlank()) {
            list = wmoRepo.findByReferenceNo(referenceNo.trim())
                    .map(List::of)
                    .orElse(Collections.emptyList());
        } else {
            list = wmoRepo.findAllByOrderByUpdatedAtDesc();
        }
        List<Map<String, Object>> result = new ArrayList<>();
        for (WardMedicalOfficerRequisition w : list) {
            if ("__WMO_CUSTOM_METADATA__".equals(w.getReferenceNo())) continue;
            result.add(toWmoRequisitionDto(w));
        }
        return ResponseEntity.ok(result);
    }

    @PostMapping("/workflow/wmo-requisition")
    @Transactional
    public ResponseEntity<Map<String, Object>> saveWmoRequisition(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String refNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        if (refNo.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "referenceNo is required"));
        }
        WardMedicalOfficerRequisition req = wmoRepo.findByReferenceNo(refNo)
                .orElseGet(WardMedicalOfficerRequisition::new);
        boolean isNew = req.getId() == null;
        String prevSummary = isNew ? "—" : ("Ward: " + req.getWardName() + ", MO: " + req.getDoctorName() + ", Status: " + req.getWorkflowStatus());

        req.setReferenceNo(refNo);
        req.setRequirementType(String.valueOf(body.getOrDefault("requirementType",
                req.getRequirementType() != null ? req.getRequirementType() : "2. Quotation Preparation – New Requirement Entry")));
        if (body.get("wardName") != null) {
            req.setWardName(String.valueOf(body.get("wardName")));
        }
        if (body.get("doctorName") != null) {
            req.setDoctorName(String.valueOf(body.get("doctorName")));
        } else if (req.getDoctorName() == null) {
            req.setDoctorName("Ward Medical Officer");
        }
        if (body.get("category") != null) {
            req.setCategory(String.valueOf(body.get("category")));
        }
        if (body.get("uploadedFileName") != null) {
            req.setUploadedFileName(String.valueOf(body.get("uploadedFileName")));
        }
        if (body.get("uploadedFileData") != null) {
            req.setUploadedFileData(String.valueOf(body.get("uploadedFileData")));
        }
        if (body.get("requirementDate") != null) {
            req.setRequirementDate(String.valueOf(body.get("requirementDate")));
        } else if (req.getRequirementDate() == null) {
            req.setRequirementDate(LocalDate.now(IST_OFFSET).format(DD_MM_YYYY));
        }
        if (body.containsKey("isLocked")) {
            req.setIsLocked(Boolean.TRUE.equals(body.get("isLocked")));
        }
        if (body.get("remarks") != null) {
            req.setRemarks(String.valueOf(body.get("remarks")));
        }
        if (body.get("workflowStatus") != null) {
            req.setWorkflowStatus(String.valueOf(body.get("workflowStatus")));
        } else if (req.getWorkflowStatus() == null) {
            req.setWorkflowStatus("SAVED");
        }
        if (body.containsKey("forwardedToPharmacist")) {
            req.setForwardedToPharmacist(Boolean.TRUE.equals(body.get("forwardedToPharmacist")));
        }

        try {
            Object rawItems = body.get("items");
            if (rawItems != null) {
                String candidateJson = objectMapper.writeValueAsString(rawItems);
                String existingJson = req.getItemsJson();
                boolean existingHasItems = existingJson != null && !existingJson.isBlank() && !"[]".equals(existingJson.trim());
                boolean candidateEmpty = "[]".equals(candidateJson.trim()) || "null".equalsIgnoreCase(candidateJson.trim());
                if (!existingHasItems || !candidateEmpty || Boolean.TRUE.equals(body.get("allowEmptyItems"))) {
                    req.setItemsJson(candidateJson);
                }
            } else if (req.getItemsJson() == null) {
                req.setItemsJson("[]");
            }
            if (body.get("fullPayload") != null) {
                req.setFullPayloadJson(objectMapper.writeValueAsString(body.get("fullPayload")));
            }
        } catch (Exception ignored) {}

        WardMedicalOfficerRequisition saved = wmoRepo.save(req);

        // Also keep etender_requirements synchronized so GET /api/tenders/etender/requirements?role=ALL always returns it
        try {
            String reqId = String.valueOf(body.getOrDefault("requirementId", refNo)).trim();
            Optional<ETenderRequirement> etOpt = etenderRequirementRepo.findByRequirementId(reqId);
            if (etOpt.isEmpty()) {
                etOpt = etenderRequirementRepo.findByOriginalRequirementRefNo(refNo);
            }
            ETenderRequirement et = etOpt.orElseGet(ETenderRequirement::new);
            if (et.getRequirementId() == null || et.getRequirementId().isBlank()) {
                et.setRequirementId(reqId);
            }
            et.setOriginalRequirementRefNo(refNo);
            if (saved.getWardName() != null && !saved.getWardName().isBlank()) {
                et.setWardName(saved.getWardName());
            }
            if (saved.getDoctorName() != null && !saved.getDoctorName().isBlank()) {
                et.setDoctorName(saved.getDoctorName());
            }
            if (saved.getCategory() != null && !saved.getCategory().isBlank()) {
                et.setCategory(saved.getCategory());
            }
            if (saved.getItemsJson() != null && !saved.getItemsJson().isBlank() && !"[]".equals(saved.getItemsJson().trim())) {
                et.setItemDetailsJson(saved.getItemsJson());
            }
            if (body.get("documents") != null) {
                et.setAttachedDocumentsJson(objectMapper.writeValueAsString(body.get("documents")));
            }
            if (saved.getIsLocked() != null) {
                et.setIsLocked(saved.getIsLocked());
            }
            if (Boolean.TRUE.equals(saved.getForwardedToPharmacist())) {
                if (et.getWorkflowStatus() == null || "WARD_PENDING".equalsIgnoreCase(et.getWorkflowStatus())) {
                    et.setWorkflowStatus("PENDING_PHARMACIST");
                }
            } else if (et.getWorkflowStatus() == null) {
                et.setWorkflowStatus(saved.getWorkflowStatus() != null ? saved.getWorkflowStatus() : "WARD_PENDING");
            }
            etenderRequirementRepo.save(et);
        } catch (Exception ignored) {}

        if (!Boolean.TRUE.equals(body.get("skipAudit"))) {
            String auditAction = String.valueOf(body.getOrDefault("auditAction",
                    Boolean.TRUE.equals(saved.getForwardedToPharmacist())
                            ? "Forward to Chief Pharmacist"
                            : (isNew ? "New Quotation Entry" : "Save / Update"))).trim();
            String auditUser = String.valueOf(body.getOrDefault("userName", saved.getDoctorName())).trim();
            String auditRole = String.valueOf(body.getOrDefault("userRole", "Ward Medical Officer")).trim();
            String auditStatus = String.valueOf(body.getOrDefault("auditStatus", saved.getWorkflowStatus())).trim();
            String updatedSummary = String.valueOf(body.getOrDefault("updatedData", saved.getItemsJson()));
            String prevData = String.valueOf(body.getOrDefault("previousData", prevSummary));
            appendAuditRecord(
                    refNo,
                    auditUser,
                    auditRole,
                    auditAction,
                    prevData,
                    updatedSummary,
                    saved.getRemarks(),
                    auditStatus,
                    resolveClientIp(request, body)
            );
        }
        return ResponseEntity.ok(toWmoRequisitionDto(saved));
    }

    @PostMapping("/workflow/wmo-doctor-name")
    @Transactional
    public ResponseEntity<Map<String, Object>> updateWmoDoctorName(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String wardCode = String.valueOf(body.getOrDefault("wardCode", "")).trim();
        String wardName = String.valueOf(body.getOrDefault("wardName", "")).trim();
        String doctorName = String.valueOf(body.getOrDefault("doctorName", "")).trim();
        String referenceNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        String previousDoctorName = String.valueOf(body.getOrDefault("previousDoctorName", "")).trim();
        String userRole = String.valueOf(body.getOrDefault("userRole", "Ward Medical Officer")).trim();

        int updatedCount = 0;
        if (!referenceNo.isEmpty()) {
            Optional<WardMedicalOfficerRequisition> wOpt = wmoRepo.findByReferenceNo(referenceNo);
            if (wOpt.isPresent()) {
                WardMedicalOfficerRequisition w = wOpt.get();
                if (previousDoctorName.isEmpty() && w.getDoctorName() != null) {
                    previousDoctorName = w.getDoctorName();
                }
                w.setDoctorName(doctorName);
                wmoRepo.save(w);
                updatedCount++;
            }
            Optional<ETenderRequirement> eOpt = etenderRequirementRepo.findByOriginalRequirementRefNo(referenceNo);
            if (eOpt.isPresent()) {
                ETenderRequirement e = eOpt.get();
                e.setDoctorName(doctorName);
                etenderRequirementRepo.save(e);
                updatedCount++;
            }
        }

        // Also update any requisitions for the same wardName
        if (!wardName.isEmpty()) {
            for (WardMedicalOfficerRequisition w : wmoRepo.findAllByOrderByUpdatedAtDesc()) {
                if (wardName.equalsIgnoreCase(w.getWardName()) || (w.getWardName() != null && w.getWardName().contains(wardName))) {
                    w.setDoctorName(doctorName);
                    wmoRepo.save(w);
                    updatedCount++;
                }
            }
            for (ETenderRequirement e : etenderRequirementRepo.findAllByOrderByCreatedAtDesc()) {
                if (wardName.equalsIgnoreCase(e.getWardName()) || (e.getWardName() != null && e.getWardName().contains(wardName))) {
                    e.setDoctorName(doctorName);
                    etenderRequirementRepo.save(e);
                    updatedCount++;
                }
            }
        }

        if (!Boolean.TRUE.equals(body.get("skipAudit"))) {
            appendAuditRecord(
                    !referenceNo.isEmpty() ? referenceNo : ("WARD-" + (!wardCode.isEmpty() ? wardCode : wardName)),
                    doctorName.isEmpty() ? "Ward Medical Officer" : doctorName,
                    userRole,
                    "Ward Medical Officer Name Update",
                    previousDoctorName.isEmpty() ? ("Ward: " + wardName) : ("Ward: " + wardName + " | Previous MO: " + previousDoctorName),
                    "Ward: " + wardName + " | Updated MO: " + doctorName,
                    "Ward Medical Officer Name permanently saved in SQL database & quotation letters",
                    "Updated",
                    resolveClientIp(request, body)
            );
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("success", true);
        resp.put("wardCode", wardCode);
        resp.put("wardName", wardName);
        resp.put("doctorName", doctorName);
        resp.put("referenceNo", referenceNo);
        resp.put("updatedCount", updatedCount);
        resp.put("savedAt", formatTimestamp(OffsetDateTime.now(IST_OFFSET)));
        return ResponseEntity.ok(resp);
    }

    @GetMapping("/workflow/wmo-metadata")
    public ResponseEntity<Map<String, Object>> getWmoMetadata() {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("customWards", Collections.emptyList());
        result.put("customCategories", null);
        result.put("customUnits", Collections.emptyList());
        Optional<WardMedicalOfficerRequisition> metaOpt = wmoRepo.findByReferenceNo("__WMO_CUSTOM_METADATA__");
        if (metaOpt.isPresent() && metaOpt.get().getFullPayloadJson() != null) {
            try {
                @SuppressWarnings("unchecked")
                Map<String, Object> stored = objectMapper.readValue(metaOpt.get().getFullPayloadJson(), Map.class);
                if (stored != null) {
                    result.putAll(stored);
                }
            } catch (Exception ignored) {}
        }
        return ResponseEntity.ok(result);
    }

    @PostMapping("/workflow/wmo-metadata")
    @Transactional
    public ResponseEntity<Map<String, Object>> saveWmoMetadata(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String metaKey = String.valueOf(body.getOrDefault("metaKey", "customMetadata")).trim();
        Object metaValue = body.get("metaValue");
        String userName = String.valueOf(body.getOrDefault("userName", "Ward Medical Officer")).trim();
        String userRole = String.valueOf(body.getOrDefault("userRole", "Ward Medical Officer")).trim();
        String referenceNo = String.valueOf(body.getOrDefault("referenceNo", "WMO-MASTER")).trim();

        WardMedicalOfficerRequisition metaRow = wmoRepo.findByReferenceNo("__WMO_CUSTOM_METADATA__")
                .orElseGet(WardMedicalOfficerRequisition::new);
        metaRow.setReferenceNo("__WMO_CUSTOM_METADATA__");
        metaRow.setRequirementType("SYSTEM_METADATA");
        metaRow.setWardName("ALL_WARDS");
        metaRow.setDoctorName(userName);
        metaRow.setWorkflowStatus("SYSTEM_METADATA");

        Map<String, Object> stored = new LinkedHashMap<>();
        if (metaRow.getFullPayloadJson() != null && !metaRow.getFullPayloadJson().isBlank()) {
            try {
                @SuppressWarnings("unchecked")
                Map<String, Object> parsed = objectMapper.readValue(metaRow.getFullPayloadJson(), Map.class);
                if (parsed != null) stored.putAll(parsed);
            } catch (Exception ignored) {}
        }
        stored.put(metaKey, metaValue);
        try {
            metaRow.setFullPayloadJson(objectMapper.writeValueAsString(stored));
        } catch (Exception ignored) {}
        wmoRepo.save(metaRow);

        if (!Boolean.TRUE.equals(body.get("skipAudit"))) {
            String actionType = String.valueOf(body.getOrDefault("actionType",
                    body.getOrDefault("action", "Metadata Update (" + metaKey + ")"))).trim();
            String previousData = String.valueOf(body.getOrDefault("previousData", "Previous List"));
            String updatedData = String.valueOf(body.getOrDefault("updatedData", String.valueOf(metaValue)));
            String remarks = String.valueOf(body.getOrDefault("remarks", "Saved " + metaKey + " permanently in SQL database"));
            String status = String.valueOf(body.getOrDefault("status", "Saved in SQL"));
            appendAuditRecord(
                    referenceNo,
                    userName.isEmpty() ? "Ward Medical Officer" : userName,
                    userRole,
                    actionType,
                    previousData,
                    updatedData,
                    remarks,
                    status,
                    resolveClientIp(request, body)
            );
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("success", true);
        resp.put("metaKey", metaKey);
        resp.put("metaValue", metaValue);
        resp.put("savedAt", formatTimestamp(OffsetDateTime.now(IST_OFFSET)));
        return ResponseEntity.ok(resp);
    }

    @PostMapping("/workflow/cp-verification")
    @Transactional
    public ResponseEntity<ChiefPharmacistVerification> saveCpVerification(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String refNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        ChiefPharmacistVerification cp = cpRepo.findByReferenceNo(refNo)
                .orElseGet(ChiefPharmacistVerification::new);
        cp.setReferenceNo(refNo);
        cp.setWardName(String.valueOf(body.getOrDefault("wardName", "")));
        cp.setStockVerificationStatus(String.valueOf(body.getOrDefault("stockVerificationStatus", "VERIFIED")));
        cp.setRecommendation(String.valueOf(body.getOrDefault("recommendation", "")));
        cp.setRemarks(String.valueOf(body.getOrDefault("remarks", "")));
        cp.setVerifiedBy(String.valueOf(body.getOrDefault("verifiedBy", "Chief Pharmacist")));
        cp.setForwardedToTenderAssistant(Boolean.TRUE.equals(body.get("forwardedToTenderAssistant")));
        try {
            cp.setVerifiedItemsJson(objectMapper.writeValueAsString(body.getOrDefault("items", Collections.emptyList())));
        } catch (Exception ignored) {}

        ChiefPharmacistVerification saved = cpRepo.save(cp);
        appendAuditRecord(
                refNo,
                saved.getVerifiedBy(),
                "Chief Pharmacist",
                Boolean.TRUE.equals(saved.getForwardedToTenderAssistant()) ? "Verified & Forwarded" : "Verified & Saved",
                "",
                saved.getVerifiedItemsJson(),
                saved.getRecommendation(),
                resolveClientIp(request, body)
        );
        return ResponseEntity.ok(saved);
    }

    @PostMapping("/workflow/ta-file")
    @Transactional
    public ResponseEntity<TenderAssistantFile> saveTaFile(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String refNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        TenderAssistantFile tf = taFileRepo.findByReferenceNo(refNo)
                .orElseGet(TenderAssistantFile::new);
        tf.setReferenceNo(refNo);
        tf.setWardName(String.valueOf(body.getOrDefault("wardName", "")));
        tf.setFinancialYear(String.valueOf(body.getOrDefault("financialYear", "2026-2027")));
        tf.setQuotationPeriod(String.valueOf(body.getOrDefault("quotationPeriod", "Q1 – April to June")));
        tf.setPeriodFromDate(parseFlexibleDate(body.get("periodFromDate")));
        tf.setPeriodToDate(parseFlexibleDate(body.get("periodToDate")));
        tf.setQuotationCallDate(parseFlexibleDate(body.get("quotationCallDate")));
        tf.setLastDateForReceipt(parseFlexibleDate(body.get("lastDateForReceipt")));
        tf.setComparativeStatementDate(parseFlexibleDate(body.get("comparativeStatementDate")));
        tf.setTenderOpenDate(parseFlexibleDate(body.get("tenderOpenDate")));
        tf.setQuotationRequestsSent(Boolean.TRUE.equals(body.get("quotationRequestsSent")));
        tf.setLockStatus(Boolean.TRUE.equals(body.get("lockStatus")));
        tf.setHiddenStatus(Boolean.TRUE.equals(body.get("hiddenStatus")));
        tf.setWorkflowStatus(String.valueOf(body.getOrDefault("workflowStatus", "SAVED")));
        tf.setSavedBy(String.valueOf(body.getOrDefault("savedBy", "Tender Assistant")));
        tf.setRemarks(String.valueOf(body.getOrDefault("remarks", "")));
        try {
            Object rawCompanies = body.getOrDefault("companies", Collections.emptyList());
            Object rawItems = body.getOrDefault("items", Collections.emptyList());
            boolean allowEmptyOverwrite = Boolean.TRUE.equals(body.get("allowEmptyOverwrite"));

            // NON-DESTRUCTIVE MERGE: Never overwrite existing positive saved company rates with "" or 0 during Quick Save / partial sync!
            if (!allowEmptyOverwrite && rawItems instanceof List<?> incomingList && tf.getItemsAndRatesJson() != null && !tf.getItemsAndRatesJson().isBlank()) {
                try {
                    @SuppressWarnings("unchecked")
                    List<Map<String, Object>> existingList = objectMapper.readValue(tf.getItemsAndRatesJson(), List.class);
                    Map<String, Map<String, Object>> existingByKey = new HashMap<>();
                    for (Map<String, Object> ex : existingList) {
                        if (ex == null) continue;
                        String nameKey = String.valueOf(ex.getOrDefault("itemName", "")).trim().toLowerCase();
                        if (!nameKey.isEmpty()) existingByKey.put(nameKey, ex);
                    }
                    Map<String, String> activeCompNames = new LinkedHashMap<>();
                    if (rawCompanies instanceof List<?> cList) {
                        for (Object co : cList) {
                            if (co instanceof Map<?, ?> cm) {
                                String cid = String.valueOf(cm.get("companyId") != null ? cm.get("companyId") : cm.get("id")).trim();
                                String cname = String.valueOf(cm.get("companyName") != null ? cm.get("companyName") : cm.get("name")).trim();
                                if (!cid.isEmpty() && !cid.equals("null")) activeCompNames.put(cid, cname);
                            }
                        }
                    }
                    List<Object> mergedItems = new ArrayList<>();
                    for (Object incObj : incomingList) {
                        if (!(incObj instanceof Map<?, ?> incRaw)) {
                            mergedItems.add(incObj);
                            continue;
                        }
                        @SuppressWarnings("unchecked")
                        Map<String, Object> incItem = new LinkedHashMap<>((Map<String, Object>) incRaw);
                        String nameKey = String.valueOf(incItem.getOrDefault("itemName", "")).trim().toLowerCase();
                        Map<String, Object> exItem = existingByKey.get(nameKey);
                        if (exItem != null && exItem.get("companyRates") instanceof Map<?, ?> exRatesRaw) {
                            Map<String, Object> mergedRates = new LinkedHashMap<>();
                            if (incItem.get("companyRates") instanceof Map<?, ?> incRatesRaw) {
                                incRatesRaw.forEach((k, v) -> mergedRates.put(String.valueOf(k), v));
                            }
                            exRatesRaw.forEach((k, oldVal) -> {
                                String key = String.valueOf(k);
                                String oldStr = oldVal != null ? String.valueOf(oldVal).trim() : "";
                                double oldNum = 0;
                                try { oldNum = Double.parseDouble(oldStr); } catch (Exception ignored) {}
                                Object curVal = mergedRates.get(key);
                                String curStr = curVal != null ? String.valueOf(curVal).trim() : "";
                                double curNum = 0;
                                try { curNum = Double.parseDouble(curStr); } catch (Exception ignored) {}
                                if (oldNum > 0 && curNum <= 0) {
                                    mergedRates.put(key, oldStr);
                                }
                            });
                            incItem.put("companyRates", mergedRates);

                            Double bestRate = null;
                            String bestCompId = null;
                            String bestCompName = "—";
                            for (Map.Entry<String, Object> re : mergedRates.entrySet()) {
                                if (!activeCompNames.isEmpty() && !activeCompNames.containsKey(re.getKey())) continue;
                                double rv = 0;
                                try { rv = Double.parseDouble(String.valueOf(re.getValue()).trim()); } catch (Exception ignored) {}
                                if (rv > 0 && (bestRate == null || rv < bestRate)) {
                                    bestRate = rv;
                                    bestCompId = re.getKey();
                                    bestCompName = activeCompNames.getOrDefault(re.getKey(), re.getKey());
                                }
                            }
                            if (bestRate != null) {
                                incItem.put("lowestRate", bestRate);
                                incItem.put("selectedCompanyId", bestCompId);
                                incItem.put("selectedCompanyName", bestCompName);
                                double qty = 1;
                                try { qty = Double.parseDouble(String.valueOf(incItem.getOrDefault("requiredQty", 1))); } catch (Exception ignored) {}
                                incItem.put("lineLowestTotal", bestRate * (qty > 0 ? qty : 1));
                            }
                        }
                        mergedItems.add(incItem);
                    }
                    rawItems = mergedItems;
                } catch (Exception mergeEx) {
                    System.err.println("Non-destructive rate merge warning: " + mergeEx.getMessage());
                }
            }

            tf.setEligibleCompaniesJson(objectMapper.writeValueAsString(rawCompanies));
            tf.setItemsAndRatesJson(objectMapper.writeValueAsString(rawItems));
        } catch (Exception ignored) {}

        TenderAssistantFile saved = taFileRepo.save(tf);

        // Also sync Company ID, Company Name, Full Address, and Email ID into quotation_company_list linked with Reference No.
        Object rawComps = body.get("companies");
        if (rawComps instanceof List<?> compList && !refNo.isEmpty()) {
            upsertQuotationCompaniesForRef(
                    refNo,
                    compList,
                    saved.getWardName(),
                    saved.getFinancialYear(),
                    saved.getQuotationPeriod(),
                    saved.getSavedBy()
            );
        }

        appendAuditRecord(
                refNo,
                saved.getSavedBy(),
                "Tender Assistant",
                String.valueOf(body.getOrDefault("action", "Saved Tender File")),
                "",
                saved.getEligibleCompaniesJson(),
                saved.getRemarks(),
                resolveClientIp(request, body)
        );
        return ResponseEntity.ok(saved);
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. QUOTATION COMPANY LIST SQL STORAGE (Company ID, Name, Full Address, Email ID linked with Reference No.)
    // ─────────────────────────────────────────────────────────────────────────

    private List<Map<String, Object>> upsertQuotationCompaniesForRef(
            String referenceNo,
            List<?> rawCompanies,
            String wardName,
            String financialYear,
            String quotationPeriod,
            String savedBy) {
        List<Map<String, Object>> savedDtos = new ArrayList<>();
        if (referenceNo == null || referenceNo.isBlank() || rawCompanies == null) {
            return savedDtos;
        }
        Set<String> activeCompanyIds = new LinkedHashSet<>();
        int index = 1;
        for (Object item : rawCompanies) {
            if (!(item instanceof Map<?, ?> map)) continue;
            String compName = String.valueOf(map.get("name") != null ? map.get("name") : (map.get("companyName") != null ? map.get("companyName") : "")).trim();
            if (compName.isEmpty()) continue;
            String compId = String.valueOf(map.get("companyId") != null ? map.get("companyId") : (map.get("id") != null ? map.get("id") : ("COMP-" + String.format("%03d", index)))).trim();
            String slotLabel = String.valueOf(map.get("label") != null ? map.get("label") : (map.get("companySlotLabel") != null ? map.get("companySlotLabel") : ("Company " + index))).trim();
            String compAddress = String.valueOf(map.get("address") != null ? map.get("address") : (map.get("companyAddress") != null ? map.get("companyAddress") : "")).trim();
            String compEmail = String.valueOf(map.get("email") != null ? map.get("email") : (map.get("companyEmail") != null ? map.get("companyEmail") : "")).trim();

            QuotationCompanyEntry entry = quotationCompanyRepo
                    .findFirstByReferenceNoAndCompanyId(referenceNo, compId)
                    .orElseGet(QuotationCompanyEntry::new);
            entry.setCompanyId(compId);
            entry.setReferenceNo(referenceNo);
            entry.setCompanySlotLabel(slotLabel);
            entry.setCompanyName(compName);
            entry.setCompanyAddress(compAddress);
            entry.setCompanyEmail(compEmail);
            entry.setWardName(wardName != null ? wardName : "");
            entry.setFinancialYear(financialYear != null ? financialYear : "2026-2027");
            entry.setQuotationPeriod(quotationPeriod != null ? quotationPeriod : "");
            entry.setSavedBy(savedBy != null && !savedBy.isBlank() ? savedBy : "Tender Assistant");

            QuotationCompanyEntry persisted = quotationCompanyRepo.save(entry);
            activeCompanyIds.add(compId);
            savedDtos.add(toQuotationCompanyDto(persisted));
            index++;
        }

        // Remove any company records for this Reference No. that were deleted by the user
        List<QuotationCompanyEntry> existingAll = quotationCompanyRepo.findByReferenceNoOrderByIdAsc(referenceNo);
        for (QuotationCompanyEntry old : existingAll) {
            if (!activeCompanyIds.contains(old.getCompanyId())) {
                quotationCompanyRepo.delete(old);
            }
        }
        return savedDtos;
    }

    private Map<String, Object> toQuotationCompanyDto(QuotationCompanyEntry e) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("dbId", e.getId());
        m.put("id", e.getCompanyId());
        m.put("companyId", e.getCompanyId());
        m.put("referenceNo", e.getReferenceNo());
        m.put("label", e.getCompanySlotLabel());
        m.put("companySlotLabel", e.getCompanySlotLabel());
        m.put("name", e.getCompanyName());
        m.put("companyName", e.getCompanyName());
        m.put("address", e.getCompanyAddress());
        m.put("companyAddress", e.getCompanyAddress());
        m.put("email", e.getCompanyEmail());
        m.put("companyEmail", e.getCompanyEmail());
        m.put("wardName", e.getWardName());
        m.put("financialYear", e.getFinancialYear());
        m.put("quotationPeriod", e.getQuotationPeriod());
        m.put("savedBy", e.getSavedBy());
        m.put("savedAt", formatTimestamp(e.getSavedAt()));
        return m;
    }

    @GetMapping("/quotation-companies")
    public ResponseEntity<List<Map<String, Object>>> listQuotationCompanies(
            @RequestParam(required = false) String referenceNo) {
        List<QuotationCompanyEntry> entries = (referenceNo != null && !referenceNo.isBlank())
                ? quotationCompanyRepo.findByReferenceNoOrderByIdAsc(referenceNo.trim())
                : quotationCompanyRepo.findAllByOrderByIdAsc();
        List<Map<String, Object>> result = new ArrayList<>();
        for (QuotationCompanyEntry e : entries) {
            result.add(toQuotationCompanyDto(e));
        }
        return ResponseEntity.ok(result);
    }

    @PostMapping("/quotation-companies/save")
    @Transactional
    public ResponseEntity<?> saveQuotationCompanies(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String referenceNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        if (referenceNo.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Reference No. is required"));
        }
        String wardName = String.valueOf(body.getOrDefault("wardName", "")).trim();
        String financialYear = String.valueOf(body.getOrDefault("financialYear", "2026-2027")).trim();
        String quotationPeriod = String.valueOf(body.getOrDefault("quotationPeriod", "Q1 – April to June")).trim();
        String savedBy = String.valueOf(body.getOrDefault("savedBy", "Tender Assistant")).trim();

        List<?> companiesList = Collections.emptyList();
        if (body.get("companies") instanceof List<?> list) {
            companiesList = list;
        } else if (body.get("companyName") != null || body.get("name") != null) {
            companiesList = List.of(body);
        }

        List<Map<String, Object>> savedDtos = upsertQuotationCompaniesForRef(
                referenceNo, companiesList, wardName, financialYear, quotationPeriod, savedBy);

        // Also update tender_assistant_files eligibleCompaniesJson
        TenderAssistantFile tf = taFileRepo.findByReferenceNo(referenceNo).orElseGet(TenderAssistantFile::new);
        tf.setReferenceNo(referenceNo);
        if (!wardName.isEmpty()) tf.setWardName(wardName);
        if (!financialYear.isEmpty()) tf.setFinancialYear(financialYear);
        if (!quotationPeriod.isEmpty()) tf.setQuotationPeriod(quotationPeriod);
        tf.setSavedBy(savedBy);
        try {
            tf.setEligibleCompaniesJson(objectMapper.writeValueAsString(savedDtos));
        } catch (Exception ignored) {}
        taFileRepo.save(tf);

        appendAuditRecord(
                referenceNo,
                savedBy,
                "Tender Assistant",
                String.valueOf(body.getOrDefault("action", "Saved Quotation Company List & Addresses")),
                "",
                "Saved " + savedDtos.size() + " companies for " + referenceNo,
                String.valueOf(body.getOrDefault("remarks", "Linked Company ID, Name, Full Address & Email ID to " + referenceNo)),
                resolveClientIp(request, body)
        );

        return ResponseEntity.ok(Map.of(
                "referenceNo", referenceNo,
                "count", savedDtos.size(),
                "companies", savedDtos
        ));
    }

    @DeleteMapping("/quotation-companies")
    @Transactional
    public ResponseEntity<?> deleteQuotationCompany(
            @RequestParam String referenceNo,
            @RequestParam String companyId,
            HttpServletRequest request) {
        quotationCompanyRepo.deleteByReferenceNoAndCompanyId(referenceNo.trim(), companyId.trim());
        appendAuditRecord(
                referenceNo.trim(),
                "Tender Assistant",
                "Tender Assistant",
                "Removed Company from Quotation",
                companyId.trim(),
                "Deleted",
                "Removed company " + companyId + " from " + referenceNo,
                resolveClientIp(request, null)
        );
        return ResponseEntity.ok(Map.of("deleted", true, "referenceNo", referenceNo, "companyId", companyId));
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 6. REJECT / DELETE QUOTATION REFERENCE (Works for Draft, Saved, Locked & Approved Records; Preserves Audit History)
    // ─────────────────────────────────────────────────────────────────────────

    @PostMapping("/reference/reject-delete")
    @Transactional
    public ResponseEntity<?> rejectOrDeleteQuotationReference(
            @RequestBody Map<String, Object> body,
            HttpServletRequest request) {
        String referenceNo = String.valueOf(body.getOrDefault("referenceNo", "")).trim();
        String refId = String.valueOf(body.getOrDefault("refId", "")).trim();
        if (referenceNo.isEmpty() && refId.isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("success", false, "error", "Reference No. is required"));
        }

        String userName = String.valueOf(body.getOrDefault("userName", "Authorised Officer")).trim();
        String userRole = String.valueOf(body.getOrDefault("userRole", "Tender Assistant")).trim();
        String actionType = String.valueOf(body.getOrDefault("actionType", "Rejected / Deleted Quotation Reference")).trim();
        String reason = String.valueOf(body.getOrDefault("reason", "Incorrect / Duplicate Quotation Reference")).trim();
        String previousDataSummary = String.valueOf(body.getOrDefault("previousData", "")).trim();

        int deletedDateSettingsCount = 0;
        int deletedCompanyCount = 0;
        int cancelledWorkflowCount = 0;

        if (!referenceNo.isEmpty()) {
            // 1. Snapshot and remove from quotation_date_settings (even if locked/saved)
            List<QuotationDateSettings> dateRows = dateSettingsRepo.findByReferenceNoOrderBySavedDateTimeDesc(referenceNo);
            for (QuotationDateSettings ds : dateRows) {
                createBackupSnapshot(ds, userName, "PRE_REJECT_DELETE_BACKUP");
            }
            if (!dateRows.isEmpty()) {
                deletedDateSettingsCount = dateRows.size();
                dateSettingsRepo.deleteAll(dateRows);
            }

            // 2. Remove associated companies from quotation_company_list
            List<QuotationCompanyEntry> compRows = quotationCompanyRepo.findByReferenceNoOrderByIdAsc(referenceNo);
            if (!compRows.isEmpty()) {
                deletedCompanyCount = compRows.size();
                quotationCompanyRepo.deleteAll(compRows);
            }

            // 3. Cancel/remove active workflow records across TA, CP, WMO & E-Tender Requirement tables
            Optional<TenderAssistantFile> taOpt = taFileRepo.findByReferenceNo(referenceNo);
            if (taOpt.isPresent()) {
                if (previousDataSummary.isEmpty()) {
                    previousDataSummary = "Ward: " + taOpt.get().getWardName() + ", Period: " + taOpt.get().getQuotationPeriod()
                            + ", Status: " + taOpt.get().getWorkflowStatus();
                }
                taFileRepo.delete(taOpt.get());
                cancelledWorkflowCount++;
            }

            Optional<ChiefPharmacistVerification> cpOpt = cpRepo.findByReferenceNo(referenceNo);
            if (cpOpt.isPresent()) {
                cpRepo.delete(cpOpt.get());
                cancelledWorkflowCount++;
            }

            Optional<WardMedicalOfficerRequisition> wmoOpt = wmoRepo.findByReferenceNo(referenceNo);
            if (wmoOpt.isPresent()) {
                wmoRepo.delete(wmoOpt.get());
                cancelledWorkflowCount++;
            }

            Optional<ETenderRequirement> reqByRef = etenderRequirementRepo.findByOriginalRequirementRefNo(referenceNo);
            if (reqByRef.isPresent()) {
                etenderRequirementRepo.delete(reqByRef.get());
                cancelledWorkflowCount++;
            }
        }

        if (!refId.isEmpty()) {
            Optional<ETenderRequirement> reqById = etenderRequirementRepo.findByRequirementId(refId);
            if (reqById.isPresent()) {
                etenderRequirementRepo.delete(reqById.get());
                cancelledWorkflowCount++;
            }
        }

        // 4. Strictly preserve and append to tender_audit_history (NEVER delete historical audit data)
        TenderAuditHistory audit = appendAuditRecord(
                !referenceNo.isEmpty() ? referenceNo : refId,
                userName,
                userRole,
                actionType,
                previousDataSummary.isEmpty() ? ("Active Reference: " + referenceNo) : previousDataSummary,
                "Cancelled & Removed from Active Reference No. Dropdown, Comparative Statement & Workflow",
                "Reason: " + reason,
                resolveClientIp(request, body)
        );

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("success", true);
        response.put("referenceNo", referenceNo);
        response.put("refId", refId);
        response.put("actionType", actionType);
        response.put("userName", userName);
        response.put("userRole", userRole);
        response.put("reason", reason);
        response.put("deletedDateSettingsCount", deletedDateSettingsCount);
        response.put("deletedCompanyCount", deletedCompanyCount);
        response.put("cancelledWorkflowCount", cancelledWorkflowCount);
        response.put("auditId", audit.getAuditId());
        response.put("timestamp", formatTimestamp(audit.getDateTime()));
        response.put("message", "Quotation Reference " + referenceNo + " successfully rejected/deleted from SQL database. Historical Audit History retained.");
        return ResponseEntity.ok(response);
    }
}
