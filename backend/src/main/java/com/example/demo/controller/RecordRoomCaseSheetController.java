package com.example.demo.controller;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.*;

import java.util.*;

@RestController
@RequestMapping("/api/record-room/case-sheet-received")
public class RecordRoomCaseSheetController {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @PostConstruct
    public void initTable() {
        try {
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS record_room_case_sheet_received ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "receiving_date VARCHAR(30) NOT NULL, "
                + "discharge_type VARCHAR(120) NOT NULL, "
                + "prefix_code VARCHAR(30) NOT NULL, "
                + "serial_from VARCHAR(50) NOT NULL, "
                + "serial_to VARCHAR(50) NOT NULL, "
                + "ip_from VARCHAR(80), "
                + "patient_name_from VARCHAR(255), "
                + "ip_to VARCHAR(80), "
                + "patient_name_to VARCHAR(255), "
                + "box_number VARCHAR(50) NOT NULL, "
                + "cupboard_number VARCHAR(50) NOT NULL, "
                + "layer_number VARCHAR(50) NOT NULL, "
                + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                + ")"
            );
        } catch (Exception e) {
            System.err.println("Error initializing record_room_case_sheet_received table: " + e.getMessage());
        }
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> listReceived() {
        try {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, receiving_date, discharge_type, prefix_code, serial_from, serial_to, "
                + "ip_from, patient_name_from, ip_to, patient_name_to, box_number, cupboard_number, layer_number, created_at "
                + "FROM record_room_case_sheet_received ORDER BY id DESC LIMIT 500"
            );
            List<Map<String, Object>> out = new ArrayList<>();
            for (Map<String, Object> r : rows) {
                Map<String, Object> m = new LinkedHashMap<>();
                m.put("id", r.get("id"));
                m.put("receivingDate", r.get("receiving_date"));
                m.put("dischargeType", r.get("discharge_type"));
                m.put("prefixCode", r.get("prefix_code"));
                m.put("serialFrom", r.get("serial_from"));
                m.put("serialTo", r.get("serial_to"));
                m.put("ipFrom", r.get("ip_from"));
                m.put("patientNameFrom", r.get("patient_name_from"));
                m.put("ipTo", r.get("ip_to"));
                m.put("patientNameTo", r.get("patient_name_to"));
                m.put("boxNumber", r.get("box_number"));
                m.put("cupboardNumber", r.get("cupboard_number"));
                m.put("layerNumber", r.get("layer_number"));
                m.put("createdAt", r.get("created_at") != null ? r.get("created_at").toString() : "");
                out.add(m);
            }
            return ResponseEntity.ok(out);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR).body(Collections.emptyList());
        }
    }

    // Read-only lookup of existing Antigravity IP Number & Patient Name by Prefix + Serial Number (never modifies existing records)
    @GetMapping("/lookup")
    public ResponseEntity<Map<String, Object>> lookupByPrefixAndSerial(
            @RequestParam String prefix,
            @RequestParam String serial) {
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("found", false);
        try {
            String p = prefix == null ? "" : prefix.trim().toUpperCase();
            String s = serial == null ? "" : serial.trim();
            if (p.isEmpty() || s.isEmpty()) {
                return ResponseEntity.ok(resp);
            }
            String exact1 = p + "-" + s;
            String padded4 = p + "-" + String.format("%04d", s.matches("\\d+") ? Integer.parseInt(s) : 0);
            List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT custom_patient_id, patient_name, discharge_number FROM discharge_entry "
                + "WHERE UPPER(TRIM(COALESCE(discharge_number, ''))) IN (?, ?) "
                + "OR UPPER(TRIM(COALESCE(discharge_number, ''))) LIKE ? "
                + "ORDER BY id DESC LIMIT 1",
                exact1, padded4, p + "-%" + s
            );
            if (!rows.isEmpty()) {
                Map<String, Object> r = rows.get(0);
                resp.put("found", true);
                resp.put("ipNumber", r.get("custom_patient_id"));
                resp.put("patientName", r.get("patient_name"));
                resp.put("dischargeNumber", r.get("discharge_number"));
            }
            return ResponseEntity.ok(resp);
        } catch (Exception e) {
            return ResponseEntity.ok(resp);
        }
    }

    @PostMapping
    public ResponseEntity<Map<String, Object>> saveReceived(@RequestBody Map<String, String> body) {
        try {
            String receivingDate = body.getOrDefault("receivingDate", "").trim();
            String dischargeType = body.getOrDefault("dischargeType", "").trim();
            String prefixCode = body.getOrDefault("prefixCode", "").trim().toUpperCase();
            String serialFrom = body.getOrDefault("serialFrom", "").trim();
            String serialTo = body.getOrDefault("serialTo", "").trim();
            String ipFrom = body.getOrDefault("ipFrom", "").trim();
            String patientNameFrom = body.getOrDefault("patientNameFrom", "").trim();
            String ipTo = body.getOrDefault("ipTo", "").trim();
            String patientNameTo = body.getOrDefault("patientNameTo", "").trim();
            String boxNumber = body.getOrDefault("boxNumber", "").trim();
            String cupboardNumber = body.getOrDefault("cupboardNumber", "").trim();
            String layerNumber = body.getOrDefault("layerNumber", "").trim();

            if (receivingDate.isEmpty() || dischargeType.isEmpty() || prefixCode.isEmpty()
                    || serialFrom.isEmpty() || serialTo.isEmpty()
                    || boxNumber.isEmpty() || cupboardNumber.isEmpty() || layerNumber.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of("error", "Please fill all mandatory Receiving Date, Case Sheet Serial No. (From-To), and Storage Location fields."));
            }

            Long newId = jdbcTemplate.queryForObject(
                "INSERT INTO record_room_case_sheet_received "
                + "(receiving_date, discharge_type, prefix_code, serial_from, serial_to, "
                + "ip_from, patient_name_from, ip_to, patient_name_to, box_number, cupboard_number, layer_number) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                Long.class,
                receivingDate, dischargeType, prefixCode, serialFrom, serialTo,
                ipFrom, patientNameFrom, ipTo, patientNameTo, boxNumber, cupboardNumber, layerNumber
            );

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("id", newId);
            out.put("receivingDate", receivingDate);
            out.put("dischargeType", dischargeType);
            out.put("prefixCode", prefixCode);
            out.put("serialFrom", serialFrom);
            out.put("serialTo", serialTo);
            out.put("ipFrom", ipFrom);
            out.put("patientNameFrom", patientNameFrom);
            out.put("ipTo", ipTo);
            out.put("patientNameTo", patientNameTo);
            out.put("boxNumber", boxNumber);
            out.put("cupboardNumber", cupboardNumber);
            out.put("layerNumber", layerNumber);
            return ResponseEntity.status(HttpStatus.CREATED).body(out);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to save case sheet receiving entry."));
        }
    }
}
