package com.example.demo.controller;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@RestController
@RequestMapping("/api/record-room/case-sheet-issue")
public class RecordRoomCaseSheetIssueController {

    private static final ZoneId IST_ZONE = ZoneId.of("Asia/Kolkata");
    private static final DateTimeFormatter TS_FORMAT = DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm:ss");

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @PostConstruct
    public void initTable() {
        try {
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS record_room_case_sheet_issue_history ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "ip_number VARCHAR(100) NOT NULL, "
                + "patient_name VARCHAR(255), "
                + "age_gender VARCHAR(80), "
                + "ward VARCHAR(120), "
                + "admission_date VARCHAR(40), "
                + "discharge_date VARCHAR(40), "
                + "discharge_number VARCHAR(80), "
                + "discharge_type VARCHAR(120), "
                + "box_number VARCHAR(50), "
                + "cupboard_number VARCHAR(50), "
                + "layer_number VARCHAR(50), "
                + "issued_to_name VARCHAR(255) NOT NULL, "
                + "department_ward VARCHAR(255) NOT NULL, "
                + "issued_at VARCHAR(40) NOT NULL, "
                + "returned_at VARCHAR(40), "
                + "returned_from_name VARCHAR(255), "
                + "status VARCHAR(40) NOT NULL, "
                + "remarks TEXT, "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );
        } catch (Exception e) {
            System.err.println("Error initializing record_room_case_sheet_issue_history table: " + e.getMessage());
        }
    }

    private String nowIstString() {
        return ZonedDateTime.now(IST_ZONE).format(TS_FORMAT);
    }

    private String str(Object v) {
        return v == null ? "" : String.valueOf(v).trim();
    }

    private Map<String, Object> mapHistoryRow(Map<String, Object> r) {
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("id", r.get("id"));
        m.put("ipNumber", str(r.get("ip_number")));
        m.put("patientName", str(r.get("patient_name")));
        m.put("ageGender", str(r.get("age_gender")));
        m.put("ward", str(r.get("ward")));
        m.put("admissionDate", str(r.get("admission_date")));
        m.put("dischargeDate", str(r.get("discharge_date")));
        m.put("dischargeNumber", str(r.get("discharge_number")));
        m.put("dischargeType", str(r.get("discharge_type")));
        m.put("boxNumber", str(r.get("box_number")));
        m.put("cupboardNumber", str(r.get("cupboard_number")));
        m.put("layerNumber", str(r.get("layer_number")));
        m.put("issuedToName", str(r.get("issued_to_name")));
        m.put("departmentWard", str(r.get("department_ward")));
        m.put("issuedAt", str(r.get("issued_at")));
        m.put("returnedAt", str(r.get("returned_at")));
        m.put("returnedFromName", str(r.get("returned_from_name")));
        m.put("status", str(r.get("status")));
        m.put("remarks", str(r.get("remarks")));
        return m;
    }

    private Map<String, Object> findActiveIssueForIp(String ipNumber) {
        if (ipNumber == null || ipNumber.isBlank()) return null;
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
            "SELECT * FROM record_room_case_sheet_issue_history "
            + "WHERE LOWER(TRIM(ip_number)) = LOWER(TRIM(?)) AND status = 'Issued (Temporary)' "
            + "ORDER BY id DESC LIMIT 1",
            ipNumber
        );
        return rows.isEmpty() ? null : mapHistoryRow(rows.get(0));
    }

    private void enrichStorageFromReceivedRegister(Map<String, Object> patient) {
        if (!str(patient.get("boxNumber")).isEmpty()
                && !str(patient.get("cupboardNumber")).isEmpty()
                && !str(patient.get("layerNumber")).isEmpty()) {
            return;
        }
        String ip = str(patient.get("ipNumber"));
        String disNo = str(patient.get("dischargeNumber")).toUpperCase();
        try {
            if (!ip.isEmpty()) {
                List<Map<String, Object>> byIp = jdbcTemplate.queryForList(
                    "SELECT box_number, cupboard_number, layer_number FROM record_room_case_sheet_received "
                    + "WHERE LOWER(TRIM(COALESCE(ip_from, ''))) = LOWER(?) "
                    + "   OR LOWER(TRIM(COALESCE(ip_to, ''))) = LOWER(?) "
                    + "ORDER BY id DESC LIMIT 1",
                    ip, ip
                );
                if (!byIp.isEmpty()) {
                    Map<String, Object> r = byIp.get(0);
                    if (str(patient.get("boxNumber")).isEmpty()) patient.put("boxNumber", str(r.get("box_number")));
                    if (str(patient.get("cupboardNumber")).isEmpty()) patient.put("cupboardNumber", str(r.get("cupboard_number")));
                    if (str(patient.get("layerNumber")).isEmpty()) patient.put("layerNumber", str(r.get("layer_number")));
                    return;
                }
            }
            if (!disNo.isEmpty() && disNo.contains("-")) {
                int dash = disNo.indexOf('-');
                String prefix = disNo.substring(0, dash + 1);
                String numPart = disNo.substring(dash + 1).replaceAll("\\D", "");
                if (!numPart.isEmpty()) {
                    long serialNum = Long.parseLong(numPart);
                    List<Map<String, Object>> ranges = jdbcTemplate.queryForList(
                        "SELECT serial_from, serial_to, box_number, cupboard_number, layer_number "
                        + "FROM record_room_case_sheet_received "
                        + "WHERE UPPER(TRIM(COALESCE(prefix_code, ''))) = ? ORDER BY id DESC",
                        prefix
                    );
                    for (Map<String, Object> r : ranges) {
                        String sf = str(r.get("serial_from")).replaceAll("\\D", "");
                        String st = str(r.get("serial_to")).replaceAll("\\D", "");
                        if (!sf.isEmpty() && !st.isEmpty()) {
                            long fromN = Long.parseLong(sf);
                            long toN = Long.parseLong(st);
                            if (serialNum >= Math.min(fromN, toN) && serialNum <= Math.max(fromN, toN)) {
                                if (str(patient.get("boxNumber")).isEmpty()) patient.put("boxNumber", str(r.get("box_number")));
                                if (str(patient.get("cupboardNumber")).isEmpty()) patient.put("cupboardNumber", str(r.get("cupboard_number")));
                                if (str(patient.get("layerNumber")).isEmpty()) patient.put("layerNumber", str(r.get("layer_number")));
                                return;
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
    }

    @GetMapping("/search")
    public ResponseEntity<List<Map<String, Object>>> searchPatients(
            @RequestParam(defaultValue = "all") String searchType,
            @RequestParam(defaultValue = "") String query) {
        String q = query == null ? "" : query.trim();
        if (q.isEmpty()) {
            return ResponseEntity.ok(Collections.emptyList());
        }
        String like = "%" + q.toLowerCase() + "%";
        String type = searchType == null ? "all" : searchType.trim().toLowerCase();

        List<Map<String, Object>> results = new ArrayList<>();
        Set<String> seenIps = new HashSet<>();

        try {
            String where;
            List<Object> params = new ArrayList<>();
            switch (type) {
                case "ip":
                    where = "LOWER(COALESCE(custom_patient_id, '')) LIKE ?";
                    params.add(like);
                    break;
                case "name":
                    where = "LOWER(COALESCE(patient_name, '')) LIKE ?";
                    params.add(like);
                    break;
                case "dischargeno":
                case "discharge_no":
                    where = "LOWER(COALESCE(discharge_number, '')) LIKE ?";
                    params.add(like);
                    break;
                case "boxno":
                case "box_no":
                    where = "LOWER(COALESCE(box_number, '')) LIKE ?";
                    params.add(like);
                    break;
                default:
                    where = "(LOWER(COALESCE(custom_patient_id, '')) LIKE ? "
                          + "OR LOWER(COALESCE(patient_name, '')) LIKE ? "
                          + "OR LOWER(COALESCE(discharge_number, '')) LIKE ? "
                          + "OR LOWER(COALESCE(box_number, '')) LIKE ?)";
                    params.add(like);
                    params.add(like);
                    params.add(like);
                    params.add(like);
                    break;
            }

            List<Map<String, Object>> disRows = jdbcTemplate.queryForList(
                "SELECT * FROM discharge_entry WHERE " + where + " ORDER BY id DESC LIMIT 40",
                params.toArray()
            );

            for (Map<String, Object> r : disRows) {
                String ip = str(r.get("custom_patient_id"));
                if (!ip.isEmpty()) seenIps.add(ip.toLowerCase());
                String ageStr = str(r.get("age"));
                String genderStr = str(r.get("gender"));
                String ageGender = (!ageStr.isEmpty() && !genderStr.isEmpty())
                        ? ageStr + " Y / " + genderStr
                        : (!ageStr.isEmpty() ? ageStr + " Y" : genderStr);
                String wardVal = str(r.get("discharge_ward"));
                if (wardVal.isEmpty()) wardVal = str(r.get("admission_ward"));
                if (wardVal.isEmpty()) wardVal = str(r.get("ward_name"));

                Map<String, Object> item = new LinkedHashMap<>();
                item.put("ipNumber", ip);
                item.put("patientName", str(r.get("patient_name")));
                item.put("age", ageStr);
                item.put("gender", genderStr);
                item.put("ageGender", ageGender);
                item.put("ward", wardVal);
                item.put("admissionDate", str(r.get("admission_date")));
                item.put("dischargeDate", str(r.get("discharge_date")));
                item.put("dischargeNumber", str(r.get("discharge_number")));
                item.put("dischargeType", str(r.get("discharge_type")));
                item.put("boxNumber", str(r.get("box_number")));
                item.put("cupboardNumber", str(r.get("cupboard_number")));
                item.put("layerNumber", str(r.get("layer_number")));
                enrichStorageFromReceivedRegister(item);

                Map<String, Object> activeIssue = findActiveIssueForIp(ip);
                item.put("recordStatus", activeIssue != null ? "Issued (Temporary)" : "In Stock");
                item.put("activeIssue", activeIssue);
                results.add(item);
            }
        } catch (Exception e) {
            System.err.println("CaseSheetIssue discharge_entry search error: " + e.getMessage());
        }

        // Also search master_admission_table_of_patients for IP/Name/All if fewer than 40 results
        if (results.size() < 40 && ("all".equals(type) || "ip".equals(type) || "name".equals(type))) {
            try {
                String admWhere;
                List<Object> admParams = new ArrayList<>();
                if ("ip".equals(type)) {
                    admWhere = "LOWER(COALESCE(patient_id, '')) LIKE ?";
                    admParams.add(like);
                } else if ("name".equals(type)) {
                    admWhere = "LOWER(COALESCE(patient_name, '')) LIKE ?";
                    admParams.add(like);
                } else {
                    admWhere = "(LOWER(COALESCE(patient_id, '')) LIKE ? OR LOWER(COALESCE(patient_name, '')) LIKE ?)";
                    admParams.add(like);
                    admParams.add(like);
                }

                List<Map<String, Object>> admRows = jdbcTemplate.queryForList(
                    "SELECT * FROM master_admission_table_of_patients WHERE " + admWhere + " ORDER BY id DESC LIMIT 20",
                    admParams.toArray()
                );

                for (Map<String, Object> r : admRows) {
                    String ip = str(r.get("patient_id"));
                    if (!ip.isEmpty() && seenIps.contains(ip.toLowerCase())) continue;
                    if (!ip.isEmpty()) seenIps.add(ip.toLowerCase());

                    String ageStr = str(r.get("age"));
                    String genderStr = str(r.get("gender"));
                    String ageGender = (!ageStr.isEmpty() && !genderStr.isEmpty())
                            ? ageStr + " Y / " + genderStr
                            : (!ageStr.isEmpty() ? ageStr + " Y" : genderStr);

                    Map<String, Object> item = new LinkedHashMap<>();
                    item.put("ipNumber", ip);
                    item.put("patientName", str(r.get("patient_name")));
                    item.put("age", ageStr);
                    item.put("gender", genderStr);
                    item.put("ageGender", ageGender);
                    item.put("ward", str(r.get("ward_name")));
                    item.put("admissionDate", str(r.get("admission_date")));
                    item.put("dischargeDate", str(r.get("discharge_date")));
                    item.put("dischargeNumber", str(r.get("discharge_number")));
                    item.put("dischargeType", str(r.get("discharge_type")));
                    item.put("boxNumber", str(r.get("box_number")));
                    item.put("cupboardNumber", str(r.get("cupboard_number")));
                    item.put("layerNumber", str(r.get("layer_number")));
                    enrichStorageFromReceivedRegister(item);

                    Map<String, Object> activeIssue = findActiveIssueForIp(ip);
                    item.put("recordStatus", activeIssue != null ? "Issued (Temporary)" : "In Stock");
                    item.put("activeIssue", activeIssue);
                    results.add(item);
                    if (results.size() >= 40) break;
                }
            } catch (Exception e) {
                System.err.println("CaseSheetIssue master_admission search error: " + e.getMessage());
            }
        }

        return ResponseEntity.ok(results);
    }

    @PostMapping("/temporary-issue")
    public ResponseEntity<Map<String, Object>> temporaryIssue(@RequestBody Map<String, Object> body) {
        try {
            String ipNumber = str(body.get("ipNumber"));
            String issuedToName = str(body.get("issuedToName"));
            String departmentWard = str(body.get("departmentWard"));

            if (ipNumber.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "IP Number is required. Please select a patient via Patient Search."));
            }
            if (issuedToName.isEmpty() || departmentWard.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Receiver Name and Department / Ward are required."));
            }

            Map<String, Object> existingActive = findActiveIssueForIp(ipNumber);
            if (existingActive != null) {
                return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of(
                    "error", "This Case Sheet is already Issued (Temporary) to " + existingActive.get("issuedToName")
                ));
            }

            String issuedAt = nowIstString();
            String status = "Issued (Temporary)";

            Long newId = jdbcTemplate.queryForObject(
                "INSERT INTO record_room_case_sheet_issue_history "
                + "(ip_number, patient_name, age_gender, ward, admission_date, discharge_date, "
                + "discharge_number, discharge_type, box_number, cupboard_number, layer_number, "
                + "issued_to_name, department_ward, issued_at, status, remarks) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                Long.class,
                ipNumber,
                str(body.get("patientName")),
                str(body.get("ageGender")),
                str(body.get("ward")),
                str(body.get("admissionDate")),
                str(body.get("dischargeDate")),
                str(body.get("dischargeNumber")),
                str(body.get("dischargeType")),
                str(body.get("boxNumber")),
                str(body.get("cupboardNumber")),
                str(body.get("layerNumber")),
                issuedToName,
                departmentWard,
                issuedAt,
                status,
                str(body.get("remarks"))
            );

            List<Map<String, Object>> savedRows = jdbcTemplate.queryForList(
                "SELECT * FROM record_room_case_sheet_issue_history WHERE id = ?",
                newId
            );
            Map<String, Object> saved = savedRows.isEmpty() ? Map.of("id", newId) : mapHistoryRow(savedRows.get(0));
            return ResponseEntity.status(HttpStatus.CREATED).body(saved);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to save temporary issue."));
        }
    }

    @PostMapping("/return-received")
    public ResponseEntity<Map<String, Object>> returnReceived(@RequestBody Map<String, Object> body) {
        try {
            String ipNumber = str(body.get("ipNumber"));
            String returnedFromName = str(body.get("returnedFromName"));
            String remarks = str(body.get("remarks"));

            if (ipNumber.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "IP Number is required."));
            }

            Map<String, Object> active = findActiveIssueForIp(ipNumber);
            if (active == null) {
                return ResponseEntity.badRequest().body(Map.of("error", "No active Temporary Issue found for IP No. " + ipNumber));
            }

            String finalReturnedFrom = returnedFromName.isEmpty() ? str(active.get("issuedToName")) : returnedFromName;
            String returnedAt = nowIstString();

            jdbcTemplate.update(
                "UPDATE record_room_case_sheet_issue_history "
                + "SET status = 'Returned', returned_at = ?, returned_from_name = ?, "
                + "remarks = CASE WHEN ? <> '' THEN COALESCE(remarks || ' | ', '') || ? ELSE remarks END "
                + "WHERE id = ?",
                returnedAt, finalReturnedFrom, remarks, remarks, ((Number) active.get("id")).longValue()
            );

            List<Map<String, Object>> updatedRows = jdbcTemplate.queryForList(
                "SELECT * FROM record_room_case_sheet_issue_history WHERE id = ?",
                ((Number) active.get("id")).longValue()
            );
            Map<String, Object> updated = updatedRows.isEmpty() ? active : mapHistoryRow(updatedRows.get(0));
            return ResponseEntity.ok(updated);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to record return."));
        }
    }

    @GetMapping("/history")
    public ResponseEntity<List<Map<String, Object>>> getHistory(@RequestParam(required = false) String ipNumber) {
        try {
            List<Map<String, Object>> rows;
            if (ipNumber != null && !ipNumber.trim().isEmpty()) {
                rows = jdbcTemplate.queryForList(
                    "SELECT * FROM record_room_case_sheet_issue_history "
                    + "WHERE LOWER(TRIM(ip_number)) = LOWER(TRIM(?)) ORDER BY id DESC",
                    ipNumber.trim()
                );
            } else {
                rows = jdbcTemplate.queryForList(
                    "SELECT * FROM record_room_case_sheet_issue_history ORDER BY id DESC LIMIT 200"
                );
            }
            List<Map<String, Object>> out = new ArrayList<>();
            for (Map<String, Object> r : rows) {
                out.add(mapHistoryRow(r));
            }
            return ResponseEntity.ok(out);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Collections.emptyList());
        }
    }
}
