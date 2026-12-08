package com.example.demo.controller;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.*;

@RestController
@RequestMapping("/api/record-room-inventory")
public class RecordRoomInventoryController {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @PostConstruct
    public void initTable() {
        try {
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS record_room_register_inventory ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "ref_no VARCHAR(80) UNIQUE, "
                + "auto_no VARCHAR(80) UNIQUE, "
                + "record_type VARCHAR(60), "
                + "employee_name VARCHAR(255), "
                + "submitted_by VARCHAR(255), "
                + "designation VARCHAR(150), "
                + "department_or_ward VARCHAR(150), "
                + "register_name VARCHAR(255), "
                + "total_pages INTEGER DEFAULT 200, "
                + "book_size VARCHAR(80) DEFAULT 'A4 Size Book', "
                + "lock_status VARCHAR(40) DEFAULT 'Unlocked', "
                + "period_from VARCHAR(40), "
                + "period_to VARCHAR(40), "
                + "received_date VARCHAR(40), "
                + "retention_period VARCHAR(60) DEFAULT '5 Years', "
                + "source VARCHAR(80) DEFAULT 'REGISTER_INPUT_COMPUTER', "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );

            // Seed the 10 Sample Testing Records once if the table is completely empty
            Integer count = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM record_room_register_inventory",
                Integer.class
            );
            if (count != null && count == 0) {
                seedTenSampleTestRecords();
            }
        } catch (Exception e) {
            System.err.println("Error initializing record_room_register_inventory table: " + e.getMessage());
        }
    }

    private void seedTenSampleTestRecords() {
        String todayIso = LocalDate.now().toString();
        String[][] samples = new String[][] {
            { "M1 Ward",        "Admission Register",     "01-01-2026", "31-12-2026" },
            { "M2 Ward",        "Ward Register",          "01-01-2026", "31-12-2026" },
            { "F1 Ward",        "Patient Register",       "01-02-2026", "31-12-2026" },
            { "F2 Ward",        "Treatment Register",     "01-02-2026", "31-12-2026" },
            { "Labour Ward",    "Labour Register",        "01-03-2026", "31-12-2026" },
            { "PS Ward",        "Delivery Register",      "01-03-2026", "31-12-2026" },
            { "Children Ward",  "Child Patient Register", "01-04-2026", "31-12-2026" },
            { "Eye Ward",       "Eye Register",           "01-04-2026", "31-12-2026" },
            { "HD Unit",        "Dialysis Register",      "01-05-2026", "31-12-2026" },
            { "Maternity Ward", "Maternity Register",     "01-05-2026", "31-12-2026" }
        };
        int year = LocalDate.now().getYear();
        for (int i = 0; i < samples.length; i++) {
            int seq = i + 1;
            String refNo = String.format("RR/%d/%04d", year, seq);
            String autoNo = String.format("REG-%06d", seq);
            jdbcTemplate.update(
                "INSERT INTO record_room_register_inventory "
                + "(ref_no, auto_no, record_type, employee_name, submitted_by, designation, department_or_ward, "
                + "register_name, total_pages, book_size, lock_status, period_from, period_to, received_date, retention_period, source) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                refNo, autoNo, "DEPARTMENT", "Test R. Kumar", "Test R. Kumar", "Test Staff Nurse",
                samples[i][0], samples[i][1], 200, "A4 Size Book", "Unlocked",
                samples[i][2], samples[i][3], todayIso, "5 Years", "REGISTER_INPUT_COMPUTER"
            );
        }
    }

    private Map<String, Object> mapRow(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("refNo", r.get("ref_no"));
        m.put("autoNo", r.get("auto_no"));
        m.put("recordType", r.get("record_type"));
        m.put("employeeName", r.get("employee_name"));
        m.put("submittedBy", r.get("submitted_by"));
        m.put("designation", r.get("designation"));
        m.put("departmentOrWard", r.get("department_or_ward"));
        m.put("department", r.get("department_or_ward"));
        m.put("registerName", r.get("register_name"));
        m.put("totalPages", r.get("total_pages"));
        m.put("bookSize", r.get("book_size"));
        m.put("lockStatus", r.get("lock_status"));
        m.put("periodFrom", r.get("period_from"));
        m.put("periodTo", r.get("period_to"));
        m.put("receivedDate", r.get("received_date"));
        m.put("retentionPeriod", r.get("retention_period"));
        m.put("source", r.get("source"));
        m.put("createdAt", r.get("created_at") != null ? r.get("created_at").toString() : "");
        return m;
    }

    @GetMapping
    public ResponseEntity<Map<String, Object>> listAll() {
        try {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM record_room_register_inventory ORDER BY id ASC"
            );
            List<Map<String, Object>> records = new ArrayList<>();
            for (Map<String, Object> r : rows) {
                records.add(mapRow(r));
            }
            return ResponseEntity.ok(Map.of("records", records, "total", records.size()));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to load inventory records.", "records", Collections.emptyList()));
        }
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> createRecord(@RequestBody Map<String, Object> body) {
        try {
            int year = LocalDate.now().getYear();
            Long maxId = jdbcTemplate.queryForObject(
                "SELECT COALESCE(MAX(id), 0) FROM record_room_register_inventory",
                Long.class
            );
            long nextSeq = (maxId != null ? maxId : 0L) + 1L;

            String refNo = String.valueOf(body.getOrDefault("refNo", "")).trim();
            if (refNo.isEmpty()) {
                refNo = String.format("RR/%d/%04d", year, nextSeq);
            }
            // Ensure unique refNo
            Integer refExists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM record_room_register_inventory WHERE ref_no = ?",
                Integer.class,
                refNo
            );
            if (refExists != null && refExists > 0) {
                refNo = String.format("RR/%d/%04d-%d", year, nextSeq, System.currentTimeMillis() % 1000);
            }

            String autoNo = String.valueOf(body.getOrDefault("autoNo", "")).trim();
            if (autoNo.isEmpty()) {
                autoNo = String.format("REG-%06d", nextSeq);
            }
            Integer autoExists = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM record_room_register_inventory WHERE auto_no = ?",
                Integer.class,
                autoNo
            );
            if (autoExists != null && autoExists > 0) {
                autoNo = String.format("REG-%06d", nextSeq + 1000L);
            }

            String recordType = String.valueOf(body.getOrDefault("recordType", "DEPARTMENT")).trim();
            String employeeName = String.valueOf(body.getOrDefault("employeeName", "")).trim();
            String submittedBy = String.valueOf(body.getOrDefault("submittedBy", employeeName)).trim();
            String designation = String.valueOf(body.getOrDefault("designation", "")).trim();
            String departmentOrWard = String.valueOf(body.getOrDefault("departmentOrWard", body.getOrDefault("department", ""))).trim();
            String registerName = String.valueOf(body.getOrDefault("registerName", "")).trim();
            int totalPages = 200;
            try {
                totalPages = Integer.parseInt(String.valueOf(body.getOrDefault("totalPages", 200)).trim());
            } catch (Exception ignored) {}
            String bookSize = String.valueOf(body.getOrDefault("bookSize", "A4 Size Book")).trim();
            if (bookSize.isEmpty()) bookSize = "A4 Size Book";
            String lockStatus = String.valueOf(body.getOrDefault("lockStatus", "Unlocked")).trim();
            String periodFrom = String.valueOf(body.getOrDefault("periodFrom", "")).trim();
            String periodTo = String.valueOf(body.getOrDefault("periodTo", "")).trim();
            String receivedDate = String.valueOf(body.getOrDefault("receivedDate", LocalDate.now().toString())).trim();
            String retentionPeriod = String.valueOf(body.getOrDefault("retentionPeriod", "5 Years")).trim();
            String source = String.valueOf(body.getOrDefault("source", "REGISTER_INPUT_COMPUTER")).trim();

            Long newId = jdbcTemplate.queryForObject(
                "INSERT INTO record_room_register_inventory "
                + "(ref_no, auto_no, record_type, employee_name, submitted_by, designation, department_or_ward, "
                + "register_name, total_pages, book_size, lock_status, period_from, period_to, received_date, retention_period, source) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                Long.class,
                refNo, autoNo, recordType, employeeName, submittedBy, designation, departmentOrWard,
                registerName, totalPages, bookSize, lockStatus, periodFrom, periodTo, receivedDate, retentionPeriod, source
            );

            Map<String, Object> saved = jdbcTemplate.queryForMap(
                "SELECT * FROM record_room_register_inventory WHERE id = ?",
                newId
            );
            return ResponseEntity.status(HttpStatus.CREATED).body(Map.of("record", mapRow(saved)));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to save register inventory record."));
        }
    }

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateRecord(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        try {
            String lockStatus = body.get("lockStatus") != null ? String.valueOf(body.get("lockStatus")).trim() : null;
            if (lockStatus != null && body.size() == 1) {
                jdbcTemplate.update("UPDATE record_room_register_inventory SET lock_status = ? WHERE id = ?", lockStatus, id);
            } else {
                int totalPages = 200;
                try {
                    totalPages = Integer.parseInt(String.valueOf(body.getOrDefault("totalPages", 200)).trim());
                } catch (Exception ignored) {}
                jdbcTemplate.update(
                    "UPDATE record_room_register_inventory SET "
                    + "record_type = COALESCE(?, record_type), "
                    + "employee_name = COALESCE(?, employee_name), "
                    + "designation = COALESCE(?, designation), "
                    + "department_or_ward = COALESCE(?, department_or_ward), "
                    + "register_name = COALESCE(?, register_name), "
                    + "total_pages = ?, "
                    + "book_size = COALESCE(?, book_size), "
                    + "period_from = COALESCE(?, period_from), "
                    + "period_to = COALESCE(?, period_to), "
                    + "lock_status = COALESCE(?, lock_status) "
                    + "WHERE id = ?",
                    body.get("recordType"), body.get("employeeName"), body.get("designation"),
                    body.get("departmentOrWard"), body.get("registerName"), totalPages,
                    body.get("bookSize"), body.get("periodFrom"), body.get("periodTo"),
                    lockStatus, id
                );
            }
            Map<String, Object> updated = jdbcTemplate.queryForMap(
                "SELECT * FROM record_room_register_inventory WHERE id = ?",
                id
            );
            return ResponseEntity.ok(Map.of("record", mapRow(updated)));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to update record."));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteRecord(@PathVariable Long id) {
        try {
            jdbcTemplate.update("DELETE FROM record_room_register_inventory WHERE id = ?", id);
            return ResponseEntity.ok(Map.of("deleted", true, "id", id));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to delete record."));
        }
    }
}
