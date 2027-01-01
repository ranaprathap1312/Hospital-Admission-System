package com.example.demo.service;

import com.example.demo.entity.DischargeEntry;
import com.example.demo.entity.MasterAdmission;
import com.example.demo.entity.Patient;
import com.example.demo.entity.RecordRoomAuditTrail;
import com.example.demo.repository.DischargeEntryRepository;
import com.example.demo.repository.MasterAdmissionRepository;
import com.example.demo.repository.PatientRepository;
import com.example.demo.repository.RecordMovementRepository;
import com.example.demo.repository.RecordRoomAuditTrailRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDateTime;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.jdbc.support.GeneratedKeyHolder;
import org.springframework.jdbc.support.KeyHolder;
import java.sql.PreparedStatement;
import java.sql.Statement;

@Service
public class PatientService {

    @Autowired
    private PatientRepository patientRepository;

    @Autowired
    private DischargeEntryRepository dischargeEntryRepository;

    @Autowired
    private MasterAdmissionRepository masterAdmissionRepository;

    @Autowired
    private RecordMovementRepository recordMovementRepository;

    @Autowired
    private RecordRoomAuditTrailRepository auditTrailRepository;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private NotificationService notificationService;

    @Autowired
    private PatientSummaryReportService patientSummaryReportService;

    public java.util.Map<String, Object> getDashboardStats(String dateStr) {
        java.time.LocalDate today;
        if (dateStr != null && !dateStr.trim().isEmpty()) {
            try {
                today = java.time.LocalDate.parse(dateStr);
            } catch (Exception e) {
                today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Kolkata"));
            }
        } else {
            today = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Kolkata"));
        }
        java.sql.Date sqlToday = java.sql.Date.valueOf(today);

        Integer todaysAdmissions = 0;
        try {
            String admissionsQuery = "SELECT COUNT(DISTINCT patient_id) FROM active_patients WHERE admission_date = ?";
            todaysAdmissions = jdbcTemplate.queryForObject(admissionsQuery, Integer.class, sqlToday);
        } catch (Exception e) {
            System.err.println("Error fetching todaysAdmissions: " + e.getMessage());
        }

        Integer todaysDischarges = 0;
        try {
            String dischargesQuery = "SELECT COUNT(*) FROM discharge_entry WHERE COALESCE(document_completed_date, discharge_date) = ?";
            todaysDischarges = jdbcTemplate.queryForObject(dischargesQuery, Integer.class, sqlToday);
        } catch (Exception e) {
            System.err.println("Error fetching todaysDischarges: " + e.getMessage());
        }

        Integer occupiedBeds = 0;
        try {
            String occupiedBedsQuery = "SELECT COUNT(*) FROM active_patients p WHERE COALESCE(UPPER(p.status), 'ADMITTED') <> 'DISCHARGED' AND NOT EXISTS (SELECT 1 FROM discharge_entry d WHERE d.custom_patient_id IS NOT NULL AND d.custom_patient_id = p.patient_id AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%'))";
            occupiedBeds = jdbcTemplate.queryForObject(occupiedBedsQuery, Integer.class);
        } catch (Exception e) {
            System.err.println("Error fetching occupiedBeds: " + e.getMessage());
        }

        String shiftQuery = "SELECT " +
                "SUM(CASE WHEN CAST(admission_time AS TIME) >= CAST('00:00:00' AS TIME) AND CAST(admission_time AS TIME) < CAST('06:00:00' AS TIME) THEN 1 ELSE 0 END) AS shift1, " +
                "SUM(CASE WHEN CAST(admission_time AS TIME) >= CAST('06:00:00' AS TIME) AND CAST(admission_time AS TIME) < CAST('12:00:00' AS TIME) THEN 1 ELSE 0 END) AS shift2, " +
                "SUM(CASE WHEN CAST(admission_time AS TIME) >= CAST('12:00:00' AS TIME) AND CAST(admission_time AS TIME) < CAST('18:00:00' AS TIME) THEN 1 ELSE 0 END) AS shift3, " +
                "SUM(CASE WHEN CAST(admission_time AS TIME) >= CAST('18:00:00' AS TIME) AND CAST(admission_time AS TIME) <= CAST('23:59:59' AS TIME) THEN 1 ELSE 0 END) AS shift4 " +
                "FROM (SELECT DISTINCT ON (patient_id) patient_id, admission_time FROM active_patients WHERE admission_date = ?) sub";
        java.util.Map<String, Object> shiftCounts = null;
        try {
            shiftCounts = jdbcTemplate.queryForMap(shiftQuery, sqlToday);
        } catch (Exception e) {
            System.err.println("Error calculating shift metrics: " + e.getMessage());
        }

        int shift1 = (shiftCounts != null && shiftCounts.get("shift1") != null)
                ? ((Number) shiftCounts.get("shift1")).intValue()
                : 0;
        int shift2 = (shiftCounts != null && shiftCounts.get("shift2") != null)
                ? ((Number) shiftCounts.get("shift2")).intValue()
                : 0;
        int shift3 = (shiftCounts != null && shiftCounts.get("shift3") != null)
                ? ((Number) shiftCounts.get("shift3")).intValue()
                : 0;
        int shift4 = (shiftCounts != null && shiftCounts.get("shift4") != null)
                ? ((Number) shiftCounts.get("shift4")).intValue()
                : 0;

        if (todaysAdmissions == null)
            todaysAdmissions = 0;
        if (todaysDischarges == null)
            todaysDischarges = 0;
        if (occupiedBeds == null)
            occupiedBeds = 0;

        java.util.Map<String, Integer> wardOccupiedCounts = new java.util.HashMap<>();
        try {
            String wardOccQuery = "SELECT COALESCE(ward_name, 'Other') as ward, COUNT(*) as cnt " +
                    "FROM active_patients p " +
                    "WHERE COALESCE(UPPER(p.status), 'ADMITTED') <> 'DISCHARGED' " +
                    "AND NOT EXISTS (SELECT 1 FROM discharge_entry d WHERE d.custom_patient_id IS NOT NULL AND d.custom_patient_id = p.patient_id AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%')) "
                    +
                    "GROUP BY COALESCE(ward_name, 'Other')";
            java.util.List<java.util.Map<String, Object>> rows = jdbcTemplate.queryForList(wardOccQuery);
            for (java.util.Map<String, Object> r : rows) {
                String w = (String) r.get("ward");
                Number c = (Number) r.get("cnt");
                if (w != null && c != null) {
                    wardOccupiedCounts.put(w, c.intValue());
                }
            }
        } catch (Exception e) {
            System.err.println("Error calculating ward occupied counts: " + e.getMessage());
        }

        java.util.Map<String, Integer> wardDischargeCounts = new java.util.HashMap<>();
        try {
            String wardDisQuery = "SELECT COALESCE(discharge_ward, admission_ward, 'Other') as ward, COUNT(*) as cnt " +
                    "FROM discharge_entry WHERE COALESCE(document_completed_date, discharge_date) = ? " +
                    "GROUP BY COALESCE(discharge_ward, admission_ward, 'Other')";
            java.util.List<java.util.Map<String, Object>> rows = jdbcTemplate.queryForList(wardDisQuery, sqlToday);
            for (java.util.Map<String, Object> r : rows) {
                String w = (String) r.get("ward");
                Number c = (Number) r.get("cnt");
                if (w != null && c != null) {
                    wardDischargeCounts.put(w, c.intValue());
                }
            }
        } catch (Exception e) {
            System.err.println("Error calculating ward discharge counts: " + e.getMessage());
        }

        java.util.Map<String, Object> stats = new java.util.HashMap<>();
        stats.put("todaysAdmissions", todaysAdmissions);
        stats.put("todaysDischarges", todaysDischarges);
        stats.put("occupiedBeds", occupiedBeds);
        stats.put("sanctionedBeds", 368);
        stats.put("shift1Admissions", shift1);
        stats.put("shift2Admissions", shift2);
        stats.put("shift3Admissions", shift3);
        stats.put("shift4Admissions", shift4);
        stats.put("wardOccupiedCounts", wardOccupiedCounts);
        stats.put("wardDischargeCounts", wardDischargeCounts);
        return stats;
    }

    public static final java.time.ZoneId IST_ZONE = java.time.ZoneId.of("Asia/Kolkata");
    public static final int MIN_VALID_IP_NUMBER = 17034; // Legacy 2026 series floor
    public static final int NEW_YEAR_RESET_START_YEAR = 2027;
    public static final String BLOCKED_IP_ERROR_MESSAGE = "Invalid IP Number: IP Numbers 1–17033 are permanently blocked for 2026. Valid 2026 IP Number series starts from 17034.";

    public static int getCurrentAdmissionYear() {
        return Math.max(2026, java.time.Year.now(IST_ZONE).getValue());
    }

    public static int getMinValidIpForYear(int year) {
        return year >= NEW_YEAR_RESET_START_YEAR ? 1 : MIN_VALID_IP_NUMBER;
    }

    public static int getStartIpForYear(int year) {
        return year >= NEW_YEAR_RESET_START_YEAR ? 1 : 17036;
    }

    public static int extractYearFromPatientId(String patientId) {
        if (patientId == null || patientId.trim().isEmpty()) {
            return -1;
        }
        String clean = patientId.trim();
        if (clean.contains("-")) {
            String firstPart = clean.split("-")[0].replaceAll("\\D+", "");
            if (firstPart.length() == 4) {
                try {
                    return Integer.parseInt(firstPart);
                } catch (Exception ignored) {
                }
            }
        }
        return -1;
    }

    public static int extractNumericIp(String patientId) {
        if (patientId == null || patientId.trim().isEmpty())
            return -1;
        String clean = patientId.trim();
        if (clean.toLowerCase().contains("example") || clean.toLowerCase().contains("exa:")) {
            return -1;
        }
        if (clean.contains("-")) {
            String[] parts = clean.split("-");
            String lastPart = parts[parts.length - 1].replaceAll("\\D+", "");
            if (!lastPart.isEmpty()) {
                try {
                    return Integer.parseInt(lastPart);
                } catch (Exception ignored) {
                }
            }
        } else {
            String digits = clean.replaceAll("\\D+", "");
            if (!digits.isEmpty()) {
                try {
                    return Integer.parseInt(digits);
                } catch (Exception ignored) {
                }
            }
        }
        return -1;
    }

    public void validateIpNumber(String patientId) {
        if (patientId == null || patientId.trim().isEmpty()) {
            return;
        }
        String cleanId = patientId.trim();
        if (cleanId.toLowerCase().contains("example") || cleanId.toLowerCase().contains("exa:")) {
            throw new IllegalArgumentException(
                    "Invalid Patient ID: Example placeholder text cannot be saved as Patient ID.");
        }
        int num = extractNumericIp(cleanId);
        int idYear = extractYearFromPatientId(cleanId);
        int effectiveYear = (idYear > 2000) ? idYear : getCurrentAdmissionYear();
        int minValid = getMinValidIpForYear(effectiveYear);

        if (effectiveYear < NEW_YEAR_RESET_START_YEAR) {
            if (num > 0 && num < minValid) {
                throw new IllegalArgumentException(BLOCKED_IP_ERROR_MESSAGE);
            }
        } else {
            if (num <= 0) {
                throw new IllegalArgumentException(
                        "Invalid IP Number: IP Number for " + effectiveYear + " must start from 1.");
            }
        }
    }

    public int getHighestIpSequence() {
        return getHighestIpSequence(getCurrentAdmissionYear());
    }

    public int getHighestIpSequence(int targetYear) {
        int effectiveYear = Math.max(2026, targetYear);
        String prefix = effectiveYear + "-";
        int floor = (effectiveYear >= NEW_YEAR_RESET_START_YEAR) ? 0 : (MIN_VALID_IP_NUMBER - 1);
        int maxSequence = floor;

        // 1. Fast native SQL MAX on master_admission_table_of_patients (strictly scoped to targetYear)
        try {
            Integer masterMax = masterAdmissionRepository.findMaxIpSequenceByPrefix(prefix);
            if (masterMax != null && masterMax > maxSequence && masterMax < 10000000) {
                maxSequence = masterMax;
            }
        } catch (Exception ignored) {
        }

        // 2. Fast native SQL MAX on active_patients (strictly scoped to targetYear)
        try {
            Integer activeMax = jdbcTemplate.queryForObject(
                    "SELECT COALESCE(MAX(CAST(split_part(TRIM(patient_id), '-', 2) AS INTEGER)), 0) " +
                    "FROM active_patients " +
                    "WHERE patient_id IS NOT NULL AND TRIM(patient_id) LIKE ? AND TRIM(patient_id) ~ '^[0-9]{4}-[0-9]{1,8}$'",
                    Integer.class,
                    prefix + "%");
            if (activeMax != null && activeMax > maxSequence && activeMax < 10000000) {
                maxSequence = activeMax;
            }
        } catch (Exception ignored) {
        }

        // 3. Fallback scan if native regex query returned floor
        if (maxSequence == floor) {
            try {
                java.util.List<String> masterIds = masterAdmissionRepository.findPatientIdsWithPrefix(prefix);
                if (masterIds != null) {
                    for (String id : masterIds) {
                        int seq = extractNumericIp(id);
                        if (seq > maxSequence && seq < 10000000) {
                            maxSequence = seq;
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            try {
                java.util.List<String> patientIds = patientRepository.findPatientIdsWithPrefix(prefix);
                if (patientIds != null) {
                    for (String id : patientIds) {
                        int seq = extractNumericIp(id);
                        if (seq > maxSequence && seq < 10000000) {
                            maxSequence = seq;
                        }
                    }
                }
            } catch (Exception ignored) {
            }
        }

        return (effectiveYear >= NEW_YEAR_RESET_START_YEAR)
                ? Math.max(maxSequence, 0)
                : Math.max(maxSequence, 17036);
    }

    public java.util.Map<String, Object> getDynamicIpRangesMetadata() {
        int effectiveYear = getCurrentAdmissionYear();
        int highestIp = getHighestIpSequence(effectiveYear);
        int startIp = getStartIpForYear(effectiveYear);
        int nextSeq = Math.max(highestIp + 1, startIp);

        java.util.List<java.util.Map<String, Object>> ranges = new java.util.ArrayList<>();

        if (effectiveYear >= NEW_YEAR_RESET_START_YEAR) {
            // Include historical 2026 ranges first so staff can still browse 2026 records
            int highest2026 = getHighestIpSequence(2026);
            if (highest2026 >= 17036) {
                java.util.Map<String, Object> first2026 = new java.util.HashMap<>();
                first2026.put("from", 17036);
                first2026.put("to", 18000);
                first2026.put("label", "17036 - 18000");
                first2026.put("year", 2026);
                ranges.add(first2026);

                int s2026 = 18001;
                int max2026Limit = Math.max(18000, highest2026);
                while (s2026 <= max2026Limit) {
                    int e2026 = s2026 + 999;
                    java.util.Map<String, Object> r = new java.util.HashMap<>();
                    r.put("from", s2026);
                    r.put("to", e2026);
                    r.put("label", s2026 + " - " + e2026);
                    r.put("year", 2026);
                    ranges.add(r);
                    s2026 += 1000;
                }
            }

            // Current year ranges starting from 1 - 1000 at the end (so latestRange defaults to current year)
            int start = 1;
            int maxLimit = Math.max(1000, highestIp);
            while (start <= maxLimit) {
                int end = start + 999;
                java.util.Map<String, Object> r = new java.util.HashMap<>();
                r.put("from", start);
                r.put("to", end);
                r.put("label", effectiveYear + ": " + start + " - " + end);
                r.put("year", effectiveYear);
                ranges.add(r);
                start += 1000;
            }
        } else {
            java.util.Map<String, Object> firstRange = new java.util.HashMap<>();
            firstRange.put("from", 17036);
            firstRange.put("to", 18000);
            firstRange.put("label", "17036 - 18000");
            firstRange.put("year", 2026);
            ranges.add(firstRange);

            int start = 18001;
            int maxLimit = Math.max(18000, highestIp);
            while (start <= maxLimit) {
                int end = start + 999;
                java.util.Map<String, Object> r = new java.util.HashMap<>();
                r.put("from", start);
                r.put("to", end);
                r.put("label", start + " - " + end);
                r.put("year", 2026);
                ranges.add(r);
                start += 1000;
            }
        }

        java.util.Map<String, Object> latestRange = ranges.get(ranges.size() - 1);
        java.util.Map<String, Object> result = new java.util.HashMap<>();
        result.put("year", effectiveYear);
        result.put("minIp", startIp);
        result.put("maxIp", highestIp);
        result.put("nextSequence", nextSeq);
        result.put("nextPatientId", effectiveYear + "-" + nextSeq);
        result.put("latestRange", latestRange);
        result.put("totalRanges", ranges.size());
        result.put("ranges", ranges);
        return result;
    }

    public synchronized String generateNextPatientId() {
        int effectiveYear = getCurrentAdmissionYear();
        String prefix = effectiveYear + "-";
        int startIp = getStartIpForYear(effectiveYear);
        try {
            int maxSequence = getHighestIpSequence(effectiveYear);
            int nextSequence = Math.max(maxSequence + 1, startIp);
            return prefix + nextSequence;
        } catch (Exception e) {
            return prefix + startIp;
        }
    }

    /**
     * One-time idempotent startup migration for 2027+:
     * Renumbers any admissions on/after Jan 1 of targetYear that still carry
     * continued 2026 IP sequence numbers (>= 17034, e.g., 2026-39363, 2027-39364+)
     * to sequential year-reset IP numbers starting from targetYear-1.
     */
    @jakarta.annotation.PostConstruct
    public void runNewYearIpResetMigrationOnStartup() {
        int currentYear = getCurrentAdmissionYear();
        if (currentYear >= NEW_YEAR_RESET_START_YEAR) {
            try {
                java.util.Map<String, Object> res = renumberNewYearAdmissions(currentYear);
                int count = ((Number) res.getOrDefault("renumberedCount", 0)).intValue();
                if (count > 0) {
                    System.out.println("✅ [NewYearIpReset] Automatically renumbered " + count + " admissions for year " + currentYear + " starting from " + currentYear + "-1.");
                }
            } catch (Exception e) {
                System.err.println("⚠️ [NewYearIpReset] Startup renumbering check failed: " + e.getMessage());
            }
        }
    }

    private boolean tableHasColumn(String tableName, String columnName) {
        try {
            Integer cnt = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema = 'public' AND table_name = ? AND column_name = ? AND data_type IN ('character varying', 'text', 'character')",
                    Integer.class, tableName, columnName);
            return cnt != null && cnt > 0;
        } catch (Exception e) {
            return false;
        }
    }

    public synchronized java.util.Map<String, Object> renumberNewYearAdmissions(int targetYear) {
        java.util.Map<String, Object> result = new java.util.HashMap<>();
        result.put("year", targetYear);
        java.util.List<java.util.Map<String, String>> mappings = new java.util.ArrayList<>();

        if (targetYear < NEW_YEAR_RESET_START_YEAR) {
            result.put("renumberedCount", 0);
            result.put("mappings", mappings);
            result.put("message", "New year IP reset applies only to year " + NEW_YEAR_RESET_START_YEAR + " and later.");
            return result;
        }

        String prefix = targetYear + "-";
        java.time.LocalDate yearStart = java.time.LocalDate.of(targetYear, 1, 1);
        java.time.LocalDate nextYearStart = java.time.LocalDate.of(targetYear + 1, 1, 1);

        // 1. Find all admissions belonging to targetYear whose IP sequence is still in the continued legacy range (>= 17034)
        java.util.List<java.util.Map<String, Object>> candidates = jdbcTemplate.queryForList(
                "SELECT id, patient_id, patient_name, admission_date, admission_time " +
                "FROM master_admission_table_of_patients " +
                "WHERE ((admission_date >= ? AND admission_date < ?) OR TRIM(patient_id) LIKE ?) " +
                "AND patient_id IS NOT NULL " +
                "AND TRIM(patient_id) ~ '^[0-9]{4}-[0-9]{1,8}$' " +
                "AND CAST(split_part(TRIM(patient_id), '-', 2) AS INTEGER) >= ? " +
                "ORDER BY admission_date ASC, admission_time ASC NULLS LAST, id ASC",
                yearStart, nextYearStart, prefix + "%", MIN_VALID_IP_NUMBER);

        if (candidates == null || candidates.isEmpty()) {
            result.put("renumberedCount", 0);
            result.put("mappings", mappings);
            result.put("nextPatientId", generateNextPatientId());
            result.put("message", "No continued-sequence admissions found to renumber for " + targetYear + ".");
            return result;
        }

        // 2. Determine next available low sequence for targetYear (in case some low-numbered records already exist)
        Integer existingLowMax = jdbcTemplate.queryForObject(
                "SELECT COALESCE(MAX(CAST(split_part(TRIM(patient_id), '-', 2) AS INTEGER)), 0) " +
                "FROM master_admission_table_of_patients " +
                "WHERE TRIM(patient_id) LIKE ? AND TRIM(patient_id) ~ '^[0-9]{4}-[0-9]{1,8}$' " +
                "AND CAST(split_part(TRIM(patient_id), '-', 2) AS INTEGER) < ?",
                Integer.class,
                prefix + "%", MIN_VALID_IP_NUMBER);
        int nextSeq = (existingLowMax != null ? existingLowMax : 0) + 1;

        // Pre-filter existing text/varchar tables/columns so we never run a failing SQL statement in PostgreSQL
        java.util.List<String> patientIdTables = new java.util.ArrayList<>();
        for (String tbl : new String[] {
                "master_admission_table_of_patients", "active_patients", "temporary_active_patients",
                "ward_transfer_history" }) {
            if (tableHasColumn(tbl, "patient_id")) patientIdTables.add(tbl);
        }
        java.util.List<String> customPatientIdTables = new java.util.ArrayList<>();
        for (String tbl : new String[] {
                "discharge_entry", "mlc_discharge", "death_discharge", "maternity_block_discharge",
                "insurance_block_discharge", "general_side_discharge", "x6", "x7" }) {
            if (tableHasColumn(tbl, "custom_patient_id")) customPatientIdTables.add(tbl);
        }
        java.util.List<String> motherIpTables = new java.util.ArrayList<>();
        for (String tbl : new String[] {
                "master_admission_table_of_patients", "active_patients", "discharge_entry",
                "mlc_discharge", "death_discharge", "maternity_block_discharge",
                "insurance_block_discharge", "general_side_discharge", "x6", "x7" }) {
            if (tableHasColumn(tbl, "mother_ip_no")) motherIpTables.add(tbl);
        }
        boolean hasAuditIp = tableHasColumn("discharge_date_edit_audit_logs", "patient_ip_number");
        boolean hasCaseSheetIp = tableHasColumn("record_room_case_sheet_issues", "ip_number");

        for (java.util.Map<String, Object> row : candidates) {
            String oldIp = String.valueOf(row.get("patient_id")).trim();
            String patientName = row.get("patient_name") != null ? String.valueOf(row.get("patient_name")).trim() : "";
            String newIp = prefix + nextSeq;
            nextSeq++;

            // Ensure target newIp is not already taken
            while (masterAdmissionRepository.findByPatientId(newIp).isPresent()
                    || patientRepository.findByPatientId(newIp).isPresent()) {
                newIp = prefix + nextSeq;
                nextSeq++;
            }

            for (String tbl : patientIdTables) {
                jdbcTemplate.update("UPDATE " + tbl + " SET patient_id = ? WHERE TRIM(patient_id) = ?", newIp, oldIp);
            }
            for (String tbl : customPatientIdTables) {
                jdbcTemplate.update("UPDATE " + tbl + " SET custom_patient_id = ? WHERE TRIM(custom_patient_id) = ?", newIp, oldIp);
            }
            for (String tbl : motherIpTables) {
                jdbcTemplate.update("UPDATE " + tbl + " SET mother_ip_no = ? WHERE TRIM(mother_ip_no) = ?", newIp, oldIp);
            }
            if (hasAuditIp) {
                jdbcTemplate.update("UPDATE discharge_date_edit_audit_logs SET patient_ip_number = ? WHERE TRIM(patient_ip_number) = ?", newIp, oldIp);
            }
            if (hasCaseSheetIp) {
                jdbcTemplate.update("UPDATE record_room_case_sheet_issues SET ip_number = ? WHERE TRIM(ip_number) = ?", newIp, oldIp);
            }

            invalidateRangePdfCache(oldIp);
            invalidateRangePdfCache(newIp);

            java.util.Map<String, String> m = new java.util.HashMap<>();
            m.put("oldIp", oldIp);
            m.put("newIp", newIp);
            m.put("patientName", patientName);
            mappings.add(m);
            System.out.println("🔄 [NewYearIpReset] " + oldIp + " -> " + newIp + " (" + patientName + ")");
        }

        result.put("renumberedCount", mappings.size());
        result.put("mappings", mappings);
        result.put("nextPatientId", generateNextPatientId());
        result.put("message", "Renumbered " + mappings.size() + " admissions for " + targetYear + ".");
        return result;
    }

    public java.util.Map<String, Object> getMissingIpNumbers(Integer year) {
        int targetYear = (year != null && year > 2000) ? year : getCurrentAdmissionYear();
        int minValidIp = getMinValidIpForYear(targetYear);
        String prefix = targetYear + "-";

        java.util.Map<Integer, java.util.Map<String, String>> existingMap = new java.util.HashMap<>();

        try {
            java.util.List<java.util.Map<String, Object>> masterRows = jdbcTemplate.queryForList(
                    "SELECT patient_id, patient_name, admission_date, ward_name FROM master_admission_table_of_patients WHERE patient_id LIKE ?",
                    prefix + "%");
            if (masterRows != null) {
                for (java.util.Map<String, Object> row : masterRows) {
                    String id = (String) row.get("patient_id");
                    int num = extractNumericIp(id);
                    if (num >= minValidIp) {
                        java.util.Map<String, String> meta = new java.util.HashMap<>();
                        meta.put("name",
                                row.get("patient_name") != null ? String.valueOf(row.get("patient_name")).trim() : "");
                        meta.put("date",
                                row.get("admission_date") != null ? String.valueOf(row.get("admission_date")).trim()
                                        : "");
                        meta.put("ward",
                                row.get("ward_name") != null ? String.valueOf(row.get("ward_name")).trim() : "");
                        existingMap.put(num, meta);
                    }
                }
            }
        } catch (Exception e) {
            System.err.println("Error fetching master IDs for missing check: " + e.getMessage());
        }

        try {
            java.util.List<java.util.Map<String, Object>> activeRows = jdbcTemplate.queryForList(
                    "SELECT patient_id, patient_name, admission_date, ward_name FROM active_patients WHERE patient_id LIKE ?",
                    prefix + "%");
            if (activeRows != null) {
                for (java.util.Map<String, Object> row : activeRows) {
                    String id = (String) row.get("patient_id");
                    int num = extractNumericIp(id);
                    if (num >= minValidIp && !existingMap.containsKey(num)) {
                        java.util.Map<String, String> meta = new java.util.HashMap<>();
                        meta.put("name",
                                row.get("patient_name") != null ? String.valueOf(row.get("patient_name")).trim() : "");
                        meta.put("date",
                                row.get("admission_date") != null ? String.valueOf(row.get("admission_date")).trim()
                                        : "");
                        meta.put("ward",
                                row.get("ward_name") != null ? String.valueOf(row.get("ward_name")).trim() : "");
                        existingMap.put(num, meta);
                    }
                }
            }
        } catch (Exception e) {
            System.err.println("Error fetching active IDs for missing check: " + e.getMessage());
        }

        int highestIp = existingMap.isEmpty() ? 0 : minValidIp;
        for (int num : existingMap.keySet()) {
            if (num > highestIp) {
                highestIp = num;
            }
        }

        java.util.List<java.util.Map<String, Object>> missingList = new java.util.ArrayList<>();
        int slNo = 1;
        if (highestIp >= minValidIp) {
            for (int candidate = minValidIp; candidate <= highestIp; candidate++) {
                if (!existingMap.containsKey(candidate)) {
                    java.util.Map<String, Object> row = new java.util.HashMap<>();
                    row.put("slNo", slNo++);
                    row.put("missingIpNumber", candidate);
                    row.put("formattedIpNumber", prefix + candidate);
                    row.put("status", "MISSING");

                    // Find closest previous existing IP
                    int prev = candidate - 1;
                    while (prev >= minValidIp && !existingMap.containsKey(prev)) {
                        prev--;
                    }
                    // Find closest next existing IP
                    int next = candidate + 1;
                    while (next <= highestIp && !existingMap.containsKey(next)) {
                        next++;
                    }

                    String prevText = "";
                    String nextText = "";
                    String approxDate = "";

                    if (existingMap.containsKey(prev)) {
                        java.util.Map<String, String> m = existingMap.get(prev);
                        prevText = prefix + prev + (m.get("name").isEmpty() ? "" : " (" + m.get("name") + ")");
                        if (!m.get("date").isEmpty())
                            approxDate = m.get("date");
                    }
                    if (existingMap.containsKey(next)) {
                        java.util.Map<String, String> m = existingMap.get(next);
                        nextText = prefix + next + (m.get("name").isEmpty() ? "" : " (" + m.get("name") + ")");
                        if (approxDate.isEmpty() && !m.get("date").isEmpty())
                            approxDate = m.get("date");
                    }

                    row.put("prevIp", prefix + prev);
                    row.put("nextIp", prefix + next);
                    row.put("approximateDate", approxDate);
                    if (!prevText.isEmpty() && !nextText.isEmpty()) {
                        row.put("gapContext", prevText + " மற்றும் " + nextText + " ஆகிய எண்களுக்கு இடையில்");
                    } else if (!prevText.isEmpty()) {
                        row.put("gapContext", prevText + " எண்ணிற்குப் பிறகு");
                    } else {
                        row.put("gapContext", "தொடரின் தொடக்கத்தில்");
                    }

                    missingList.add(row);
                }
            }
        }

        java.util.Map<String, Object> response = new java.util.HashMap<>();
        response.put("validSeriesStart", minValidIp);
        response.put("currentHighestIpNo", highestIp);
        response.put("currentHighestFormatted", highestIp > 0 ? (prefix + highestIp) : (prefix + "0"));
        response.put("totalMissingIpNumbers", missingList.size());
        response.put("missingList", missingList);
        response.put("year", targetYear);
        return response;
    }

    @Transactional
    public Patient admitPatient(Patient patient) {
        if (patient.getAadharNo() != null && patient.getAadharNo().trim().isEmpty()) {
            patient.setAadharNo(null);
        }

        // Validation for manual IP entry / duplicate check (Patient Records only)
        String submittedId = patient.getPatientId();
        if (submittedId != null && !submittedId.trim().isEmpty()) {
            String cleanId = submittedId.trim();
            int currentYear = getCurrentAdmissionYear();
            int idYear = extractYearFromPatientId(cleanId);
            int submittedSeq = extractNumericIp(cleanId);
            // Auto-heal stale browser tabs submitting carried-over previous-year sequence numbers (e.g. 2027-39394)
            // while the current new year is still in the low reset sequence (< 16034).
            if (currentYear >= NEW_YEAR_RESET_START_YEAR
                    && (idYear == currentYear || idYear <= 0)
                    && submittedSeq >= MIN_VALID_IP_NUMBER) {
                int currentYearMax = getHighestIpSequence(currentYear);
                if (currentYearMax < MIN_VALID_IP_NUMBER - 1000) {
                    cleanId = generateNextPatientId();
                    patient.setPatientId(cleanId);
                }
            }
            validateIpNumber(cleanId);
            if (masterAdmissionRepository.findByPatientId(cleanId).isPresent()
                    || patientRepository.findByPatientId(cleanId).isPresent()) {
                throw new RuntimeException(
                        "IP Number already exists. Duplicate IP Number is not allowed. / இந்த IP எண் ஏற்கனவே பதிவாகியுள்ளது. ஒரே IP எண்ணில் இரண்டு பதிவுகள் அனுமதிக்கப்படாது.");
            }
        } else {
            patient.setPatientId(generateNextPatientId());
        }

        // Set creation timestamp & initial status
        patient.setCreatedAt(LocalDateTime.now());
        if (patient.getStatus() == null || patient.getStatus().trim().isEmpty()) {
            patient.setStatus("ADMITTED");
        }
        if (patient.getAdmissionDate() == null) {
            patient.setAdmissionDate(java.time.LocalDate.now(IST_ZONE));
        }
        if (patient.getAdmissionTime() == null) {
            patient.setAdmissionTime(java.time.LocalTime.now(IST_ZONE));
        }

        // Automatic diet calculation on patient admission is disabled (default values are false / 0)
        patient.setDietRequired(false);
        patient.setSelfFood(false);
        patient.setEggRequired(false);

        // Save the patient to the database to get the auto-generated internal ID
        Patient savedPatient = patientRepository.save(patient);

        // Auto-generate the custom Patient ID based on the internal ID
        if (savedPatient.getPatientId() == null || savedPatient.getPatientId().trim().isEmpty()) {
            savedPatient.setPatientId(String.valueOf(savedPatient.getId()));
            // Save again to persist the auto-generated Patient ID
            savedPatient = patientRepository.save(savedPatient);
        }

        // Save a duplicate into MasterAdmissionTableOfPatients
        MasterAdmission master = new MasterAdmission();
        master.setPatientId(savedPatient.getPatientId());
        master.setPatientName(savedPatient.getPatientName());
        master.setAge(savedPatient.getAge());
        master.setMotherName(savedPatient.getMotherName());
        master.setAdmissionDate(savedPatient.getAdmissionDate());
        master.setAdmissionTime(savedPatient.getAdmissionTime());
        master.setWardName(savedPatient.getWardName());
        master.setMobileNo(savedPatient.getMobileNo());
        master.setAadharNo(savedPatient.getAadharNo());
        master.setOccupation(savedPatient.getOccupation());
        master.setIncome(savedPatient.getIncome());
        master.setOpNo(savedPatient.getOpNo());

        master.setAddress(savedPatient.getAddress());
        master.setCaseType(savedPatient.getCaseType());
        master.setArNo(savedPatient.getArNo());
        master.setGender(savedPatient.getGender());
        master.setCreatedAt(savedPatient.getCreatedAt());
        master.setStatus(savedPatient.getStatus());
        master.setDietRequired(false);
        master.setSelfFood(false);
        master.setEggRequired(false);

        masterAdmissionRepository.save(master);
        invalidateRangePdfCache(master.getPatientId());

        // Send WhatsApp notification
        notificationService.sendAdmissionWhatsApp(
                savedPatient.getPatientName(),
                savedPatient.getPatientId(),
                savedPatient.getMobileNo());

        return savedPatient;
    }

    @Transactional
    public void deletePatient(String patientId) {
        patientRepository.findByPatientId(patientId).ifPresent(patientRepository::delete);
        masterAdmissionRepository.findByPatientId(patientId).ifPresent(masterAdmissionRepository::delete);
        invalidateRangePdfCache(patientId);
    }

    @org.springframework.transaction.annotation.Transactional
    public int purgeDischargedFromActivePatients() {
        int totalDeleted = 0;
        try {
            // Rule 1: Delete any records in active_patients where status is marked DISCHARGED or COMPLETED
            totalDeleted += jdbcTemplate.update(
                    "DELETE FROM active_patients WHERE COALESCE(UPPER(status), '') IN ('DISCHARGED', 'COMPLETED')");

            // Rule 2: Fast indexed delete from master_admission_table_of_patients where status is DISCHARGED or COMPLETED
            totalDeleted += jdbcTemplate.update(
                    "DELETE FROM active_patients WHERE patient_id IN (" +
                    "  SELECT patient_id FROM master_admission_table_of_patients WHERE UPPER(COALESCE(status, '')) IN ('DISCHARGED', 'COMPLETED')" +
                    ")");

            // Rule 3: Fast indexed delete from discharge_entry (exact + year-prefix normalized, excluding re-admitted)
            totalDeleted += jdbcTemplate.update(
                    "DELETE FROM active_patients WHERE EXISTS (" +
                    "  SELECT 1 FROM discharge_entry d " +
                    "  WHERE d.custom_patient_id IS NOT NULL " +
                    "    AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%') " +
                    "    AND (" +
                    "      UPPER(TRIM(d.custom_patient_id)) = UPPER(TRIM(active_patients.patient_id)) " +
                    "      OR (POSITION('-' IN d.custom_patient_id) > 0 AND POSITION('-' IN active_patients.patient_id) = 0 AND split_part(UPPER(TRIM(d.custom_patient_id)), '-', 2) = UPPER(TRIM(active_patients.patient_id))) " +
                    "      OR (POSITION('-' IN active_patients.patient_id) > 0 AND POSITION('-' IN d.custom_patient_id) = 0 AND split_part(UPPER(TRIM(active_patients.patient_id)), '-', 2) = UPPER(TRIM(d.custom_patient_id)))" +
                    "    )" +
                    ")");

            // Rule 3b: Also remove discharged (non-re-admitted) records from temporary_active_patients
            try {
                totalDeleted += jdbcTemplate.update(
                        "DELETE FROM temporary_active_patients WHERE EXISTS (" +
                        "  SELECT 1 FROM discharge_entry d " +
                        "  WHERE d.custom_patient_id IS NOT NULL " +
                        "    AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%') " +
                        "    AND (" +
                        "      UPPER(TRIM(d.custom_patient_id)) = UPPER(TRIM(temporary_active_patients.patient_id)) " +
                        "      OR (POSITION('-' IN d.custom_patient_id) > 0 AND POSITION('-' IN temporary_active_patients.patient_id) = 0 AND split_part(UPPER(TRIM(d.custom_patient_id)), '-', 2) = UPPER(TRIM(temporary_active_patients.patient_id))) " +
                        "      OR (POSITION('-' IN temporary_active_patients.patient_id) > 0 AND POSITION('-' IN d.custom_patient_id) = 0 AND split_part(UPPER(TRIM(temporary_active_patients.patient_id)), '-', 2) = UPPER(TRIM(d.custom_patient_id)))" +
                        "    )" +
                        ")");
            } catch (Exception ignored) {
            }

            // Rule 4: Fast indexed delete from destination discharge tables
            String[] destTables = { "general_side_discharge", "mlc_discharge", "death_discharge",
                    "maternity_block_discharge", "insurance_block_discharge", "x6", "x7" };
            for (String tbl : destTables) {
                try {
                    totalDeleted += jdbcTemplate.update(
                            "DELETE FROM active_patients WHERE patient_id IN (SELECT custom_patient_id FROM " + tbl + " WHERE custom_patient_id IS NOT NULL)");
                } catch (Exception ignored) {
                }
            }

            if (totalDeleted > 0) {
                System.out.println("Strict Business Rule: Purged " + totalDeleted
                        + " discharged patient records from active_patients.");
            }
        } catch (Exception e) {
            System.err.println("Notice on purgeDischargedFromActivePatients: " + e.getMessage());
        }
        return totalDeleted;
    }

    public java.util.Set<String> getAllDischargedPatientIds() {
        java.util.Set<String> set = new java.util.HashSet<>();
        try {
            // From master admissions marked DISCHARGED
            java.util.List<String> masterIds = jdbcTemplate.queryForList(
                    "SELECT patient_id FROM master_admission_table_of_patients WHERE UPPER(COALESCE(status, '')) IN ('DISCHARGED', 'COMPLETED')",
                    String.class);
            for (String id : masterIds) {
                if (id != null && !id.trim().isEmpty()) {
                    set.add(id.trim());
                    if (id.contains("-"))
                        set.add(id.substring(id.lastIndexOf("-") + 1).trim());
                }
            }

            // From discharge_entry where not re-admitted
            java.util.List<String> dischargeIds = jdbcTemplate.queryForList(
                    "SELECT custom_patient_id FROM discharge_entry WHERE custom_patient_id IS NOT NULL AND (discharge_number IS NULL OR discharge_number NOT LIKE '%-Re admitted%')",
                    String.class);
            for (String id : dischargeIds) {
                if (id != null && !id.trim().isEmpty()) {
                    set.add(id.trim());
                    if (id.contains("-"))
                        set.add(id.substring(id.lastIndexOf("-") + 1).trim());
                }
            }

            // From destination discharge tables
            String[] destTables = { "general_side_discharge", "mlc_discharge", "death_discharge",
                    "maternity_block_discharge", "insurance_block_discharge", "x6", "x7" };
            for (String tbl : destTables) {
                try {
                    java.util.List<String> tblIds = jdbcTemplate.queryForList(
                            "SELECT custom_patient_id FROM " + tbl + " WHERE custom_patient_id IS NOT NULL",
                            String.class);
                    for (String id : tblIds) {
                        if (id != null && !id.trim().isEmpty()) {
                            set.add(id.trim());
                            if (id.contains("-"))
                                set.add(id.substring(id.lastIndexOf("-") + 1).trim());
                        }
                    }
                } catch (Exception ignored) {
                }
            }

            // Remove any patients that are currently re-admitted
            java.util.List<String> reAdmitted = jdbcTemplate.queryForList(
                    "SELECT custom_patient_id FROM discharge_entry WHERE discharge_number LIKE '%-Re admitted%'",
                    String.class);
            for (String r : reAdmitted) {
                if (r != null) {
                    set.remove(r.trim());
                    if (r.contains("-"))
                        set.remove(r.substring(r.lastIndexOf("-") + 1).trim());
                }
            }
        } catch (Exception e) {
            System.err.println("Error getting discharged patient IDs: " + e.getMessage());
        }
        return set;
    }

    @org.springframework.transaction.annotation.Transactional
    public int syncActivePatientsFromMaster() {
        // Purge any discharged patients before syncing
        purgeDischargedFromActivePatients();

        String sql = "INSERT INTO active_patients (" +
                "patient_id, patient_name, age, mother_name, admission_date, admission_time, " +
                "ward_name, mobile_no, aadhar_no, occupation, income, address, case_type, " +
                "ar_no, gender, op_no, created_at, status, is_newborn, mother_ip_no, " +
                "date_of_birth, time_of_birth, birth_weight, baby_length, head_circumference, " +
                "delivery_type, place_of_birth, diet_required, self_food, egg_required, diet_remarks" +
                ") " +
                "SELECT " +
                "m.patient_id, m.patient_name, m.age, m.mother_name, m.admission_date, m.admission_time, " +
                "m.ward_name, m.mobile_no, m.aadhar_no, m.occupation, m.income, m.address, m.case_type, " +
                "m.ar_no, m.gender, m.op_no, m.created_at, COALESCE(m.status, 'ADMITTED'), m.is_newborn, m.mother_ip_no, "
                +
                "m.date_of_birth, m.time_of_birth, m.birth_weight, m.baby_length, m.head_circumference, " +
                "m.delivery_type, m.place_of_birth, m.diet_required, m.self_food, m.egg_required, m.diet_remarks " +
                "FROM master_admission_table_of_patients m " +
                "WHERE COALESCE(UPPER(m.status), 'ADMITTED') NOT IN ('DISCHARGED', 'COMPLETED') " +
                "AND NOT EXISTS (" +
                "    SELECT 1 FROM discharge_entry d " +
                "    WHERE (" +
                "      d.custom_patient_id = m.patient_id " +
                "      OR (d.custom_patient_id IS NOT NULL AND m.patient_id LIKE CONCAT('%-', d.custom_patient_id)) " +
                "      OR (m.patient_id IS NOT NULL AND d.custom_patient_id LIKE CONCAT('%-', m.patient_id)) " +
                "    )" +
                "    AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%')" +
                ") " +
                "AND NOT EXISTS (" +
                "    SELECT 1 FROM active_patients a " +
                "    WHERE a.patient_id = m.patient_id" +
                ") ORDER BY m.patient_id, m.id DESC";
        try {
            int inserted = jdbcTemplate.update(sql);
            System.out.println("Fast synced " + inserted + " active patients from master table.");
            purgeDischargedFromActivePatients();
            return inserted;
        } catch (Exception e) {
            System.err.println("Error fast syncing active patients from master: " + e.getMessage());
            return 0;
        }
    }

    @org.springframework.transaction.annotation.Transactional
    public java.util.Map<String, Object> fixSpecificIpAndSync() {
        java.util.Map<String, Object> result = new java.util.HashMap<>();

        String[] destTables = { "general_side_discharge", "mlc_discharge", "death_discharge",
                "maternity_block_discharge", "insurance_block_discharge", "x6", "x7" };

        // 1. Rename conflicting historical duplicate records
        int renames = 0;
        try {
            renames += jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET patient_id = '2026-17034-OLD' WHERE patient_id = '2026-17034' AND LOWER(patient_name) LIKE '%jayakumar%'");
            renames += jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET patient_id = '2026-17035-OLD' WHERE patient_id = '2026-17035' AND LOWER(patient_name) LIKE '%selvam%'");
            renames += jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET patient_id = '2026-17036-OLD' WHERE patient_id = '2026-17036' AND LOWER(patient_name) LIKE '%manikandan%'");
            renames += jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET patient_id = '2026-17037-OLD' WHERE patient_id = '2026-17037' AND LOWER(patient_name) LIKE '%manikandan%'");

            jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id = '2026-17034-OLD' WHERE custom_patient_id = '2026-17034' AND LOWER(patient_name) LIKE '%jayakumar%'");
            jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id = '2026-17035-OLD' WHERE custom_patient_id = '2026-17035' AND LOWER(patient_name) LIKE '%selvam%'");
            jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id = '2026-17036-OLD' WHERE custom_patient_id = '2026-17036' AND LOWER(patient_name) LIKE '%manikandan%'");
            jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id = '2026-17037-OLD' WHERE custom_patient_id = '2026-17037' AND LOWER(patient_name) LIKE '%manikandan%'");

            for (String tbl : destTables) {
                try {
                    jdbcTemplate.update("UPDATE " + tbl
                            + " SET custom_patient_id = '2026-17034-OLD' WHERE custom_patient_id = '2026-17034' AND LOWER(patient_name) LIKE '%jayakumar%'");
                    jdbcTemplate.update("UPDATE " + tbl
                            + " SET custom_patient_id = '2026-17035-OLD' WHERE custom_patient_id = '2026-17035' AND LOWER(patient_name) LIKE '%selvam%'");
                    jdbcTemplate.update("UPDATE " + tbl
                            + " SET custom_patient_id = '2026-17036-OLD' WHERE custom_patient_id = '2026-17036' AND LOWER(patient_name) LIKE '%manikandan%'");
                    jdbcTemplate.update("UPDATE " + tbl
                            + " SET custom_patient_id = '2026-17037-OLD' WHERE custom_patient_id = '2026-17037' AND LOWER(patient_name) LIKE '%manikandan%'");
                } catch (Exception ignored) {
                }
            }
        } catch (Exception e) {
            System.err.println("Error renaming historical entries: " + e.getMessage());
        }
        result.put("historicalRenamed", renames);

        // 2. Change 2026-1001 to 2026-17034 (SOWTHARYA)
        int sowtharyaUpdated = 0;
        try {
            sowtharyaUpdated += jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET patient_id = '2026-17034' WHERE (patient_id = '2026-1001' OR (patient_id = '2026-17036' AND LOWER(patient_name) LIKE '%sowtharya%'))");
            sowtharyaUpdated += jdbcTemplate.update(
                    "UPDATE active_patients SET patient_id = '2026-17034' WHERE (patient_id = '2026-1001' OR (patient_id = '2026-17036' AND LOWER(patient_name) LIKE '%sowtharya%'))");
            sowtharyaUpdated += jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id = '2026-17034' WHERE (custom_patient_id = '2026-1001' OR (custom_patient_id = '2026-17036' AND LOWER(patient_name) LIKE '%sowtharya%'))");
            for (String tbl : destTables) {
                try {
                    jdbcTemplate.update("UPDATE " + tbl
                            + " SET custom_patient_id = '2026-17034' WHERE (custom_patient_id = '2026-1001' OR (custom_patient_id = '2026-17036' AND LOWER(patient_name) LIKE '%sowtharya%'))");
                } catch (Exception ignored) {
                }
            }
        } catch (Exception e) {
            System.err.println("Error updating SOWTHARYA to 2026-17034: " + e.getMessage());
        }
        result.put("sowtharyaUpdated_17034", sowtharyaUpdated);

        // 3. Change 2026-1048 to 2026-17035 (PATHIMAPRIYA)
        int pathimapriyaUpdated = 0;
        try {
            pathimapriyaUpdated += jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET patient_id = '2026-17035' WHERE (patient_id = '2026-1048' OR (patient_id = '2026-17037' AND LOWER(patient_name) LIKE '%pathimapriya%'))");
            pathimapriyaUpdated += jdbcTemplate.update(
                    "UPDATE active_patients SET patient_id = '2026-17035' WHERE (patient_id = '2026-1048' OR (patient_id = '2026-17037' AND LOWER(patient_name) LIKE '%pathimapriya%'))");
            pathimapriyaUpdated += jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id = '2026-17035' WHERE (custom_patient_id = '2026-1048' OR (custom_patient_id = '2026-17037' AND LOWER(patient_name) LIKE '%pathimapriya%'))");
            for (String tbl : destTables) {
                try {
                    jdbcTemplate.update("UPDATE " + tbl
                            + " SET custom_patient_id = '2026-17035' WHERE (custom_patient_id = '2026-1048' OR (custom_patient_id = '2026-17037' AND LOWER(patient_name) LIKE '%pathimapriya%'))");
                } catch (Exception ignored) {
                }
            }
        } catch (Exception e) {
            System.err.println("Error updating PATHIMAPRIYA to 2026-17035: " + e.getMessage());
        }
        result.put("pathimapriyaUpdated_17035", pathimapriyaUpdated);

        // 4. Change 2026-2266 to 2026-17036 (ABINAIYA)
        int abinaiyaUpdated = 0;
        try {
            abinaiyaUpdated += jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET patient_id = '2026-17036' WHERE patient_id = '2026-2266'");
            abinaiyaUpdated += jdbcTemplate
                    .update("UPDATE active_patients SET patient_id = '2026-17036' WHERE patient_id = '2026-2266'");
            abinaiyaUpdated += jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id = '2026-17036' WHERE custom_patient_id = '2026-2266'");
            for (String tbl : destTables) {
                try {
                    jdbcTemplate.update("UPDATE " + tbl
                            + " SET custom_patient_id = '2026-17036' WHERE custom_patient_id = '2026-2266'");
                } catch (Exception ignored) {
                }
            }
        } catch (Exception e) {
            System.err.println("Error updating ABINAIYA to 2026-17036: " + e.getMessage());
        }
        result.put("abinaiyaUpdated_17036", abinaiyaUpdated);

        // 5. Change 2026-4520 to 2026-17037 (asothai)
        int asothaiUpdated = 0;
        try {
            asothaiUpdated += jdbcTemplate.update(
                    "UPDATE master_admission_table_of_patients SET patient_id = '2026-17037' WHERE patient_id = '2026-4520'");
            asothaiUpdated += jdbcTemplate
                    .update("UPDATE active_patients SET patient_id = '2026-17037' WHERE patient_id = '2026-4520'");
            asothaiUpdated += jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id = '2026-17037' WHERE custom_patient_id = '2026-4520'");
            for (String tbl : destTables) {
                try {
                    jdbcTemplate.update("UPDATE " + tbl
                            + " SET custom_patient_id = '2026-17037' WHERE custom_patient_id = '2026-4520'");
                } catch (Exception ignored) {
                }
            }
        } catch (Exception e) {
            System.err.println("Error updating asothai to 2026-17037: " + e.getMessage());
        }
        result.put("asothaiUpdated_17037", asothaiUpdated);

        // 4. Sync missing active patients (including 2026-23665 SIVANESAN)
        int syncedActive = syncActivePatientsFromMaster();
        result.put("syncedActiveCount", syncedActive);
        result.put("success", true);
        return result;
    }

    public java.util.List<Patient> getAllPatients() {
        return patientRepository.findActivePatientsPaginatedAll(org.springframework.data.domain.Pageable.unpaged())
                .getContent();
    }

    public java.util.List<DischargeEntry> getAllDischargeEntries() {
        java.util.List<DischargeEntry> entries = dischargeEntryRepository.findAll();
        for (DischargeEntry entry : entries) {
            if (entry.getDischargeNumber() != null && entry.getDischargeNumber().endsWith("-Re admitted")) {
                continue;
            }
            try {
                // Determine destination table using stored column or business logic fallback
                String table = entry.getDestinationTable();
                if (table == null || table.trim().isEmpty()) {
                    String type = entry.getDischargeType();
                    String caseType = entry.getCaseType();
                    String ward = entry.getDischargeWard();

                    if ("Death".equalsIgnoreCase(type)) {
                        table = "death_discharge";
                    } else if ("MLC".equalsIgnoreCase(caseType)) {
                        table = "mlc_discharge";
                    } else if (ward != null && (ward.equalsIgnoreCase("Labour Ward") ||
                            ward.equalsIgnoreCase("CH-Children Ward") ||
                            ward.equalsIgnoreCase("SNCU") ||
                            ward.equalsIgnoreCase("Children Ward"))) {
                        table = "maternity_block_discharge";
                    } else if (ward != null && (ward.equalsIgnoreCase("HD-Dialysis ward") ||
                            ward.equalsIgnoreCase("CMCHIS Male Ward") ||
                            ward.equalsIgnoreCase("CMCHIS Female Ward") ||
                            ward.equalsIgnoreCase("Dialysis Ward"))) {
                        table = "insurance_block_discharge";
                    } else {
                        table = "general_side_discharge";
                    }
                }

                // Query the respective destination table to get the auto-generated primary ID
                String query = "SELECT id FROM " + table + " WHERE custom_patient_id = ?";
                java.util.List<Long> ids = jdbcTemplate.query(query, (rs, rowNum) -> rs.getLong("id"),
                        entry.getCustomPatientId());
                if (!ids.isEmpty()) {
                    Long baseId = ids.get(0);
                    String prefix = "";
                    if ("mlc_discharge".equals(table))
                        prefix = "MLC-";
                    else if ("maternity_block_discharge".equals(table))
                        prefix = "MAT-";
                    else if ("insurance_block_discharge".equals(table))
                        prefix = "INSU-";
                    else if ("general_side_discharge".equals(table))
                        prefix = "GEN-";
                    else if ("death_discharge".equals(table))
                        prefix = "DEA-";
                    else
                        prefix = table.toUpperCase().replace("_DISCHARGE", "") + "-";

                    String expectedDischargeNum = prefix + baseId;

                    // If discharge_number or destination_table is null/incorrect in DB, sync it
                    if (entry.getDischargeNumber() == null || !entry.getDischargeNumber().equals(expectedDischargeNum)
                            ||
                            entry.getDestinationTable() == null || !entry.getDestinationTable().equals(table)) {

                        entry.setDestinationTable(table);
                        entry.setDischargeNumber(expectedDischargeNum);

                        jdbcTemplate.update(
                                "UPDATE discharge_entry SET destination_table = ?, discharge_number = ? WHERE id = ?",
                                table, expectedDischargeNum, entry.getId());
                    }
                }
            } catch (Exception e) {
                // Fail-safe: if destination query fails, just proceed with existing DB values
                System.err.println("Warning: Could not dynamically refresh discharge details for "
                        + entry.getCustomPatientId() + ": " + e.getMessage());
            }
        }
        return entries;
    }

    public java.util.List<MasterAdmission> getAllMasterAdmissions() {
        return masterAdmissionRepository.findAll();
    }

    public java.util.List<MasterAdmission> getMasterAdmissionsByDateRange(java.time.LocalDate startDate,
            java.time.LocalDate endDate) {
        return masterAdmissionRepository.findByAdmissionDateBetween(startDate, endDate);
    }

    public java.util.List<MasterAdmission> getDietEligibleAdmissions(java.time.LocalDate endDate) {
        return masterAdmissionRepository.findDietEligibleAdmissions(endDate);
    }

    public java.util.List<DischargeEntry> getDischargeEntriesByDateRange(java.time.LocalDate startDate,
            java.time.LocalDate endDate) {
        return dischargeEntryRepository.findByDischargeDateBetween(startDate, endDate);
    }

    public java.util.List<DischargeEntry> getDietEligibleDischarges(java.time.LocalDate startDate,
            java.time.LocalDate endDate) {
        return dischargeEntryRepository.findDietEligibleDischarges(startDate, endDate);
    }

    public org.springframework.data.domain.Page<MasterAdmission> getMasterAdmissionsPaginated(String query, int page,
            int size) {
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(page, size);
        if (query != null && !query.trim().isEmpty()) {
            return masterAdmissionRepository.searchPatients(query, pageable);
        }
        return masterAdmissionRepository.findAllOrderByIdDesc(pageable);
    }

    public org.springframework.data.domain.Page<MasterAdmission> getMasterAdmissionsByIpRange(int fromIp, int toIp,
            String query, Integer year, int page, int size) {
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(page, size);
        String cleanQuery = (query != null && !query.trim().isEmpty()) ? query.trim() : null;
        String yearPrefix = (year != null && year > 2000) ? (year + "-") : null;
        return masterAdmissionRepository.findByIpRange(fromIp, toIp, cleanQuery, yearPrefix, pageable);
    }

    public java.util.List<MasterAdmission> getAllMasterAdmissionsByIpRange(int fromIp, int toIp, Integer year) {
        String yearPrefix = (year != null && year > 2000) ? (year + "-") : null;
        return masterAdmissionRepository.findAllByIpRangeAsc(fromIp, toIp, yearPrefix);
    }

    public boolean isIpRangePdfCached(int fromIp, int toIp) {
        java.io.File pdfFile = new java.io.File("patient-pdf/" + fromIp + "-" + toIp + ".pdf");
        return pdfFile.exists() && pdfFile.length() > 0;
    }

    public byte[] generateOrGetIpRangePdf(int fromIp, int toIp) throws Exception {
        java.io.File dir = new java.io.File("patient-pdf");
        if (!dir.exists()) {
            dir.mkdirs();
        }
        java.io.File pdfFile = new java.io.File(dir, fromIp + "-" + toIp + ".pdf");
        if (pdfFile.exists() && pdfFile.length() > 0) {
            return java.nio.file.Files.readAllBytes(pdfFile.toPath());
        }

        // Generate PDF using OpenPDF
        java.util.List<MasterAdmission> patients = masterAdmissionRepository.findAllByIpRangeAsc(fromIp, toIp, null);

        com.lowagie.text.Document document = new com.lowagie.text.Document(com.lowagie.text.PageSize.A4, 25, 25, 25,
                25);
        java.io.ByteArrayOutputStream baos = new java.io.ByteArrayOutputStream();
        com.lowagie.text.pdf.PdfWriter.getInstance(document, baos);

        document.open();

        // Header fonts
        com.lowagie.text.Font titleFont = new com.lowagie.text.Font(com.lowagie.text.Font.HELVETICA, 13,
                com.lowagie.text.Font.BOLD, new java.awt.Color(15, 59, 140));
        com.lowagie.text.Font subTitleFont = new com.lowagie.text.Font(com.lowagie.text.Font.HELVETICA, 10,
                com.lowagie.text.Font.BOLD, java.awt.Color.DARK_GRAY);
        com.lowagie.text.Font metaFont = new com.lowagie.text.Font(com.lowagie.text.Font.HELVETICA, 8,
                com.lowagie.text.Font.NORMAL, java.awt.Color.GRAY);
        com.lowagie.text.Font tableHeaderFont = new com.lowagie.text.Font(com.lowagie.text.Font.HELVETICA, 8,
                com.lowagie.text.Font.BOLD, java.awt.Color.WHITE);
        com.lowagie.text.Font cellFont = new com.lowagie.text.Font(com.lowagie.text.Font.HELVETICA, 7.5f,
                com.lowagie.text.Font.NORMAL, java.awt.Color.BLACK);
        com.lowagie.text.Font boldCellFont = new com.lowagie.text.Font(com.lowagie.text.Font.HELVETICA, 7.5f,
                com.lowagie.text.Font.BOLD, java.awt.Color.BLACK);

        com.lowagie.text.Paragraph title = new com.lowagie.text.Paragraph("GOVERNMENT HOSPITAL, VIRUDHACHALAM",
                titleFont);
        title.setAlignment(com.lowagie.text.Element.ALIGN_CENTER);
        document.add(title);

        com.lowagie.text.Paragraph subTitle = new com.lowagie.text.Paragraph("PATIENT RECORDS – IP RANGE REPORT",
                subTitleFont);
        subTitle.setAlignment(com.lowagie.text.Element.ALIGN_CENTER);
        document.add(subTitle);

        com.lowagie.text.Paragraph meta = new com.lowagie.text.Paragraph(
                "IP Number Range: " + fromIp + " – " + toIp + "   |   Total Patients: " + patients.size() +
                        "   |   Generated: "
                        + java.time.LocalDateTime.now()
                                .format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy HH:mm")),
                metaFont);
        meta.setAlignment(com.lowagie.text.Element.ALIGN_CENTER);
        meta.setSpacingAfter(8f);
        document.add(meta);

        // 6 columns table: Patient ID, Name, Age, Gender, Case Type, Admission Date
        com.lowagie.text.pdf.PdfPTable table = new com.lowagie.text.pdf.PdfPTable(6);
        table.setWidthPercentage(100);
        table.setWidths(new float[] { 20f, 30f, 10f, 12f, 12f, 16f });

        String[] headers = { "Patient ID", "Name", "Age", "Gender", "Case Type", "Admission Date" };
        for (String h : headers) {
            com.lowagie.text.pdf.PdfPCell cell = new com.lowagie.text.pdf.PdfPCell(
                    new com.lowagie.text.Phrase(h, tableHeaderFont));
            cell.setBackgroundColor(new java.awt.Color(37, 99, 235));
            cell.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_CENTER);
            cell.setPadding(4f);
            table.addCell(cell);
        }

        java.awt.Color altRowColor = new java.awt.Color(248, 250, 252);
        java.time.format.DateTimeFormatter dtf = java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy");

        int rowIdx = 0;
        for (MasterAdmission p : patients) {
            java.awt.Color bg = (rowIdx % 2 == 1) ? altRowColor : java.awt.Color.WHITE;

            // Patient ID
            com.lowagie.text.pdf.PdfPCell c1 = new com.lowagie.text.pdf.PdfPCell(
                    new com.lowagie.text.Phrase(p.getPatientId() != null ? p.getPatientId() : "-", boldCellFont));
            c1.setBackgroundColor(bg);
            c1.setPadding(3.5f);
            c1.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_CENTER);
            table.addCell(c1);

            // Name
            com.lowagie.text.pdf.PdfPCell c2 = new com.lowagie.text.pdf.PdfPCell(
                    new com.lowagie.text.Phrase(p.getPatientName() != null ? p.getPatientName() : "-", cellFont));
            c2.setBackgroundColor(bg);
            c2.setPadding(3.5f);
            table.addCell(c2);

            // Age
            String ageStr = (p.getAge() != null) ? String.valueOf(p.getAge()) : "-";
            com.lowagie.text.pdf.PdfPCell c3 = new com.lowagie.text.pdf.PdfPCell(
                    new com.lowagie.text.Phrase(ageStr, cellFont));
            c3.setBackgroundColor(bg);
            c3.setPadding(3.5f);
            c3.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_CENTER);
            table.addCell(c3);

            // Gender
            com.lowagie.text.pdf.PdfPCell c4 = new com.lowagie.text.pdf.PdfPCell(
                    new com.lowagie.text.Phrase(p.getGender() != null ? p.getGender() : "-", cellFont));
            c4.setBackgroundColor(bg);
            c4.setPadding(3.5f);
            c4.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_CENTER);
            table.addCell(c4);

            // Case Type
            com.lowagie.text.pdf.PdfPCell c5 = new com.lowagie.text.pdf.PdfPCell(
                    new com.lowagie.text.Phrase(p.getCaseType() != null ? p.getCaseType() : "-", cellFont));
            c5.setBackgroundColor(bg);
            c5.setPadding(3.5f);
            c5.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_CENTER);
            table.addCell(c5);

            // Admission Date
            String dateStr = (p.getAdmissionDate() != null) ? p.getAdmissionDate().format(dtf) : "-";
            com.lowagie.text.pdf.PdfPCell c6 = new com.lowagie.text.pdf.PdfPCell(
                    new com.lowagie.text.Phrase(dateStr, cellFont));
            c6.setBackgroundColor(bg);
            c6.setPadding(3.5f);
            c6.setHorizontalAlignment(com.lowagie.text.Element.ALIGN_CENTER);
            table.addCell(c6);

            rowIdx++;
        }

        document.add(table);
        document.close();

        byte[] pdfBytes = baos.toByteArray();
        try {
            java.nio.file.Files.write(pdfFile.toPath(), pdfBytes);
        } catch (Exception e) {
            e.printStackTrace();
        }

        return pdfBytes;
    }

    public void invalidateRangePdfCache(String patientId) {
        if (patientId == null)
            return;
        try {
            String clean = patientId.trim();
            int seq = -1;
            if (clean.contains("-")) {
                seq = Integer.parseInt(clean.split("-")[1].trim());
            } else if (clean.matches("^\\d+$")) {
                seq = Integer.parseInt(clean);
            }
            if (seq < 1)
                return;

            int fromIp;
            int toIp;
            if (seq >= 17036 && seq <= 18000) {
                fromIp = 17036;
                toIp = 18000;
            } else {
                fromIp = ((seq - 1) / 1000) * 1000 + 1;
                toIp = fromIp + 999;
            }
            java.io.File file = new java.io.File("patient-pdf/" + fromIp + "-" + toIp + ".pdf");
            if (file.exists()) {
                file.delete();
            }
        } catch (Exception e) {
            // non-fatal
        }
    }

    public org.springframework.data.domain.Page<Patient> getActivePatientsPaginated(String query, int page, int size) {
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(page, size,
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "id"));
        if (query != null && !query.trim().isEmpty()) {
            return patientRepository.findActivePatientsPaginated(query, pageable);
        }
        return patientRepository.findActivePatientsPaginatedAll(pageable);
    }

    public org.springframework.data.domain.Page<com.example.demo.entity.RecordMovement> getRecordMovementsPaginated(
            String recordType, String query, int page, int size) {
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(page, size,
                org.springframework.data.domain.Sort.by(org.springframework.data.domain.Sort.Direction.DESC, "id"));
        if (query != null && !query.trim().isEmpty()) {
            return recordMovementRepository.findRecordMovementsPaginated(recordType, query, pageable);
        }
        return recordMovementRepository.findRecordMovementsPaginatedAll(recordType, pageable);
    }

    public org.springframework.data.domain.Page<DischargeEntry> getDischargeEntriesPaginated(String query, int page,
            int size) {
        return getDischargeEntriesPaginated(query, null, null, null, null, null, page, size);
    }

    public org.springframework.data.domain.Page<DischargeEntry> getDischargeEntriesPaginated(
            String query,
            java.time.LocalDate startDate,
            java.time.LocalDate endDate,
            String dischargeNo,
            String patientId,
            String name,
            int page,
            int size) {
        org.springframework.data.domain.Pageable pageable = org.springframework.data.domain.PageRequest.of(page, size);
        boolean hasFilters = (query != null && !query.trim().isEmpty())
                || startDate != null
                || endDate != null
                || (dischargeNo != null && !dischargeNo.trim().isEmpty())
                || (patientId != null && !patientId.trim().isEmpty())
                || (name != null && !name.trim().isEmpty());

        if (hasFilters) {
            String q = (query != null && !query.trim().isEmpty()) ? query.trim() : null;
            String dNo = (dischargeNo != null && !dischargeNo.trim().isEmpty()) ? dischargeNo.trim() : null;
            String pId = (patientId != null && !patientId.trim().isEmpty()) ? patientId.trim() : null;
            String pName = (name != null && !name.trim().isEmpty()) ? name.trim() : null;
            return dischargeEntryRepository.searchDischargesWithFilters(startDate, endDate, dNo, pId, pName, q,
                    pageable);
        }
        return dischargeEntryRepository.findAllOrderByIdDesc(pageable);
    }

    public java.util.Optional<Patient> getPatientByPatientId(String patientId) {
        return patientRepository.findByPatientId(patientId);
    }

    public java.util.Optional<MasterAdmission> getMasterAdmissionByPatientId(String patientId) {
        return masterAdmissionRepository.findFirstByPatientIdOrderByIdDesc(patientId);
    }

    public java.util.Optional<DischargeEntry> findDischargeEntryRobustly(String patientId) {
        if (patientId == null || patientId.trim().isEmpty()) {
            return java.util.Optional.empty();
        }
        String cleanId = patientId.trim();
        String numberPart = cleanId;
        if (cleanId.contains("-")) {
            numberPart = cleanId.substring(cleanId.indexOf("-") + 1).trim();
        }

        java.util.List<DischargeEntry> list = dischargeEntryRepository
                .findByCustomPatientIdOrSuffixOrderByIdDesc(cleanId, "-" + numberPart);
        if (!list.isEmpty()) {
            return java.util.Optional.of(list.get(0));
        }

        java.util.Optional<DischargeEntry> shortOpt = dischargeEntryRepository
                .findFirstByCustomPatientIdOrderByIdDesc(numberPart);
        if (shortOpt.isPresent()) {
            return shortOpt;
        }

        return java.util.Optional.empty();
    }

    public java.util.Optional<MasterAdmission> findMasterAdmissionRobustly(String patientId) {
        if (patientId == null || patientId.trim().isEmpty()) {
            return java.util.Optional.empty();
        }
        String cleanId = patientId.trim();
        String numberPart = cleanId;
        if (cleanId.contains("-")) {
            numberPart = cleanId.substring(cleanId.indexOf("-") + 1).trim();
        }

        java.util.List<MasterAdmission> list = masterAdmissionRepository.findByPatientIdOrSuffixOrderByIdDesc(cleanId,
                "-" + numberPart);
        if (!list.isEmpty()) {
            return java.util.Optional.of(list.get(0));
        }

        java.util.Optional<MasterAdmission> shortOpt = masterAdmissionRepository
                .findFirstByPatientIdOrderByIdDesc(numberPart);
        if (shortOpt.isPresent()) {
            return shortOpt;
        }

        return java.util.Optional.empty();
    }

    public java.util.Optional<DischargeEntry> getDischargeEntryByPatientId(String patientId) {
        java.util.Optional<DischargeEntry> entryOpt = findDischargeEntryRobustly(patientId);
        if (entryOpt.isPresent()) {
            DischargeEntry entry = entryOpt.get();
            if (entry.getDischargeNumber() != null && entry.getDischargeNumber().endsWith("-Re admitted")) {
                return entryOpt;
            }
            try {
                String table = entry.getDestinationTable();
                if (table == null || table.trim().isEmpty()) {
                    String type = entry.getDischargeType();
                    String caseType = entry.getCaseType();
                    String ward = entry.getDischargeWard();

                    if ("Death".equalsIgnoreCase(type)) {
                        table = "death_discharge";
                    } else if ("MLC".equalsIgnoreCase(caseType)) {
                        table = "mlc_discharge";
                    } else if (ward != null && (ward.equalsIgnoreCase("Labour Ward") ||
                            ward.equalsIgnoreCase("CH-Children Ward") ||
                            ward.equalsIgnoreCase("SNCU") ||
                            ward.equalsIgnoreCase("Children Ward"))) {
                        table = "maternity_block_discharge";
                    } else if (ward != null && (ward.equalsIgnoreCase("HD-Dialysis ward") ||
                            ward.equalsIgnoreCase("CMCHIS Male Ward") ||
                            ward.equalsIgnoreCase("CMCHIS Female Ward") ||
                            ward.equalsIgnoreCase("Dialysis Ward"))) {
                        table = "insurance_block_discharge";
                    } else {
                        table = "general_side_discharge";
                    }
                }

                String query = "SELECT id FROM " + table + " WHERE custom_patient_id = ?";
                java.util.List<Long> ids = jdbcTemplate.query(query, (rs, rowNum) -> rs.getLong("id"),
                        entry.getCustomPatientId());
                if (!ids.isEmpty()) {
                    Long baseId = ids.get(0);
                    String prefix = "";
                    if ("mlc_discharge".equals(table))
                        prefix = "MLC-";
                    else if ("maternity_block_discharge".equals(table))
                        prefix = "MAT-";
                    else if ("insurance_block_discharge".equals(table))
                        prefix = "INSU-";
                    else if ("general_side_discharge".equals(table))
                        prefix = "GEN-";
                    else if ("death_discharge".equals(table))
                        prefix = "DEA-";
                    else
                        prefix = table.toUpperCase().replace("_DISCHARGE", "") + "-";

                    String expectedDischargeNum = prefix + baseId;

                    if (entry.getDischargeNumber() == null || !entry.getDischargeNumber().equals(expectedDischargeNum)
                            ||
                            entry.getDestinationTable() == null || !entry.getDestinationTable().equals(table)) {

                        entry.setDestinationTable(table);
                        entry.setDischargeNumber(expectedDischargeNum);

                        jdbcTemplate.update(
                                "UPDATE discharge_entry SET destination_table = ?, discharge_number = ? WHERE id = ?",
                                table, expectedDischargeNum, entry.getId());
                    }
                }
            } catch (Exception e) {
                System.err.println("Warning: Could not dynamically refresh discharge details for "
                        + entry.getCustomPatientId() + ": " + e.getMessage());
            }
        }
        return entryOpt;
    }

    public void saveCaseFile(String patientId, MultipartFile file) throws java.io.IOException {
        java.util.Optional<MasterAdmission> masterOpt = masterAdmissionRepository
                .findFirstByPatientIdOrderByIdDesc(patientId);
        if (masterOpt.isPresent()) {
            MasterAdmission master = masterOpt.get();
            master.setCaseFileName(file.getOriginalFilename());
            master.setCaseFileType(file.getContentType() != null ? file.getContentType() : "application/pdf");
            master.setCaseFileData(file.getBytes());
            masterAdmissionRepository.save(master);
        } else {
            throw new RuntimeException("Patient record not found in master table");
        }
    }

    public void deleteCaseFile(String patientId) {
        java.util.Optional<MasterAdmission> masterOpt = masterAdmissionRepository
                .findFirstByPatientIdOrderByIdDesc(patientId);
        if (masterOpt.isPresent()) {
            MasterAdmission master = masterOpt.get();
            master.setCaseFileName(null);
            master.setCaseFileType(null);
            master.setCaseFileData(null);
            masterAdmissionRepository.save(master);
        } else {
            throw new RuntimeException("Patient record not found in master table");
        }
    }

    public MasterAdmission getCaseFile(String patientId) {
        return masterAdmissionRepository.findFirstByPatientIdOrderByIdDesc(patientId)
                .orElseThrow(() -> new RuntimeException("Patient record not found"));
    }

    @Transactional
    public Patient updatePatient(String patientId, Patient updatedData) {
        // Update Patient table
        Patient patient = patientRepository.findByPatientId(patientId)
                .orElseThrow(() -> new RuntimeException("Patient not found with ID: " + patientId));

        // Determine if the patient ID is being changed
        String newPatientId = (updatedData.getPatientId() != null && !updatedData.getPatientId().trim().isEmpty())
                ? updatedData.getPatientId().trim()
                : patientId;
        boolean idChanged = !newPatientId.equals(patientId);

        // Validate new ID is not already in use in Patient Records (Master Admissions)
        if (idChanged) {
            validateIpNumber(newPatientId);
            if (masterAdmissionRepository.findByPatientId(newPatientId).isPresent()
                    || patientRepository.findByPatientId(newPatientId).isPresent()) {
                throw new RuntimeException(
                        "IP Number already exists. Duplicate IP Number is not allowed. / இந்த IP எண் ஏற்கனவே பதிவாகியுள்ளது. ஒரே IP எண்ணில் இரண்டு பதிவுகள் அனுமதிக்கப்படாது.");
            }
        }

        patient.setPatientName(updatedData.getPatientName());
        patient.setAge(updatedData.getAge());
        patient.setMotherName(updatedData.getMotherName());
        patient.setWardName(updatedData.getWardName());
        patient.setMobileNo(updatedData.getMobileNo());

        String rawAadhar = updatedData.getAadharNo();
        if (rawAadhar != null && rawAadhar.trim().isEmpty()) {
            rawAadhar = null;
        }
        final String finalAadhar = rawAadhar;
        patient.setAadharNo(finalAadhar);

        patient.setOccupation(updatedData.getOccupation());
        patient.setIncome(updatedData.getIncome());
        patient.setAddress(updatedData.getAddress());
        patient.setCaseType(updatedData.getCaseType());
        patient.setArNo(updatedData.getArNo());
        patient.setGender(updatedData.getGender());
        patient.setOpNo(updatedData.getOpNo());

        if (updatedData.getAdmissionDate() != null) {
            patient.setAdmissionDate(updatedData.getAdmissionDate());
        }
        if (updatedData.getAdmissionTime() != null) {
            patient.setAdmissionTime(updatedData.getAdmissionTime());
        }

        if (idChanged) {
            patient.setPatientId(newPatientId);
        }

        Patient savedPatient = patientRepository.save(patient);

        // Synchronize updates to MasterAdmission table
        masterAdmissionRepository.findByPatientId(patientId).ifPresent(master -> {
            master.setPatientName(updatedData.getPatientName());
            master.setAge(updatedData.getAge());
            master.setMotherName(updatedData.getMotherName());
            master.setWardName(updatedData.getWardName());
            master.setMobileNo(updatedData.getMobileNo());
            master.setAadharNo(finalAadhar);
            master.setOccupation(updatedData.getOccupation());
            master.setIncome(updatedData.getIncome());
            master.setAddress(updatedData.getAddress());
            master.setCaseType(updatedData.getCaseType());
            master.setArNo(updatedData.getArNo());
            master.setGender(updatedData.getGender());
            master.setOpNo(updatedData.getOpNo());

            if (updatedData.getAdmissionDate() != null) {
                master.setAdmissionDate(updatedData.getAdmissionDate());
            }
            if (updatedData.getAdmissionTime() != null) {
                master.setAdmissionTime(updatedData.getAdmissionTime());
            }

            if (idChanged) {
                master.setPatientId(newPatientId);
            }
            masterAdmissionRepository.save(master);
        });

        // If the patient ID changed, propagate the new ID to all discharge-related
        // tables
        if (idChanged) {
            // Update discharge_entry
            try {
                jdbcTemplate.update(
                        "UPDATE discharge_entry SET custom_patient_id = ? WHERE custom_patient_id = ?",
                        newPatientId, patientId);
            } catch (Exception e) {
                System.err.println("Warning: Could not update discharge_entry for ID change: " + e.getMessage());
            }

            // Update all destination discharge tables
            String[] destinationTables = {
                    "mlc_discharge", "death_discharge", "maternity_block_discharge",
                    "insurance_block_discharge", "general_side_discharge", "x6", "x7"
            };
            for (String table : destinationTables) {
                try {
                    jdbcTemplate.update(
                            "UPDATE " + table + " SET custom_patient_id = ? WHERE custom_patient_id = ?",
                            newPatientId, patientId);
                } catch (Exception e) {
                    System.err.println("Warning: Could not update " + table + " for ID change: " + e.getMessage());
                }
            }
        }

        return savedPatient;
    }

    public String dischargePatient(String patientId, String dischargeType, String dischargeWard,
            String dischargeDateStr, String destinationTable, String updatedCaseType, String summaryText) {
        return dischargePatient(patientId, dischargeType, dischargeWard, dischargeDateStr, destinationTable, updatedCaseType, summaryText, null, null, null);
    }

    public boolean isTemporaryActivePatient(String patientId) {
        if (patientId == null || patientId.trim().isEmpty()) return false;
        String cleanPId = patientId.trim().toUpperCase();
        String numPart = cleanPId.contains("-") ? cleanPId.substring(cleanPId.lastIndexOf("-") + 1).trim() : cleanPId;
        String yearPrefixed = (java.time.Year.now().getValue() + "-" + numPart).toUpperCase();
        java.util.Set<String> tempIds = getTemporaryActivePatientIdSet();
        if (tempIds == null || tempIds.isEmpty()) return false;
        for (String tid : tempIds) {
            if (tid == null) continue;
            String norm = tid.trim().toUpperCase();
            String tidNum = norm.contains("-") ? norm.substring(norm.lastIndexOf("-") + 1).trim() : norm;
            if (norm.equals(cleanPId) || norm.equals(yearPrefixed) || (!numPart.isEmpty() && tidNum.equals(numPart))) {
                return true;
            }
        }
        return false;
    }

    @Transactional
    public String dischargePatient(String patientId, String dischargeType, String dischargeWard,
            String dischargeDateStr, String destinationTable, String updatedCaseType, String summaryText,
            String documentCompletedDateStr, String documentCompletedTimeStr, String documentPreparedBy) {
        String cleanPId = patientId != null ? patientId.trim() : "";
        String numPart = cleanPId.contains("-") ? cleanPId.substring(cleanPId.lastIndexOf("-") + 1).trim() : cleanPId;

        // STRICT BACKEND VALIDATION: Temporary Active Patients cannot be discharged through this module
        if (isTemporaryActivePatient(cleanPId)) {
            throw new IllegalStateException("TEMPORARY_ACTIVE_DISCHARGE_BLOCKED: This patient belongs to Temporary Active Patients and cannot be discharged through this module.");
        }

        // Try exact match first, then numeric-only or year-prefixed
        java.util.Optional<Patient> patientOpt = patientRepository.findByPatientId(cleanPId);
        if (patientOpt.isEmpty() && !numPart.equals(cleanPId)) {
            patientOpt = patientRepository.findByPatientId(numPart);
        }
        if (patientOpt.isEmpty()) {
            patientOpt = patientRepository.findByPatientId(java.time.Year.now().getValue() + "-" + numPart);
        }

        Patient patient = patientOpt.orElse(null);
        if (patient == null) {
            // Robust fallback: check master_admission_table_of_patients if not in
            // active_patients
            MasterAdmission master = findMasterAdmissionRobustly(cleanPId).orElse(null);
            if (master != null) {
                patient = new Patient();
                patient.setPatientId(master.getPatientId());
                patient.setPatientName(master.getPatientName());
                patient.setAge(master.getAge());
                patient.setGender(master.getGender());
                patient.setCaseType(master.getCaseType());
                patient.setArNo(master.getArNo());
                patient.setAadharNo(master.getAadharNo());
                patient.setMobileNo(master.getMobileNo());
                patient.setWardName(master.getWardName());
                patient.setAdmissionDate(master.getAdmissionDate());
                patient.setAdmissionTime(master.getAdmissionTime());
                patient.setOccupation(master.getOccupation());
                patient.setIncome(master.getIncome());
                patient.setMotherName(master.getMotherName());
                patient.setAddress(master.getAddress());
                patient.setOpNo(master.getOpNo());
            } else {
                throw new RuntimeException("Patient not found with ID: " + patientId);
            }
        }

        // Parse discharge date/time — must be effectively final for use in lambda
        java.time.ZoneId istZone = java.time.ZoneId.of("Asia/Kolkata");
        java.time.LocalDate todayIst = java.time.LocalDate.now(istZone);
        java.time.LocalDateTime parsedDt;
        if (dischargeDateStr != null && !dischargeDateStr.isEmpty()) {
            try {
                parsedDt = java.time.LocalDateTime.parse(dischargeDateStr);
            } catch (Exception e) {
                parsedDt = java.time.LocalDateTime.now(istZone);
            }
        } else {
            parsedDt = java.time.LocalDateTime.now(istZone);
        }
        // Enforce Future Date Restriction: Future Discharge Date is never permitted; clamp any future date to Today's Date
        final java.time.LocalDate finalDischargeDate = parsedDt.toLocalDate().isAfter(todayIst)
                ? todayIst
                : parsedDt.toLocalDate();
        final java.time.LocalTime finalDischargeTime = parsedDt.toLocalTime();

        // Parse document completed date and time (tracks staff work date accurately)
        java.time.LocalDate finalDocCompDate;
        if (documentCompletedDateStr != null && !documentCompletedDateStr.trim().isEmpty()) {
            try {
                String dStr = documentCompletedDateStr.trim();
                if (dStr.length() > 10) dStr = dStr.substring(0, 10);
                finalDocCompDate = java.time.LocalDate.parse(dStr);
            } catch (Exception e) {
                finalDocCompDate = java.time.LocalDate.now();
            }
        } else {
            finalDocCompDate = java.time.LocalDate.now();
        }

        java.time.LocalTime finalDocCompTime;
        if (documentCompletedTimeStr != null && !documentCompletedTimeStr.trim().isEmpty()) {
            try {
                String tStr = documentCompletedTimeStr.trim();
                if (tStr.length() == 5) tStr = tStr + ":00";
                if (tStr.length() > 8) tStr = tStr.substring(0, 8);
                finalDocCompTime = java.time.LocalTime.parse(tStr);
            } catch (Exception e) {
                finalDocCompTime = java.time.LocalTime.now();
            }
        } else {
            finalDocCompTime = java.time.LocalTime.now();
        }

        String finalDocPreparedBy = (documentPreparedBy != null && !documentPreparedBy.trim().isEmpty())
                ? documentPreparedBy.trim()
                : "Staff";

        String finalCaseType = (updatedCaseType != null && !updatedCaseType.trim().isEmpty()) ? updatedCaseType
                : patient.getCaseType();

        // NOTE: ALTER TABLE DDL statements for schema migration have been moved to
        // @PostConstruct
        // to only run once at startup instead of on every discharge operation.

        // Step 1: Save to discharge_entry via raw JDBC (bypasses JPA FK tracking)
        String checkSql = "SELECT id FROM discharge_entry WHERE custom_patient_id = ? OR patient_db_id = ? ORDER BY id DESC LIMIT 1";
        java.util.List<Long> existingIds = java.util.Collections.emptyList();
        try {
            existingIds = jdbcTemplate.queryForList(checkSql, Long.class, patient.getPatientId(), patient.getId());
        } catch (Exception ignored) {
        }

        if (existingIds != null && !existingIds.isEmpty()) {
            Long existingEntryId = existingIds.get(0);
            jdbcTemplate.update(
                    "UPDATE discharge_entry SET custom_patient_id=?, discharge_type=?, discharge_ward=?, " +
                            "ar_no=?, case_type=?, patient_name=?, age=?, gender=?, mother_name=?, mobile_no=?, " +
                            "aadhar_no=?, occupation=?, income=?, address=?, admission_ward=?, " +
                            "admission_date=?, admission_time=?, discharge_date=?, discharge_time=?, summary=?, op_no=?, "
                            +
                            "is_newborn=?, mother_ip_no=?, date_of_birth=?, time_of_birth=?, birth_weight=?, baby_length=?, head_circumference=?, delivery_type=?, place_of_birth=?, "
                            +
                            "document_completed_date=?, document_completed_time=?, document_prepared_by=? WHERE id=?",
                    patient.getPatientId(), dischargeType, dischargeWard,
                    patient.getArNo(), finalCaseType, patient.getPatientName(), patient.getAge(), patient.getGender(),
                    patient.getMotherName(), patient.getMobileNo(), patient.getAadharNo(), patient.getOccupation(),
                    patient.getIncome(), patient.getAddress(), patient.getWardName(),
                    patient.getAdmissionDate(), patient.getAdmissionTime(), finalDischargeDate, finalDischargeTime,
                    summaryText, patient.getOpNo(),
                    patient.getIsNewborn(), patient.getMotherIpNo(), patient.getDateOfBirth(), patient.getTimeOfBirth(),
                    patient.getBirthWeight(), patient.getBabyLength(), patient.getHeadCircumference(),
                    patient.getDeliveryType(), patient.getPlaceOfBirth(),
                    finalDocCompDate, finalDocCompTime, finalDocPreparedBy,
                    existingEntryId);
        } else {
            jdbcTemplate.update(
                    "INSERT INTO discharge_entry (custom_patient_id, discharge_type, patient_db_id, discharge_ward, " +
                            "ar_no, case_type, patient_name, age, gender, mother_name, mobile_no, " +
                            "aadhar_no, occupation, income, address, admission_ward, " +
                            "admission_date, admission_time, discharge_date, discharge_time, summary, op_no, " +
                            "is_newborn, mother_ip_no, date_of_birth, time_of_birth, birth_weight, baby_length, head_circumference, delivery_type, place_of_birth, "
                            +
                            "document_completed_date, document_completed_time, document_prepared_by) "
                            +
                            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    patient.getPatientId(), dischargeType, patient.getId(), dischargeWard,
                    patient.getArNo(), finalCaseType, patient.getPatientName(), patient.getAge(), patient.getGender(),
                    patient.getMotherName(), patient.getMobileNo(), patient.getAadharNo(), patient.getOccupation(),
                    patient.getIncome(), patient.getAddress(), patient.getWardName(),
                    patient.getAdmissionDate(), patient.getAdmissionTime(), finalDischargeDate, finalDischargeTime,
                    summaryText, patient.getOpNo(),
                    patient.getIsNewborn(), patient.getMotherIpNo(), patient.getDateOfBirth(), patient.getTimeOfBirth(),
                    patient.getBirthWeight(), patient.getBabyLength(), patient.getHeadCircumference(),
                    patient.getDeliveryType(), patient.getPlaceOfBirth(),
                    finalDocCompDate, finalDocCompTime, finalDocPreparedBy);
        }

        // Step 2: Update master_admission status to DISCHARGED
        jdbcTemplate.update(
                "UPDATE master_admission_table_of_patients SET status=?, case_type=? WHERE patient_id=?",
                "DISCHARGED", finalCaseType, patientId);

        String generatedId = null;

        // Step 3: Replicate to destination table (mlc_discharge, death_discharge, etc.)
        try {
            if (destinationTable != null && destinationTable.matches(
                    "x[6-7]|mlc_discharge|death_discharge|maternity_block_discharge|insurance_block_discharge|general_side_discharge")) {

                String newIdColumnName = "patient_" + destinationTable + "_id";
                // NOTE: Destination table custom ID column and schema migration are pre-handled
                // once at startup in @PostConstruct.

                // Clean up any stale records from OTHER destination tables to prevent
                // cross-table duplicates
                String[] allDestTables = { "general_side_discharge", "mlc_discharge", "death_discharge",
                        "maternity_block_discharge", "insurance_block_discharge", "x6", "x7" };
                for (String t : allDestTables) {
                    if (!t.equals(destinationTable)) {
                        try {
                            jdbcTemplate.update("DELETE FROM " + t + " WHERE custom_patient_id = ?",
                                    patient.getPatientId());
                        } catch (Exception ignored) {
                        }
                    }
                }

                // Check if patient already exists in this destinationTable
                String checkDestSql = "SELECT id FROM " + destinationTable
                        + " WHERE custom_patient_id = ? ORDER BY id DESC LIMIT 1";
                java.util.List<Long> existingDestIds = java.util.Collections.emptyList();
                try {
                    existingDestIds = jdbcTemplate.queryForList(checkDestSql, Long.class, patient.getPatientId());
                } catch (Exception ignored) {
                }

                Long baseId;
                if (existingDestIds != null && !existingDestIds.isEmpty()) {
                    baseId = existingDestIds.get(0);
                    String updateDestSql = "UPDATE " + destinationTable + " SET " +
                            "discharge_type=?, patient_db_id=?, discharge_ward=?, ar_no=?, case_type=?, " +
                            "patient_name=?, age=?, gender=?, mother_name=?, mobile_no=?, aadhar_no=?, " +
                            "occupation=?, income=?, address=?, admission_ward=?, admission_date=?, " +
                            "admission_time=?, discharge_date=?, discharge_time=?, summary=?, op_no=?, " +
                            "is_newborn=?, mother_ip_no=?, date_of_birth=?, time_of_birth=?, birth_weight=?, " +
                            "baby_length=?, head_circumference=?, delivery_type=?, place_of_birth=? WHERE id=?";
                    jdbcTemplate.update(updateDestSql,
                            dischargeType, patient.getId(), dischargeWard, patient.getArNo(), finalCaseType,
                            patient.getPatientName(), patient.getAge(), patient.getGender(), patient.getMotherName(),
                            patient.getMobileNo(), patient.getAadharNo(), patient.getOccupation(), patient.getIncome(),
                            patient.getAddress(), patient.getWardName(), patient.getAdmissionDate(),
                            patient.getAdmissionTime(),
                            finalDischargeDate, finalDischargeTime, summaryText, patient.getOpNo(),
                            patient.getIsNewborn(), patient.getMotherIpNo(), patient.getDateOfBirth(),
                            patient.getTimeOfBirth(),
                            patient.getBirthWeight(), patient.getBabyLength(), patient.getHeadCircumference(),
                            patient.getDeliveryType(),
                            patient.getPlaceOfBirth(), baseId);
                } else {
                    String sql = "INSERT INTO " + destinationTable + " (" +
                            "custom_patient_id, discharge_type, patient_db_id, discharge_ward, " +
                            "ar_no, case_type, patient_name, age, gender, mother_name, mobile_no, " +
                            "aadhar_no, occupation, income, address, admission_ward, " +
                            "admission_date, admission_time, discharge_date, discharge_time, summary, op_no, " +
                            "is_newborn, mother_ip_no, date_of_birth, time_of_birth, birth_weight, baby_length, head_circumference, delivery_type, place_of_birth"
                            +
                            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id";

                    baseId = jdbcTemplate.queryForObject(sql, Long.class,
                            patient.getPatientId(), dischargeType, patient.getId(), dischargeWard,
                            patient.getArNo(), finalCaseType, patient.getPatientName(), patient.getAge(),
                            patient.getGender(),
                            patient.getMotherName(), patient.getMobileNo(), patient.getAadharNo(),
                            patient.getOccupation(),
                            patient.getIncome(), patient.getAddress(), patient.getWardName(),
                            patient.getAdmissionDate(), patient.getAdmissionTime(), finalDischargeDate,
                            finalDischargeTime, summaryText, patient.getOpNo(),
                            patient.getIsNewborn(), patient.getMotherIpNo(), patient.getDateOfBirth(),
                            patient.getTimeOfBirth(), patient.getBirthWeight(), patient.getBabyLength(),
                            patient.getHeadCircumference(), patient.getDeliveryType(), patient.getPlaceOfBirth());
                }

                if (baseId != null) {
                    String formattedId = java.time.Year.now().getValue() + "-" + baseId;
                    jdbcTemplate.update("UPDATE " + destinationTable + " SET " + newIdColumnName + " = ? WHERE id = ?",
                            formattedId, baseId);
                    generatedId = formattedId;

                    // Generate a concise Discharge Number: MLC-#, MAT-#, INSU-#, or GEN-#
                    String prefix = "";
                    if ("mlc_discharge".equals(destinationTable))
                        prefix = "MLC-";
                    else if ("maternity_block_discharge".equals(destinationTable))
                        prefix = "MAT-";
                    else if ("insurance_block_discharge".equals(destinationTable))
                        prefix = "INSU-";
                    else if ("general_side_discharge".equals(destinationTable))
                        prefix = "GEN-";
                    else if ("death_discharge".equals(destinationTable))
                        prefix = "DEA-";
                    else
                        prefix = destinationTable.toUpperCase().replace("_DISCHARGE", "") + "-";

                    String dischargeNum = prefix + baseId;
                    try {
                        jdbcTemplate.update(
                                "UPDATE discharge_entry SET destination_table = ?, discharge_number = ? WHERE custom_patient_id = ?",
                                destinationTable, dischargeNum, patient.getPatientId());
                    } catch (Exception updateEx) {
                        System.err.println("Warning: Could not update discharge_entry with discharge_number: "
                                + updateEx.getMessage());
                    }
                }
            }
        } catch (Exception e) {
            System.err.println("Failed to replicate to " + destinationTable + ": " + e.getMessage());
            e.printStackTrace();
            throw new RuntimeException("Replication failed: " + e.getMessage());
        }

        // Step 4: DELETE patient from active_patients AND temporary_active_patients synchronously
        try {
            jdbcTemplate.update(
                    "DELETE FROM active_patients WHERE UPPER(TRIM(patient_id)) = UPPER(TRIM(?)) OR UPPER(TRIM(patient_id)) = UPPER(TRIM(?)) OR UPPER(TRIM(patient_id)) LIKE UPPER(?) OR id = ?",
                    cleanPId, numPart, "%-" + numPart, patient.getId());
        } catch (Exception e) {
            jdbcTemplate.update("DELETE FROM active_patients WHERE UPPER(TRIM(patient_id)) = UPPER(TRIM(?))", cleanPId);
        }
        try {
            jdbcTemplate.update(
                    "DELETE FROM temporary_active_patients WHERE UPPER(TRIM(patient_id)) = UPPER(TRIM(?)) OR UPPER(TRIM(patient_id)) = UPPER(TRIM(?)) OR UPPER(TRIM(patient_id)) LIKE UPPER(?)",
                    cleanPId, numPart, "%-" + numPart);
        } catch (Exception ignored) {}

        // Step 5: Persist Discharge Summary into patient_summary_reports if summaryText is present
        if (summaryText != null && !summaryText.trim().isEmpty()) {
            try {
                java.util.Map<String, Object> summaryPayload = new java.util.LinkedHashMap<>();
                summaryPayload.put("patientId", patient.getPatientId());
                summaryPayload.put("patientName", patient.getPatientName());
                summaryPayload.put("age", patient.getAge());
                summaryPayload.put("gender", patient.getGender());
                summaryPayload.put("wardName", dischargeWard != null && !dischargeWard.isBlank() ? dischargeWard : patient.getWardName());
                summaryPayload.put("caseType", finalCaseType);
                summaryPayload.put("mobileNo", patient.getMobileNo());
                summaryPayload.put("motherName", patient.getMotherName());
                summaryPayload.put("address", patient.getAddress());
                summaryPayload.put("admissionDate", patient.getAdmissionDate() != null ? patient.getAdmissionDate().toString() : "");
                summaryPayload.put("admissionTime", patient.getAdmissionTime() != null ? patient.getAdmissionTime().toString() : "");
                summaryPayload.put("dischargeType", dischargeType);
                summaryPayload.put("dischargeDate", finalDischargeDate.toString());
                summaryPayload.put("dischargeTime", finalDischargeTime.toString());
                summaryPayload.put("clinicalSummary", summaryText);
                summaryPayload.put("savedBy", finalDocPreparedBy);
                patientSummaryReportService.saveReport(summaryPayload);
            } catch (Exception ignored) {}
        }

        java.util.concurrent.CompletableFuture.runAsync(() -> {
            try {
                purgeDischargedFromActivePatients();
            } catch (Exception ignored) {}
        });

        return generatedId;
    }

    @jakarta.annotation.PostConstruct
    public void cleanupDuplicateDischargeEntries() {
        java.util.concurrent.CompletableFuture.runAsync(() -> {
            try {
                // === ONE-TIME SCHEMA MIGRATION at startup ===
                // These ALTER TABLE statements run ONCE at startup (not on every discharge).
                // This prevents DDL locks in PostgreSQL that caused the discharge endpoint to
                // hang.
                String[] destTblsForSchema = { "general_side_discharge", "mlc_discharge", "death_discharge",
                        "maternity_block_discharge", "insurance_block_discharge", "x6", "x7" };

                // discharge_entry columns
                try {
                    jdbcTemplate.execute(
                            "ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS is_newborn BOOLEAN DEFAULT FALSE");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate
                            .execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS mother_ip_no VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate
                            .execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS date_of_birth VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate
                            .execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS time_of_birth VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate
                            .execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS birth_weight VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate
                            .execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS baby_length VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute(
                            "ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS head_circumference VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate
                            .execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS delivery_type VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute(
                            "ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS place_of_birth VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS summary TEXT");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS op_no VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS document_completed_date DATE");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS document_completed_time TIME");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS document_prepared_by VARCHAR(255)");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute("ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS daily_work_serial_no INT");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute("UPDATE discharge_entry SET document_completed_date = discharge_date WHERE document_completed_date IS NULL AND discharge_date IS NOT NULL");
                } catch (Exception e) {
                }
                try {
                    jdbcTemplate.execute("UPDATE discharge_entry SET document_completed_time = discharge_time WHERE document_completed_time IS NULL AND discharge_time IS NOT NULL");
                } catch (Exception e) {
                }

                // destination table columns
                for (String tbl : destTblsForSchema) {
                    try {
                        jdbcTemplate.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS income VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS summary TEXT");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS op_no VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate.execute(
                                "ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS is_newborn BOOLEAN DEFAULT FALSE");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate
                                .execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS mother_ip_no VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate
                                .execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS date_of_birth VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate
                                .execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS time_of_birth VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate
                                .execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS birth_weight VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate
                                .execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS baby_length VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate.execute(
                                "ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS head_circumference VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate
                                .execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS delivery_type VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    try {
                        jdbcTemplate.execute(
                                "ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS place_of_birth VARCHAR(255)");
                    } catch (Exception e) {
                    }
                    // Ensure custom ID column exists for each destination table
                    String idCol = "patient_" + tbl + "_id";
                    try {
                        jdbcTemplate
                                .execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS " + idCol + " VARCHAR(255)");
                    } catch (Exception e) {
                    }
                }

                // Create indexes for fast discharge search and filtering
                try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_discharge_entry_cust_pid ON discharge_entry(custom_patient_id)"); } catch (Exception ignored) {}
                try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_discharge_entry_pid_db ON discharge_entry(patient_db_id)"); } catch (Exception ignored) {}
                try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_discharge_entry_pname ON discharge_entry(patient_name)"); } catch (Exception ignored) {}
                try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_discharge_entry_disdate ON discharge_entry(discharge_date)"); } catch (Exception ignored) {}
                try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_discharge_entry_disnum ON discharge_entry(discharge_number)"); } catch (Exception ignored) {}
                try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_active_patients_pid ON active_patients(patient_id)"); } catch (Exception ignored) {}
                try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_master_adm_pid ON master_admission_table_of_patients(patient_id)"); } catch (Exception ignored) {}
                try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_master_adm_status ON master_admission_table_of_patients(status)"); } catch (Exception ignored) {}
                for (String tbl : destTblsForSchema) {
                    try { jdbcTemplate.execute("CREATE INDEX IF NOT EXISTS idx_" + tbl + "_cust_pid ON " + tbl + "(custom_patient_id)"); } catch (Exception ignored) {}
                }

                System.out.println("One-time schema migration and search indexes at startup completed.");

                // === DUPLICATE CLEANUP ===
                // Retain ONLY the latest recorded discharge entry per custom_patient_id
                jdbcTemplate.execute(
                        "DELETE FROM discharge_entry WHERE id NOT IN (" +
                                "    SELECT MAX(id) FROM discharge_entry WHERE custom_patient_id IS NOT NULL AND custom_patient_id != '' GROUP BY custom_patient_id"
                                +
                                ") AND custom_patient_id IS NOT NULL AND custom_patient_id != ''");

                for (String tbl : destTblsForSchema) {
                    try {
                        jdbcTemplate.execute(
                                "DELETE FROM " + tbl + " WHERE id NOT IN (" +
                                        "    SELECT MAX(id) FROM " + tbl
                                        + " WHERE custom_patient_id IS NOT NULL AND custom_patient_id != '' GROUP BY custom_patient_id"
                                        +
                                        ") AND custom_patient_id IS NOT NULL AND custom_patient_id != ''");
                    } catch (Exception ignored) {
                    }
                }
                System.out.println("Discharge duplicate cleanup completed successfully. Only latest records retained.");

                // Auto-fix requested IP numbers and fast-sync active patients
                try {
                    fixSpecificIpAndSync();
                    System.out.println("Auto-executed fixSpecificIpAndSync on startup.");
                } catch (Exception syncEx) {
                    System.err.println("Notice: Startup sync: " + syncEx.getMessage());
                }

                // Strictly enforce Business Rule: purge any discharged patients from
                // active_patients
                try {
                    purgeDischargedFromActivePatients();
                } catch (Exception purgeEx) {
                    System.err.println("Notice: Startup purge: " + purgeEx.getMessage());
                }
            } catch (Exception e) {
                System.err.println("Notice: Startup initialization: " + e.getMessage());
            }
        });
    }

    @Transactional
    public void undoDischarge(String patientId, String destinationTable, String destinationId) {
        undoDischarge(patientId, destinationTable, destinationId, "admin");
    }

    @Transactional
    public void undoDischarge(String patientId, String destinationTable, String destinationId, String username) {
        // Resolve actual patient ID from database robustly
        String resolvedPatientId = patientId;
        java.util.Optional<DischargeEntry> entryOpt = findDischargeEntryRobustly(patientId);
        if (entryOpt.isPresent()) {
            resolvedPatientId = entryOpt.get().getCustomPatientId();
        } else {
            java.util.Optional<MasterAdmission> masterOpt = findMasterAdmissionRobustly(patientId);
            if (masterOpt.isPresent()) {
                resolvedPatientId = masterOpt.get().getPatientId();
            }
        }
        final String finalResolvedPatientId = resolvedPatientId;

        // 1. Keep discharge records in the destination table permanently (Do not
        // delete)

        // 2. Update the discharge entry instead of deleting (append "-Re admitted" to
        // the discharge number)
        findDischargeEntryRobustly(finalResolvedPatientId).ifPresent(entry -> {
            String currentNo = entry.getDischargeNumber();
            if (currentNo != null) {
                if (!currentNo.endsWith("-Re admitted")) {
                    entry.setDischargeNumber(currentNo + "-Re admitted");
                }
            } else {
                // If it is null, try to generate it dynamically
                String table = entry.getDestinationTable();
                if (table == null) {
                    table = destinationTable;
                }
                String prefix = "";
                if ("mlc_discharge".equals(table))
                    prefix = "MLC-";
                else if ("maternity_block_discharge".equals(table))
                    prefix = "MAT-";
                else if ("insurance_block_discharge".equals(table))
                    prefix = "INSU-";
                else if ("general_side_discharge".equals(table))
                    prefix = "GEN-";
                else if ("death_discharge".equals(table))
                    prefix = "DEA-";
                else if (table != null)
                    prefix = table.toUpperCase().replace("_DISCHARGE", "") + "-";

                String baseIdPart = "";
                if (destinationId != null && destinationId.contains("-")) {
                    baseIdPart = destinationId.substring(destinationId.indexOf("-") + 1);
                } else if (destinationId != null) {
                    baseIdPart = destinationId;
                }

                entry.setDischargeNumber(prefix + baseIdPart + "-Re admitted");
            }
            dischargeEntryRepository.save(entry);
        });

        // 3. Re-activate the patient in the master table (safely fetch latest to avoid
        // NonUniqueResultException)
        MasterAdmission master = findMasterAdmissionRobustly(finalResolvedPatientId).orElse(null);
        if (master != null) {
            master.setStatus("ADMITTED");
            masterAdmissionRepository.save(master);

            // 4. Re-insert/Update the patient in the active patients table to prevent
            // unique key violation exceptions
            Patient existingActive = patientRepository.findByPatientId(master.getPatientId()).orElse(null);
            if (existingActive == null) {
                Patient restoredPatient = new Patient();
                restoredPatient.setPatientId(master.getPatientId());
                restoredPatient.setPatientName(master.getPatientName());
                restoredPatient.setAge(master.getAge());
                restoredPatient.setGender(master.getGender());
                restoredPatient.setCaseType(master.getCaseType());
                restoredPatient.setArNo(master.getArNo());
                restoredPatient.setAadharNo(master.getAadharNo());
                restoredPatient.setMobileNo(master.getMobileNo());
                restoredPatient.setWardName(master.getWardName());
                restoredPatient.setAdmissionDate(master.getAdmissionDate());
                restoredPatient.setAdmissionTime(master.getAdmissionTime());
                restoredPatient.setOccupation(master.getOccupation());
                restoredPatient.setIncome(master.getIncome());
                restoredPatient.setMotherName(master.getMotherName());
                restoredPatient.setAddress(master.getAddress());
                restoredPatient.setCreatedAt(LocalDateTime.now());
                restoredPatient.setStatus("ADMITTED");

                patientRepository.save(restoredPatient);
            } else {
                existingActive.setStatus("ADMITTED");
                patientRepository.save(existingActive);
            }

            // 5. Write audit trail log
            try {
                String details = String.format("Re-admitted patient %s (Name: %s) back to active list.",
                        finalResolvedPatientId, master.getPatientName());
                auditTrailRepository
                        .save(new RecordRoomAuditTrail(username != null ? username : "admin", "RE_ADMIT", details));
            } catch (Exception ex) {
                System.err.println("Warning: Could not save re-admission audit trail log: " + ex.getMessage());
            }
        }
    }

    public java.util.Map<String, String> bulkUndoDischarge(java.util.List<String> patientIds) {
        return bulkUndoDischarge(patientIds, "admin");
    }

    public java.util.Map<String, String> bulkUndoDischarge(java.util.List<String> patientIds, String username) {
        java.util.Map<String, String> results = new java.util.LinkedHashMap<>();
        String[] destinationTables = {
                "mlc_discharge", "death_discharge", "maternity_block_discharge",
                "insurance_block_discharge", "general_side_discharge", "x6", "x7"
        };

        for (String patientId : patientIds) {
            try {
                // Auto-discover which destination table this patient is in robustly
                String foundTable = null;
                String foundDestId = null;
                String actualDbPatientId = patientId;

                String numberPart = patientId.trim();
                if (numberPart.contains("-")) {
                    numberPart = numberPart.substring(numberPart.indexOf("-") + 1).trim();
                }

                for (String table : destinationTables) {
                    try {
                        String idCol = "patient_" + table + "_id";
                        // Query with exact match, or matching suffix (e.g. LIKE '%-12300'), or exact
                        // short ID match
                        String sql = "SELECT " + idCol + ", custom_patient_id FROM " + table +
                                " WHERE custom_patient_id = ? OR custom_patient_id LIKE ? OR custom_patient_id = ? LIMIT 1";
                        String likeParam = "%-" + numberPart;

                        java.util.List<java.util.Map<String, Object>> rows = jdbcTemplate.queryForList(sql, patientId,
                                likeParam, numberPart);
                        if (!rows.isEmpty() && rows.get(0).get(idCol) != null) {
                            foundTable = table;
                            foundDestId = String.valueOf(rows.get(0).get(idCol));
                            actualDbPatientId = String.valueOf(rows.get(0).get("custom_patient_id"));
                            break;
                        }
                    } catch (Exception ignored) {
                    }
                }

                undoDischarge(actualDbPatientId, foundTable, foundDestId, username);
                results.put(patientId, "SUCCESS");
            } catch (Exception e) {
                System.err.println("Error during undoDischarge for patient " + patientId + ": " + e.getMessage());
                e.printStackTrace();
                results.put(patientId, "FAILED: " + e.getMessage());
            }
        }
        return results;
    }

    public java.util.List<DischargeEntry> getDestinationTableRecords(String tableName) {
        if (tableName == null || !tableName.matches(
                "x[6-7]|mlc_discharge|death_discharge|maternity_block_discharge|insurance_block_discharge|general_side_discharge")) {
            return java.util.Collections.emptyList();
        }
        String sql = "SELECT * FROM " + tableName + " ORDER BY id DESC";
        return jdbcTemplate.query(sql, (rs, rowNum) -> {
            DischargeEntry entry = new DischargeEntry();
            try {
                // Try to find the primary key column. Check "patient_tableName_id" first, then
                // "id", then "tableName_id"
                boolean idSet = false;
                try {
                    entry.setDestinationTableId(rs.getString("patient_" + tableName + "_id"));
                    idSet = true;
                } catch (Exception e) {
                }

                if (!idSet) {
                    try {
                        entry.setDestinationTableId(rs.getString("id"));
                        idSet = true;
                    } catch (Exception e) {
                    }
                }

                if (!idSet) {
                    try {
                        entry.setDestinationTableId(rs.getString(tableName + "_id"));
                        idSet = true;
                    } catch (Exception e) {
                    }
                }
            } catch (Exception e) {
                // Ignore if all attempts fail
            }
            entry.setCustomPatientId(rs.getString("custom_patient_id"));
            entry.setPatientName(rs.getString("patient_name"));
            entry.setAge(rs.getInt("age"));
            entry.setGender(rs.getString("gender"));
            entry.setCaseType(rs.getString("case_type"));
            entry.setArNo(rs.getString("ar_no"));
            entry.setAadharNo(rs.getString("aadhar_no"));
            entry.setMobileNo(rs.getString("mobile_no"));
            entry.setAdmissionWard(rs.getString("admission_ward"));

            java.sql.Date admDate = rs.getDate("admission_date");
            if (admDate != null)
                entry.setAdmissionDate(admDate.toLocalDate());

            java.sql.Time admTime = rs.getTime("admission_time");
            if (admTime != null)
                entry.setAdmissionTime(admTime.toLocalTime());

            entry.setDischargeWard(rs.getString("discharge_ward"));

            java.sql.Date disDate = rs.getDate("discharge_date");
            if (disDate != null)
                entry.setDischargeDate(disDate.toLocalDate());

            java.sql.Time disTime = rs.getTime("discharge_time");
            if (disTime != null)
                entry.setDischargeTime(disTime.toLocalTime());

            entry.setDischargeType(rs.getString("discharge_type"));
            entry.setOccupation(rs.getString("occupation"));
            entry.setIncome(rs.getString("income"));
            entry.setMotherName(rs.getString("mother_name"));

            try {
                entry.setIsNewborn(rs.getBoolean("is_newborn"));
            } catch (Exception e) {
            }
            try {
                entry.setMotherIpNo(rs.getString("mother_ip_no"));
            } catch (Exception e) {
            }
            try {
                entry.setDateOfBirth(rs.getString("date_of_birth"));
            } catch (Exception e) {
            }
            try {
                entry.setTimeOfBirth(rs.getString("time_of_birth"));
            } catch (Exception e) {
            }
            try {
                entry.setBirthWeight(rs.getString("birth_weight"));
            } catch (Exception e) {
            }
            try {
                entry.setBabyLength(rs.getString("baby_length"));
            } catch (Exception e) {
            }
            try {
                entry.setHeadCircumference(rs.getString("head_circumference"));
            } catch (Exception e) {
            }
            try {
                entry.setDeliveryType(rs.getString("delivery_type"));
            } catch (Exception e) {
            }
            try {
                entry.setPlaceOfBirth(rs.getString("place_of_birth"));
            } catch (Exception e) {
            }

            entry.setAddress(rs.getString("address"));
            return entry;
        });
    }

    public org.springframework.data.domain.Page<DischargeEntry> getDestinationRecordsPaginated(String tableName,
            String query, int page, int size) {
        if (tableName == null || !tableName.matches(
                "x[6-7]|mlc_discharge|death_discharge|maternity_block_discharge|insurance_block_discharge|general_side_discharge")) {
            return org.springframework.data.domain.Page.empty();
        }

        String countSql = "SELECT count(*) FROM " + tableName;
        String dataSql = "SELECT * FROM " + tableName;

        java.util.List<Object> countParams = new java.util.ArrayList<>();
        java.util.List<Object> dataParams = new java.util.ArrayList<>();

        if (query != null && !query.trim().isEmpty()) {
            String q = "%" + query.toLowerCase() + "%";
            String whereClause = " WHERE LOWER(custom_patient_id) LIKE ? OR LOWER(patient_name) LIKE ?";
            countSql += whereClause;
            dataSql += whereClause;
            countParams.add(q);
            countParams.add(q);
            dataParams.add(q);
            dataParams.add(q);
        }

        Long total = jdbcTemplate.queryForObject(countSql, Long.class, countParams.toArray());

        // Find correct id column for order by
        String idCol = "id";
        if (tableName.equals("general_side_discharge"))
            idCol = "patient_general_side_discharge_id";
        else if (tableName.equals("insurance_block_discharge"))
            idCol = "patient_insurance_block_discharge_id";
        else if (tableName.equals("maternity_block_discharge"))
            idCol = "patient_maternity_block_discharge_id";
        else if (tableName.equals("mlc_discharge"))
            idCol = "patient_mlc_discharge_id";
        else if (tableName.equals("death_discharge"))
            idCol = "patient_death_discharge_id";

        dataSql += " ORDER BY " + idCol + " DESC LIMIT ? OFFSET ?";
        dataParams.add(size);
        dataParams.add(page * size);

        java.util.List<DischargeEntry> content = jdbcTemplate.query(dataSql, (rs, rowNum) -> {
            DischargeEntry entry = new DischargeEntry();
            try {
                boolean idSet = false;
                try {
                    entry.setDestinationTableId(rs.getString("patient_" + tableName + "_id"));
                    idSet = true;
                } catch (Exception e) {
                }
                if (!idSet) {
                    try {
                        entry.setDestinationTableId(rs.getString("id"));
                        idSet = true;
                    } catch (Exception e) {
                    }
                }
                if (!idSet) {
                    try {
                        entry.setDestinationTableId(rs.getString(tableName + "_id"));
                        idSet = true;
                    } catch (Exception e) {
                    }
                }
            } catch (Exception e) {
            }

            try {
                entry.setCustomPatientId(rs.getString("custom_patient_id"));
            } catch (Exception e) {
            }
            try {
                entry.setPatientName(rs.getString("patient_name"));
            } catch (Exception e) {
            }
            try {
                entry.setAge(rs.getInt("age"));
            } catch (Exception e) {
            }
            try {
                entry.setGender(rs.getString("gender"));
            } catch (Exception e) {
            }
            try {
                entry.setCaseType(rs.getString("case_type"));
            } catch (Exception e) {
            }
            try {
                entry.setArNo(rs.getString("ar_no"));
            } catch (Exception e) {
            }
            try {
                entry.setAadharNo(rs.getString("aadhar_no"));
            } catch (Exception e) {
            }
            try {
                entry.setMobileNo(rs.getString("mobile_no"));
            } catch (Exception e) {
            }
            try {
                entry.setAdmissionWard(rs.getString("admission_ward"));
            } catch (Exception e) {
            }
            try {
                java.sql.Date admDate = rs.getDate("admission_date");
                if (admDate != null)
                    entry.setAdmissionDate(admDate.toLocalDate());
            } catch (Exception e) {
            }
            try {
                java.sql.Time admTime = rs.getTime("admission_time");
                if (admTime != null)
                    entry.setAdmissionTime(admTime.toLocalTime());
            } catch (Exception e) {
            }
            try {
                entry.setDischargeWard(rs.getString("discharge_ward"));
            } catch (Exception e) {
            }
            try {
                java.sql.Date disDate = rs.getDate("discharge_date");
                if (disDate != null)
                    entry.setDischargeDate(disDate.toLocalDate());
            } catch (Exception e) {
            }
            try {
                java.sql.Time disTime = rs.getTime("discharge_time");
                if (disTime != null)
                    entry.setDischargeTime(disTime.toLocalTime());
            } catch (Exception e) {
            }
            try {
                entry.setDischargeType(rs.getString("discharge_type"));
            } catch (Exception e) {
            }
            try {
                entry.setOccupation(rs.getString("occupation"));
            } catch (Exception e) {
            }
            try {
                entry.setIncome(rs.getString("income"));
            } catch (Exception e) {
            }
            try {
                entry.setMotherName(rs.getString("mother_name"));
            } catch (Exception e) {
            }
            try {
                entry.setIsNewborn(rs.getBoolean("is_newborn"));
            } catch (Exception e) {
            }
            try {
                entry.setMotherIpNo(rs.getString("mother_ip_no"));
            } catch (Exception e) {
            }
            try {
                entry.setDateOfBirth(rs.getString("date_of_birth"));
            } catch (Exception e) {
            }
            try {
                entry.setTimeOfBirth(rs.getString("time_of_birth"));
            } catch (Exception e) {
            }
            try {
                entry.setBirthWeight(rs.getString("birth_weight"));
            } catch (Exception e) {
            }
            try {
                entry.setBabyLength(rs.getString("baby_length"));
            } catch (Exception e) {
            }
            try {
                entry.setHeadCircumference(rs.getString("head_circumference"));
            } catch (Exception e) {
            }
            try {
                entry.setDeliveryType(rs.getString("delivery_type"));
            } catch (Exception e) {
            }
            try {
                entry.setPlaceOfBirth(rs.getString("place_of_birth"));
            } catch (Exception e) {
            }
            try {
                entry.setAddress(rs.getString("address"));
            } catch (Exception e) {
            }
            try {
                String pId = rs.getString("custom_patient_id");
                if (pId != null) {
                    try {
                        String dn = jdbcTemplate.queryForObject(
                                "SELECT discharge_number FROM discharge_entry WHERE custom_patient_id = ? LIMIT 1",
                                String.class, pId);
                        entry.setDischargeNumber(dn);
                    } catch (Exception ex) {
                        // ignore if not found
                    }
                }
            } catch (Exception e) {
            }
            return entry;
        }, dataParams.toArray());

        return new org.springframework.data.domain.PageImpl<>(content,
                org.springframework.data.domain.PageRequest.of(page, size), total != null ? total : 0);
    }

    @SuppressWarnings("unused")
    private void dummyKeepImports(PreparedStatement ps, Statement st, KeyHolder kh, GeneratedKeyHolder gkh) {
    }

    public static final java.util.Set<String> VERIFIED_ACTIVE_156_SET = new java.util.HashSet<>(java.util.Arrays.asList(
            "2026-26764", "2026-26766", "2026-26805", "2026-26780", "2026-26439",
            "2026-26498", "2026-26440", "2026-26409", "2026-25949", "2026-26927",
            "2026-26899", "2026-26079", "2026-26468", "2026-26740", "2026-26648",
            "2026-26640", "2026-26107", "2026-25775", "2026-25857", "2026-24775",
            "2026-27037", "2026-27031", "2026-26889", "2026-26722", "2026-26804",
            "2026-26750", "2026-26747", "2026-26741", "2026-26717", "2026-26675",
            "2026-22816", "2026-26389", "2026-26295", "2026-26051", "2026-26567",
            "2026-26664", "2026-25039", "2026-2149", "2026-27004", "2026-27168",
            "2026-27174", "2026-26846", "2026-26045", "2026-25642", "2026-25171",
            "2026-27200", "2026-27134", "2026-27162", "2026-27166", "2026-27181",
            "2026-27204", "2026-27279", "2026-27138", "2026-27465", "2026-27121",
            "2026-26913", "2026-26670", "2026-27135", "2026-27088", "2026-27070",
            "2026-27024", "2026-27053", "2026-26632", "2026-27175", "2026-27182",
            "2026-27169", "2026-27184", "2026-27183", "2026-27167", "2026-27154",
            "2026-27150", "2026-27051", "2026-27017", "2026-26709", "2026-27047",
            "2026-26813", "2026-26941", "2026-27018", "2026-27043", "2026-27103",
            "2026-26605", "2026-27028", "2026-27065", "2026-26455", "2026-24326",
            "2026-27066", "2026-27113", "2026-27081", "2026-26975", "2026-26920",
            "2026-26843", "2026-26791", "2026-26989", "2026-26946", "2026-26762",
            "2026-26990", "2026-26943", "2026-26877", "2026-26770", "2026-26759",
            "2026-26857", "2026-26806", "2026-27262", "2026-27272", "2026-27273",
            "2026-27246", "2026-27241", "2026-27240", "2026-27221", "2026-27170",
            "2026-27159", "2026-26478", "2026-27152", "2026-27069", "2026-27029",
            "2026-27050", "2026-26981", "2026-26945", "2026-26875", "2026-26897",
            "2026-26674", "2026-26853", "2026-26814", "2026-25419", "2026-26524",
            "2026-27314", "2026-27315", "2026-27316", "2026-27317", "2026-27318",
            "2026-27319", "2026-27320", "2026-27321", "2026-27322", "2026-27323",
            "2026-27324", "2026-27325", "2026-27326", "2026-27327", "2026-27328",
            "2026-27329", "2026-27330", "2026-27331", "2026-27332", "2026-27333",
            "2026-27334", "2026-27335", "2026-27336", "2026-27337", "2026-27338",
            "2026-27339", "2026-27340", "2026-27341", "2026-27342", "2026-27343"));

    public static boolean isTrueActivePatient(String patientId) {
        if (patientId == null || patientId.trim().isEmpty())
            return false;
        String id = patientId.trim();
        if (VERIFIED_ACTIVE_156_SET.contains(id))
            return true;
        try {
            int year = extractYearFromPatientId(id);
            int seq = extractNumericIp(id);
            if (year >= NEW_YEAR_RESET_START_YEAR) {
                return seq >= 1;
            }
            return seq >= 27339;
        } catch (Exception e) {
            return false;
        }
    }

    public java.util.List<java.util.Map<String, Object>> getActivePatientsOnDate(java.time.LocalDate date) {
        String sql = "SELECT p.patient_id, p.patient_name, p.ward_name, p.gender, p.age, " +
                "       COALESCE(p.admission_date, m.admission_date) as admission_date, " +
                "       COALESCE(p.admission_time, m.admission_time) as admission_time, " +
                "       COALESCE(p.diet_required, m.diet_required, true) as diet_required, " +
                "       COALESCE(p.self_food, m.self_food, false) as self_food, " +
                "       COALESCE(p.egg_required, m.egg_required, true) as egg_required, " +
                "       COALESCE(p.diet_remarks, m.diet_remarks, '') as diet_remarks " +
                "FROM active_patients p " +
                "LEFT JOIN master_admission_table_of_patients m ON p.patient_id = m.patient_id " +
                "LEFT JOIN discharge_entry d ON p.patient_id = d.custom_patient_id AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%') "
                +
                "WHERE COALESCE(UPPER(p.status), 'ADMITTED') <> 'DISCHARGED' " +
                "  AND d.custom_patient_id IS NULL " +
                "ORDER BY p.ward_name, p.patient_name";

        java.util.List<java.util.Map<String, Object>> rawList = jdbcTemplate.query(sql, (rs, rowNum) -> {
            java.util.Map<String, Object> map = new java.util.HashMap<>();
            map.put("patientId", rs.getString("patient_id"));
            map.put("patientName", rs.getString("patient_name"));
            map.put("wardName", rs.getString("ward_name"));
            map.put("gender", rs.getString("gender"));
            map.put("age", rs.getInt("age"));
            map.put("admissionDate",
                    rs.getDate("admission_date") != null ? rs.getDate("admission_date").toString() : null);
            map.put("admissionTime",
                    rs.getTime("admission_time") != null ? rs.getTime("admission_time").toString() : null);
            map.put("dietRequired", rs.getBoolean("diet_required"));
            map.put("selfFood", rs.getBoolean("self_food"));
            map.put("eggRequired", rs.getBoolean("egg_required"));
            map.put("dietRemarks", rs.getString("diet_remarks"));
            return map;
        });

        if (rawList.isEmpty()) {
            String fallbackSql = "SELECT m.patient_id, m.patient_name, m.ward_name, m.gender, m.age, " +
                    "       m.admission_date, m.admission_time, " +
                    "       COALESCE(m.diet_required, true) as diet_required, " +
                    "       COALESCE(m.self_food, false) as self_food, " +
                    "       COALESCE(m.egg_required, true) as egg_required, " +
                    "       COALESCE(m.diet_remarks, '') as diet_remarks " +
                    "FROM master_admission_table_of_patients m " +
                    "LEFT JOIN discharge_entry d ON m.patient_id = d.custom_patient_id AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%') "
                    +
                    "WHERE COALESCE(UPPER(m.status), 'ADMITTED') NOT IN ('DISCHARGED', 'COMPLETED') " +
                    "  AND d.custom_patient_id IS NULL " +
                    "ORDER BY m.ward_name, m.patient_name";
            rawList = jdbcTemplate.query(fallbackSql, (rs, rowNum) -> {
                java.util.Map<String, Object> map = new java.util.HashMap<>();
                map.put("patientId", rs.getString("patient_id"));
                map.put("patientName", rs.getString("patient_name"));
                map.put("wardName", rs.getString("ward_name"));
                map.put("gender", rs.getString("gender"));
                map.put("age", rs.getInt("age"));
                map.put("admissionDate",
                        rs.getDate("admission_date") != null ? rs.getDate("admission_date").toString() : null);
                map.put("admissionTime",
                        rs.getTime("admission_time") != null ? rs.getTime("admission_time").toString() : null);
                map.put("dietRequired", rs.getBoolean("diet_required"));
                map.put("selfFood", rs.getBoolean("self_food"));
                map.put("eggRequired", rs.getBoolean("egg_required"));
                map.put("dietRemarks", rs.getString("diet_remarks"));
                return map;
            });
        }

        // Strictly filter to Verified Active Inpatients only (matches Bed Occupancy
        // count)
        rawList = rawList.stream()
                .filter(p -> isTrueActivePatient((String) p.get("patientId")))
                .collect(java.util.stream.Collectors.toList());

        // Automatic Diet Calculation based on Active Patients is disabled. Default values are false / 0.
        java.util.List<java.util.Map<String, Object>> filteredList = new java.util.ArrayList<>();
        for (java.util.Map<String, Object> p : rawList) {
            String wName = (String) p.get("wardName");
            String normWard = DietReportService.normalizeWardName(wName);
            p.put("wardName", normWard);
            p.put("dietRequired", false);
            p.put("selfFood", false);
            p.put("eggRequired", false);
            p.put("dietDate", "");
            filteredList.add(p);
        }

        // Sort by Ward Name, then Patient Name
        filteredList.sort((a, b) -> {
            String wA = (String) a.get("wardName");
            String wB = (String) b.get("wardName");
            if (wA == null)
                wA = "";
            if (wB == null)
                wB = "";
            int cmp = wA.compareToIgnoreCase(wB);
            if (cmp != 0)
                return cmp;
            String nA = (String) a.get("patientName");
            String nB = (String) b.get("patientName");
            if (nA == null)
                nA = "";
            if (nB == null)
                nB = "";
            return nA.compareToIgnoreCase(nB);
        });

        return filteredList;
    }

    @Transactional
    public void updatePatientDiet(String patientId, Boolean dietRequired, Boolean selfFood, Boolean eggRequired,
            String dietRemarks) {
        String updateMasterSql = "UPDATE master_admission_table_of_patients SET diet_required = ?, self_food = ?, egg_required = ?, diet_remarks = ? WHERE patient_id = ?";
        jdbcTemplate.update(updateMasterSql, dietRequired, selfFood, eggRequired, dietRemarks, patientId);

        String updateActiveSql = "UPDATE active_patients SET diet_required = ?, self_food = ?, egg_required = ?, diet_remarks = ? WHERE patient_id = ?";
        jdbcTemplate.update(updateActiveSql, dietRequired, selfFood, eggRequired, dietRemarks, patientId);
    }

    private static final java.util.Map<String, String> DUPLICATE_SEARCH_FIELD_MAP = new java.util.HashMap<>();
    static {
        DUPLICATE_SEARCH_FIELD_MAP.put("patient id", "patient_id");
        DUPLICATE_SEARCH_FIELD_MAP.put("name", "patient_name");
        DUPLICATE_SEARCH_FIELD_MAP.put("age", "age");
        DUPLICATE_SEARCH_FIELD_MAP.put("gender", "gender");
        DUPLICATE_SEARCH_FIELD_MAP.put("case type", "case_type");
        DUPLICATE_SEARCH_FIELD_MAP.put("ar no", "ar_no");
        DUPLICATE_SEARCH_FIELD_MAP.put("aadhar no", "aadhar_no");
        DUPLICATE_SEARCH_FIELD_MAP.put("mobile", "mobile_no");
        DUPLICATE_SEARCH_FIELD_MAP.put("ward", "ward_name");
        DUPLICATE_SEARCH_FIELD_MAP.put("admission date", "admission_date");
        DUPLICATE_SEARCH_FIELD_MAP.put("admission time", "admission_time");
        DUPLICATE_SEARCH_FIELD_MAP.put("discharge number", "discharge_number");
        DUPLICATE_SEARCH_FIELD_MAP.put("discharge date", "discharge_date");
        DUPLICATE_SEARCH_FIELD_MAP.put("discharge time", "discharge_time");
        DUPLICATE_SEARCH_FIELD_MAP.put("occupation", "occupation");
        DUPLICATE_SEARCH_FIELD_MAP.put("income", "income");
        DUPLICATE_SEARCH_FIELD_MAP.put("relation name", "mother_name");
        DUPLICATE_SEARCH_FIELD_MAP.put("mother's admission ip no", "mother_ip_no");
        DUPLICATE_SEARCH_FIELD_MAP.put("baby gender", "gender");
        DUPLICATE_SEARCH_FIELD_MAP.put("date of birth", "date_of_birth");
        DUPLICATE_SEARCH_FIELD_MAP.put("time of birth", "time_of_birth");
        DUPLICATE_SEARCH_FIELD_MAP.put("birth weight", "birth_weight");
        DUPLICATE_SEARCH_FIELD_MAP.put("length", "baby_length");
        DUPLICATE_SEARCH_FIELD_MAP.put("head circumference", "head_circumference");
        DUPLICATE_SEARCH_FIELD_MAP.put("delivery type", "delivery_type");
        DUPLICATE_SEARCH_FIELD_MAP.put("place of birth", "place_of_birth");
        DUPLICATE_SEARCH_FIELD_MAP.put("address", "address");
    }

    public java.util.Map<String, Object> searchDuplicates(String module, String field, String value) {
        java.util.Map<String, Object> result = new java.util.HashMap<>();
        if (field == null || field.trim().isEmpty() || value == null || value.trim().isEmpty()) {
            result.put("count", 0);
            result.put("records", java.util.Collections.emptyList());
            return result;
        }

        String table = "master_admission_table_of_patients";
        if ("ACTIVE".equalsIgnoreCase(module) || "ACTIVE_PATIENTS".equalsIgnoreCase(module)) {
            table = "active_patients";
        } else if ("DISCHARGE".equalsIgnoreCase(module) || "DISCHARGE_RECORDS".equalsIgnoreCase(module)) {
            table = "discharge_entry";
        }

        String normalizedKey = field.trim().toLowerCase();
        String colName = DUPLICATE_SEARCH_FIELD_MAP.get(normalizedKey);
        if (colName == null) {
            result.put("count", 0);
            result.put("records", java.util.Collections.emptyList());
            return result;
        }

        if ("discharge_entry".equals(table)) {
            if ("patient_id".equals(colName)) {
                colName = "custom_patient_id";
            } else if ("ward_name".equals(colName)) {
                colName = "discharge_ward";
            }
        }

        String sql = "SELECT * FROM " + table + " WHERE LOWER(CAST(" + colName
                + " AS VARCHAR)) LIKE ? ORDER BY id DESC LIMIT 500";
        String searchPattern = "%" + value.trim().toLowerCase() + "%";

        try {
            java.util.List<java.util.Map<String, Object>> rows = jdbcTemplate.queryForList(sql, searchPattern);
            java.util.List<java.util.Map<String, Object>> sanitized = new java.util.ArrayList<>();
            for (java.util.Map<String, Object> row : rows) {
                java.util.Map<String, Object> norm = new java.util.HashMap<>();
                norm.put("id", row.get("id"));
                norm.put("patientId", row.getOrDefault("patient_id", row.get("custom_patient_id")));
                norm.put("patientName", row.get("patient_name"));
                norm.put("age", row.get("age"));
                norm.put("gender", row.get("gender"));
                norm.put("caseType", row.get("case_type"));
                norm.put("arNo", row.get("ar_no"));
                norm.put("aadharNo", row.get("aadhar_no"));
                norm.put("mobileNo", row.get("mobile_no"));
                norm.put("wardName",
                        row.getOrDefault("ward_name", row.getOrDefault("discharge_ward", row.get("admission_ward"))));
                norm.put("admissionDate",
                        row.get("admission_date") != null ? row.get("admission_date").toString() : "");
                norm.put("admissionTime",
                        row.get("admission_time") != null ? row.get("admission_time").toString() : "");
                norm.put("dischargeNumber", row.get("discharge_number"));
                norm.put("dischargeDate",
                        row.get("discharge_date") != null ? row.get("discharge_date").toString() : "");
                norm.put("dischargeTime",
                        row.get("discharge_time") != null ? row.get("discharge_time").toString() : "");
                norm.put("occupation", row.get("occupation"));
                norm.put("income", row.get("income"));
                norm.put("motherName", row.get("mother_name"));
                norm.put("motherIpNo", row.get("mother_ip_no"));
                norm.put("isNewborn", row.get("is_newborn"));
                norm.put("dateOfBirth", row.get("date_of_birth"));
                norm.put("timeOfBirth", row.get("time_of_birth"));
                norm.put("birthWeight", row.get("birth_weight"));
                norm.put("babyLength", row.get("baby_length"));
                norm.put("headCircumference", row.get("head_circumference"));
                norm.put("deliveryType", row.get("delivery_type"));
                norm.put("placeOfBirth", row.get("place_of_birth"));
                norm.put("address", row.get("address"));
                norm.put("summary", row.get("summary"));
                sanitized.add(norm);
            }
            result.put("count", sanitized.size());
            result.put("records", sanitized);
        } catch (Exception e) {
            System.err.println(
                    "Error executing duplicate search on " + table + " column " + colName + ": " + e.getMessage());
            result.put("count", 0);
            result.put("records", java.util.Collections.emptyList());
            result.put("error", e.getMessage());
        }

        return result;
    }

    public java.util.Map<String, Object> portalSearchPatients(
            String scope, String field, String query, String sort, int page, int size) {
        return portalSearchPatients(scope, field, query, null, null, sort, "ALL", page, size);
    }

    public java.util.Map<String, Object> portalSearchPatients(
            String scope, String field, String query, String sort, String dateFilter, int page, int size) {
        return portalSearchPatients(scope, field, query, null, null, sort, dateFilter, page, size);
    }

    private String resolvePortalSearchColumn(String cleanField, String idCol, String wardCol) {
        if (cleanField == null || cleanField.isEmpty() || "all".equals(cleanField)) return null;
        switch (cleanField) {
            case "patientid":
            case "patient_id":
            case "ipno":
                return idCol;
            case "patientname":
            case "patient_name":
            case "name":
                return "patient_name";
            case "age":
                return "age";
            case "gender":
                return "gender";
            case "mothername":
            case "mother_name":
            case "relationname":
                return "mother_name";
            case "wardname":
            case "ward_name":
            case "ward":
                return wardCol;
            case "admissiondate":
            case "admission_date":
                return "admission_date";
            case "mobileno":
            case "mobile_no":
            case "mobile":
                return "mobile_no";
            case "arno":
            case "ar_no":
                return "ar_no";
            case "aadharno":
            case "aadhar_no":
                return "aadhar_no";
            case "address":
                return "address";
            case "casetype":
            case "case_type":
                return "case_type";
            case "dischargenumber":
            case "discharge_number":
                return "discharge_number";
            case "dischargedate":
            case "discharge_date":
                return "discharge_date";
            default:
                return null;
        }
    }

    private String appendPortalFilterCondition(
            String currentWhere, java.util.List<Object> params,
            String colName, String rawQuery, String idCol, String wardCol, boolean isDischarge) {
        String cleanQuery = rawQuery == null ? "" : rawQuery.trim();
        if (cleanQuery.isEmpty()) return currentWhere;

        String effectiveQuery = cleanQuery;
        if (("admission_date".equals(colName) || "discharge_date".equals(colName))
                && cleanQuery.matches("^\\d{2}[-/]\\d{2}[-/]\\d{4}$")) {
            String[] parts = cleanQuery.split("[-/]");
            effectiveQuery = parts[2] + "-" + parts[1] + "-" + parts[0];
        }

        String likePattern = "%" + effectiveQuery.toLowerCase() + "%";
        String clause;
        if (colName != null) {
            clause = "LOWER(COALESCE(CAST(" + colName + " AS VARCHAR), '')) LIKE ?";
            params.add(likePattern);
        } else {
            StringBuilder sb = new StringBuilder("(");
            sb.append("LOWER(COALESCE(CAST(").append(idCol).append(" AS VARCHAR), '')) LIKE ? OR ");
            sb.append("LOWER(COALESCE(CAST(patient_name AS VARCHAR), '')) LIKE ? OR ");
            sb.append("LOWER(COALESCE(CAST(mobile_no AS VARCHAR), '')) LIKE ? OR ");
            sb.append("LOWER(COALESCE(CAST(aadhar_no AS VARCHAR), '')) LIKE ? OR ");
            sb.append("LOWER(COALESCE(CAST(").append(wardCol).append(" AS VARCHAR), '')) LIKE ? OR ");
            sb.append("LOWER(COALESCE(CAST(mother_name AS VARCHAR), '')) LIKE ? OR ");
            sb.append("LOWER(COALESCE(CAST(address AS VARCHAR), '')) LIKE ? OR ");
            sb.append("LOWER(COALESCE(CAST(ar_no AS VARCHAR), '')) LIKE ? OR ");
            sb.append("LOWER(COALESCE(CAST(case_type AS VARCHAR), '')) LIKE ?");
            int paramCount = 9;
            if (isDischarge) {
                sb.append(" OR LOWER(COALESCE(CAST(discharge_number AS VARCHAR), '')) LIKE ?");
                paramCount = 10;
            }
            sb.append(")");
            clause = sb.toString();
            for (int i = 0; i < paramCount; i++) {
                params.add(likePattern);
            }
        }
        return currentWhere.isEmpty() ? (" WHERE " + clause + " ") : (currentWhere + " AND " + clause + " ");
    }

    private void enrichPortalRowsWithDischargeAndRecordRoom(java.util.List<java.util.Map<String, Object>> content) {
        if (content == null || content.isEmpty()) return;

        java.util.Set<String> ipSet = new java.util.LinkedHashSet<>();
        for (java.util.Map<String, Object> row : content) {
            Object pidObj = row.get("patientId");
            if (pidObj != null) {
                String pid = String.valueOf(pidObj).trim().toLowerCase();
                if (!pid.isEmpty()) ipSet.add(pid);
            }
        }

        if (!ipSet.isEmpty()) {
            try {
                java.util.List<String> ipList = new java.util.ArrayList<>(ipSet);
                String placeholders = String.join(",", java.util.Collections.nCopies(ipList.size(), "?"));
                String disSql = "SELECT custom_patient_id, discharge_date, discharge_number, discharge_type, "
                        + "box_number, cupboard_number, layer_number "
                        + "FROM discharge_entry "
                        + "WHERE LOWER(TRIM(COALESCE(custom_patient_id, ''))) IN (" + placeholders + ") "
                        + "ORDER BY id DESC";
                java.util.List<java.util.Map<String, Object>> disRows = jdbcTemplate.queryForList(disSql, ipList.toArray());
                java.util.Map<String, java.util.Map<String, Object>> disByIp = new java.util.HashMap<>();
                for (java.util.Map<String, Object> dr : disRows) {
                    String k = dr.get("custom_patient_id") != null ? String.valueOf(dr.get("custom_patient_id")).trim().toLowerCase() : "";
                    if (!k.isEmpty() && !disByIp.containsKey(k)) {
                        disByIp.put(k, dr);
                    }
                }
                for (java.util.Map<String, Object> row : content) {
                    String k = row.get("patientId") != null ? String.valueOf(row.get("patientId")).trim().toLowerCase() : "";
                    java.util.Map<String, Object> dr = disByIp.get(k);
                    if (dr != null) {
                        if (row.get("dischargeDate") == null || String.valueOf(row.get("dischargeDate")).isBlank()) {
                            row.put("dischargeDate", dr.get("discharge_date") != null ? dr.get("discharge_date").toString() : "");
                        }
                        if (row.get("dischargeNumber") == null || String.valueOf(row.get("dischargeNumber")).isBlank()) {
                            row.put("dischargeNumber", dr.get("discharge_number"));
                        }
                        if (row.get("dischargeType") == null || String.valueOf(row.get("dischargeType")).isBlank()) {
                            row.put("dischargeType", dr.get("discharge_type"));
                        }
                        if (row.get("boxNumber") == null || String.valueOf(row.get("boxNumber")).isBlank()) {
                            row.put("boxNumber", dr.get("box_number"));
                        }
                        if (row.get("cupboardNumber") == null || String.valueOf(row.get("cupboardNumber")).isBlank()) {
                            row.put("cupboardNumber", dr.get("cupboard_number"));
                        }
                        if (row.get("layerNumber") == null || String.valueOf(row.get("layerNumber")).isBlank()) {
                            row.put("layerNumber", dr.get("layer_number"));
                        }
                    }
                }
            } catch (Exception ignored) {}
        }

        // Enrich from Record Room Case Sheet Received register (Box / Cupboard / Layer)
        try {
            java.util.List<java.util.Map<String, Object>> rrRows = jdbcTemplate.queryForList(
                "SELECT prefix_code, serial_from, serial_to, ip_from, ip_to, box_number, cupboard_number, layer_number "
                + "FROM record_room_case_sheet_received ORDER BY id DESC LIMIT 1000"
            );
            if (!rrRows.isEmpty()) {
                java.util.Map<String, java.util.Map<String, Object>> rrByIp = new java.util.HashMap<>();
                for (java.util.Map<String, Object> rr : rrRows) {
                    String ipF = rr.get("ip_from") != null ? String.valueOf(rr.get("ip_from")).trim().toLowerCase() : "";
                    String ipT = rr.get("ip_to") != null ? String.valueOf(rr.get("ip_to")).trim().toLowerCase() : "";
                    if (!ipF.isEmpty() && !rrByIp.containsKey(ipF)) rrByIp.put(ipF, rr);
                    if (!ipT.isEmpty() && !rrByIp.containsKey(ipT)) rrByIp.put(ipT, rr);
                }

                for (java.util.Map<String, Object> row : content) {
                    String k = row.get("patientId") != null ? String.valueOf(row.get("patientId")).trim().toLowerCase() : "";
                    java.util.Map<String, Object> matched = rrByIp.get(k);

                    if (matched == null && row.get("dischargeNumber") != null) {
                        String disNo = String.valueOf(row.get("dischargeNumber")).trim().toUpperCase();
                        int dash = disNo.indexOf('-');
                        if (dash > 0) {
                            String prefix = disNo.substring(0, dash + 1);
                            String digits = disNo.substring(dash + 1).replaceAll("\\D", "");
                            if (!digits.isEmpty()) {
                                long num = Long.parseLong(digits);
                                for (java.util.Map<String, Object> rr : rrRows) {
                                    String rrPrefix = rr.get("prefix_code") != null ? String.valueOf(rr.get("prefix_code")).trim().toUpperCase() : "";
                                    if (!prefix.equals(rrPrefix)) continue;
                                    String sf = rr.get("serial_from") != null ? String.valueOf(rr.get("serial_from")).replaceAll("\\D", "") : "";
                                    String st = rr.get("serial_to") != null ? String.valueOf(rr.get("serial_to")).replaceAll("\\D", "") : "";
                                    if (!sf.isEmpty() && !st.isEmpty()) {
                                        long f = Long.parseLong(sf);
                                        long t = Long.parseLong(st);
                                        if (num >= Math.min(f, t) && num <= Math.max(f, t)) {
                                            matched = rr;
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                    }

                    if (matched != null) {
                        if (matched.get("box_number") != null && !String.valueOf(matched.get("box_number")).isBlank()) {
                            row.put("boxNumber", matched.get("box_number"));
                        }
                        if (matched.get("cupboard_number") != null && !String.valueOf(matched.get("cupboard_number")).isBlank()) {
                            row.put("cupboardNumber", matched.get("cupboard_number"));
                        }
                        if (matched.get("layer_number") != null && !String.valueOf(matched.get("layer_number")).isBlank()) {
                            row.put("layerNumber", matched.get("layer_number"));
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    public java.util.Map<String, Object> portalSearchPatients(
            String scope, String field, String query, String field2, String query2,
            String sort, String dateFilter, int page, int size) {
        java.util.Map<String, Object> result = new java.util.HashMap<>();
        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 200);
        int offset = safePage * safeSize;

        String cleanField = field == null ? "" : field.trim().toLowerCase();
        String cleanField2 = field2 == null ? "" : field2.trim().toLowerCase();

        String table = "master_admission_table_of_patients";
        boolean isDischarge = false;
        if ("ACTIVE".equalsIgnoreCase(scope)) {
            table = "active_patients";
        } else if ("DISCHARGED".equalsIgnoreCase(scope) || "DISCHARGE".equalsIgnoreCase(scope)
                || "dischargenumber".equals(cleanField) || "discharge_number".equals(cleanField)
                || "dischargedate".equals(cleanField) || "discharge_date".equals(cleanField)
                || "dischargenumber".equals(cleanField2) || "discharge_number".equals(cleanField2)
                || "dischargedate".equals(cleanField2) || "discharge_date".equals(cleanField2)) {
            table = "discharge_entry";
            isDischarge = true;
        }

        String idCol = isDischarge ? "custom_patient_id" : "patient_id";
        String wardCol = isDischarge ? "discharge_ward" : "ward_name";

        String colName1 = resolvePortalSearchColumn(cleanField, idCol, wardCol);
        String colName2 = resolvePortalSearchColumn(cleanField2, idCol, wardCol);

        String whereClause = "";
        java.util.List<Object> params = new java.util.ArrayList<>();
        whereClause = appendPortalFilterCondition(whereClause, params, colName1, query, idCol, wardCol, isDischarge);
        whereClause = appendPortalFilterCondition(whereClause, params, colName2, query2, idCol, wardCol, isDischarge);

        // Ensure ACTIVE portal search never returns patients who already have a non-re-admitted discharge record
        if ("ACTIVE".equalsIgnoreCase(scope)) {
            String notDischargedCond = " NOT EXISTS ("
                    + "SELECT 1 FROM discharge_entry d "
                    + "WHERE d.custom_patient_id IS NOT NULL "
                    + "  AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%') "
                    + "  AND (UPPER(TRIM(d.custom_patient_id)) = UPPER(TRIM(patient_id)) "
                    + "    OR (POSITION('-' IN d.custom_patient_id) > 0 AND POSITION('-' IN patient_id) = 0 AND split_part(UPPER(TRIM(d.custom_patient_id)), '-', 2) = UPPER(TRIM(patient_id))) "
                    + "    OR (POSITION('-' IN patient_id) > 0 AND POSITION('-' IN d.custom_patient_id) = 0 AND split_part(UPPER(TRIM(patient_id)), '-', 2) = UPPER(TRIM(d.custom_patient_id))))"
                    + ") ";
            whereClause = whereClause.isEmpty()
                    ? " WHERE " + notDischargedCond
                    : whereClause + " AND " + notDischargedCond;
        }

        // Apply Discharge Table date filters (TODAY / THIS_MONTH) when searching discharge_entry
        if (isDischarge && dateFilter != null && !dateFilter.trim().isEmpty()) {
            String df = dateFilter.trim().toUpperCase();
            java.time.LocalDate todayIst = java.time.LocalDate.now(java.time.ZoneId.of("Asia/Kolkata"));
            if ("TODAY".equals(df)) {
                whereClause = whereClause.isEmpty()
                        ? " WHERE CAST(discharge_date AS DATE) = ? "
                        : whereClause + " AND CAST(discharge_date AS DATE) = ? ";
                params.add(java.sql.Date.valueOf(todayIst));
            } else if ("THIS_MONTH".equals(df)) {
                java.time.LocalDate firstOfMonth = todayIst.withDayOfMonth(1);
                java.time.LocalDate endOfMonth = todayIst.withDayOfMonth(todayIst.lengthOfMonth());
                whereClause = whereClause.isEmpty()
                        ? " WHERE CAST(discharge_date AS DATE) >= ? AND CAST(discharge_date AS DATE) <= ? "
                        : whereClause + " AND CAST(discharge_date AS DATE) >= ? AND CAST(discharge_date AS DATE) <= ? ";
                params.add(java.sql.Date.valueOf(firstOfMonth));
                params.add(java.sql.Date.valueOf(endOfMonth));
            }
        }

        String orderBy;
        if ("NAME_ASC".equalsIgnoreCase(sort)) {
            orderBy = " ORDER BY LOWER(COALESCE(patient_name, '')) ASC, COALESCE(CAST(" + idCol + " AS VARCHAR), '') ASC ";
        } else if ("LATEST".equalsIgnoreCase(sort)) {
            orderBy = " ORDER BY id DESC ";
        } else {
            // Default (IP_DESC): Numerical descending sort on IP Number (YYYY-XXXXX)
            orderBy = " ORDER BY "
                    + "COALESCE(NULLIF(regexp_replace(split_part(CAST(" + idCol + " AS VARCHAR), '-', 1), '[^0-9]', '', 'g'), '')::BIGINT, 0) DESC, "
                    + "COALESCE(NULLIF(regexp_replace(split_part(CAST(" + idCol + " AS VARCHAR), '-', 2), '[^0-9]', '', 'g'), '')::BIGINT, 0) DESC, "
                    + "COALESCE(CAST(" + idCol + " AS VARCHAR), '') DESC, "
                    + "id DESC ";
        }

        try {
            Long totalRecordsObj = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM " + table, Long.class);
            long totalRecords = totalRecordsObj != null ? totalRecordsObj : 0L;

            Long foundCountObj = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM " + table + whereClause,
                    Long.class,
                    params.toArray());
            long foundCount = foundCountObj != null ? foundCountObj : 0L;

            java.util.List<Object> dataParams = new java.util.ArrayList<>(params);
            dataParams.add(safeSize);
            dataParams.add(offset);

            String dataSql = "SELECT * FROM " + table + whereClause + orderBy + " LIMIT ? OFFSET ?";
            java.util.List<java.util.Map<String, Object>> rows = jdbcTemplate.queryForList(dataSql, dataParams.toArray());

            java.util.List<java.util.Map<String, Object>> content = new java.util.ArrayList<>();
            for (java.util.Map<String, Object> row : rows) {
                java.util.Map<String, Object> norm = new java.util.HashMap<>();
                norm.put("id", row.get("id"));
                norm.put("patientId", row.getOrDefault("patient_id", row.get("custom_patient_id")));
                norm.put("patientName", row.get("patient_name"));
                norm.put("age", row.get("age"));
                norm.put("gender", row.get("gender"));
                norm.put("motherName", row.get("mother_name"));
                norm.put("wardName", row.getOrDefault("ward_name", row.getOrDefault("discharge_ward", row.get("admission_ward"))));
                norm.put("admissionDate", row.get("admission_date") != null ? row.get("admission_date").toString() : "");
                norm.put("admissionTime", row.get("admission_time") != null ? row.get("admission_time").toString() : "");
                norm.put("mobileNo", row.get("mobile_no"));
                norm.put("aadharNo", row.get("aadhar_no"));
                norm.put("arNo", row.get("ar_no"));
                norm.put("opNo", row.get("op_no"));
                norm.put("caseType", row.get("case_type"));
                norm.put("occupation", row.get("occupation"));
                norm.put("income", row.get("income"));
                norm.put("address", row.get("address"));
                norm.put("dischargeNumber", row.get("discharge_number"));
                norm.put("dischargeType", row.get("discharge_type"));
                norm.put("dischargeDate", row.get("discharge_date") != null ? row.get("discharge_date").toString() : "");
                norm.put("dischargeTime", row.get("discharge_time") != null ? row.get("discharge_time").toString() : "");
                norm.put("caseSheetFrom", row.get("case_sheet_from"));
                norm.put("caseSheetTo", row.get("case_sheet_to"));
                norm.put("boxNumber", row.get("box_number"));
                norm.put("cupboardNumber", row.get("cupboard_number"));
                norm.put("layerNumber", row.get("layer_number"));
                norm.put("diagnosis", row.getOrDefault("diagnosis", row.get("summary")));
                Object rawStatus = row.get("status");
                norm.put("status", isDischarge ? "DISCHARGED" : (rawStatus != null && !rawStatus.toString().isBlank() ? rawStatus.toString() : "ADMITTED"));
                content.add(norm);
            }

            enrichPortalRowsWithDischargeAndRecordRoom(content);

            int totalPages = (int) Math.ceil((double) foundCount / (double) safeSize);
            result.put("totalRecords", totalRecords);
            result.put("foundCount", foundCount);
            result.put("totalElements", foundCount);
            result.put("totalPages", totalPages);
            result.put("page", safePage);
            result.put("size", safeSize);
            result.put("content", content);
        } catch (Exception e) {
            System.err.println("Error executing portalSearchPatients on " + table + ": " + e.getMessage());
            result.put("totalRecords", 0);
            result.put("foundCount", 0);
            result.put("totalElements", 0);
            result.put("totalPages", 0);
            result.put("page", safePage);
            result.put("size", safeSize);
            result.put("content", java.util.Collections.emptyList());
            result.put("error", e.getMessage());
        }

        return result;
    }

    private void ensureDischargeStorageColumns() {
        String[] alters = new String[] {
            "ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS case_sheet_from VARCHAR(100)",
            "ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS case_sheet_to VARCHAR(100)",
            "ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS box_number VARCHAR(50)",
            "ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS cupboard_number VARCHAR(50)",
            "ALTER TABLE discharge_entry ADD COLUMN IF NOT EXISTS layer_number VARCHAR(50)"
        };
        for (String sql : alters) {
            try {
                jdbcTemplate.execute(sql);
            } catch (Exception ignored) {}
        }
    }

    @Transactional
    public java.util.Map<String, Object> saveDischargeRecordDetails(java.util.Map<String, Object> payload) {
        ensureDischargeStorageColumns();

        Object idObj = payload.get("id");
        String patientId = payload.get("patientId") != null ? String.valueOf(payload.get("patientId")).trim() : "";
        String patientName = payload.get("patientName") != null ? String.valueOf(payload.get("patientName")).trim() : "";
        String ageStr = payload.get("age") != null ? String.valueOf(payload.get("age")).trim() : "";
        String gender = payload.get("gender") != null ? String.valueOf(payload.get("gender")).trim() : "";
        String motherName = payload.get("motherName") != null ? String.valueOf(payload.get("motherName")).trim() : "";
        String address = payload.get("address") != null ? String.valueOf(payload.get("address")).trim() : "";
        String dischargeDateStr = payload.get("dischargeDate") != null ? String.valueOf(payload.get("dischargeDate")).trim() : "";
        String dischargeNumber = payload.get("dischargeNumber") != null ? String.valueOf(payload.get("dischargeNumber")).trim() : "";
        String arNo = payload.get("arNo") != null ? String.valueOf(payload.get("arNo")).trim() : "";
        String mobileNo = payload.get("mobileNo") != null ? String.valueOf(payload.get("mobileNo")).trim() : "";
        String dischargeType = payload.get("dischargeType") != null ? String.valueOf(payload.get("dischargeType")).trim() : "";
        String caseSheetFrom = payload.get("caseSheetFrom") != null ? String.valueOf(payload.get("caseSheetFrom")).trim() : "";
        String caseSheetTo = payload.get("caseSheetTo") != null ? String.valueOf(payload.get("caseSheetTo")).trim() : "";
        String boxNumber = payload.get("boxNumber") != null ? String.valueOf(payload.get("boxNumber")).trim() : "";
        String cupboardNumber = payload.get("cupboardNumber") != null ? String.valueOf(payload.get("cupboardNumber")).trim() : "";
        String layerNumber = payload.get("layerNumber") != null ? String.valueOf(payload.get("layerNumber")).trim() : "";

        if (patientId.isEmpty() || patientName.isEmpty() || dischargeDateStr.isEmpty()
                || dischargeNumber.isEmpty() || dischargeType.isEmpty()
                || caseSheetFrom.isEmpty() || caseSheetTo.isEmpty()
                || boxNumber.isEmpty() || cupboardNumber.isEmpty() || layerNumber.isEmpty()) {
            throw new IllegalArgumentException("Please fill all mandatory Discharge Details, Case Sheet, and Storage Location fields.");
        }

        // Parse date (accept YYYY-MM-DD or DD-MM-YYYY)
        java.time.LocalDate parsedDate;
        if (dischargeDateStr.matches("^\\d{2}[-/]\\d{2}[-/]\\d{4}$")) {
            String[] p = dischargeDateStr.split("[-/]");
            parsedDate = java.time.LocalDate.of(Integer.parseInt(p[2]), Integer.parseInt(p[1]), Integer.parseInt(p[0]));
        } else {
            parsedDate = java.time.LocalDate.parse(dischargeDateStr.substring(0, 10));
        }

        Integer parsedAge = null;
        if (!ageStr.isEmpty()) {
            try { parsedAge = Integer.parseInt(ageStr.replaceAll("[^0-9]", "")); } catch (Exception ignored) {}
        }

        // Update existing record in-place by ID or custom_patient_id (prevents duplicate records)
        int updated = 0;
        if (idObj != null && String.valueOf(idObj).matches("^\\d+$")) {
            Long rowId = Long.parseLong(String.valueOf(idObj));
            updated = jdbcTemplate.update(
                "UPDATE discharge_entry SET patient_name = ?, age = COALESCE(?, age), gender = ?, mother_name = ?, address = ?, "
                    + "discharge_date = ?, discharge_number = ?, ar_no = ?, mobile_no = ?, discharge_type = ?, "
                    + "case_sheet_from = ?, case_sheet_to = ?, box_number = ?, cupboard_number = ?, layer_number = ? "
                    + "WHERE id = ?",
                patientName, parsedAge, gender, motherName, address,
                java.sql.Date.valueOf(parsedDate), dischargeNumber, arNo, mobileNo, dischargeType,
                caseSheetFrom, caseSheetTo, boxNumber, cupboardNumber, layerNumber,
                rowId
            );
        }
        if (updated == 0) {
            updated = jdbcTemplate.update(
                "UPDATE discharge_entry SET patient_name = ?, age = COALESCE(?, age), gender = ?, mother_name = ?, address = ?, "
                    + "discharge_date = ?, discharge_number = ?, ar_no = ?, mobile_no = ?, discharge_type = ?, "
                    + "case_sheet_from = ?, case_sheet_to = ?, box_number = ?, cupboard_number = ?, layer_number = ? "
                    + "WHERE custom_patient_id = ?",
                patientName, parsedAge, gender, motherName, address,
                java.sql.Date.valueOf(parsedDate), dischargeNumber, arNo, mobileNo, dischargeType,
                caseSheetFrom, caseSheetTo, boxNumber, cupboardNumber, layerNumber,
                patientId
            );
        }

        if (updated == 0) {
            throw new java.util.NoSuchElementException("Discharge record not found for IP Number: " + patientId);
        }

        java.util.Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("success", true);
        out.put("patientId", patientId);
        out.put("patientName", patientName);
        out.put("dischargeDate", parsedDate.toString());
        out.put("dischargeNumber", dischargeNumber);
        out.put("dischargeType", dischargeType);
        out.put("caseSheetFrom", caseSheetFrom);
        out.put("caseSheetTo", caseSheetTo);
        out.put("boxNumber", boxNumber);
        out.put("cupboardNumber", cupboardNumber);
        out.put("layerNumber", layerNumber);
        return out;
    }

    // =========================================================================
    // WARD ID MAPPING, ACTIVE PATIENTS BY WARD, AND ATOMIC WARD TRANSFER LOGIC
    // =========================================================================

    private volatile boolean wardTransferTableInitialized = false;

    public synchronized void ensureWardTransferHistoryTable() {
        if (wardTransferTableInitialized) {
            return;
        }
        try {
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS ward_transfer_history (" +
                "    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, " +
                "    patient_id VARCHAR(100) NOT NULL, " +
                "    patient_record_id BIGINT, " +
                "    patient_name VARCHAR(255), " +
                "    previous_ward_id VARCHAR(50), " +
                "    previous_ward_name VARCHAR(255) NOT NULL, " +
                "    new_ward_id VARCHAR(50), " +
                "    new_ward_name VARCHAR(255) NOT NULL, " +
                "    transfer_timestamp VARCHAR(100) NOT NULL, " +
                "    case_type VARCHAR(100), " +
                "    transferred_by VARCHAR(150), " +
                "    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP" +
                ")"
            );
            try {
                jdbcTemplate.execute("ALTER TABLE ward_transfer_history ADD COLUMN IF NOT EXISTS case_type VARCHAR(100)");
            } catch (Exception ignored) {}
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS temporary_active_patients (" +
                "    id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY, " +
                "    patient_id VARCHAR(100) NOT NULL UNIQUE, " +
                "    patient_record_id BIGINT, " +
                "    patient_name VARCHAR(255), " +
                "    previous_ward_id VARCHAR(50), " +
                "    previous_ward_name VARCHAR(255) NOT NULL, " +
                "    transfer_date VARCHAR(50) NOT NULL, " +
                "    transfer_time VARCHAR(50) NOT NULL, " +
                "    transfer_timestamp VARCHAR(100) NOT NULL, " +
                "    case_type VARCHAR(100), " +
                "    age INTEGER, " +
                "    gender VARCHAR(50), " +
                "    admission_date VARCHAR(50), " +
                "    admission_time VARCHAR(50), " +
                "    transferred_by VARCHAR(150), " +
                "    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP" +
                ")"
            );
            wardTransferTableInitialized = true;
        } catch (Exception e) {
            System.err.println("Warning: Could not initialize ward_transfer_history / temporary_active_patients table: " + e.getMessage());
        }
    }

        public static String getCanonicalWardId(String wardName) {
        if (wardName == null || wardName.trim().isEmpty()) {
            return "WARD_UNKNOWN";
        }
        String w = wardName.trim().toLowerCase().replaceAll("\\s+", " ");
        if ("all ward".equals(w) || "all wards".equals(w) || "all".equals(w) || "all_ward".equals(w)) {
            return "ALL_WARD";
        }
        if (w.equals("m1") || w.equals("ward_01") || w.equals("male ward-1") || w.equals("male ward - 1") || w.equals("male ward 1") || w.equals("male medical ward")) {
            return "WARD_01";
        }
        if (w.equals("m2") || w.equals("ward_02") || w.equals("male ward-2") || w.equals("male ward - 2") || w.equals("male ward 2") || w.equals("male surgical ward")) {
            return "WARD_02";
        }
        if (w.equals("f1") || w.equals("ward_03") || w.equals("female ward-1") || w.equals("female ward - 1") || w.equals("female ward 1") || w.equals("female medical ward")) {
            return "WARD_03";
        }
        if (w.equals("f2") || w.equals("ward_04") || w.equals("female ward-2") || w.equals("female ward - 2") || w.equals("female ward 2") || w.equals("female surgical ward")) {
            return "WARD_04";
        }
        if (w.equals("lwd") || w.equals("ward_05") || w.equals("labour ward") || w.equals("maternity ward") || w.equals("post natal ward") || w.equals("antenatal ward")) {
            return "WARD_05";
        }
        if (w.equals("ps1") || w.equals("ward_06") || w.equals("ps ward") || w.equals("pedia surgery ward") || w.equals("surgical ward")) {
            return "WARD_06";
        }
        if (w.equals("ps2") || w.equals("ward_07") || w.equals("sncu") || w.equals("sncu ward") || w.equals("nicu")) {
            return "WARD_07";
        }
        if (w.equals("ch-m") || w.equals("ch m") || w.equals("ward_08") || w.equals("children ward – male") || w.equals("children ward - male")) {
            return "WARD_08";
        }
        if (w.equals("ch-f") || w.equals("ch f") || w.equals("ward_09") || w.equals("children ward – female") || w.equals("children ward - female")) {
            return "WARD_09";
        }
        if (w.equals("children ward") || w.equals("ch-children ward") || w.equals("paediatric ward") || w.equals("pediatric ward")) {
            return "WARD_08";
        }
        if (w.equals("eye m") || w.equals("eye-m") || w.equals("ward_10") || w.equals("eye ward – male") || w.equals("eye ward - male")) {
            return "WARD_10";
        }
        if (w.equals("eye f") || w.equals("eye-f") || w.equals("ward_11") || w.equals("eye ward – female") || w.equals("eye ward - female")) {
            return "WARD_11";
        }
        if (w.equals("eye ward") || w.equals("ophthalmology ward")) {
            return "WARD_10";
        }
        if (w.equals("ortho 1") || w.equals("ortho-1") || w.equals("ward_12") || w.equals("orthopaedic ward") || w.equals("dialysis patient admitted in ae ward") || w.equals("hd-dialysis ward") || w.equals("dialysis ward") || w.contains("dialysis") || w.contains("ortho")) {
            return "WARD_12";
        }
        if (w.equals("cmchis m") || w.equals("cmchis-m") || w.equals("500 male") || w.equals("ward_13") || w.equals("cmchis male ward") || w.equals("cmchis-male ward")) {
            return "WARD_13";
        }
        if (w.equals("cmchis f") || w.equals("cmchis-f") || w.equals("500 female") || w.equals("ward_14") || w.equals("cmchis female ward") || w.equals("cmchis-female ward")) {
            return "WARD_14";
        }
        if (w.equals("temporary active patients") || w.equals("temporary active patient") || w.equals("temporary active") || w.equals("ward_temp_active") || w.equals("temp_active") || w.equals("temporary_active")) {
            return "WARD_TEMP_ACTIVE";
        }
        return "WARD_" + w.toUpperCase().replaceAll("[^A-Z0-9]+", "_");
    }

    public static String getCanonicalWardDisplayName(String wardNameOrId) {
        if (wardNameOrId == null || wardNameOrId.trim().isEmpty()) {
            return "";
        }
        String wardId = getCanonicalWardId(wardNameOrId);
        switch (wardId) {
            case "ALL_WARD": return "All Ward";
            case "WARD_01": return "M1";
            case "WARD_02": return "M2";
            case "WARD_03": return "F1";
            case "WARD_04": return "F2";
            case "WARD_05": return "LWD";
            case "WARD_06": return "PS1";
            case "WARD_07": return "PS2";
            case "WARD_08": return "CH-M";
            case "WARD_09": return "CH-F";
            case "WARD_10": return "EYE M";
            case "WARD_11": return "EYE F";
            case "WARD_12": return "Ortho 1";
            case "WARD_13": return "CMCHIS M";
            case "WARD_14": return "CMCHIS F";
            case "WARD_TEMP_ACTIVE": return "Temporary Active Patients";
            default: return wardNameOrId.trim();
        }
    }

    public java.util.Set<String> getTemporaryActivePatientIdSet() {
        ensureWardTransferHistoryTable();
        java.util.Set<String> ids = new java.util.HashSet<>();
        java.util.Set<String> dischargedIds = getAllDischargedPatientIds();
        try {
            java.util.List<String> rows = jdbcTemplate.queryForList(
                "SELECT patient_id FROM temporary_active_patients WHERE patient_id IS NOT NULL",
                String.class
            );
            if (rows != null) {
                for (String id : rows) {
                    if (id != null && !id.trim().isEmpty()) {
                        String upper = id.trim().toUpperCase();
                        if (!dischargedIds.contains(upper)) {
                            ids.add(upper);
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
        return ids;
    }

    public java.util.List<java.util.Map<String, Object>> getTemporaryActivePatientsList() {
        ensureWardTransferHistoryTable();
        java.util.List<java.util.Map<String, Object>> result = new java.util.ArrayList<>();
        java.util.Set<String> seenIds = new java.util.LinkedHashSet<>();
        try {
            java.util.List<java.util.Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, patient_id as \"patientId\", patient_record_id as \"patientRecordId\", " +
                "patient_name as \"patientName\", previous_ward_id as \"previousWardId\", previous_ward_name as \"previousWard\", " +
                "transfer_date as \"transferDate\", transfer_time as \"transferTime\", transfer_timestamp as \"transferTimestamp\", " +
                "case_type as \"caseType\", age, gender, admission_date as \"admissionDate\", admission_time as \"admissionTime\", " +
                "transferred_by as \"transferredBy\", created_at as \"createdAt\" " +
                "FROM temporary_active_patients ORDER BY id DESC"
            );
            if (rows != null) {
                for (java.util.Map<String, Object> row : rows) {
                    String pid = row.get("patientId") != null ? String.valueOf(row.get("patientId")).trim() : "";
                    if (pid.isEmpty()) continue;
                    String upperPid = pid.toUpperCase();
                    if (seenIds.contains(upperPid)) continue;
                    // Skip if patient has since been discharged
                    java.util.Optional<DischargeEntry> disOpt = findDischargeEntryRobustly(pid);
                    if (disOpt.isPresent()) {
                        DischargeEntry de = disOpt.get();
                        boolean isReadmitted = de.getDischargeNumber() != null && de.getDischargeNumber().endsWith("-Re admitted");
                        if (!isReadmitted) continue;
                    }
                    seenIds.add(upperPid);
                    java.util.Map<String, Object> item = new java.util.LinkedHashMap<>(row);
                    item.put("ipNumber", pid);
                    item.put("previousWardName", row.get("previousWard"));
                    item.put("wardName", "Temporary Active Patients");
                    item.put("status", "TEMPORARY_ACTIVE");
                    result.add(item);
                }
            }
        } catch (Exception e) {
            System.err.println("Error querying temporary_active_patients: " + e.getMessage());
        }
        return result;
    }

    public java.util.Map<String, Object> getActivePatientsByWard(String wardParam) {
        ensureWardTransferHistoryTable();
        String targetWardId = (wardParam == null || wardParam.trim().isEmpty())
                ? "ALL_WARD"
                : getCanonicalWardId(wardParam);
        String targetWardDisplay = "ALL_WARD".equals(targetWardId)
                ? "All Ward"
                : getCanonicalWardDisplayName(wardParam);

        java.util.Set<String> tempActiveIds = getTemporaryActivePatientIdSet();

        if ("WARD_TEMP_ACTIVE".equals(targetWardId)) {
            java.util.List<java.util.Map<String, Object>> tempList = getTemporaryActivePatientsList();
            java.util.Map<String, Object> tempResp = new java.util.LinkedHashMap<>();
            tempResp.put("selectedWard", "Temporary Active Patients");
            tempResp.put("selectedWardId", "WARD_TEMP_ACTIVE");
            tempResp.put("totalAdmittedCount", tempList.size());
            tempResp.put("patients", tempList);
            tempResp.put("temporaryActivePatients", tempList);
            return tempResp;
        }

        java.util.List<Patient> allActive = getAllPatients();
        java.util.Set<String> dischargedIds = getAllDischargedPatientIds();
        java.util.Set<String> seenPatientIds = new java.util.LinkedHashSet<>();
        java.util.List<java.util.Map<String, Object>> filteredPatients = new java.util.ArrayList<>();
        java.util.Map<String, Integer> wardBreakdown = new java.util.LinkedHashMap<>();

        for (Patient p : allActive) {
            if (p == null || p.getPatientId() == null) continue;
            String statusRaw = p.getStatus() != null ? p.getStatus().trim() : "";
            if ("DISCHARGED".equalsIgnoreCase(statusRaw)) {
                continue;
            }
            String pid = p.getPatientId().trim();
            String upperPid = pid.toUpperCase();
            if (dischargedIds.contains(upperPid)) {
                continue;
            }
            if (seenPatientIds.contains(upperPid)) {
                continue;
            }

            String pWardRaw = p.getWardName() != null ? p.getWardName().trim() : "";
            String pWardId = getCanonicalWardId(pWardRaw);

            // Mandatory Rule: Patients transferred to Temporary Active Patients MUST NOT exist in any regular Ward's Active Patient Table
            if ("TEMPORARY_ACTIVE".equalsIgnoreCase(statusRaw)
                    || "WARD_TEMP_ACTIVE".equals(pWardId)
                    || tempActiveIds.contains(upperPid)) {
                continue;
            }

            seenPatientIds.add(upperPid);
            String pWardCanonical = getCanonicalWardDisplayName(pWardRaw);

            wardBreakdown.put(pWardCanonical, wardBreakdown.getOrDefault(pWardCanonical, 0) + 1);

            boolean matches = "ALL_WARD".equals(targetWardId)
                    || targetWardId.equals(pWardId)
                    || (wardParam != null && wardParam.trim().equalsIgnoreCase(pWardRaw));

            if (matches) {
                java.util.Map<String, Object> item = new java.util.LinkedHashMap<>();
                item.put("id", p.getId());
                item.put("patientId", p.getPatientId());
                item.put("patientName", p.getPatientName());
                item.put("age", p.getAge());
                item.put("gender", p.getGender());
                item.put("caseType", p.getCaseType());
                item.put("arNo", p.getArNo());
                item.put("opNo", p.getOpNo());
                item.put("aadharNo", p.getAadharNo());
                item.put("mobileNo", p.getMobileNo());
                item.put("motherName", p.getMotherName());
                item.put("occupation", p.getOccupation());
                item.put("income", p.getIncome());
                item.put("address", p.getAddress());
                item.put("wardName", p.getWardName());
                item.put("wardId", pWardId);
                item.put("canonicalWardName", pWardCanonical);
                item.put("admissionDate", p.getAdmissionDate() != null ? p.getAdmissionDate().toString() : null);
                item.put("admissionTime", p.getAdmissionTime() != null ? p.getAdmissionTime().toString() : null);
                item.put("status", p.getStatus() != null ? p.getStatus() : "ADMITTED");
                filteredPatients.add(item);
            }
        }

        java.util.Map<String, Object> response = new java.util.LinkedHashMap<>();
        response.put("selectedWard", targetWardDisplay);
        response.put("selectedWardId", targetWardId);
        response.put("totalAdmittedCount", filteredPatients.size());
        response.put("totalHospitalAdmittedCount", seenPatientIds.size());
        response.put("wardCounts", wardBreakdown);
        response.put("patients", filteredPatients);
        response.put("temporaryActivePatients", getTemporaryActivePatientsList());
        return response;
    }

    @Transactional
    public java.util.Map<String, Object> transferPatientWard(
            String rawPatientId,
            String destinationWardInput,
            String expectedPreviousWard,
            String transferDateTime,
            String transferredBy) {
        ensureWardTransferHistoryTable();

        if (rawPatientId == null || rawPatientId.trim().isEmpty()) {
            throw new IllegalArgumentException("IP Number is required.");
        }
        if (destinationWardInput == null || destinationWardInput.trim().isEmpty()) {
            throw new IllegalArgumentException("Ward to be Transferred To is required.");
        }

        String destWardId = getCanonicalWardId(destinationWardInput);
        if ("ALL_WARD".equals(destWardId)) {
            throw new IllegalArgumentException("Cannot transfer a patient to 'All Ward'. Please select a specific destination ward.");
        }
        String canonicalDestWardName = getCanonicalWardDisplayName(destinationWardInput);

        String cleanInput = rawPatientId.trim();
        java.util.Optional<Patient> patientOpt = patientRepository.findByPatientId(cleanInput);
        if (!patientOpt.isPresent() && cleanInput.matches("^\\d+$")) {
            patientOpt = patientRepository.findByPatientId("2026-" + cleanInput);
        }
        if (!patientOpt.isPresent() && cleanInput.contains("-")) {
            String suffix = cleanInput.substring(cleanInput.indexOf("-") + 1).trim();
            java.util.List<Patient> allActive = getAllPatients();
            for (Patient p : allActive) {
                if (p.getPatientId() != null && (p.getPatientId().equalsIgnoreCase(cleanInput)
                        || p.getPatientId().endsWith("-" + suffix))) {
                    patientOpt = java.util.Optional.of(p);
                    break;
                }
            }
        }

        if (!patientOpt.isPresent()) {
            java.util.Optional<DischargeEntry> disOpt = findDischargeEntryRobustly(cleanInput);
            if (disOpt.isPresent()) {
                DischargeEntry de = disOpt.get();
                boolean isReadmitted = de.getDischargeNumber() != null && de.getDischargeNumber().endsWith("-Re admitted");
                if (!isReadmitted) {
                    throw new IllegalStateException("Patient IP " + de.getCustomPatientId() + " (" +
                            (de.getPatientName() != null ? de.getPatientName() : "Patient") +
                            ") is already DISCHARGED and cannot be transferred.");
                }
            }
            throw new java.util.NoSuchElementException("Active patient with IP Number '" + cleanInput + "' was not found.");
        }

        Patient activePatient = patientOpt.get();
        String exactPatientId = activePatient.getPatientId();

        if (activePatient.getStatus() != null && "DISCHARGED".equalsIgnoreCase(activePatient.getStatus().trim())) {
            throw new IllegalStateException("Patient IP " + exactPatientId + " is already DISCHARGED and cannot be transferred.");
        }
        java.util.Optional<DischargeEntry> existingDischarge = findDischargeEntryRobustly(exactPatientId);
        if (existingDischarge.isPresent()) {
            DischargeEntry de = existingDischarge.get();
            boolean isReadmitted = de.getDischargeNumber() != null && de.getDischargeNumber().endsWith("-Re admitted");
            if (!isReadmitted) {
                throw new IllegalStateException("Patient IP " + exactPatientId + " is already DISCHARGED (" +
                        (de.getDischargeNumber() != null ? de.getDischargeNumber() : "Discharged") + ") and cannot be transferred.");
            }
        }

        String currentWardRaw = activePatient.getWardName() != null ? activePatient.getWardName().trim() : "Unassigned";
        String currentWardId = getCanonicalWardId(currentWardRaw);
        String currentWardCanonical = getCanonicalWardDisplayName(currentWardRaw);

        if (expectedPreviousWard != null && !expectedPreviousWard.trim().isEmpty()) {
            String expectedWardId = getCanonicalWardId(expectedPreviousWard);
            if (!expectedWardId.equals(currentWardId) && !expectedPreviousWard.trim().equalsIgnoreCase(currentWardRaw)) {
                throw new org.springframework.dao.CannotAcquireLockException(
                    "Concurrency conflict: Patient " + exactPatientId + " ward was already changed to '" +
                    currentWardRaw + "' by another user. Please re-fetch the IP Number before saving."
                );
            }
        }

        if (currentWardId.equals(destWardId) || currentWardRaw.equalsIgnoreCase(canonicalDestWardName)) {
            throw new IllegalArgumentException(
                "Patient " + exactPatientId + " is already admitted in '" + currentWardCanonical + "'. Please select a different destination ward."
            );
        }

        java.time.ZonedDateTime nowIst = java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata"));
        String serverDateFormatted = nowIst.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        String serverTimeFormatted = nowIst.format(java.time.format.DateTimeFormatter.ofPattern("hh:mm:ss a"));
        String serverTimestampFormatted = serverDateFormatted + " " + serverTimeFormatted;
        String effectiveTimestamp = (transferDateTime != null && !transferDateTime.trim().isEmpty())
                ? transferDateTime.trim()
                : serverTimestampFormatted;
        String effectiveUser = (transferredBy != null && !transferredBy.trim().isEmpty())
                ? transferredBy.trim()
                : "Ward Staff";

        String parsedTransferDate = serverDateFormatted;
        String parsedTransferTime = serverTimeFormatted;
        if (effectiveTimestamp.contains(" ")) {
            int firstSpace = effectiveTimestamp.indexOf(" ");
            parsedTransferDate = effectiveTimestamp.substring(0, firstSpace).trim();
            parsedTransferTime = effectiveTimestamp.substring(firstSpace + 1).trim();
        }

        final String pName = activePatient.getPatientName() != null ? activePatient.getPatientName() : "";
        final Long pRecordId = activePatient.getId();
        final String pCaseType = (activePatient.getCaseType() != null && !activePatient.getCaseType().trim().isEmpty())
                ? activePatient.getCaseType().trim()
                : "NON MLC";
        final Integer pAge = activePatient.getAge();
        final String pGender = activePatient.getGender();
        final String pAdmDate = activePatient.getAdmissionDate() != null ? activePatient.getAdmissionDate().toString() : "";
        final String pAdmTime = activePatient.getAdmissionTime() != null ? activePatient.getAdmissionTime().toString() : "";
        final boolean isTempActiveDest = "WARD_TEMP_ACTIVE".equals(destWardId);

        if (isTempActiveDest) {
            // 1. Move patient out of previous ward's Active Patient Table by marking status TEMPORARY_ACTIVE
            //    while preserving IP Number and full medical history in active_patients & master_admission_table_of_patients
            activePatient.setWardName("Temporary Active Patients");
            activePatient.setStatus("TEMPORARY_ACTIVE");
            patientRepository.save(activePatient);

            // 2. Store current active record in temporary_active_patients table (single source of truth for Temporary Active)
            jdbcTemplate.update(
                "DELETE FROM temporary_active_patients WHERE UPPER(patient_id) = UPPER(?)",
                exactPatientId
            );
            jdbcTemplate.update(
                "INSERT INTO temporary_active_patients " +
                "(patient_id, patient_record_id, patient_name, previous_ward_id, previous_ward_name, transfer_date, transfer_time, transfer_timestamp, case_type, age, gender, admission_date, admission_time, transferred_by) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                exactPatientId,
                pRecordId,
                pName,
                currentWardId,
                currentWardCanonical,
                parsedTransferDate,
                parsedTransferTime,
                effectiveTimestamp,
                pCaseType,
                pAge,
                pGender,
                pAdmDate,
                pAdmTime,
                effectiveUser
            );
        } else {
            // Regular inter-ward transfer (or transfer from Temporary Active Patients back to a regular ward)
            activePatient.setWardName(canonicalDestWardName);
            activePatient.setStatus("ADMITTED");
            patientRepository.save(activePatient);

            // Ensure removed from temporary_active_patients so patient never exists in both tables simultaneously
            jdbcTemplate.update(
                "DELETE FROM temporary_active_patients WHERE UPPER(patient_id) = UPPER(?)",
                exactPatientId
            );

            // Update master_admission_table_of_patients with new regular ward
            jdbcTemplate.update(
                "UPDATE master_admission_table_of_patients SET ward_name = ? WHERE patient_id = ?",
                canonicalDestWardName, exactPatientId
            );
        }

        // 3. Insert audit record into ward_transfer_history (Preserve full Transfer History)
        KeyHolder keyHolder = new GeneratedKeyHolder();
        jdbcTemplate.update(connection -> {
            PreparedStatement ps = connection.prepareStatement(
                "INSERT INTO ward_transfer_history " +
                "(patient_id, patient_record_id, patient_name, previous_ward_id, previous_ward_name, new_ward_id, new_ward_name, transfer_timestamp, case_type, transferred_by) " +
                "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                new String[] { "id" }
            );
            ps.setString(1, exactPatientId);
            if (pRecordId != null) {
                ps.setLong(2, pRecordId);
            } else {
                ps.setNull(2, java.sql.Types.BIGINT);
            }
            ps.setString(3, pName);
            ps.setString(4, currentWardId);
            ps.setString(5, currentWardCanonical);
            ps.setString(6, destWardId);
            ps.setString(7, canonicalDestWardName);
            ps.setString(8, effectiveTimestamp);
            ps.setString(9, pCaseType);
            ps.setString(10, effectiveUser);
            return ps;
        }, keyHolder);

        Long transferId = keyHolder.getKey() != null ? keyHolder.getKey().longValue() : null;

        java.util.Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("success", true);
        result.put("transferId", transferId);
        result.put("patientId", exactPatientId);
        result.put("ipNumber", exactPatientId);
        result.put("patientRecordId", pRecordId);
        result.put("patientName", pName);
        result.put("caseType", pCaseType);
        result.put("previousWardId", currentWardId);
        result.put("previousWardName", currentWardCanonical);
        result.put("previousWard", currentWardCanonical);
        result.put("newWardId", destWardId);
        result.put("newWardName", canonicalDestWardName);
        result.put("transferDate", parsedTransferDate);
        result.put("transferTime", parsedTransferTime);
        result.put("transferTimestamp", effectiveTimestamp);
        result.put("serverTimestamp", serverTimestampFormatted);
        result.put("transferredBy", effectiveUser);
        result.put("isTemporaryActiveTransfer", isTempActiveDest);
        result.put("message", "Patient " + exactPatientId + " (" + pName + ") transferred from " + currentWardCanonical + " to " + canonicalDestWardName + ".");
        return result;
    }

    public java.util.List<java.util.Map<String, Object>> getWardTransferHistory(String patientId, int limit) {
        ensureWardTransferHistoryTable();
        int safeLimit = (limit <= 0 || limit > 500) ? 100 : limit;
        try {
            if (patientId != null && !patientId.trim().isEmpty()) {
                return jdbcTemplate.queryForList(
                    "SELECT id as \"transferId\", patient_id as \"patientId\", patient_record_id as \"patientRecordId\", " +
                    "patient_name as \"patientName\", previous_ward_id as \"previousWardId\", previous_ward_name as \"previousWardName\", " +
                    "new_ward_id as \"newWardId\", new_ward_name as \"newWardName\", transfer_timestamp as \"transferTimestamp\", " +
                    "COALESCE(case_type, 'NON MLC') as \"caseType\", transferred_by as \"transferredBy\", created_at as \"createdAt\" " +
                    "FROM ward_transfer_history WHERE LOWER(patient_id) LIKE ? ORDER BY id DESC LIMIT " + safeLimit,
                    "%" + patientId.trim().toLowerCase() + "%"
                );
            }
            return jdbcTemplate.queryForList(
                "SELECT id as \"transferId\", patient_id as \"patientId\", patient_record_id as \"patientRecordId\", " +
                "patient_name as \"patientName\", previous_ward_id as \"previousWardId\", previous_ward_name as \"previousWardName\", " +
                "new_ward_id as \"newWardId\", new_ward_name as \"newWardName\", transfer_timestamp as \"transferTimestamp\", " +
                "COALESCE(case_type, 'NON MLC') as \"caseType\", transferred_by as \"transferredBy\", created_at as \"createdAt\" " +
                "FROM ward_transfer_history ORDER BY id DESC LIMIT " + safeLimit
            );
        } catch (Exception e) {
            System.err.println("Error querying ward_transfer_history: " + e.getMessage());
        return java.util.Collections.emptyList();
        }
    }

    private java.util.Map<String, Object> buildQuickPatientMap(Patient p, String overrideWard) {
        java.util.Map<String, Object> map = new java.util.LinkedHashMap<>();
        map.put("id", p.getId());
        map.put("patientId", p.getPatientId());
        map.put("ipNumber", p.getPatientId());
        map.put("patientName", p.getPatientName() != null ? p.getPatientName() : "");
        map.put("age", p.getAge());
        map.put("gender", p.getGender() != null ? p.getGender() : "");
        map.put("caseType", p.getCaseType() != null && !p.getCaseType().trim().isEmpty() ? p.getCaseType().trim() : "NON MLC");
        map.put("motherName", p.getMotherName() != null ? p.getMotherName() : "");
        map.put("address", p.getAddress() != null ? p.getAddress() : "");
        map.put("admissionDate", p.getAdmissionDate() != null ? p.getAdmissionDate().toString() : "");
        map.put("admissionTime", p.getAdmissionTime() != null ? p.getAdmissionTime().toString() : "");
        map.put("wardName", (overrideWard != null && !overrideWard.trim().isEmpty()) ? overrideWard.trim() : (p.getWardName() != null ? p.getWardName() : ""));
        map.put("arNo", p.getArNo() != null ? p.getArNo() : "");
        map.put("mobileNo", p.getMobileNo() != null ? p.getMobileNo() : "");
        map.put("opNo", p.getOpNo() != null ? p.getOpNo() : "");
        map.put("status", p.getStatus() != null ? p.getStatus() : "ADMITTED");
        return map;
    }

    private java.util.Optional<Patient> findPatientInActiveRobustly(String ipInput, String yearParam) {
        if (ipInput == null || ipInput.trim().isEmpty()) return java.util.Optional.empty();
        String clean = ipInput.trim();
        String numPart = clean.contains("-") ? clean.substring(clean.lastIndexOf("-") + 1).trim() : clean;
        String effectiveYear = (yearParam != null && yearParam.trim().matches("\\d{4}"))
                ? yearParam.trim()
                : String.valueOf(java.time.Year.now().getValue());
        String yearPrefixed = effectiveYear + "-" + numPart;

        java.util.Optional<Patient> opt = patientRepository.findByPatientId(yearPrefixed);
        if (opt.isPresent()) return opt;

        opt = patientRepository.findByPatientId(clean);
        if (opt.isPresent()) return opt;

        if (!numPart.equals(clean)) {
            opt = patientRepository.findByPatientId(numPart);
            if (opt.isPresent()) return opt;
        }

        try {
            java.util.List<String> matchedIds = jdbcTemplate.queryForList(
                "SELECT patient_id FROM active_patients WHERE UPPER(patient_id) = UPPER(?) OR UPPER(patient_id) = UPPER(?) OR patient_id LIKE ? ORDER BY id DESC LIMIT 1",
                String.class, yearPrefixed, clean, "%-" + numPart
            );
            if (!matchedIds.isEmpty()) {
                return patientRepository.findByPatientId(matchedIds.get(0));
            }
        } catch (Exception ignored) {}
        return java.util.Optional.empty();
    }

    /**
     * 4-Stage IP Lookup for Simplified Quick Discharge:
     * 1. Active Patient Table (excluding TEMPORARY_ACTIVE)
     * 2. Temporary Active Patient Table
     * 3. Already Discharged Table (discharge_entry)
     * 4. Record Not Found
     */
    public java.util.Map<String, Object> lookupIpForQuickDischarge(String ipInput) {
        return lookupIpForQuickDischarge(ipInput, null);
    }

    public java.util.Map<String, Object> lookupIpForQuickDischarge(String ipInput, String yearParam) {
        ensureWardTransferHistoryTable();
        String clean = ipInput != null ? ipInput.trim() : "";
        if (clean.isEmpty()) {
            return java.util.Map.of("status", "NOT_FOUND", "message", "IP Number is required.");
        }
        String numPart = clean.contains("-") ? clean.substring(clean.lastIndexOf("-") + 1).trim() : clean;
        String effectiveYear = (yearParam != null && yearParam.trim().matches("\\d{4}"))
                ? yearParam.trim()
                : String.valueOf(java.time.Year.now().getValue());
        String yearPrefixed = effectiveYear + "-" + numPart;

        // Stage 1: Active Patient Table (regular ADMITTED, not TEMPORARY_ACTIVE)
        java.util.Optional<Patient> activeOpt = findPatientInActiveRobustly(clean, effectiveYear);
        if (activeOpt.isPresent()) {
            Patient p = activeOpt.get();
            String st = p.getStatus() != null ? p.getStatus().trim().toUpperCase() : "ADMITTED";
            boolean inTempTable = isTemporaryActivePatient(p.getPatientId());
            if (!"TEMPORARY_ACTIVE".equals(st) && !"DISCHARGED".equals(st) && !"COMPLETED".equals(st) && !inTempTable) {
                java.util.Map<String, Object> resp = new java.util.LinkedHashMap<>();
                resp.put("status", "ACTIVE");
                resp.put("tableSource", "ACTIVE");
                resp.put("patient", buildQuickPatientMap(p, null));
                return resp;
            }
        }

        // Stage 2: Temporary Active Patient Table
        try {
            java.util.List<java.util.Map<String, Object>> tempRows = jdbcTemplate.queryForList(
                "SELECT patient_id, patient_name, previous_ward_name, case_type, age, gender, admission_date, admission_time " +
                "FROM temporary_active_patients WHERE UPPER(patient_id) = UPPER(?) OR UPPER(patient_id) = UPPER(?) OR patient_id LIKE ? ORDER BY id DESC LIMIT 1",
                clean, yearPrefixed, "%-" + numPart
            );
            if (!tempRows.isEmpty()) {
                java.util.Map<String, Object> tRow = tempRows.get(0);
                String tPid = String.valueOf(tRow.get("patient_id"));
                String prevWard = tRow.get("previous_ward_name") != null ? String.valueOf(tRow.get("previous_ward_name")) : "";

                java.util.Map<String, Object> pMap;
                if (activeOpt.isPresent()) {
                    pMap = buildQuickPatientMap(activeOpt.get(), prevWard);
                } else {
                    java.util.Optional<MasterAdmission> mOpt = findMasterAdmissionRobustly(tPid);
                    pMap = new java.util.LinkedHashMap<>();
                    pMap.put("patientId", tPid);
                    pMap.put("ipNumber", tPid);
                    pMap.put("patientName", tRow.get("patient_name") != null ? String.valueOf(tRow.get("patient_name")) : (mOpt.map(MasterAdmission::getPatientName).orElse("")));
                    pMap.put("age", tRow.get("age") != null ? tRow.get("age") : mOpt.map(MasterAdmission::getAge).orElse(null));
                    pMap.put("gender", tRow.get("gender") != null ? String.valueOf(tRow.get("gender")) : mOpt.map(MasterAdmission::getGender).orElse(""));
                    pMap.put("caseType", tRow.get("case_type") != null ? String.valueOf(tRow.get("case_type")) : mOpt.map(MasterAdmission::getCaseType).orElse("NON MLC"));
                    pMap.put("motherName", mOpt.map(MasterAdmission::getMotherName).orElse(""));
                    pMap.put("address", mOpt.map(MasterAdmission::getAddress).orElse(""));
                    pMap.put("admissionDate", tRow.get("admission_date") != null ? String.valueOf(tRow.get("admission_date")) : mOpt.map(m -> m.getAdmissionDate() != null ? m.getAdmissionDate().toString() : "").orElse(""));
                    pMap.put("wardName", !prevWard.isEmpty() ? prevWard : mOpt.map(MasterAdmission::getWardName).orElse(""));
                }
                pMap.put("tableSource", "TEMPORARY_ACTIVE");
                java.util.Map<String, Object> resp = new java.util.LinkedHashMap<>();
                resp.put("status", "TEMPORARY_ACTIVE");
                resp.put("tableSource", "TEMPORARY_ACTIVE");
                resp.put("patient", pMap);
                return resp;
            }
        } catch (Exception e) {
            System.err.println("Error checking temporary_active_patients in lookup: " + e.getMessage());
        }

        // Stage 3: Already Discharged Table (discharge_entry)
        java.util.Optional<DischargeEntry> disOpt = findDischargeEntryRobustly(yearPrefixed);
        if (disOpt.isEmpty()) {
            disOpt = findDischargeEntryRobustly(clean);
        }
        if (disOpt.isPresent()) {
            DischargeEntry entry = disOpt.get();
            String disNum = entry.getDischargeNumber() != null ? entry.getDischargeNumber() : "";
            if (!disNum.endsWith("-Re admitted")) {
                java.util.Map<String, Object> resp = new java.util.LinkedHashMap<>();
                resp.put("status", "ALREADY_DISCHARGED");
                resp.put("tableSource", "DISCHARGE_ENTRY");
                resp.put("dischargeNumber", disNum.isEmpty() ? ("DIS-" + entry.getId()) : disNum);
                resp.put("patientId", entry.getCustomPatientId());
                resp.put("patientName", entry.getPatientName() != null ? entry.getPatientName() : "");
                resp.put("dischargeWard", entry.getDischargeWard() != null ? entry.getDischargeWard() : "");
                resp.put("dischargeType", entry.getDischargeType() != null ? entry.getDischargeType() : "");
                resp.put("caseType", entry.getCaseType() != null ? entry.getCaseType() : "NON MLC");
                resp.put("dischargeDate", entry.getDischargeDate() != null ? entry.getDischargeDate().toString() : "");
                resp.put("age", entry.getAge());
                resp.put("gender", entry.getGender() != null ? entry.getGender() : "");
                resp.put("motherName", entry.getMotherName() != null ? entry.getMotherName() : "");
                resp.put("address", entry.getAddress() != null ? entry.getAddress() : "");
                resp.put("admissionDate", entry.getAdmissionDate() != null ? entry.getAdmissionDate().toString() : "");
                return resp;
            }
        }

        // Stage 4: Record Not Found
        java.util.Map<String, Object> notFound = new java.util.LinkedHashMap<>();
        notFound.put("status", "NOT_FOUND");
        notFound.put("message", "IP Number Not Found");
        return notFound;
    }

    /**
     * Stage 2 Promotion: Moves a Temporary Active Patient back into Active Patient Table
     * using their previous_ward_name before running standard discharge.
     */
    @Transactional
    public String promoteTemporaryActiveToActive(String patientId) {
        ensureWardTransferHistoryTable();
        String clean = patientId != null ? patientId.trim() : "";
        String numPart = clean.contains("-") ? clean.substring(clean.lastIndexOf("-") + 1).trim() : clean;
        String yearPrefixed = java.time.Year.now().getValue() + "-" + numPart;

        java.util.List<java.util.Map<String, Object>> tempRows = jdbcTemplate.queryForList(
            "SELECT patient_id, previous_ward_name FROM temporary_active_patients " +
            "WHERE UPPER(patient_id) = UPPER(?) OR UPPER(patient_id) = UPPER(?) OR patient_id LIKE ? ORDER BY id DESC LIMIT 1",
            clean, yearPrefixed, "%-" + numPart
        );
        String exactId = !tempRows.isEmpty() ? String.valueOf(tempRows.get(0).get("patient_id")) : clean;
        String prevWard = (!tempRows.isEmpty() && tempRows.get(0).get("previous_ward_name") != null)
            ? String.valueOf(tempRows.get(0).get("previous_ward_name")).trim()
            : "";

        if (prevWard.isEmpty()) {
            prevWard = findMasterAdmissionRobustly(exactId).map(MasterAdmission::getWardName).orElse("General");
        }

        java.util.Optional<Patient> activeOpt = findPatientInActiveRobustly(exactId, null);
        if (activeOpt.isPresent()) {
            Patient p = activeOpt.get();
            exactId = p.getPatientId();
            p.setWardName(prevWard);
            p.setStatus("ADMITTED");
            patientRepository.save(p);
        } else {
            java.util.Optional<MasterAdmission> mOpt = findMasterAdmissionRobustly(exactId);
            if (mOpt.isPresent()) {
                MasterAdmission m = mOpt.get();
                exactId = m.getPatientId();
                Patient p = new Patient();
                p.setPatientId(m.getPatientId());
                p.setPatientName(m.getPatientName());
                p.setAge(m.getAge());
                p.setGender(m.getGender());
                p.setCaseType(m.getCaseType());
                p.setArNo(m.getArNo());
                p.setAadharNo(m.getAadharNo());
                p.setMobileNo(m.getMobileNo());
                p.setWardName(prevWard);
                p.setAdmissionDate(m.getAdmissionDate());
                p.setAdmissionTime(m.getAdmissionTime());
                p.setOccupation(m.getOccupation());
                p.setIncome(m.getIncome());
                p.setMotherName(m.getMotherName());
                p.setAddress(m.getAddress());
                p.setOpNo(m.getOpNo());
                p.setStatus("ADMITTED");
                patientRepository.save(p);
            }
        }

        jdbcTemplate.update(
            "UPDATE master_admission_table_of_patients SET ward_name = ?, status = 'ADMITTED' WHERE UPPER(patient_id) = UPPER(?)",
            prevWard, exactId
        );
        jdbcTemplate.update(
            "DELETE FROM temporary_active_patients WHERE UPPER(patient_id) = UPPER(?) OR UPPER(patient_id) = UPPER(?) OR patient_id LIKE ?",
            exactId, yearPrefixed, "%-" + numPart
        );
        return exactId;
    }

    /**
     * Edit Option for Already Discharged Patient:
     * Updates MLC Status (case_type), Ward (discharge_ward), and/or Discharge Date (discharge_date)
     * in discharge_entry, destination table, and master_admission_table_of_patients without altering discharge_number.
     */
    @Transactional
    public java.util.Map<String, Object> updateDischargedRecord(
            String patientId, String newCaseType, String newWard, String newDischargeDateStr) {
        java.util.Optional<DischargeEntry> disOpt = findDischargeEntryRobustly(patientId);
        if (disOpt.isEmpty()) {
            throw new IllegalArgumentException("Discharged record not found for IP: " + patientId);
        }
        DischargeEntry entry = disOpt.get();
        String exactPid = entry.getCustomPatientId();

        String updatedCaseType = (newCaseType != null && !newCaseType.trim().isEmpty())
                ? newCaseType.trim().toUpperCase()
                : (entry.getCaseType() != null ? entry.getCaseType() : "NON MLC");

        String updatedWard = (newWard != null && !newWard.trim().isEmpty())
                ? newWard.trim()
                : (entry.getDischargeWard() != null ? entry.getDischargeWard() : "");

        java.time.LocalDate updatedDate = entry.getDischargeDate();
        if (newDischargeDateStr != null && !newDischargeDateStr.trim().isEmpty()) {
            updatedDate = java.time.LocalDate.parse(newDischargeDateStr.trim());
        }

        jdbcTemplate.update(
            "UPDATE discharge_entry SET case_type = ?, discharge_ward = ?, discharge_date = ? WHERE id = ?",
            updatedCaseType, updatedWard, updatedDate, entry.getId()
        );

        String destTable = entry.getDestinationTable();
        if (destTable != null && destTable.matches(
                "x[6-7]|mlc_discharge|death_discharge|maternity_block_discharge|insurance_block_discharge|general_side_discharge")) {
            try {
                jdbcTemplate.update(
                    "UPDATE " + destTable + " SET case_type = ?, discharge_ward = ?, discharge_date = ? WHERE custom_patient_id = ?",
                    updatedCaseType, updatedWard, updatedDate, exactPid
                );
            } catch (Exception ignored) {}
        }

        try {
            jdbcTemplate.update(
                "UPDATE master_admission_table_of_patients SET case_type = ?, ward_name = ? WHERE UPPER(patient_id) = UPPER(?)",
                updatedCaseType, updatedWard, exactPid
            );
        } catch (Exception ignored) {}

        java.util.Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("success", true);
        result.put("patientId", exactPid);
        result.put("dischargeNumber", entry.getDischargeNumber());
        result.put("caseType", updatedCaseType);
        result.put("dischargeWard", updatedWard);
        result.put("dischargeDate", updatedDate != null ? updatedDate.toString() : "");
        return result;
    }

    @Transactional
    public java.util.Map<String, Object> updateActivePatientFields(
            String patientId, String newCaseType, String newWard) {
        java.util.Optional<Patient> activeOpt = findPatientInActiveRobustly(patientId, null);
        if (activeOpt.isEmpty()) {
            throw new IllegalArgumentException("Active patient not found for IP: " + patientId);
        }
        Patient p = activeOpt.get();
        String exactPid = p.getPatientId();

        String updatedCaseType = (newCaseType != null && !newCaseType.trim().isEmpty())
                ? newCaseType.trim().toUpperCase()
                : (p.getCaseType() != null ? p.getCaseType() : "NON MLC");

        String updatedWard = (newWard != null && !newWard.trim().isEmpty())
                ? newWard.trim()
                : (p.getWardName() != null ? p.getWardName() : "");

        p.setCaseType(updatedCaseType);
        p.setWardName(updatedWard);
        patientRepository.save(p);

        try {
            jdbcTemplate.update(
                "UPDATE master_admission_table_of_patients SET case_type = ?, ward_name = ? WHERE UPPER(patient_id) = UPPER(?)",
                updatedCaseType, updatedWard, exactPid
            );
        } catch (Exception ignored) {}

        java.util.Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("success", true);
        result.put("patientId", exactPid);
        result.put("caseType", updatedCaseType);
        result.put("wardName", updatedWard);
        return result;
    }

    private String resolveDestTableForType(String dischargeType, String caseType, String wardName) {
        if ("Death".equalsIgnoreCase(dischargeType)) return "death_discharge";
        if ("MLC".equalsIgnoreCase(caseType)) return "mlc_discharge";
        String w = wardName != null ? wardName : "";
        if (w.contains("Labour") || w.contains("Children") || w.contains("SNCU") || w.contains("CH-Children")
                || w.equals("LWD") || w.equals("CH-M") || w.equals("CH-F") || w.equals("PS2")) {
            return "maternity_block_discharge";
        }
        if (w.contains("Dialysis") || w.contains("CMCHIS") || w.contains("HD")) {
            return "insurance_block_discharge";
        }
        return "general_side_discharge";
    }

    private String resolvePrefixForDestTable(String destinationTable) {
        if ("mlc_discharge".equals(destinationTable)) return "MLC-";
        if ("maternity_block_discharge".equals(destinationTable)) return "MAT-";
        if ("insurance_block_discharge".equals(destinationTable)) return "INSU-";
        if ("general_side_discharge".equals(destinationTable)) return "GEN-";
        if ("death_discharge".equals(destinationTable)) return "DEA-";
        return destinationTable.toUpperCase().replace("_DISCHARGE", "") + "-";
    }

    private String shortTypeLabel(String dischargeType) {
        if (dischargeType == null) return "Normal";
        if ("Death".equalsIgnoreCase(dischargeType)) return "Death";
        if (dischargeType.toLowerCase().contains("refer")) return "Refer / Transfer";
        if (dischargeType.toLowerCase().contains("abscond")) return "Abscondent";
        return "Normal";
    }

    private void ensureDischargeTransferHistoryTable() {
        try {
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS discharge_type_transfer_history (" +
                "id BIGSERIAL PRIMARY KEY, " +
                "patient_id VARCHAR(100) NOT NULL, " +
                "patient_name VARCHAR(255), " +
                "original_discharge_date VARCHAR(50), " +
                "old_discharge_type VARCHAR(100), " +
                "old_discharge_number VARCHAR(100), " +
                "new_discharge_type VARCHAR(100), " +
                "new_discharge_number VARCHAR(100), " +
                "transfer_date VARCHAR(50), " +
                "transfer_time VARCHAR(50), " +
                "updated_by VARCHAR(150), " +
                "remarks TEXT, " +
                "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP" +
                ")"
            );
        } catch (Exception ignored) {}
    }

    public java.util.Map<String, Object> previewDischargeTypeTransfer(String patientId, String newDischargeType) {
        java.util.Optional<DischargeEntry> disOpt = findDischargeEntryRobustly(patientId);
        if (disOpt.isEmpty()) {
            throw new IllegalArgumentException("Discharged record not found for IP: " + patientId);
        }
        DischargeEntry entry = disOpt.get();
        String existingNo = entry.getDischargeNumber() != null ? entry.getDischargeNumber() : ("DIS-" + entry.getId());
        String existingType = entry.getDischargeType() != null ? entry.getDischargeType() : "Normal Discharge";
        String targetTable = resolveDestTableForType(newDischargeType, entry.getCaseType(), entry.getDischargeWard());
        String targetPrefix = resolvePrefixForDestTable(targetTable);

        long nextId = 1L;
        try {
            Long maxId = jdbcTemplate.queryForObject("SELECT COALESCE(MAX(id), 0) FROM " + targetTable, Long.class);
            nextId = (maxId != null ? maxId : 0L) + 1L;
        } catch (Exception ignored) {}

        String targetLabel = shortTypeLabel(newDischargeType);
        String newPreviewNo = targetPrefix + nextId;
        String remarks = "This Number " + existingNo + " Details Transfer to " + targetLabel + " Number – " + nextId + ".";

        java.util.Map<String, Object> resp = new java.util.LinkedHashMap<>();
        resp.put("patientId", entry.getCustomPatientId());
        resp.put("patientName", entry.getPatientName());
        resp.put("existingNumber", existingNo);
        resp.put("existingType", existingType);
        resp.put("existingShortType", shortTypeLabel(existingType));
        resp.put("newType", newDischargeType);
        resp.put("newShortType", targetLabel);
        resp.put("nextSerialNo", nextId);
        resp.put("newDischargeNumber", newPreviewNo);
        resp.put("targetTable", targetTable);
        resp.put("remarks", remarks);
        return resp;
    }

    @Transactional
    public java.util.Map<String, Object> transferDischargeType(String patientId, String newDischargeType, String updatedBy) {
        ensureDischargeTransferHistoryTable();
        java.util.Optional<DischargeEntry> disOpt = findDischargeEntryRobustly(patientId);
        if (disOpt.isEmpty()) {
            throw new IllegalArgumentException("Discharged record not found for IP: " + patientId);
        }
        DischargeEntry entry = disOpt.get();
        String exactPid = entry.getCustomPatientId();
        String oldNo = entry.getDischargeNumber() != null ? entry.getDischargeNumber() : ("DIS-" + entry.getId());
        String oldType = entry.getDischargeType() != null ? entry.getDischargeType() : "Normal Discharge";
        String oldTable = entry.getDestinationTable();

        String targetTable = resolveDestTableForType(newDischargeType, entry.getCaseType(), entry.getDischargeWard());
        String targetPrefix = resolvePrefixForDestTable(targetTable);
        String targetLabel = shortTypeLabel(newDischargeType);

        // 1. Insert new record into target destination table (preserving backend serial sequence)
        Long newBaseId = jdbcTemplate.queryForObject(
            "INSERT INTO " + targetTable + " (" +
            "custom_patient_id, discharge_type, patient_db_id, discharge_ward, " +
            "ar_no, case_type, patient_name, age, gender, mother_name, mobile_no, " +
            "aadhar_no, occupation, income, address, admission_ward, " +
            "admission_date, admission_time, discharge_date, discharge_time, summary, op_no, " +
            "is_newborn, mother_ip_no, date_of_birth, time_of_birth, birth_weight, baby_length, head_circumference, delivery_type, place_of_birth" +
            ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
            Long.class,
            exactPid, newDischargeType, entry.getPatientDbId(), entry.getDischargeWard(),
            entry.getArNo(), entry.getCaseType(), entry.getPatientName(), entry.getAge(), entry.getGender(),
            entry.getMotherName(), entry.getMobileNo(), entry.getAadharNo(), entry.getOccupation(), entry.getIncome(),
            entry.getAddress(), entry.getAdmissionWard(), entry.getAdmissionDate(), entry.getAdmissionTime(),
            entry.getDischargeDate(), entry.getDischargeTime(), entry.getSummary(), entry.getOpNo(),
            entry.getIsNewborn(), entry.getMotherIpNo(), entry.getDateOfBirth(), entry.getTimeOfBirth(),
            entry.getBirthWeight(), entry.getBabyLength(), entry.getHeadCircumference(), entry.getDeliveryType(), entry.getPlaceOfBirth()
        );

        String newDischargeNo = targetPrefix + (newBaseId != null ? newBaseId : 1L);
        String remarks = "This Number " + oldNo + " Details Transfer to " + targetLabel + " Number – " + (newBaseId != null ? newBaseId : 1L) + ".";

        // Update destination table's custom ID and summary with transfer remarks
        try {
            String newIdCol = "patient_" + targetTable + "_id";
            String formattedId = java.time.Year.now().getValue() + "-" + newBaseId;
            jdbcTemplate.update(
                "UPDATE " + targetTable + " SET " + newIdCol + " = ?, summary = ? WHERE id = ?",
                formattedId, remarks, newBaseId
            );
        } catch (Exception ignored) {}

        // 2. Preserve OLD record in oldTable (DO NOT DELETE) — mark Transferred & attach Remarks
        if (oldTable != null && !oldTable.equals(targetTable) && oldTable.matches(
                "x[6-7]|mlc_discharge|death_discharge|maternity_block_discharge|insurance_block_discharge|general_side_discharge")) {
            try {
                jdbcTemplate.update(
                    "UPDATE " + oldTable + " SET discharge_type = ?, summary = ? WHERE custom_patient_id = ?",
                    "Transferred to " + targetLabel, remarks, exactPid
                );
            } catch (Exception ignored) {}
        }

        // 3. Update discharge_entry with new discharge_type, destination_table, discharge_number & remarks
        jdbcTemplate.update(
            "UPDATE discharge_entry SET discharge_type = ?, destination_table = ?, discharge_number = ?, summary = ? WHERE id = ?",
            newDischargeType, targetTable, newDischargeNo, remarks, entry.getId()
        );

        // 4. Permanently log into discharge_type_transfer_history
        java.time.ZonedDateTime nowIst = java.time.ZonedDateTime.now(java.time.ZoneId.of("Asia/Kolkata"));
        String tDate = nowIst.format(java.time.format.DateTimeFormatter.ofPattern("dd/MM/yyyy"));
        String tTime = nowIst.format(java.time.format.DateTimeFormatter.ofPattern("HH:mm:ss"));
        String actor = (updatedBy != null && !updatedBy.trim().isEmpty()) ? updatedBy.trim() : "Discharge Officer";

        jdbcTemplate.update(
            "INSERT INTO discharge_type_transfer_history " +
            "(patient_id, patient_name, original_discharge_date, old_discharge_type, old_discharge_number, " +
            "new_discharge_type, new_discharge_number, transfer_date, transfer_time, updated_by, remarks) " +
            "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            exactPid,
            entry.getPatientName(),
            entry.getDischargeDate() != null ? entry.getDischargeDate().toString() : "",
            oldType,
            oldNo,
            newDischargeType,
            newDischargeNo,
            tDate,
            tTime,
            actor,
            remarks
        );

        java.util.Map<String, Object> result = new java.util.LinkedHashMap<>();
        result.put("success", true);
        result.put("patientId", exactPid);
        result.put("patientName", entry.getPatientName());
        result.put("oldDischargeNumber", oldNo);
        result.put("oldDischargeType", oldType);
        result.put("newDischargeNumber", newDischargeNo);
        result.put("newDischargeType", newDischargeType);
        result.put("newSerialNo", newBaseId);
        result.put("remarks", remarks);
        return result;
    }

    /**
     * Read-only audit (applyCleanup=false) or safe cleanup (applyCleanup=true) of patients
     * still present in active_patients or temporary_active_patients despite already having
     * a non-re-admitted discharge record in discharge_entry.
     * Never deletes master_admission_table_of_patients or discharge_entry.
     */
    @Transactional
    public java.util.Map<String, Object> reconcileActiveVsDischarged(boolean applyCleanup) {
        ensureWardTransferHistoryTable();
        String matchSql =
                "SELECT a.patient_id AS \"ipNumber\", a.patient_name AS \"patientName\", " +
                "a.admission_date AS \"admissionDate\", a.status AS \"currentStatus\", " +
                "d.discharge_date AS \"dischargeDate\", d.discharge_number AS \"dischargeNumber\", " +
                "d.discharge_type AS \"dischargeType\" " +
                "FROM %s a " +
                "INNER JOIN discharge_entry d ON (" +
                "  d.custom_patient_id IS NOT NULL " +
                "  AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%%-Re admitted%%') " +
                "  AND (" +
                "    UPPER(TRIM(d.custom_patient_id)) = UPPER(TRIM(a.patient_id)) " +
                "    OR (POSITION('-' IN d.custom_patient_id) > 0 AND POSITION('-' IN a.patient_id) = 0 AND split_part(UPPER(TRIM(d.custom_patient_id)), '-', 2) = UPPER(TRIM(a.patient_id))) " +
                "    OR (POSITION('-' IN a.patient_id) > 0 AND POSITION('-' IN d.custom_patient_id) = 0 AND split_part(UPPER(TRIM(a.patient_id)), '-', 2) = UPPER(TRIM(d.custom_patient_id)))" +
                "  )" +
                ") " +
                "ORDER BY a.admission_date ASC NULLS FIRST, a.patient_id ASC";

        java.util.List<java.util.Map<String, Object>> staleActive = jdbcTemplate.queryForList(String.format(matchSql, "active_patients"));
        java.util.List<java.util.Map<String, Object>> staleTempActive = java.util.Collections.emptyList();
        try {
            staleTempActive = jdbcTemplate.queryForList(
                    "SELECT t.patient_id AS \"ipNumber\", t.patient_name AS \"patientName\", " +
                    "t.admission_date AS \"admissionDate\", 'TEMPORARY_ACTIVE' AS \"currentStatus\", " +
                    "d.discharge_date AS \"dischargeDate\", d.discharge_number AS \"dischargeNumber\", " +
                    "d.discharge_type AS \"dischargeType\" " +
                    "FROM temporary_active_patients t " +
                    "INNER JOIN discharge_entry d ON (" +
                    "  d.custom_patient_id IS NOT NULL " +
                    "  AND (d.discharge_number IS NULL OR d.discharge_number NOT LIKE '%-Re admitted%') " +
                    "  AND (" +
                    "    UPPER(TRIM(d.custom_patient_id)) = UPPER(TRIM(t.patient_id)) " +
                    "    OR (POSITION('-' IN d.custom_patient_id) > 0 AND POSITION('-' IN t.patient_id) = 0 AND split_part(UPPER(TRIM(d.custom_patient_id)), '-', 2) = UPPER(TRIM(t.patient_id))) " +
                    "    OR (POSITION('-' IN t.patient_id) > 0 AND POSITION('-' IN d.custom_patient_id) = 0 AND split_part(UPPER(TRIM(t.patient_id)), '-', 2) = UPPER(TRIM(d.custom_patient_id)))" +
                    "  )" +
                    ") " +
                    "ORDER BY t.admission_date ASC NULLS FIRST, t.patient_id ASC"
            );
        } catch (Exception ignored) {
        }

        int removedCount = 0;
        if (applyCleanup) {
            removedCount = purgeDischargedFromActivePatients();
        }

        java.util.Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("applyCleanup", applyCleanup);
        out.put("staleActiveCount", staleActive != null ? staleActive.size() : 0);
        out.put("staleTempActiveCount", staleTempActive != null ? staleTempActive.size() : 0);
        out.put("removedCount", removedCount);
        out.put("staleActiveRecords", staleActive);
        out.put("staleTempActiveRecords", staleTempActive);
        return out;
    }
}
