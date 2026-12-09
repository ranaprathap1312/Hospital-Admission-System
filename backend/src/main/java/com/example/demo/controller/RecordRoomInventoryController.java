package com.example.demo.controller;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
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
                + "maintained_allowed_date VARCHAR(40), "
                + "rack_no VARCHAR(80), "
                + "shelf_no VARCHAR(80), "
                + "received_date VARCHAR(40), "
                + "retention_period VARCHAR(60) DEFAULT '5 Years', "
                + "source VARCHAR(80) DEFAULT 'REGISTER_INPUT_COMPUTER', "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );
            String[] allColumnDefs = new String[] {
                "ref_no VARCHAR(80)",
                "auto_no VARCHAR(80)",
                "record_type VARCHAR(60)",
                "employee_name VARCHAR(255)",
                "submitted_by VARCHAR(255)",
                "designation VARCHAR(150)",
                "department_or_ward VARCHAR(150)",
                "register_name VARCHAR(255)",
                "total_pages INTEGER DEFAULT 200",
                "book_size VARCHAR(80) DEFAULT 'A4 Size Book'",
                "lock_status VARCHAR(40) DEFAULT 'Unlocked'",
                "period_from VARCHAR(40)",
                "period_to VARCHAR(40)",
                "maintained_allowed_date VARCHAR(40)",
                "box_no VARCHAR(80)",
                "rack_no VARCHAR(80)",
                "shelf_no VARCHAR(80)",
                "received_date VARCHAR(40)",
                "retention_period VARCHAR(60) DEFAULT '5 Years'",
                "source VARCHAR(80) DEFAULT 'REGISTER_INPUT_COMPUTER'",
                "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
            };
            for (String colDef : allColumnDefs) {
                try {
                    jdbcTemplate.execute("ALTER TABLE record_room_register_inventory ADD COLUMN IF NOT EXISTS " + colDef);
                } catch (Exception colEx) {
                    System.err.println("Column alter warning (" + colDef + "): " + colEx.getMessage());
                }
            }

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
                + "register_name, total_pages, book_size, lock_status, period_from, period_to, maintained_allowed_date, "
                + "rack_no, shelf_no, received_date, retention_period, source) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                refNo, autoNo, "DEPARTMENT", "Test R. Kumar", "Test R. Kumar", "Test Staff Nurse",
                samples[i][0], samples[i][1], 200, "A4 Size Book", "Unlocked",
                samples[i][2], samples[i][3], todayIso, "", "", todayIso, "5 Years", "REGISTER_INPUT_COMPUTER"
            );
        }
    }

    private String sqlEsc(Object val) {
        if (val == null) return "''";
        return "'" + String.valueOf(val).replace("'", "''") + "'";
    }

    private Map<String, Object> mapRow(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        String createdStr = r.get("created_at") != null ? r.get("created_at").toString() : "";
        String receivedDate = r.get("received_date") != null ? String.valueOf(r.get("received_date")) : "";
        String maintainedDate = r.get("maintained_allowed_date") != null && !String.valueOf(r.get("maintained_allowed_date")).isBlank()
            ? String.valueOf(r.get("maintained_allowed_date"))
            : (!receivedDate.isBlank() ? receivedDate : (createdStr.length() >= 10 ? createdStr.substring(0, 10) : ""));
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
        m.put("maintainedAllowedDate", maintainedDate);
        m.put("boxNo", r.get("box_no") != null ? String.valueOf(r.get("box_no")) : "");
        m.put("rackNo", r.get("rack_no") != null ? String.valueOf(r.get("rack_no")) : "");
        m.put("shelfNo", r.get("shelf_no") != null ? String.valueOf(r.get("shelf_no")) : "");
        m.put("retentionPeriod", r.get("retention_period") != null ? String.valueOf(r.get("retention_period")) : "5 Years");
        m.put("receivedDate", receivedDate);
        m.put("source", r.get("source"));
        m.put("createdAt", createdStr);
        return m;
    }

    @GetMapping
    public ResponseEntity<?> listAll(@RequestParam(required = false) String format) {
        try {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM record_room_register_inventory ORDER BY id ASC"
            );
            if ("sql".equalsIgnoreCase(format)) {
                StringBuilder sb = new StringBuilder();
                sb.append("-- GHVDM Record Room Master Database SQL Backup (17-Column Structure)\n");
                sb.append("-- Exported At: ").append(LocalDate.now()).append("\n\n");
                for (Map<String, Object> r : rows) {
                    Map<String, Object> m = mapRow(r);
                    sb.append("INSERT INTO record_room_register_inventory ")
                      .append("(ref_no, record_type, department_or_ward, register_name, period_from, period_to, total_pages, book_size, ")
                      .append("auto_no, employee_name, submitted_by, designation, maintained_allowed_date, rack_no, shelf_no, retention_period, received_date) VALUES (")
                      .append(sqlEsc(m.get("refNo"))).append(", ")
                      .append(sqlEsc(m.get("recordType"))).append(", ")
                      .append(sqlEsc(m.get("departmentOrWard"))).append(", ")
                      .append(sqlEsc(m.get("registerName"))).append(", ")
                      .append(sqlEsc(m.get("periodFrom"))).append(", ")
                      .append(sqlEsc(m.get("periodTo"))).append(", ")
                      .append(m.get("totalPages") != null ? m.get("totalPages") : 200).append(", ")
                      .append(sqlEsc(m.get("bookSize"))).append(", ")
                      .append(sqlEsc(m.get("autoNo"))).append(", ")
                      .append(sqlEsc(m.get("employeeName"))).append(", ")
                      .append(sqlEsc(m.get("submittedBy"))).append(", ")
                      .append(sqlEsc(m.get("designation"))).append(", ")
                      .append(sqlEsc(m.get("maintainedAllowedDate"))).append(", ")
                      .append(sqlEsc(m.get("rackNo"))).append(", ")
                      .append(sqlEsc(m.get("shelfNo"))).append(", ")
                      .append(sqlEsc(m.get("retentionPeriod"))).append(", ")
                      .append(sqlEsc(m.get("receivedDate"))).append(") ON CONFLICT DO NOTHING;\n");
                }
                return ResponseEntity.ok()
                    .header(HttpHeaders.CONTENT_DISPOSITION, "attachment; filename=GHVDM_Record_Room_Master_DB_" + LocalDate.now() + ".sql")
                    .contentType(MediaType.TEXT_PLAIN)
                    .body(sb.toString());
            }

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
            String employeeName = String.valueOf(body.getOrDefault("employeeName", body.getOrDefault("submittedBy", ""))).trim();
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
            String maintainedAllowedDate = String.valueOf(body.getOrDefault("maintainedAllowedDate", receivedDate)).trim();
            String rackNo = String.valueOf(body.getOrDefault("rackNo", "")).trim();
            String shelfNo = String.valueOf(body.getOrDefault("shelfNo", "")).trim();
            String retentionPeriod = String.valueOf(body.getOrDefault("retentionPeriod", "5 Years")).trim();
            if (retentionPeriod.isEmpty()) retentionPeriod = "5 Years";
            String source = String.valueOf(body.getOrDefault("source", "REGISTER_INPUT_COMPUTER")).trim();

            Long newId = jdbcTemplate.queryForObject(
                "INSERT INTO record_room_register_inventory "
                + "(ref_no, auto_no, record_type, employee_name, submitted_by, designation, department_or_ward, "
                + "register_name, total_pages, book_size, lock_status, period_from, period_to, maintained_allowed_date, "
                + "rack_no, shelf_no, received_date, retention_period, source) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                Long.class,
                refNo, autoNo, recordType, employeeName, submittedBy, designation, departmentOrWard,
                registerName, totalPages, bookSize, lockStatus, periodFrom, periodTo, maintainedAllowedDate,
                rackNo, shelfNo, receivedDate, retentionPeriod, source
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

    private ResponseEntity<Map<String, Object>> performUpdate(Long id, Map<String, Object> body) {
        try {
            List<String> setClauses = new ArrayList<>();
            List<Object> params = new ArrayList<>();

            if (body.get("recordType") != null) {
                setClauses.add("record_type = ?");
                params.add(String.valueOf(body.get("recordType")).trim());
            }
            Object emp = body.containsKey("employeeName") ? body.get("employeeName") : body.get("submittedBy");
            if (emp != null) {
                String empStr = String.valueOf(emp).trim();
                setClauses.add("employee_name = ?");
                params.add(empStr);
                setClauses.add("submitted_by = ?");
                params.add(empStr);
            }
            if (body.get("designation") != null) {
                setClauses.add("designation = ?");
                params.add(String.valueOf(body.get("designation")).trim());
            }
            Object dept = body.containsKey("departmentOrWard") ? body.get("departmentOrWard") : body.get("department");
            if (dept != null) {
                setClauses.add("department_or_ward = ?");
                params.add(String.valueOf(dept).trim());
            }
            if (body.get("registerName") != null) {
                setClauses.add("register_name = ?");
                params.add(String.valueOf(body.get("registerName")).trim());
            }
            if (body.get("totalPages") != null) {
                try {
                    int tp = Integer.parseInt(String.valueOf(body.get("totalPages")).trim());
                    setClauses.add("total_pages = ?");
                    params.add(tp);
                } catch (Exception ignored) {}
            }
            if (body.get("bookSize") != null) {
                setClauses.add("book_size = ?");
                params.add(String.valueOf(body.get("bookSize")).trim());
            }
            if (body.get("periodFrom") != null) {
                setClauses.add("period_from = ?");
                params.add(String.valueOf(body.get("periodFrom")).trim());
            }
            if (body.get("periodTo") != null) {
                setClauses.add("period_to = ?");
                params.add(String.valueOf(body.get("periodTo")).trim());
            }
            if (body.get("maintainedAllowedDate") != null) {
                setClauses.add("maintained_allowed_date = ?");
                params.add(String.valueOf(body.get("maintainedAllowedDate")).trim());
            }
            if (body.get("boxNo") != null) {
                setClauses.add("box_no = ?");
                params.add(String.valueOf(body.get("boxNo")).trim());
            }
            if (body.get("rackNo") != null) {
                setClauses.add("rack_no = ?");
                params.add(String.valueOf(body.get("rackNo")).trim());
            }
            if (body.get("shelfNo") != null) {
                setClauses.add("shelf_no = ?");
                params.add(String.valueOf(body.get("shelfNo")).trim());
            }
            if (body.get("retentionPeriod") != null) {
                setClauses.add("retention_period = ?");
                params.add(String.valueOf(body.get("retentionPeriod")).trim());
            }
            if (body.get("receivedDate") != null) {
                setClauses.add("received_date = ?");
                params.add(String.valueOf(body.get("receivedDate")).trim());
            }
            if (body.get("lockStatus") != null) {
                setClauses.add("lock_status = ?");
                params.add(String.valueOf(body.get("lockStatus")).trim());
            }

            if (!setClauses.isEmpty()) {
                params.add(id);
                String sql = "UPDATE record_room_register_inventory SET " + String.join(", ", setClauses) + " WHERE id = ?";
                int updatedRows = jdbcTemplate.update(sql, params.toArray());
                if (updatedRows == 0) {
                    return ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Record not found for id: " + id));
                }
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

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateRecordByPath(@PathVariable Long id, @RequestBody Map<String, Object> body) {
        return performUpdate(id, body);
    }

    @PutMapping
    public ResponseEntity<Map<String, Object>> updateRecordByBody(@RequestBody Map<String, Object> body) {
        Object idObj = body.get("id");
        if (idObj == null) {
            return ResponseEntity.badRequest().body(Map.of("error", "Record id is required for update."));
        }
        try {
            Long id = Long.parseLong(String.valueOf(idObj).trim());
            return performUpdate(id, body);
        } catch (NumberFormatException e) {
            return ResponseEntity.badRequest().body(Map.of("error", "Invalid numeric record id."));
        }
    }

    @PostMapping("/restore")
    public ResponseEntity<Map<String, Object>> restoreBackup(@RequestBody Map<String, Object> payload) {
        try {
            Object rawList = payload.get("entries");
            if (!(rawList instanceof List<?>)) {
                rawList = payload.get("records");
            }
            if (!(rawList instanceof List<?> list)) {
                return ResponseEntity.badRequest().body(Map.of("error", "Backup JSON must contain an 'entries' or 'records' array."));
            }
            int restoredCount = 0;
            int year = LocalDate.now().getYear();
            for (Object itemObj : list) {
                if (!(itemObj instanceof Map<?, ?> rawMap)) continue;
                @SuppressWarnings("unchecked")
                Map<String, Object> r = (Map<String, Object>) rawMap;
                String refNo = String.valueOf(r.getOrDefault("refNo", "")).trim();
                String autoNo = String.valueOf(r.getOrDefault("autoNo", "")).trim();
                String recordType = String.valueOf(r.getOrDefault("recordType", "DEPARTMENT")).trim();
                String emp = String.valueOf(r.getOrDefault("employeeName", r.getOrDefault("submittedBy", ""))).trim();
                String designation = String.valueOf(r.getOrDefault("designation", "")).trim();
                String dept = String.valueOf(r.getOrDefault("departmentOrWard", r.getOrDefault("department", ""))).trim();
                String regName = String.valueOf(r.getOrDefault("registerName", "")).trim();
                int totalPages = 200;
                try { totalPages = Integer.parseInt(String.valueOf(r.getOrDefault("totalPages", 200)).trim()); } catch (Exception ignored) {}
                String bookSize = String.valueOf(r.getOrDefault("bookSize", "A4 Size Book")).trim();
                if (bookSize.isEmpty()) bookSize = "A4 Size Book";
                String periodFrom = String.valueOf(r.getOrDefault("periodFrom", "")).trim();
                String periodTo = String.valueOf(r.getOrDefault("periodTo", "")).trim();
                String receivedDate = String.valueOf(r.getOrDefault("receivedDate", LocalDate.now().toString())).trim();
                String maintainedDate = String.valueOf(r.getOrDefault("maintainedAllowedDate", receivedDate)).trim();
                String rackNo = String.valueOf(r.getOrDefault("rackNo", "")).trim();
                String shelfNo = String.valueOf(r.getOrDefault("shelfNo", "")).trim();
                String retentionPeriod = String.valueOf(r.getOrDefault("retentionPeriod", "5 Years")).trim();
                if (retentionPeriod.isEmpty()) retentionPeriod = "5 Years";
                String lockStatus = String.valueOf(r.getOrDefault("lockStatus", "Unlocked")).trim();
                String source = String.valueOf(r.getOrDefault("source", "RESTORE_BACKUP")).trim();

                // Check if record already exists by ref_no or auto_no; preserve existing records and update missing fields
                List<Map<String, Object>> existing = Collections.emptyList();
                if (!refNo.isEmpty()) {
                    existing = jdbcTemplate.queryForList("SELECT id FROM record_room_register_inventory WHERE ref_no = ? LIMIT 1", refNo);
                }
                if (existing.isEmpty() && !autoNo.isEmpty()) {
                    existing = jdbcTemplate.queryForList("SELECT id FROM record_room_register_inventory WHERE auto_no = ? LIMIT 1", autoNo);
                }
                if (!existing.isEmpty()) {
                    Long exId = ((Number) existing.get(0).get("id")).longValue();
                    jdbcTemplate.update(
                        "UPDATE record_room_register_inventory SET "
                        + "record_type = ?, employee_name = ?, submitted_by = ?, designation = ?, department_or_ward = ?, "
                        + "register_name = ?, total_pages = ?, book_size = ?, period_from = ?, period_to = ?, "
                        + "maintained_allowed_date = ?, rack_no = ?, shelf_no = ?, retention_period = ?, received_date = ?, lock_status = ? "
                        + "WHERE id = ?",
                        recordType, emp, emp, designation, dept, regName, totalPages, bookSize, periodFrom, periodTo,
                        maintainedDate, rackNo, shelfNo, retentionPeriod, receivedDate, lockStatus, exId
                    );
                } else {
                    Long maxId = jdbcTemplate.queryForObject("SELECT COALESCE(MAX(id), 0) FROM record_room_register_inventory", Long.class);
                    long nextSeq = (maxId != null ? maxId : 0L) + 1L;
                    if (refNo.isEmpty()) refNo = String.format("RR/%d/%04d", year, nextSeq);
                    if (autoNo.isEmpty()) autoNo = String.format("REG-%06d", nextSeq);
                    jdbcTemplate.update(
                        "INSERT INTO record_room_register_inventory "
                        + "(ref_no, auto_no, record_type, employee_name, submitted_by, designation, department_or_ward, "
                        + "register_name, total_pages, book_size, lock_status, period_from, period_to, maintained_allowed_date, "
                        + "rack_no, shelf_no, received_date, retention_period, source) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING",
                        refNo, autoNo, recordType, emp, emp, designation, dept, regName, totalPages, bookSize, lockStatus,
                        periodFrom, periodTo, maintainedDate, rackNo, shelfNo, receivedDate, retentionPeriod, source
                    );
                }
                restoredCount++;
            }
            List<Map<String, Object>> allRows = jdbcTemplate.queryForList("SELECT * FROM record_room_register_inventory ORDER BY id ASC");
            List<Map<String, Object>> out = new ArrayList<>();
            for (Map<String, Object> row : allRows) out.add(mapRow(row));
            return ResponseEntity.ok(Map.of("restored", restoredCount, "total", out.size(), "records", out));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to restore backup."));
        }
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Map<String, Object>> deleteRecordByPath(@PathVariable Long id) {
        try {
            jdbcTemplate.update("DELETE FROM record_room_register_inventory WHERE id = ?", id);
            return ResponseEntity.ok(Map.of("deleted", true, "id", id));
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to delete record."));
        }
    }

    @DeleteMapping
    public ResponseEntity<Map<String, Object>> deleteRecordByQuery(@RequestParam Long id) {
        return deleteRecordByPath(id);
    }
}
