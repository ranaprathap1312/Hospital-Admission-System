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

    // Exact 5 Antigravity Prefix -> Destination Database Table mapping (no new prefixes allowed)
    private static final Map<String, String> PREFIX_TABLE_MAP = new LinkedHashMap<>();
    static {
        PREFIX_TABLE_MAP.put("GEN-", "general_side_discharge");
        PREFIX_TABLE_MAP.put("MAT-", "maternity_block_discharge");
        PREFIX_TABLE_MAP.put("MLC-", "mlc_discharge");
        PREFIX_TABLE_MAP.put("INSU-", "insurance_block_discharge");
        PREFIX_TABLE_MAP.put("DEA-", "death_discharge");
    }

    @Autowired
    private JdbcTemplate jdbcTemplate;

    private String normalizePrefix(String raw) {
        if (raw == null) return "";
        String clean = raw.trim().toUpperCase();
        if (!clean.endsWith("-")) clean = clean + "-";
        return clean;
    }

    @PostConstruct
    public void initTable() {
        try {
            jdbcTemplate.execute(
                "CREATE TABLE IF NOT EXISTS record_room_case_sheet_received ("
                + "id BIGSERIAL PRIMARY KEY, "
                + "receiving_date VARCHAR(30) NOT NULL, "
                + "discharge_type VARCHAR(120) NOT NULL, "
                + "prefix_code VARCHAR(30) NOT NULL, "
                + "destination_table VARCHAR(80), "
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
            jdbcTemplate.execute("ALTER TABLE record_room_case_sheet_received ADD COLUMN IF NOT EXISTS destination_table VARCHAR(80)");
        } catch (Exception e) {
            System.err.println("Error initializing record_room_case_sheet_received table: " + e.getMessage());
        }
    }

    @GetMapping
    public ResponseEntity<List<Map<String, Object>>> listReceived() {
        try {
            List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT id, receiving_date, discharge_type, prefix_code, destination_table, serial_from, serial_to, "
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
                m.put("destinationTable", r.get("destination_table"));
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

    // Read-only lookup directly in the mapped Destination Table (GEN-, MAT-, MLC-, INSU-, DEA-) without modifying existing records
    @GetMapping("/lookup")
    public ResponseEntity<Map<String, Object>> lookupByPrefixAndSerial(
            @RequestParam String prefix,
            @RequestParam String serial) {
        Map<String, Object> resp = new LinkedHashMap<>();
        resp.put("found", false);
        try {
            String normPrefix = normalizePrefix(prefix);
            String destTable = PREFIX_TABLE_MAP.get(normPrefix);
            String s = serial == null ? "" : serial.trim();
            if (destTable == null || s.isEmpty()) {
                return ResponseEntity.ok(resp);
            }

            // 1. Primary read-only lookup by serial ID in the exact destination table
            if (s.matches("^\\d+$")) {
                Long serialId = Long.parseLong(s);
                try {
                    List<Map<String, Object>> destRows = jdbcTemplate.queryForList(
                        "SELECT id, custom_patient_id, patient_name FROM " + destTable + " WHERE id = ? LIMIT 1",
                        serialId
                    );
                    if (!destRows.isEmpty()) {
                        Map<String, Object> r = destRows.get(0);
                        resp.put("found", true);
                        resp.put("ipNumber", r.get("custom_patient_id"));
                        resp.put("patientName", r.get("patient_name"));
                        resp.put("dischargeNumber", normPrefix + serialId);
                        resp.put("destinationTable", destTable);
                        return ResponseEntity.ok(resp);
                    }
                } catch (Exception ignored) {}
            }

            // 2. Fallback read-only lookup in discharge_entry by exact prefix + serial
            String exact = normPrefix + s;
            List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT custom_patient_id, patient_name, discharge_number FROM discharge_entry "
                + "WHERE UPPER(TRIM(COALESCE(discharge_number, ''))) = ? ORDER BY id DESC LIMIT 1",
                exact
            );
            if (!rows.isEmpty()) {
                Map<String, Object> r = rows.get(0);
                resp.put("found", true);
                resp.put("ipNumber", r.get("custom_patient_id"));
                resp.put("patientName", r.get("patient_name"));
                resp.put("dischargeNumber", r.get("discharge_number"));
                resp.put("destinationTable", destTable);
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
            String normPrefix = normalizePrefix(body.getOrDefault("prefixCode", ""));
            String destTable = PREFIX_TABLE_MAP.get(normPrefix);
            String serialFrom = body.getOrDefault("serialFrom", "").trim();
            String serialTo = body.getOrDefault("serialTo", "").trim();
            String ipFrom = body.getOrDefault("ipFrom", "").trim();
            String patientNameFrom = body.getOrDefault("patientNameFrom", "").trim();
            String ipTo = body.getOrDefault("ipTo", "").trim();
            String patientNameTo = body.getOrDefault("patientNameTo", "").trim();
            String boxNumber = body.getOrDefault("boxNumber", "").trim();
            String cupboardNumber = body.getOrDefault("cupboardNumber", "").trim();
            String layerNumber = body.getOrDefault("layerNumber", "").trim();

            if (destTable == null) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Invalid Prefix. Only existing Antigravity prefixes (GEN-, MAT-, MLC-, INSU-, DEA-) are allowed."
                ));
            }
            if (receivingDate.isEmpty() || dischargeType.isEmpty()
                    || serialFrom.isEmpty() || serialTo.isEmpty()
                    || boxNumber.isEmpty() || cupboardNumber.isEmpty() || layerNumber.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Please fill all mandatory Receiving Date, Case Sheet Serial No. (From-To), and Storage Location fields."
                ));
            }

            Long newId = jdbcTemplate.queryForObject(
                "INSERT INTO record_room_case_sheet_received "
                + "(receiving_date, discharge_type, prefix_code, destination_table, serial_from, serial_to, "
                + "ip_from, patient_name_from, ip_to, patient_name_to, box_number, cupboard_number, layer_number) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
                Long.class,
                receivingDate, dischargeType, normPrefix, destTable, serialFrom, serialTo,
                ipFrom, patientNameFrom, ipTo, patientNameTo, boxNumber, cupboardNumber, layerNumber
            );

            syncStorageLocationToDischargeEntries(normPrefix, serialFrom, serialTo, ipFrom, ipTo, boxNumber, cupboardNumber, layerNumber);

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("id", newId);
            out.put("receivingDate", receivingDate);
            out.put("dischargeType", dischargeType);
            out.put("prefixCode", normPrefix);
            out.put("destinationTable", destTable);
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

    @PutMapping("/{id}")
    public ResponseEntity<Map<String, Object>> updateReceived(@PathVariable Long id, @RequestBody Map<String, String> body) {
        try {
            String receivingDate = body.getOrDefault("receivingDate", "").trim();
            String dischargeType = body.getOrDefault("dischargeType", "").trim();
            String normPrefix = normalizePrefix(body.getOrDefault("prefixCode", ""));
            String destTable = PREFIX_TABLE_MAP.get(normPrefix);
            String serialFrom = body.getOrDefault("serialFrom", "").trim();
            String serialTo = body.getOrDefault("serialTo", "").trim();
            String ipFrom = body.getOrDefault("ipFrom", "").trim();
            String patientNameFrom = body.getOrDefault("patientNameFrom", "").trim();
            String ipTo = body.getOrDefault("ipTo", "").trim();
            String patientNameTo = body.getOrDefault("patientNameTo", "").trim();
            String boxNumber = body.getOrDefault("boxNumber", "").trim();
            String cupboardNumber = body.getOrDefault("cupboardNumber", "").trim();
            String layerNumber = body.getOrDefault("layerNumber", "").trim();

            if (destTable == null) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Invalid Prefix. Only existing Antigravity prefixes (GEN-, MAT-, MLC-, INSU-, DEA-) are allowed."
                ));
            }
            if (receivingDate.isEmpty() || dischargeType.isEmpty()
                    || serialFrom.isEmpty() || serialTo.isEmpty()
                    || boxNumber.isEmpty() || cupboardNumber.isEmpty() || layerNumber.isEmpty()) {
                return ResponseEntity.badRequest().body(Map.of(
                    "error", "Please fill all mandatory Receiving Date, Case Sheet Serial No. (From-To), and Storage Location fields."
                ));
            }

            int updated = jdbcTemplate.update(
                "UPDATE record_room_case_sheet_received SET "
                + "receiving_date = ?, discharge_type = ?, prefix_code = ?, destination_table = ?, "
                + "serial_from = ?, serial_to = ?, ip_from = ?, patient_name_from = ?, ip_to = ?, patient_name_to = ?, "
                + "box_number = ?, cupboard_number = ?, layer_number = ? WHERE id = ?",
                receivingDate, dischargeType, normPrefix, destTable,
                serialFrom, serialTo, ipFrom, patientNameFrom, ipTo, patientNameTo,
                boxNumber, cupboardNumber, layerNumber, id
            );
            if (updated == 0) {
                return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("error", "Record not found."));
            }

            syncStorageLocationToDischargeEntries(normPrefix, serialFrom, serialTo, ipFrom, ipTo, boxNumber, cupboardNumber, layerNumber);

            Map<String, Object> out = new LinkedHashMap<>();
            out.put("id", id);
            out.put("receivingDate", receivingDate);
            out.put("dischargeType", dischargeType);
            out.put("prefixCode", normPrefix);
            out.put("destinationTable", destTable);
            out.put("serialFrom", serialFrom);
            out.put("serialTo", serialTo);
            out.put("ipFrom", ipFrom);
            out.put("patientNameFrom", patientNameFrom);
            out.put("ipTo", ipTo);
            out.put("patientNameTo", patientNameTo);
            out.put("boxNumber", boxNumber);
            out.put("cupboardNumber", cupboardNumber);
            out.put("layerNumber", layerNumber);
            return ResponseEntity.ok(out);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body(Map.of("error", e.getMessage() != null ? e.getMessage() : "Failed to update case sheet receiving entry."));
        }
    }

    private void syncStorageLocationToDischargeEntries(
            String normPrefix, String serialFrom, String serialTo,
            String ipFrom, String ipTo,
            String boxNumber, String cupboardNumber, String layerNumber) {
        try {
            if (ipFrom != null && !ipFrom.isEmpty()) {
                jdbcTemplate.update(
                    "UPDATE discharge_entry SET box_number = ?, cupboard_number = ?, layer_number = ? "
                    + "WHERE LOWER(TRIM(COALESCE(custom_patient_id, ''))) = LOWER(?)",
                    boxNumber, cupboardNumber, layerNumber, ipFrom
                );
            }
            if (ipTo != null && !ipTo.isEmpty() && !ipTo.equalsIgnoreCase(ipFrom)) {
                jdbcTemplate.update(
                    "UPDATE discharge_entry SET box_number = ?, cupboard_number = ?, layer_number = ? "
                    + "WHERE LOWER(TRIM(COALESCE(custom_patient_id, ''))) = LOWER(?)",
                    boxNumber, cupboardNumber, layerNumber, ipTo
                );
            }
            String sfDigits = serialFrom == null ? "" : serialFrom.replaceAll("\\D", "");
            String stDigits = serialTo == null ? "" : serialTo.replaceAll("\\D", "");
            if (!sfDigits.isEmpty() && !stDigits.isEmpty()) {
                long fromN = Long.parseLong(sfDigits);
                long toN = Long.parseLong(stDigits);
                long minN = Math.min(fromN, toN);
                long maxN = Math.max(fromN, toN);
                List<Map<String, Object>> candidates = jdbcTemplate.queryForList(
                    "SELECT id, discharge_number FROM discharge_entry "
                    + "WHERE UPPER(TRIM(COALESCE(discharge_number, ''))) LIKE ?",
                    normPrefix + "%"
                );
                for (Map<String, Object> c : candidates) {
                    String dn = c.get("discharge_number") != null ? String.valueOf(c.get("discharge_number")).trim().toUpperCase() : "";
                    if (dn.startsWith(normPrefix)) {
                        String rest = dn.substring(normPrefix.length()).replaceAll("\\D", "");
                        if (!rest.isEmpty()) {
                            long n = Long.parseLong(rest);
                            if (n >= minN && n <= maxN) {
                                jdbcTemplate.update(
                                    "UPDATE discharge_entry SET box_number = ?, cupboard_number = ?, layer_number = ? WHERE id = ?",
                                    boxNumber, cupboardNumber, layerNumber, ((Number) c.get("id")).longValue()
                                );
                            }
                        }
                    }
                }
            }
        } catch (Exception ignored) {}
    }
}
