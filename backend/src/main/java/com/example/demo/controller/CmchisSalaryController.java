package com.example.demo.controller;

import com.example.demo.service.EmailService;
import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.security.SecureRandom;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/cmchis-salary")
public class CmchisSalaryController {

    private static final String AUTHORIZED_EMAIL = "rajaji.gh@gmail.com";
    private static final SecureRandom RANDOM = new SecureRandom();
    private final Map<String, OtpRecord> otpStore = new ConcurrentHashMap<>();

    private static class OtpRecord {
        final String otp;
        final LocalDateTime expiresAt;
        OtpRecord(String otp, LocalDateTime expiresAt) {
            this.otp = otp;
            this.expiresAt = expiresAt;
        }
    }

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private EmailService emailService;

    @PostConstruct
    public void initTables() {
        try {
            // 1. cmchis_employee_master
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_employee_master ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "employee_code VARCHAR(50) UNIQUE NOT NULL, "
                + "employee_name VARCHAR(255) NOT NULL, "
                + "designation VARCHAR(150) NOT NULL, "
                + "aadhaar_last4 VARCHAR(10), "
                + "bank_account_no VARCHAR(80) NOT NULL, "
                + "ifsc_code VARCHAR(30) NOT NULL, "
                + "bank_name VARCHAR(150), "
                + "basic_monthly_rate NUMERIC(12,2) NOT NULL DEFAULT 0, "
                + "salary_percentage NUMERIC(6,2) NOT NULL DEFAULT 100, "
                + "status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE', "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );

            // 2. cmchis_salary_settings
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_salary_settings ("
                + "id INTEGER PRIMARY KEY, "
                + "percentage_mode VARCHAR(40) NOT NULL DEFAULT 'RATE_PERCENT', "
                + "default_percentage NUMERIC(6,2) NOT NULL DEFAULT 100, "
                + "updated_by VARCHAR(150), "
                + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );
            jdbcTemplate.update(
                "INSERT INTO cmchis_salary_settings (id, percentage_mode, default_percentage, updated_by) "
                + "VALUES (1, 'RATE_PERCENT', 100, 'SYSTEM') ON CONFLICT (id) DO NOTHING"
            );

            // 3. cmchis_salary_month
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_salary_month ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "salary_month INTEGER NOT NULL, "
                + "salary_year INTEGER NOT NULL, "
                + "total_calendar_days INTEGER NOT NULL, "
                + "status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', "
                + "total_employees INTEGER NOT NULL DEFAULT 0, "
                + "total_amount NUMERIC(14,2) NOT NULL DEFAULT 0, "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                + "UNIQUE (salary_month, salary_year)"
                + ")"
            );

            // 4. cmchis_salary_details
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_salary_details ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "salary_month INTEGER NOT NULL, "
                + "salary_year INTEGER NOT NULL, "
                + "employee_id BIGINT NOT NULL, "
                + "employee_code VARCHAR(50) NOT NULL, "
                + "employee_name VARCHAR(255) NOT NULL, "
                + "designation VARCHAR(150), "
                + "bank_account_no VARCHAR(80), "
                + "ifsc_code VARCHAR(30), "
                + "bank_name VARCHAR(150), "
                + "basic_monthly_rate NUMERIC(12,2) NOT NULL DEFAULT 0, "
                + "salary_percentage NUMERIC(6,2) NOT NULL DEFAULT 100, "
                + "percentage_mode VARCHAR(40) NOT NULL DEFAULT 'RATE_PERCENT', "
                + "total_calendar_days INTEGER NOT NULL DEFAULT 30, "
                + "working_days NUMERIC(6,2) NOT NULL DEFAULT 30, "
                + "total_rate NUMERIC(12,2) NOT NULL DEFAULT 0, "
                + "payable_salary NUMERIC(12,2) NOT NULL DEFAULT 0, "
                + "is_partial BOOLEAN NOT NULL DEFAULT FALSE, "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                + "UNIQUE (salary_month, salary_year, employee_id)"
                + ")"
            );

            // 5. cmchis_partial_salary
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_partial_salary ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "salary_month INTEGER NOT NULL, "
                + "salary_year INTEGER NOT NULL, "
                + "employee_id BIGINT NOT NULL, "
                + "employee_code VARCHAR(50), "
                + "employee_name VARCHAR(255), "
                + "total_calendar_days INTEGER NOT NULL, "
                + "working_days NUMERIC(6,2) NOT NULL, "
                + "payable_salary NUMERIC(12,2) NOT NULL, "
                + "remarks TEXT, "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );

            // 6. cmchis_bank_statement
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_bank_statement ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "salary_month INTEGER NOT NULL, "
                + "salary_year INTEGER NOT NULL, "
                + "total_employees INTEGER NOT NULL DEFAULT 0, "
                + "total_amount NUMERIC(14,2) NOT NULL DEFAULT 0, "
                + "generated_by VARCHAR(150), "
                + "generated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );

            // 7. cmchis_salary_approval
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_salary_approval ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "salary_month INTEGER NOT NULL, "
                + "salary_year INTEGER NOT NULL, "
                + "status VARCHAR(30) NOT NULL DEFAULT 'DRAFT', "
                + "prepared_by VARCHAR(150), "
                + "verified_by VARCHAR(150), "
                + "approved_by VARCHAR(150), "
                + "locked_at TIMESTAMP, "
                + "reopen_reason TEXT, "
                + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                + "UNIQUE (salary_month, salary_year)"
                + ")"
            );

            // 8. cmchis_salary_audit_log
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_salary_audit_log ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "action VARCHAR(80) NOT NULL, "
                + "salary_period VARCHAR(40), "
                + "employee_code VARCHAR(50), "
                + "details TEXT, "
                + "performed_by VARCHAR(150), "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );

            // Extended Employee Profile columns
            jdbcTemplate.execute("ALTER TABLE cmchis_employee_master ADD COLUMN IF NOT EXISTS father_name VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE cmchis_employee_master ADD COLUMN IF NOT EXISTS mother_name VARCHAR(255)");
            jdbcTemplate.execute("ALTER TABLE cmchis_employee_master ADD COLUMN IF NOT EXISTS address TEXT");
            jdbcTemplate.execute("ALTER TABLE cmchis_employee_master ADD COLUMN IF NOT EXISTS blood_group VARCHAR(20)");
            jdbcTemplate.execute("ALTER TABLE cmchis_employee_master ADD COLUMN IF NOT EXISTS dob VARCHAR(30)");
            jdbcTemplate.execute("ALTER TABLE cmchis_employee_master ADD COLUMN IF NOT EXISTS date_of_joining VARCHAR(30)");
            jdbcTemplate.execute("ALTER TABLE cmchis_employee_master ADD COLUMN IF NOT EXISTS marital_status VARCHAR(30)");
            jdbcTemplate.execute("ALTER TABLE cmchis_employee_master ADD COLUMN IF NOT EXISTS mobile_number VARCHAR(30)");

            // 9. cmchis_employee_leave
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS cmchis_employee_leave ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "employee_code VARCHAR(50) NOT NULL, "
                + "employee_name VARCHAR(255) NOT NULL, "
                + "leave_type VARCHAR(100) NOT NULL, "
                + "from_date VARCHAR(30) NOT NULL, "
                + "to_date VARCHAR(30) NOT NULL, "
                + "no_of_days INTEGER NOT NULL DEFAULT 1, "
                + "status VARCHAR(30) NOT NULL DEFAULT 'Approved', "
                + "remarks TEXT, "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );

            // Seed the 19 official CMCHIS Staff Employees (idempotent ON CONFLICT DO NOTHING — preserves any manual edits)
            seedOfficialCmchisEmployees();
        } catch (Exception e) {
            System.err.println("Error initializing CMCHIS Salary tables: " + e.getMessage());
        }
    }

    private void seedOfficialCmchisEmployees() {
        Object[][] staff = new Object[][] {
            { "CM01", "N. SIVASANKAR",   "Manager",              "108801000014736", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("20160") },
            { "CM02", "G. MALA",         "Account Assistant",    "28101000017566",  "IOBA0000281", "Indian Overseas Bank", new BigDecimal("20832") },
            { "CM03", "T. SANTHI",       "Staff Nurse",          "108801000026137", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18900") },
            { "CM04", "P. ABINAYA",      "Staff Nurse",          "108801000026127", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18900") },
            { "CM05", "K. VEERAMANI",    "Staff Nurse",          "273501000009068", "IOBA0002735", "Indian Overseas Bank", new BigDecimal("18900") },
            { "CM06", "S. HELAN SELVI",  "Staff Nurse",          "108801000027860", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18900") },
            { "CM07", "S. UMADEVI",      "Staff Nurse",          "108801000027877", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18900") },
            { "CM08", "P. SAKTHIPRIYA",  "Staff Nurse",          "108801000027866", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18000") },
            { "CM09", "R. VENNILA",      "Multi Purpose Worker", "108801000027887", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("12000") },
            { "CM10", "K. SATHIYA",      "Staff Nurse",          "108801000030894", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18000") },
            { "CM11", "R. RANJITHA",     "Staff Nurse",          "28101000038842",  "IOBA0000281", "Indian Overseas Bank", new BigDecimal("18000") },
            { "CM12", "PAVITHRA",        "Staff Nurse",          "108801000030896", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18000") },
            { "CM13", "P. MEENATCHI",    "Dialysis Technician",  "108801000026152", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18240") },
            { "CM14", "B. NANDHINI",     "Dialysis Technician",  "108801000026151", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("18240") },
            { "CM15", "M. SANDHIYA",     "Dialysis Technician",  "108801000026366", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("13200") },
            { "CM16", "P. AJITH",        "Multi Purpose Worker", "108801000026112", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("12750") },
            { "CM17", "E. AROCKIYAMARY", "Multi Purpose Worker", "108801000028052", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("8925")  },
            { "CM18", "A. VETRIVEL",     "Multi Purpose Worker", "108801000027981", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("12600") },
            { "CM19", "RAMYAKRISHNAN",   "Data Entry Operator",  "108801000032752", "IOBA0001088", "Indian Overseas Bank", new BigDecimal("12000") }
        };
        for (Object[] s : staff) {
            jdbcTemplate.update(
                "INSERT INTO cmchis_employee_master "
                + "(employee_code, employee_name, designation, bank_account_no, ifsc_code, bank_name, basic_monthly_rate, salary_percentage, status) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, 100, 'ACTIVE') ON CONFLICT (employee_code) DO NOTHING",
                s[0], s[1], s[2], s[3], s[4], s[5], s[6]
            );
        }
    }

    private void logAudit(String action, String period, String empCode, String details, String performedBy) {
        try {
            jdbcTemplate.update(
                "INSERT INTO cmchis_salary_audit_log (action, salary_period, employee_code, details, performed_by) VALUES (?, ?, ?, ?, ?)",
                action, period, empCode, details, performedBy != null ? performedBy : AUTHORIZED_EMAIL
            );
        } catch (Exception ignored) {}
    }

    private String formatPeriod(int month, int year) {
        String[] names = { "", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" };
        String mName = (month >= 1 && month <= 12) ? names[month] : String.valueOf(month);
        return mName + "-" + year;
    }

    private int getCalendarDays(int month, int year) {
        return YearMonth.of(year, month).lengthOfMonth();
    }

    private BigDecimal toDec(Object val, BigDecimal fallback) {
        if (val == null) return fallback;
        String s = String.valueOf(val).replace(",", "").trim();
        if (s.isEmpty()) return fallback;
        try {
            return new BigDecimal(s);
        } catch (Exception e) {
            return fallback;
        }
    }

    private BigDecimal computePayable(BigDecimal basicRate, BigDecimal percentage, BigDecimal workingDays, int calendarDays, String mode) {
        if (calendarDays <= 0) calendarDays = 30;
        BigDecimal effectivePct = "ADDITIONAL_PERCENT".equalsIgnoreCase(mode) && percentage.compareTo(new BigDecimal("100")) < 0
                ? new BigDecimal("100").add(percentage)
                : percentage;
        // Payable = Basic * EffectivePct * WorkingDays / (100 * CalendarDays)
        BigDecimal numerator = basicRate.multiply(effectivePct).multiply(workingDays);
        BigDecimal denominator = new BigDecimal("100").multiply(new BigDecimal(calendarDays));
        return numerator.divide(denominator, 2, RoundingMode.HALF_UP);
    }

    private BigDecimal computeTotalRate(BigDecimal basicRate, BigDecimal percentage, String mode) {
        BigDecimal effectivePct = "ADDITIONAL_PERCENT".equalsIgnoreCase(mode) && percentage.compareTo(new BigDecimal("100")) < 0
                ? new BigDecimal("100").add(percentage)
                : percentage;
        return basicRate.multiply(effectivePct).divide(new BigDecimal("100"), 2, RoundingMode.HALF_UP);
    }

    private String getPercentageMode() {
        try {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList("SELECT percentage_mode FROM cmchis_salary_settings WHERE id = 1");
            if (!rows.isEmpty() && rows.get(0).get("percentage_mode") != null) {
                return String.valueOf(rows.get(0).get("percentage_mode"));
            }
        } catch (Exception ignored) {}
        return "RATE_PERCENT";
    }

    private boolean isMonthLocked(int month, int year) {
        try {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT status FROM cmchis_salary_month WHERE salary_month = ? AND salary_year = ?",
                month, year
            );
            return !rows.isEmpty() && "LOCKED".equalsIgnoreCase(String.valueOf(rows.get(0).get("status")));
        } catch (Exception e) {
            return false;
        }
    }

    private void syncMonthTotals(int month, int year) {
        int days = getCalendarDays(month, year);
        Map<String, Object> agg = jdbcTemplate.queryForMap(
            "SELECT COUNT(*) AS cnt, COALESCE(SUM(payable_salary), 0) AS tot FROM cmchis_salary_details WHERE salary_month = ? AND salary_year = ?",
            month, year
        );
        int cnt = ((Number) agg.get("cnt")).intValue();
        BigDecimal tot = toDec(agg.get("tot"), BigDecimal.ZERO);
        jdbcTemplate.update(
            "INSERT INTO cmchis_salary_month (salary_month, salary_year, total_calendar_days, status, total_employees, total_amount) "
            + "VALUES (?, ?, ?, 'DRAFT', ?, ?) "
            + "ON CONFLICT (salary_month, salary_year) DO UPDATE SET total_calendar_days = EXCLUDED.total_calendar_days, "
            + "total_employees = EXCLUDED.total_employees, total_amount = EXCLUDED.total_amount, updated_at = CURRENT_TIMESTAMP",
            month, year, days, cnt, tot
        );
    }

    // ==================== 1. GMAIL OTP AUTHENTICATION ====================

    @PostMapping("/send-otp")
    public ResponseEntity<Map<String, Object>> sendOtp(@RequestBody Map<String, String> body) {
        String email = body.getOrDefault("email", body.getOrDefault("username", "")).trim().toLowerCase();
        if (!AUTHORIZED_EMAIL.equalsIgnoreCase(email)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Unauthorized User. Only " + AUTHORIZED_EMAIL + " is permitted for CMCHIS Salary Portal."));
        }
        String otp = String.format("%06d", RANDOM.nextInt(1_000_000));
        otpStore.put(AUTHORIZED_EMAIL, new OtpRecord(otp, LocalDateTime.now().plusMinutes(10)));
        boolean sent = emailService.sendCmchisSalaryOtpEmail(AUTHORIZED_EMAIL, otp);
        logAudit("LOGIN_OTP_SENT", "-", "-", "6-digit Gmail OTP sent to " + AUTHORIZED_EMAIL + " (smtp=" + sent + ")", AUTHORIZED_EMAIL);
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("success", true);
        resp.put("email", AUTHORIZED_EMAIL);
        resp.put("smtpSent", sent);
        resp.put("message", sent
            ? "6-Digit OTP has been sent to " + AUTHORIZED_EMAIL + ". Please check your Gmail inbox."
            : "OTP generated for " + AUTHORIZED_EMAIL + ". Check Gmail or server OTP log.");
        return ResponseEntity.ok(resp);
    }

    @PostMapping("/verify-otp")
    public ResponseEntity<Map<String, Object>> verifyOtp(@RequestBody Map<String, String> body) {
        String email = body.getOrDefault("email", body.getOrDefault("username", "")).trim().toLowerCase();
        String otp = body.getOrDefault("otp", "").trim();
        if (!AUTHORIZED_EMAIL.equalsIgnoreCase(email)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Invalid username. Authorized username is " + AUTHORIZED_EMAIL));
        }
        OtpRecord rec = otpStore.get(AUTHORIZED_EMAIL);
        if (rec == null) {
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("error", "No active OTP found. Please click 'Send Gmail OTP' first."));
        }
        if (LocalDateTime.now().isAfter(rec.expiresAt)) {
            otpStore.remove(AUTHORIZED_EMAIL);
            return ResponseEntity.status(HttpStatus.BAD_REQUEST)
                .body(Map.of("error", "OTP has expired. Please request a new Gmail OTP."));
        }
        if (!rec.otp.equals(otp)) {
            return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
                .body(Map.of("error", "Invalid OTP. Please enter the exact 6-digit OTP sent to " + AUTHORIZED_EMAIL));
        }
        otpStore.remove(AUTHORIZED_EMAIL);
        String token = "CMCHIS-SAL-" + UUID.randomUUID().toString().replace("-", "");
        logAudit("LOGIN_SUCCESS", "-", "-", "Verified Gmail OTP login for " + AUTHORIZED_EMAIL, AUTHORIZED_EMAIL);
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("success", true);
        resp.put("token", token);
        resp.put("email", AUTHORIZED_EMAIL);
        resp.put("name", "CMCHIS Salary Officer");
        return ResponseEntity.ok(resp);
    }

    // ==================== 2. EMPLOYEE MASTER ====================

    private Map<String, Object> mapEmployee(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("employeeCode", r.get("employee_code"));
        m.put("employeeName", r.get("employee_name"));
        m.put("designation", r.get("designation"));
        m.put("aadhaarLast4", r.get("aadhaar_last4") != null ? r.get("aadhaar_last4") : "");
        m.put("bankAccountNo", r.get("bank_account_no"));
        m.put("ifscCode", r.get("ifsc_code"));
        m.put("bankName", r.get("bank_name") != null ? r.get("bank_name") : "");
        m.put("basicMonthlyRate", r.get("basic_monthly_rate"));
        m.put("salaryPercentage", r.get("salary_percentage"));
        m.put("status", r.get("status"));
        m.put("fatherName", r.get("father_name") != null ? r.get("father_name") : "");
        m.put("motherName", r.get("mother_name") != null ? r.get("mother_name") : "");
        m.put("address", r.get("address") != null ? r.get("address") : "");
        m.put("bloodGroup", r.get("blood_group") != null ? r.get("blood_group") : "");
        m.put("dob", r.get("dob") != null ? r.get("dob") : "");
        m.put("dateOfJoining", r.get("date_of_joining") != null ? r.get("date_of_joining") : "");
        m.put("maritalStatus", r.get("marital_status") != null ? r.get("marital_status") : "");
        m.put("mobileNumber", r.get("mobile_number") != null ? r.get("mobile_number") : "");
        return m;
    }

    @GetMapping("/employees")
    public ResponseEntity<List<Map<String, Object>>> listEmployees() {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
            "SELECT * FROM cmchis_employee_master ORDER BY id ASC"
        );
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) out.add(mapEmployee(r));
        return ResponseEntity.ok(out);
    }

    @PostMapping("/employees")
    public ResponseEntity<Map<String, Object>> createEmployee(@RequestBody Map<String, Object> body) {
        try {
            String code = String.valueOf(body.getOrDefault("employeeCode", "")).trim().toUpperCase();
            String name = String.valueOf(body.getOrDefault("employeeName", "")).trim();
            String desig = String.valueOf(body.getOrDefault("designation", "")).trim();
            String aadhaarLast4 = String.valueOf(body.getOrDefault("aadhaarLast4", "")).replaceAll("\\D", "");
            if (aadhaarLast4.length() > 4) aadhaarLast4 = aadhaarLast4.substring(aadhaarLast4.length() - 4);
            String bankAc = String.valueOf(body.getOrDefault("bankAccountNo", "")).trim();
            String ifsc = String.valueOf(body.getOrDefault("ifscCode", "")).trim().toUpperCase();
            String bankName = String.valueOf(body.getOrDefault("bankName", "")).trim();
            BigDecimal basic = toDec(body.get("basicMonthlyRate"), BigDecimal.ZERO);
            BigDecimal pct = toDec(body.get("salaryPercentage"), new BigDecimal("100"));
            String status = String.valueOf(body.getOrDefault("status", "ACTIVE")).trim().toUpperCase();
            if (!"INACTIVE".equals(status)) status = "ACTIVE";

            if (code.isEmpty() || name.isEmpty() || desig.isEmpty() || bankAc.isEmpty() || ifsc.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Employee Code, Name, Designation, Bank Account No. and IFSC Code are mandatory."));
            }
            Integer dup = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM cmchis_employee_master WHERE UPPER(employee_code) = ?",
                Integer.class,
                code
            );
            if (dup != null && dup > 0) {
                return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Employee Code '" + code + "' already exists. Each employee must have a unique Employee Code."));
            }

            Long newId = jdbcTemplate.queryForObject(
                "INSERT INTO cmchis_employee_master (employee_code, employee_name, designation, aadhaar_last4, bank_account_no, ifsc_code, bank_name, basic_monthly_rate, salary_percentage, status, "
                + "father_name, mother_name, address, blood_group, dob, date_of_joining, marital_status, mobile_number) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                Long.class,
                code, name, desig, aadhaarLast4, bankAc, ifsc, bankName, basic, pct, status,
                String.valueOf(body.getOrDefault("fatherName", "")).trim(),
                String.valueOf(body.getOrDefault("motherName", "")).trim(),
                String.valueOf(body.getOrDefault("address", "")).trim(),
                String.valueOf(body.getOrDefault("bloodGroup", "")).trim(),
                String.valueOf(body.getOrDefault("dob", "")).trim(),
                String.valueOf(body.getOrDefault("dateOfJoining", "")).trim(),
                String.valueOf(body.getOrDefault("maritalStatus", "")).trim(),
                String.valueOf(body.getOrDefault("mobileNumber", "")).trim()
            );
            Map<String, Object> saved = jdbcTemplate.queryForMap("SELECT * FROM cmchis_employee_master WHERE id = ?", newId);
            logAudit("EMPLOYEE_ADD", "-", code, "Added employee " + name + " (" + desig + ", Basic ₹" + basic + ")", AUTHORIZED_EMAIL);
            return ResponseEntity.status(HttpStatus.CREATED).body(mapEmployee(saved));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to save employee."));
        }
    }

    @PutMapping("/employees/{id}")
    public ResponseEntity<Map<String, Object>> updateEmployee(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        try {
            String code = String.valueOf(body.getOrDefault("employeeCode", "")).trim().toUpperCase();
            String name = String.valueOf(body.getOrDefault("employeeName", "")).trim();
            String desig = String.valueOf(body.getOrDefault("designation", "")).trim();
            String aadhaarLast4 = String.valueOf(body.getOrDefault("aadhaarLast4", "")).replaceAll("\\D", "");
            if (aadhaarLast4.length() > 4) aadhaarLast4 = aadhaarLast4.substring(aadhaarLast4.length() - 4);
            String bankAc = String.valueOf(body.getOrDefault("bankAccountNo", "")).trim();
            String ifsc = String.valueOf(body.getOrDefault("ifscCode", "")).trim().toUpperCase();
            String bankName = String.valueOf(body.getOrDefault("bankName", "")).trim();
            BigDecimal basic = toDec(body.get("basicMonthlyRate"), BigDecimal.ZERO);
            BigDecimal pct = toDec(body.get("salaryPercentage"), new BigDecimal("100"));
            String status = String.valueOf(body.getOrDefault("status", "ACTIVE")).trim().toUpperCase();
            if (!"INACTIVE".equals(status)) status = "ACTIVE";

            Integer dup = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM cmchis_employee_master WHERE UPPER(employee_code) = ? AND id <> ?",
                Integer.class,
                code, id
            );
            if (dup != null && dup > 0) {
                return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body(Map.of("error", "Employee Code '" + code + "' already belongs to another employee."));
            }

            jdbcTemplate.update(
                "UPDATE cmchis_employee_master SET employee_code = ?, employee_name = ?, designation = ?, aadhaar_last4 = ?, "
                + "bank_account_no = ?, ifsc_code = ?, bank_name = ?, basic_monthly_rate = ?, salary_percentage = ?, status = ?, "
                + "father_name = ?, mother_name = ?, address = ?, blood_group = ?, dob = ?, date_of_joining = ?, marital_status = ?, mobile_number = ?, updated_at = CURRENT_TIMESTAMP "
                + "WHERE id = ?",
                code, name, desig, aadhaarLast4, bankAc, ifsc, bankName, basic, pct, status,
                String.valueOf(body.getOrDefault("fatherName", "")).trim(),
                String.valueOf(body.getOrDefault("motherName", "")).trim(),
                String.valueOf(body.getOrDefault("address", "")).trim(),
                String.valueOf(body.getOrDefault("bloodGroup", "")).trim(),
                String.valueOf(body.getOrDefault("dob", "")).trim(),
                String.valueOf(body.getOrDefault("dateOfJoining", "")).trim(),
                String.valueOf(body.getOrDefault("maritalStatus", "")).trim(),
                String.valueOf(body.getOrDefault("mobileNumber", "")).trim(),
                id
            );
            Map<String, Object> updated = jdbcTemplate.queryForMap("SELECT * FROM cmchis_employee_master WHERE id = ?", id);
            logAudit("EMPLOYEE_UPDATE", "-", code, "Updated employee " + name + " (Basic ₹" + basic + ", " + pct + "%, Status " + status + ")", AUTHORIZED_EMAIL);
            return ResponseEntity.ok(mapEmployee(updated));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to update employee."));
        }
    }

    @DeleteMapping("/employees/{id}")
    public ResponseEntity<Map<String, Object>> deleteEmployee(@PathVariable Long id) {
        try {
            List<Map<String, Object>> ex = jdbcTemplate.queryForList("SELECT employee_code, employee_name FROM cmchis_employee_master WHERE id = ?", id);
            jdbcTemplate.update("DELETE FROM cmchis_employee_master WHERE id = ?", id);
            if (!ex.isEmpty()) {
                logAudit("EMPLOYEE_DELETE", "-", String.valueOf(ex.get(0).get("employee_code")), "Deleted employee " + ex.get(0).get("employee_name"), AUTHORIZED_EMAIL);
            }
            return ResponseEntity.ok(Map.of("deleted", true, "id", id));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to delete employee."));
        }
    }

    // ==================== 3. SALARY SETTINGS ====================

    @GetMapping("/settings")
    public ResponseEntity<Map<String, Object>> getSettings() {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList("SELECT * FROM cmchis_salary_settings WHERE id = 1");
        if (rows.isEmpty()) {
            return ResponseEntity.ok(Map.of("percentageMode", "RATE_PERCENT", "defaultPercentage", 100));
        }
        Map<String, Object> r = rows.get(0);
        return ResponseEntity.ok(Map.of(
            "percentageMode", r.get("percentage_mode"),
            "defaultPercentage", r.get("default_percentage")
        ));
    }

    @PutMapping("/settings")
    public ResponseEntity<Map<String, Object>> updateSettings(@RequestBody Map<String, Object> body) {
        String mode = String.valueOf(body.getOrDefault("percentageMode", "RATE_PERCENT")).trim().toUpperCase();
        if (!"ADDITIONAL_PERCENT".equals(mode)) mode = "RATE_PERCENT";
        BigDecimal defPct = toDec(body.get("defaultPercentage"), new BigDecimal("100"));
        jdbcTemplate.update(
            "INSERT INTO cmchis_salary_settings (id, percentage_mode, default_percentage, updated_by, updated_at) "
            + "VALUES (1, ?, ?, ?, CURRENT_TIMESTAMP) "
            + "ON CONFLICT (id) DO UPDATE SET percentage_mode = EXCLUDED.percentage_mode, default_percentage = EXCLUDED.default_percentage, updated_by = EXCLUDED.updated_by, updated_at = CURRENT_TIMESTAMP",
            mode, defPct, AUTHORIZED_EMAIL
        );
        logAudit("SETTINGS_UPDATE", "-", "-", "Percentage Mode set to " + mode + ", Default % = " + defPct, AUTHORIZED_EMAIL);
        return ResponseEntity.ok(Map.of("percentageMode", mode, "defaultPercentage", defPct));
    }

    // ==================== 4. MONTHLY SALARY & PARTIAL SALARY ====================

    private Map<String, Object> mapSalaryRow(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("salaryMonth", r.get("salary_month"));
        m.put("salaryYear", r.get("salary_year"));
        m.put("employeeId", r.get("employee_id"));
        m.put("employeeCode", r.get("employee_code"));
        m.put("employeeName", r.get("employee_name"));
        m.put("designation", r.get("designation"));
        m.put("bankAccountNo", r.get("bank_account_no"));
        m.put("ifscCode", r.get("ifsc_code"));
        m.put("bankName", r.get("bank_name") != null ? r.get("bank_name") : "");
        m.put("basicMonthlyRate", r.get("basic_monthly_rate"));
        m.put("salaryPercentage", r.get("salary_percentage"));
        m.put("percentageMode", r.get("percentage_mode"));
        m.put("totalCalendarDays", r.get("total_calendar_days"));
        m.put("workingDays", r.get("working_days"));
        m.put("totalRate", r.get("total_rate"));
        m.put("payableSalary", r.get("payable_salary"));
        m.put("isPartial", r.get("is_partial"));
        return m;
    }

    @GetMapping("/month")
    public ResponseEntity<Map<String, Object>> getMonthData(
            @RequestParam int month,
            @RequestParam int year) {
        int calDays = getCalendarDays(month, year);
        int prevMonth = month == 1 ? 12 : month - 1;
        int prevYear = month == 1 ? year - 1 : year;

        List<Map<String, Object>> currRows = jdbcTemplate.queryForList(
            "SELECT * FROM cmchis_salary_details WHERE salary_month = ? AND salary_year = ? ORDER BY id ASC",
            month, year
        );
        List<Map<String, Object>> prevRows = jdbcTemplate.queryForList(
            "SELECT * FROM cmchis_salary_details WHERE salary_month = ? AND salary_year = ? ORDER BY id ASC",
            prevMonth, prevYear
        );

        List<Map<String, Object>> details = new ArrayList<>();
        for (Map<String, Object> r : currRows) details.add(mapSalaryRow(r));

        List<Map<String, Object>> prevDetails = new ArrayList<>();
        for (Map<String, Object> r : prevRows) prevDetails.add(mapSalaryRow(r));

        List<Map<String, Object>> mRows = jdbcTemplate.queryForList(
            "SELECT * FROM cmchis_salary_month WHERE salary_month = ? AND salary_year = ?",
            month, year
        );
        String status = mRows.isEmpty() ? "DRAFT" : String.valueOf(mRows.get(0).get("status"));

        List<Map<String, Object>> appRows = jdbcTemplate.queryForList(
            "SELECT * FROM cmchis_salary_approval WHERE salary_month = ? AND salary_year = ?",
            month, year
        );
        Map<String, Object> approval = new LinkedHashMap<>();
        if (!appRows.isEmpty()) {
            Map<String, Object> a = appRows.get(0);
            approval.put("status", a.get("status"));
            approval.put("preparedBy", a.get("prepared_by") != null ? a.get("prepared_by") : "");
            approval.put("verifiedBy", a.get("verified_by") != null ? a.get("verified_by") : "");
            approval.put("approvedBy", a.get("approved_by") != null ? a.get("approved_by") : "");
            approval.put("reopenReason", a.get("reopen_reason") != null ? a.get("reopen_reason") : "");
            approval.put("lockedAt", a.get("locked_at") != null ? a.get("locked_at").toString() : "");
        } else {
            approval.put("status", status);
            approval.put("preparedBy", "");
            approval.put("verifiedBy", "");
            approval.put("approvedBy", "");
            approval.put("reopenReason", "");
            approval.put("lockedAt", "");
        }

        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("month", month);
        resp.put("year", year);
        resp.put("periodLabel", formatPeriod(month, year));
        resp.put("prevPeriodLabel", formatPeriod(prevMonth, prevYear));
        resp.put("totalCalendarDays", calDays);
        resp.put("status", status);
        resp.put("percentageMode", getPercentageMode());
        resp.put("details", details);
        resp.put("prevDetails", prevDetails);
        resp.put("approval", approval);
        return ResponseEntity.ok(resp);
    }

    @PostMapping("/month/generate")
    public ResponseEntity<Map<String, Object>> generateMonthlySalary(@RequestBody Map<String, Object> body) {
        int month = ((Number) body.getOrDefault("month", 1)).intValue();
        int year = ((Number) body.getOrDefault("year", 2026)).intValue();
        boolean copyFromPrevious = Boolean.TRUE.equals(body.get("copyFromPrevious"));
        if (isMonthLocked(month, year)) {
            return ResponseEntity.status(HttpStatus.LOCKED)
                .body(Map.of("error", "Salary for " + formatPeriod(month, year) + " is LOCKED. Use Authorised Reopen to modify."));
        }
        int calDays = getCalendarDays(month, year);
        String mode = getPercentageMode();
        int inserted = 0;

        if (copyFromPrevious) {
            int prevMonth = month == 1 ? 12 : month - 1;
            int prevYear = month == 1 ? year - 1 : year;
            List<Map<String, Object>> prevRows = jdbcTemplate.queryForList(
                "SELECT d.*, e.status AS emp_status FROM cmchis_salary_details d "
                + "LEFT JOIN cmchis_employee_master e ON e.id = d.employee_id "
                + "WHERE d.salary_month = ? AND d.salary_year = ? ORDER BY d.id ASC",
                prevMonth, prevYear
            );
            for (Map<String, Object> p : prevRows) {
                if ("INACTIVE".equalsIgnoreCase(String.valueOf(p.get("emp_status")))) continue;
                BigDecimal basic = toDec(p.get("basic_monthly_rate"), BigDecimal.ZERO);
                BigDecimal pct = toDec(p.get("salary_percentage"), new BigDecimal("100"));
                BigDecimal workDays = new BigDecimal(calDays);
                BigDecimal totalRate = computeTotalRate(basic, pct, mode);
                BigDecimal payable = computePayable(basic, pct, workDays, calDays, mode);
                int rows = jdbcTemplate.update(
                    "INSERT INTO cmchis_salary_details "
                    + "(salary_month, salary_year, employee_id, employee_code, employee_name, designation, bank_account_no, ifsc_code, bank_name, "
                    + "basic_monthly_rate, salary_percentage, percentage_mode, total_calendar_days, working_days, total_rate, payable_salary, is_partial) "
                    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE) ON CONFLICT (salary_month, salary_year, employee_id) DO NOTHING",
                    month, year, p.get("employee_id"), p.get("employee_code"), p.get("employee_name"), p.get("designation"),
                    p.get("bank_account_no"), p.get("ifsc_code"), p.get("bank_name"),
                    basic, pct, mode, calDays, workDays, totalRate, payable
                );
                inserted += rows;
            }
        } else {
            List<Map<String, Object>> emps = jdbcTemplate.queryForList(
                "SELECT * FROM cmchis_employee_master WHERE UPPER(status) = 'ACTIVE' ORDER BY id ASC"
            );
            for (Map<String, Object> e : emps) {
                BigDecimal basic = toDec(e.get("basic_monthly_rate"), BigDecimal.ZERO);
                BigDecimal pct = toDec(e.get("salary_percentage"), new BigDecimal("100"));
                BigDecimal workDays = new BigDecimal(calDays);
                BigDecimal totalRate = computeTotalRate(basic, pct, mode);
                BigDecimal payable = computePayable(basic, pct, workDays, calDays, mode);
                int rows = jdbcTemplate.update(
                    "INSERT INTO cmchis_salary_details "
                    + "(salary_month, salary_year, employee_id, employee_code, employee_name, designation, bank_account_no, ifsc_code, bank_name, "
                    + "basic_monthly_rate, salary_percentage, percentage_mode, total_calendar_days, working_days, total_rate, payable_salary, is_partial) "
                    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, FALSE) ON CONFLICT (salary_month, salary_year, employee_id) DO NOTHING",
                    month, year, e.get("id"), e.get("employee_code"), e.get("employee_name"), e.get("designation"),
                    e.get("bank_account_no"), e.get("ifsc_code"), e.get("bank_name"),
                    basic, pct, mode, calDays, workDays, totalRate, payable
                );
                inserted += rows;
            }
        }
        syncMonthTotals(month, year);
        logAudit(copyFromPrevious ? "COPY_PREVIOUS_MONTH" : "GENERATE_MONTH", formatPeriod(month, year), "-",
            "Generated " + inserted + " employee salary entries for " + formatPeriod(month, year), AUTHORIZED_EMAIL);
        return ResponseEntity.ok(Map.of("success", true, "inserted", inserted, "period", formatPeriod(month, year)));
    }

    @PostMapping("/month/entry")
    public ResponseEntity<Map<String, Object>> saveSingleSalaryEntry(@RequestBody Map<String, Object> body) {
        try {
            int month = ((Number) body.getOrDefault("month", 1)).intValue();
            int year = ((Number) body.getOrDefault("year", 2026)).intValue();
            if (isMonthLocked(month, year)) {
                return ResponseEntity.status(HttpStatus.LOCKED)
                    .body(Map.of("error", "Salary for " + formatPeriod(month, year) + " is LOCKED. Use Authorised Reopen to modify."));
            }
            int calDays = getCalendarDays(month, year);
            String mode = getPercentageMode();

            String empCode = String.valueOf(body.getOrDefault("employeeCode", "")).trim().toUpperCase();
            String empName = String.valueOf(body.getOrDefault("employeeName", "")).trim();
            String desig = String.valueOf(body.getOrDefault("designation", "")).trim();
            String bankAc = String.valueOf(body.getOrDefault("bankAccountNo", "")).trim();
            String ifsc = String.valueOf(body.getOrDefault("ifscCode", "")).trim().toUpperCase();
            String bankName = String.valueOf(body.getOrDefault("bankName", "")).trim();
            String aadhaarLast4 = String.valueOf(body.getOrDefault("aadhaarLast4", "")).replaceAll("\\D", "");
            if (aadhaarLast4.length() > 4) aadhaarLast4 = aadhaarLast4.substring(aadhaarLast4.length() - 4);
            BigDecimal basic = toDec(body.get("basicMonthlyRate"), BigDecimal.ZERO);
            BigDecimal pct = toDec(body.get("salaryPercentage"), new BigDecimal("100"));
            BigDecimal workDays = toDec(body.get("workingDays"), new BigDecimal(calDays));
            if (workDays.compareTo(BigDecimal.ZERO) < 0) workDays = BigDecimal.ZERO;
            if (workDays.compareTo(new BigDecimal(calDays)) > 0) workDays = new BigDecimal(calDays);

            if (empCode.isEmpty() || empName.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Employee Code and Employee Name are required."));
            }

            // Ensure employee exists in master (or look up existing by employee_code)
            Long employeeId = null;
            List<Map<String, Object>> exEmp = jdbcTemplate.queryForList(
                "SELECT id FROM cmchis_employee_master WHERE UPPER(employee_code) = ? LIMIT 1",
                empCode
            );
            if (!exEmp.isEmpty()) {
                employeeId = ((Number) exEmp.get(0).get("id")).longValue();
            } else {
                employeeId = jdbcTemplate.queryForObject(
                    "INSERT INTO cmchis_employee_master (employee_code, employee_name, designation, aadhaar_last4, bank_account_no, ifsc_code, bank_name, basic_monthly_rate, salary_percentage, status) "
                    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'ACTIVE') RETURNING id",
                    Long.class,
                    empCode, empName, desig.isEmpty() ? "Staff Nurse" : desig, aadhaarLast4, bankAc, ifsc, bankName, basic, pct
                );
                logAudit("EMPLOYEE_AUTO_ADD", formatPeriod(month, year), empCode, "Auto-registered employee " + empName + " from Salary Input", AUTHORIZED_EMAIL);
            }

            BigDecimal totalRate = computeTotalRate(basic, pct, mode);
            BigDecimal payable = computePayable(basic, pct, workDays, calDays, mode);
            boolean isPartial = workDays.compareTo(new BigDecimal(calDays)) < 0;

            jdbcTemplate.update(
                "INSERT INTO cmchis_salary_details "
                + "(salary_month, salary_year, employee_id, employee_code, employee_name, designation, bank_account_no, ifsc_code, bank_name, "
                + "basic_monthly_rate, salary_percentage, percentage_mode, total_calendar_days, working_days, total_rate, payable_salary, is_partial, updated_at) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) "
                + "ON CONFLICT (salary_month, salary_year, employee_id) DO UPDATE SET "
                + "employee_code = EXCLUDED.employee_code, employee_name = EXCLUDED.employee_name, designation = EXCLUDED.designation, "
                + "bank_account_no = EXCLUDED.bank_account_no, ifsc_code = EXCLUDED.ifsc_code, bank_name = EXCLUDED.bank_name, "
                + "basic_monthly_rate = EXCLUDED.basic_monthly_rate, salary_percentage = EXCLUDED.salary_percentage, percentage_mode = EXCLUDED.percentage_mode, "
                + "total_calendar_days = EXCLUDED.total_calendar_days, working_days = EXCLUDED.working_days, total_rate = EXCLUDED.total_rate, "
                + "payable_salary = EXCLUDED.payable_salary, is_partial = EXCLUDED.is_partial, updated_at = CURRENT_TIMESTAMP",
                month, year, employeeId, empCode, empName, desig, bankAc, ifsc, bankName,
                basic, pct, mode, calDays, workDays, totalRate, payable, isPartial
            );

            if (isPartial) {
                jdbcTemplate.update(
                    "INSERT INTO cmchis_partial_salary (salary_month, salary_year, employee_id, employee_code, employee_name, total_calendar_days, working_days, payable_salary, remarks) "
                    + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    month, year, employeeId, empCode, empName, calDays, workDays, payable,
                    String.valueOf(body.getOrDefault("remarks", "Partial working days entry"))
                );
            }

            syncMonthTotals(month, year);
            logAudit(isPartial ? "PARTIAL_SALARY_SAVE" : "SALARY_ENTRY_SAVE", formatPeriod(month, year), empCode,
                empName + " | Days: " + workDays + "/" + calDays + " | Rate: ₹" + basic + " (" + pct + "%) | Payable: ₹" + payable, AUTHORIZED_EMAIL);

            Map<String, Object> saved = jdbcTemplate.queryForMap(
                "SELECT * FROM cmchis_salary_details WHERE salary_month = ? AND salary_year = ? AND employee_id = ?",
                month, year, employeeId
            );
            return ResponseEntity.ok(Map.of("success", true, "entry", mapSalaryRow(saved)));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to save salary entry."));
        }
    }

    @DeleteMapping("/month/entry/{id}")
    public ResponseEntity<Map<String, Object>> deleteSalaryEntry(@PathVariable Long id) {
        List<Map<String, Object>> ex = jdbcTemplate.queryForList("SELECT salary_month, salary_year, employee_code, employee_name FROM cmchis_salary_details WHERE id = ?", id);
        if (ex.isEmpty()) return ResponseEntity.notFound().build();
        int m = ((Number) ex.get(0).get("salary_month")).intValue();
        int y = ((Number) ex.get(0).get("salary_year")).intValue();
        if (isMonthLocked(m, y)) {
            return ResponseEntity.status(HttpStatus.LOCKED).body(Map.of("error", "Month is LOCKED. Reopen before deleting."));
        }
        jdbcTemplate.update("DELETE FROM cmchis_salary_details WHERE id = ?", id);
        syncMonthTotals(m, y);
        logAudit("SALARY_ENTRY_DELETE", formatPeriod(m, y), String.valueOf(ex.get(0).get("employee_code")),
            "Deleted salary entry for " + ex.get(0).get("employee_name"), AUTHORIZED_EMAIL);
        return ResponseEntity.ok(Map.of("deleted", true));
    }

    // ==================== 5. WORKFLOW: VERIFY -> APPROVE -> LOCK -> REOPEN ====================

    @PostMapping("/month/workflow")
    public ResponseEntity<Map<String, Object>> updateWorkflow(@RequestBody Map<String, Object> body) {
        int month = ((Number) body.getOrDefault("month", 1)).intValue();
        int year = ((Number) body.getOrDefault("year", 2026)).intValue();
        String action = String.valueOf(body.getOrDefault("action", "")).trim().toUpperCase();
        String preparedBy = String.valueOf(body.getOrDefault("preparedBy", "")).trim();
        String verifiedBy = String.valueOf(body.getOrDefault("verifiedBy", "")).trim();
        String approvedBy = String.valueOf(body.getOrDefault("approvedBy", "")).trim();
        String reopenReason = String.valueOf(body.getOrDefault("reopenReason", "")).trim();

        String newStatus;
        switch (action) {
            case "VERIFY": newStatus = "VERIFIED"; break;
            case "APPROVE": newStatus = "APPROVED"; break;
            case "LOCK": newStatus = "LOCKED"; break;
            case "REOPEN":
                if (reopenReason.isEmpty()) {
                    return ResponseEntity.badRequest().body(Map.of("error", "Authorised Reopen requires a mandatory reason."));
                }
                newStatus = "DRAFT";
                break;
            default:
                return ResponseEntity.badRequest().body(Map.of("error", "Invalid workflow action."));
        }

        syncMonthTotals(month, year);
        jdbcTemplate.update(
            "UPDATE cmchis_salary_month SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE salary_month = ? AND salary_year = ?",
            newStatus, month, year
        );
        jdbcTemplate.update(
            "INSERT INTO cmchis_salary_approval (salary_month, salary_year, status, prepared_by, verified_by, approved_by, locked_at, reopen_reason, updated_at) "
            + "VALUES (?, ?, ?, ?, ?, ?, CASE WHEN ? = 'LOCKED' THEN CURRENT_TIMESTAMP ELSE NULL END, ?, CURRENT_TIMESTAMP) "
            + "ON CONFLICT (salary_month, salary_year) DO UPDATE SET status = EXCLUDED.status, "
            + "prepared_by = CASE WHEN EXCLUDED.prepared_by <> '' THEN EXCLUDED.prepared_by ELSE cmchis_salary_approval.prepared_by END, "
            + "verified_by = CASE WHEN EXCLUDED.verified_by <> '' THEN EXCLUDED.verified_by ELSE cmchis_salary_approval.verified_by END, "
            + "approved_by = CASE WHEN EXCLUDED.approved_by <> '' THEN EXCLUDED.approved_by ELSE cmchis_salary_approval.approved_by END, "
            + "locked_at = CASE WHEN EXCLUDED.status = 'LOCKED' THEN CURRENT_TIMESTAMP ELSE cmchis_salary_approval.locked_at END, "
            + "reopen_reason = CASE WHEN EXCLUDED.reopen_reason <> '' THEN EXCLUDED.reopen_reason ELSE cmchis_salary_approval.reopen_reason END, "
            + "updated_at = CURRENT_TIMESTAMP",
            month, year, newStatus, preparedBy, verifiedBy, approvedBy, newStatus, reopenReason
        );

        if ("LOCKED".equals(newStatus)) {
            Map<String, Object> agg = jdbcTemplate.queryForMap(
                "SELECT COUNT(*) AS cnt, COALESCE(SUM(payable_salary), 0) AS tot FROM cmchis_salary_details WHERE salary_month = ? AND salary_year = ?",
                month, year
            );
            jdbcTemplate.update(
                "INSERT INTO cmchis_bank_statement (salary_month, salary_year, total_employees, total_amount, generated_by) VALUES (?, ?, ?, ?, ?)",
                month, year, ((Number) agg.get("cnt")).intValue(), toDec(agg.get("tot"), BigDecimal.ZERO), AUTHORIZED_EMAIL
            );
        }

        logAudit("WORKFLOW_" + action, formatPeriod(month, year), "-",
            "Status -> " + newStatus + (reopenReason.isEmpty() ? "" : " | Reason: " + reopenReason), AUTHORIZED_EMAIL);
        return ResponseEntity.ok(Map.of("success", true, "status", newStatus));
    }

    // ==================== 6. PREVIOUS MONTHS REGISTER & AUDIT LOG ====================

    @GetMapping("/months")
    public ResponseEntity<List<Map<String, Object>>> listAllMonths() {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
            "SELECT * FROM cmchis_salary_month ORDER BY salary_year DESC, salary_month DESC"
        );
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            int m = ((Number) r.get("salary_month")).intValue();
            int y = ((Number) r.get("salary_year")).intValue();
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", r.get("id"));
            item.put("salaryMonth", m);
            item.put("salaryYear", y);
            item.put("periodLabel", formatPeriod(m, y));
            item.put("totalCalendarDays", r.get("total_calendar_days"));
            item.put("status", r.get("status"));
            item.put("totalEmployees", r.get("total_employees"));
            item.put("totalAmount", r.get("total_amount"));
            item.put("updatedAt", r.get("updated_at") != null ? r.get("updated_at").toString() : "");
            out.add(item);
        }
        return ResponseEntity.ok(out);
    }

    @GetMapping("/audit-log")
    public ResponseEntity<List<Map<String, Object>>> listAuditLog() {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
            "SELECT * FROM cmchis_salary_audit_log ORDER BY id DESC LIMIT 200"
        );
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.get("id"));
            m.put("action", r.get("action"));
            m.put("salaryPeriod", r.get("salary_period"));
            m.put("employeeCode", r.get("employee_code"));
            m.put("details", r.get("details"));
            m.put("performedBy", r.get("performed_by"));
            m.put("createdAt", r.get("created_at") != null ? r.get("created_at").toString() : "");
            out.add(m);
        }
        return ResponseEntity.ok(out);
    }

    // ==================== 7. LEAVE ENTRY & HISTORY ====================

    @GetMapping("/leaves")
    public ResponseEntity<List<Map<String, Object>>> listLeaves() {
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
            "SELECT * FROM cmchis_employee_leave ORDER BY id DESC LIMIT 300"
        );
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("id", r.get("id"));
            m.put("employeeCode", r.get("employee_code"));
            m.put("employeeName", r.get("employee_name"));
            m.put("leaveType", r.get("leave_type"));
            m.put("fromDate", r.get("from_date"));
            m.put("toDate", r.get("to_date"));
            m.put("noOfDays", r.get("no_of_days"));
            m.put("status", r.get("status"));
            m.put("remarks", r.get("remarks") != null ? r.get("remarks") : "");
            out.add(m);
        }
        return ResponseEntity.ok(out);
    }

    @PostMapping("/leaves")
    public ResponseEntity<Map<String, Object>> saveLeave(@RequestBody Map<String, Object> body) {
        try {
            String code = String.valueOf(body.getOrDefault("employeeCode", "")).trim().toUpperCase();
            String name = String.valueOf(body.getOrDefault("employeeName", "")).trim();
            String type = String.valueOf(body.getOrDefault("leaveType", "Casual Leave (with Pay)")).trim();
            String fromDate = String.valueOf(body.getOrDefault("fromDate", "")).trim();
            String toDate = String.valueOf(body.getOrDefault("toDate", "")).trim();
            int days = 1;
            try { days = Integer.parseInt(String.valueOf(body.getOrDefault("noOfDays", 1)).trim()); } catch (Exception ignored) {}
            String status = String.valueOf(body.getOrDefault("status", "Approved")).trim();
            String remarks = String.valueOf(body.getOrDefault("remarks", "")).trim();
            if (code.isEmpty() || name.isEmpty() || fromDate.isEmpty() || toDate.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Employee Code, Name, From Date and To Date are required."));
            }
            Long id = jdbcTemplate.queryForObject(
                "INSERT INTO cmchis_employee_leave (employee_code, employee_name, leave_type, from_date, to_date, no_of_days, status, remarks) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                Long.class,
                code, name, type, fromDate, toDate, days, status, remarks
            );
            logAudit("LEAVE_ENTRY", fromDate, code, name + " | " + type + " | " + days + " days (" + fromDate + " to " + toDate + ")", AUTHORIZED_EMAIL);
            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("id", id, "success", true));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Map.of("error", "Failed to save leave entry."));
        }
    }

    @DeleteMapping("/leaves/{id}")
    public ResponseEntity<Map<String, Object>> deleteLeave(@PathVariable Long id) {
        jdbcTemplate.update("DELETE FROM cmchis_employee_leave WHERE id = ?", id);
        return ResponseEntity.ok(Map.of("deleted", true));
    }
}
