package com.example.demo.service;

import com.example.demo.config.AssistantDatabaseConfig;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import jakarta.annotation.PostConstruct;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import javax.sql.DataSource;
import java.math.BigDecimal;
import java.sql.*;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class AssistantDatabaseService {

    private static final Logger log = LoggerFactory.getLogger(AssistantDatabaseService.class);
    private static final ObjectMapper objectMapper = new ObjectMapper();

    @Autowired
    private AssistantDatabaseConfig dbConfig;

    @PostConstruct
    public void init() {
        try {
            initAssistantTables("CMCHIS");
        } catch (Exception e) {
            log.error("Error initializing CMCHIS database tables: {}", e.getMessage());
        }

        try {
            initAssistantTables("B1");
        } catch (Exception e) {
            log.error("Error initializing B1 database tables: {}", e.getMessage());
        }
    }

    private String getPrefix(String assistantType) {
        String clean = normalizeAssistantType(assistantType);
        return "B1".equals(clean) ? "b1_" : "cmchis_";
    }

    public String normalizeAssistantType(String raw) {
        if (raw == null) return "CMCHIS";
        String upper = raw.trim().toUpperCase();
        if (upper.contains("B1") || upper.contains("A1") || upper.contains("ASSISTANT-1") || upper.contains("ASSISTANT_1")) {
            return "B1";
        }
        return "CMCHIS";
    }

    private DataSource getDataSource(String assistantType) {
        String clean = normalizeAssistantType(assistantType);
        return "B1".equals(clean) ? dbConfig.getB1DataSource() : dbConfig.getCmchisDataSource();
    }

    public synchronized void initAssistantTables(String assistantType) {
        String prefix = getPrefix(assistantType);
        DataSource ds = getDataSource(assistantType);

        try (Connection conn = ds.getConnection(); Statement stmt = conn.createStatement()) {
            // 1. Pending Bills Table
            String createPendingSql = "CREATE TABLE IF NOT EXISTS " + prefix + "pending_bills ("
                    + "id BIGSERIAL PRIMARY KEY, "
                    + "bill_register_no VARCHAR(100) UNIQUE NOT NULL, "
                    + "received_date VARCHAR(50), "
                    + "br_date VARCHAR(50), "
                    + "invoice_no VARCHAR(100), "
                    + "invoice_date VARCHAR(50), "
                    + "company_name VARCHAR(255), "
                    + "company_address TEXT, "
                    + "amount NUMERIC(15, 2) DEFAULT 0, "
                    + "running_total NUMERIC(15, 2) DEFAULT 0, "
                    + "pending_days INT DEFAULT 0, "
                    + "status VARCHAR(50) DEFAULT 'PENDING', "
                    + "workflow_stage VARCHAR(100) DEFAULT 'PENDING', "
                    + "batch_no VARCHAR(100), "
                    + "supply_order_no VARCHAR(100), "
                    + "supply_order_date VARCHAR(50), "
                    + "bill_forward_to VARCHAR(100), "
                    + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                    + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                    + "bill_data_json TEXT"
                    + ");";
            stmt.execute(createPendingSql);

            // 2. Paid Bills Table
            String createPaidSql = "CREATE TABLE IF NOT EXISTS " + prefix + "paid_bills ("
                    + "id BIGSERIAL PRIMARY KEY, "
                    + "bill_register_no VARCHAR(100) UNIQUE NOT NULL, "
                    + "received_date VARCHAR(50), "
                    + "br_date VARCHAR(50), "
                    + "invoice_no VARCHAR(100), "
                    + "invoice_date VARCHAR(50), "
                    + "company_name VARCHAR(255), "
                    + "company_address TEXT, "
                    + "amount NUMERIC(15, 2) DEFAULT 0, "
                    + "cheque_no VARCHAR(100), "
                    + "cheque_date VARCHAR(50), "
                    + "paid_date VARCHAR(50), "
                    + "voucher_no VARCHAR(100), "
                    + "batch_no VARCHAR(100), "
                    + "status VARCHAR(50) DEFAULT 'PAID', "
                    + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                    + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                    + "bill_data_json TEXT"
                    + ");";
            stmt.execute(createPaidSql);

            // 3. Audit History Table
            String createAuditSql = "CREATE TABLE IF NOT EXISTS " + prefix + "audit_history ("
                    + "id BIGSERIAL PRIMARY KEY, "
                    + "bill_register_no VARCHAR(100), "
                    + "action VARCHAR(100) NOT NULL, "
                    + "performed_by VARCHAR(100), "
                    + "details TEXT, "
                    + "timestamp TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                    + "ip_address VARCHAR(50)"
                    + ");";
            stmt.execute(createAuditSql);

            // 4. Ensure Live Duplicate Validation columns & partial unique indexes on Pending & Paid tables
            for (String tbl : new String[]{prefix + "pending_bills", prefix + "paid_bills"}) {
                try {
                    stmt.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS company_code VARCHAR(100);");
                    stmt.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS transaction_id VARCHAR(100);");
                    stmt.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS request_id VARCHAR(150);");
                    stmt.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS is_live BOOLEAN DEFAULT TRUE;");
                    stmt.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN DEFAULT FALSE;");
                    stmt.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS is_archived BOOLEAN DEFAULT FALSE;");
                    stmt.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS is_historical BOOLEAN DEFAULT FALSE;");
                    stmt.execute("ALTER TABLE " + tbl + " ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN DEFAULT FALSE;");
                    stmt.execute("CREATE UNIQUE INDEX IF NOT EXISTS uq_" + tbl + "_live_comp_inv ON " + tbl
                            + " (UPPER(TRIM(company_code)), UPPER(TRIM(invoice_no))) "
                            + "WHERE COALESCE(is_live, TRUE) = TRUE AND COALESCE(is_deleted, FALSE) = FALSE "
                            + "AND COALESCE(is_archived, FALSE) = FALSE AND COALESCE(is_historical, FALSE) = FALSE "
                            + "AND COALESCE(is_hidden, FALSE) = FALSE AND company_code IS NOT NULL AND TRIM(company_code) <> '' "
                            + "AND invoice_no IS NOT NULL AND TRIM(invoice_no) <> '';");
                } catch (Exception ignored) {}
            }

            log.info("Initialized independent tables for {}: {}pending_bills, {}paid_bills, {}audit_history",
                    assistantType, prefix, prefix, prefix);
        } catch (SQLException e) {
            log.error("Failed to initialize database tables for {}: {}", assistantType, e.getMessage(), e);
        }
    }

    public Map<String, Object> getDatabaseStatus(String assistantType) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);

        Map<String, Object> status = new LinkedHashMap<>();
        status.put("assistantType", clean);
        status.put("dashboardTitle", "B1".equals(clean) ? "B1 (Assistant-1) Dashboard" : "CMCHIS (Assistant-4) Dashboard");
        status.put("databaseName", dbConfig.getDatabaseName(clean));
        status.put("isDedicatedDatabase", "B1".equals(clean) ? dbConfig.isB1DedicatedDbActive() : dbConfig.isCmchisDedicatedDbActive());
        status.put("pendingTableName", prefix + "pending_bills");
        status.put("paidTableName", prefix + "paid_bills");
        status.put("auditTableName", prefix + "audit_history");

        long pendingCount = 0;
        BigDecimal pendingTotal = BigDecimal.ZERO;
        long paidCount = 0;
        BigDecimal paidTotal = BigDecimal.ZERO;
        long auditCount = 0;

        try (Connection conn = ds.getConnection()) {
            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery("SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM " + prefix + "pending_bills")) {
                if (rs.next()) {
                    pendingCount = rs.getLong(1);
                    pendingTotal = rs.getBigDecimal(2);
                }
            }

            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery("SELECT COUNT(*), COALESCE(SUM(amount), 0) FROM " + prefix + "paid_bills")) {
                if (rs.next()) {
                    paidCount = rs.getLong(1);
                    paidTotal = rs.getBigDecimal(2);
                }
            }

            try (Statement stmt = conn.createStatement();
                 ResultSet rs = stmt.executeQuery("SELECT COUNT(*) FROM " + prefix + "audit_history")) {
                if (rs.next()) {
                    auditCount = rs.getLong(1);
                }
            }

            status.put("connected", true);
        } catch (Exception e) {
            log.error("Error querying status for {}: {}", clean, e.getMessage());
            status.put("connected", false);
            status.put("error", e.getMessage());
        }

        status.put("pendingCount", pendingCount);
        status.put("pendingTotal", pendingTotal);
        status.put("paidCount", paidCount);
        status.put("paidTotal", paidTotal);
        status.put("auditCount", auditCount);
        status.put("timestamp", LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));

        return status;
    }

    public List<Map<String, Object>> getPendingBills(String assistantType) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);

        List<Map<String, Object>> list = new ArrayList<>();
        String sql = "SELECT * FROM " + prefix + "pending_bills ORDER BY pending_days DESC, id DESC";

        try (Connection conn = ds.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                String json = rs.getString("bill_data_json");
                Map<String, Object> billMap = new LinkedHashMap<>();
                if (json != null && !json.trim().isEmpty()) {
                    try {
                        billMap = objectMapper.readValue(json, new TypeReference<Map<String, Object>>() {});
                    } catch (Exception ignored) {}
                }

                // Ensure base fields are filled from DB columns
                billMap.put("id", rs.getLong("id"));
                billMap.put("billRegisterNo", rs.getString("bill_register_no"));
                billMap.put("receivedDate", rs.getString("received_date"));
                billMap.put("brDate", rs.getString("br_date"));
                billMap.put("invoiceNo", rs.getString("invoice_no"));
                billMap.put("invoiceDate", rs.getString("invoice_date"));
                billMap.put("companyName", rs.getString("company_name"));
                billMap.put("address", rs.getString("company_address"));
                billMap.put("amount", rs.getBigDecimal("amount"));
                billMap.put("pendingDays", rs.getInt("pending_days"));
                billMap.put("runningTotal", rs.getBigDecimal("running_total"));
                billMap.put("status", rs.getString("status"));
                billMap.put("batchNo", rs.getString("batch_no"));
                list.add(billMap);
            }
        } catch (SQLException e) {
            log.error("Failed to fetch pending bills for {}: {}", clean, e.getMessage());
        }
        return list;
    }

    public boolean savePendingBill(String assistantType, Map<String, Object> bill) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);

        String regNo = String.valueOf(bill.getOrDefault("billRegisterNo", "")).trim();
        if (regNo.isEmpty()) return false;

        String receivedDate = String.valueOf(bill.getOrDefault("receivedDate", "")).trim();
        String brDate = String.valueOf(bill.getOrDefault("brDate", receivedDate)).trim();
        String invoiceNo = String.valueOf(bill.getOrDefault("invoiceNo", "")).trim();
        String invoiceDate = String.valueOf(bill.getOrDefault("invoiceDate", "")).trim();
        String companyName = String.valueOf(bill.getOrDefault("companyName", "")).trim();
        String address = String.valueOf(bill.getOrDefault("address", bill.getOrDefault("companyAddress", ""))).trim();
        
        BigDecimal amount = BigDecimal.ZERO;
        try {
            Object amtObj = bill.get("amount");
            if (amtObj != null) amount = new BigDecimal(amtObj.toString());
        } catch (Exception ignored) {}

        int pendingDays = 0;
        try {
            Object pdObj = bill.get("pendingDays");
            if (pdObj != null) pendingDays = Integer.parseInt(pdObj.toString());
        } catch (Exception ignored) {}

        String status = String.valueOf(bill.getOrDefault("status", "PENDING")).trim();
        String batchNo = String.valueOf(bill.getOrDefault("batchNo", "")).trim();
        String supplyOrderNo = String.valueOf(bill.getOrDefault("supplyOrderNo", "")).trim();
        String supplyOrderDate = String.valueOf(bill.getOrDefault("supplyOrderDate", "")).trim();
        String forwardTo = String.valueOf(bill.getOrDefault("billForwardTo", "")).trim();

        String json = "";
        try {
            json = objectMapper.writeValueAsString(bill);
        } catch (Exception ignored) {}

        String sql = "INSERT INTO " + prefix + "pending_bills "
                + "(bill_register_no, received_date, br_date, invoice_no, invoice_date, company_name, company_address, "
                + "amount, pending_days, status, batch_no, supply_order_no, supply_order_date, bill_forward_to, bill_data_json, updated_at) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) "
                + "ON CONFLICT (bill_register_no) DO UPDATE SET "
                + "received_date = EXCLUDED.received_date, "
                + "br_date = EXCLUDED.br_date, "
                + "invoice_no = EXCLUDED.invoice_no, "
                + "invoice_date = EXCLUDED.invoice_date, "
                + "company_name = EXCLUDED.company_name, "
                + "company_address = EXCLUDED.company_address, "
                + "amount = EXCLUDED.amount, "
                + "pending_days = EXCLUDED.pending_days, "
                + "status = EXCLUDED.status, "
                + "batch_no = EXCLUDED.batch_no, "
                + "supply_order_no = EXCLUDED.supply_order_no, "
                + "supply_order_date = EXCLUDED.supply_order_date, "
                + "bill_forward_to = EXCLUDED.bill_forward_to, "
                + "bill_data_json = EXCLUDED.bill_data_json, "
                + "updated_at = CURRENT_TIMESTAMP;";

        try (Connection conn = ds.getConnection(); PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, regNo);
            ps.setString(2, receivedDate);
            ps.setString(3, brDate);
            ps.setString(4, invoiceNo);
            ps.setString(5, invoiceDate);
            ps.setString(6, companyName);
            ps.setString(7, address);
            ps.setBigDecimal(8, amount);
            ps.setInt(9, pendingDays);
            ps.setString(10, status);
            ps.setString(11, batchNo);
            ps.setString(12, supplyOrderNo);
            ps.setString(13, supplyOrderDate);
            ps.setString(14, forwardTo);
            ps.setString(15, json);
            ps.executeUpdate();

            recordAudit(clean, regNo, "SAVE_PENDING", "SYSTEM", "Saved pending bill " + regNo + " into " + prefix + "pending_bills");
            return true;
        } catch (SQLException e) {
            log.error("Failed to save pending bill {} for {}: {}", regNo, clean, e.getMessage());
            return false;
        }
    }

    /**
     * Checks LIVE Pending Bills and LIVE Paid Bills ONLY in the specified assistant's independent database.
     * Excludes deleted, hidden, removed, archived, historical, and returned/pushed-back records.
     */
    public Map<String, Object> checkLiveDuplicateInAssistant(String assistantType, String companyCode, String invoiceNo) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("duplicate", false);
        result.put("assistantType", clean);

        if (companyCode == null || companyCode.trim().isEmpty() || invoiceNo == null || invoiceNo.trim().isEmpty()) {
            return result;
        }

        String normCode = companyCode.trim().toUpperCase();
        String normInv = invoiceNo.trim().toUpperCase();

        try (Connection conn = ds.getConnection()) {
            return checkLiveDuplicateOnConnection(conn, clean, prefix, normCode, normInv);
        } catch (SQLException e) {
            log.error("Error checking live duplicate in {} for {} / {}: {}", clean, normCode, normInv, e.getMessage());
            throw new RuntimeException("Database error during " + clean + " live duplicate check: " + e.getMessage(), e);
        }
    }

    private Map<String, Object> checkLiveDuplicateOnConnection(Connection conn, String clean, String prefix, String normCode, String normInv) throws SQLException {
        Map<String, Object> result = new LinkedHashMap<>();
        result.put("duplicate", false);
        result.put("assistantType", clean);

        String pendingSql = "SELECT bill_register_no, company_code, invoice_no, status FROM " + prefix + "pending_bills "
                + "WHERE COALESCE(is_live, TRUE) = TRUE "
                + "AND COALESCE(is_deleted, FALSE) = FALSE "
                + "AND COALESCE(is_archived, FALSE) = FALSE "
                + "AND COALESCE(is_historical, FALSE) = FALSE "
                + "AND COALESCE(is_hidden, FALSE) = FALSE "
                + "AND UPPER(COALESCE(status, '')) NOT LIKE 'RETURNED%' "
                + "AND UPPER(COALESCE(status, '')) NOT LIKE '%PUSHBACK%' "
                + "AND UPPER(TRIM(COALESCE(company_code, ''))) = ? "
                + "AND UPPER(TRIM(COALESCE(invoice_no, ''))) = ? LIMIT 1";

        try (PreparedStatement ps = conn.prepareStatement(pendingSql)) {
            ps.setString(1, normCode);
            ps.setString(2, normInv);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    result.put("duplicate", true);
                    result.put("location", "PENDING");
                    result.put("billRegisterNo", rs.getString("bill_register_no"));
                    result.put("companyCode", rs.getString("company_code"));
                    result.put("invoiceNo", rs.getString("invoice_no"));
                    result.put("message", "Duplicate Invoice detected in " + clean + " Assistant LIVE Pending Bills (" + normCode + " / " + normInv + ").");
                    return result;
                }
            }
        }

        String paidSql = "SELECT bill_register_no, company_code, invoice_no, status FROM " + prefix + "paid_bills "
                + "WHERE COALESCE(is_live, TRUE) = TRUE "
                + "AND COALESCE(is_deleted, FALSE) = FALSE "
                + "AND COALESCE(is_archived, FALSE) = FALSE "
                + "AND COALESCE(is_historical, FALSE) = FALSE "
                + "AND COALESCE(is_hidden, FALSE) = FALSE "
                + "AND UPPER(TRIM(COALESCE(company_code, ''))) = ? "
                + "AND UPPER(TRIM(COALESCE(invoice_no, ''))) = ? LIMIT 1";

        try (PreparedStatement ps = conn.prepareStatement(paidSql)) {
            ps.setString(1, normCode);
            ps.setString(2, normInv);
            try (ResultSet rs = ps.executeQuery()) {
                if (rs.next()) {
                    result.put("duplicate", true);
                    result.put("location", "PAID");
                    result.put("billRegisterNo", rs.getString("bill_register_no"));
                    result.put("companyCode", rs.getString("company_code"));
                    result.put("invoiceNo", rs.getString("invoice_no"));
                    result.put("message", "Duplicate Invoice detected in " + clean + " Assistant LIVE Paid Bills (" + normCode + " / " + normInv + ").");
                    return result;
                }
            }
        }

        return result;
    }

    /**
     * Atomically validates LIVE Pending + Paid duplicates in the target assistant's independent database
     * and inserts into target pending_bills within a single transaction.
     */
    public Map<String, Object> forwardBillToAssistantAtomic(String assistantType, Map<String, Object> bill) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);

        String regNo = String.valueOf(bill.getOrDefault("billRegisterNo", "")).trim();
        String companyCode = String.valueOf(bill.getOrDefault("companyCode", "")).trim().toUpperCase();
        String invoiceNo = String.valueOf(bill.getOrDefault("invoiceNo", "")).trim();
        String normInv = invoiceNo.toUpperCase();
        String txId = String.valueOf(bill.getOrDefault("transactionId", UUID.randomUUID().toString())).trim();
        String reqId = String.valueOf(bill.getOrDefault("requestId", UUID.randomUUID().toString())).trim();

        Map<String, Object> res = new LinkedHashMap<>();
        if (regNo.isEmpty()) {
            res.put("success", false);
            res.put("duplicate", false);
            res.put("message", "Bill Register No is required.");
            return res;
        }

        try (Connection conn = ds.getConnection()) {
            boolean origAutoCommit = conn.getAutoCommit();
            conn.setAutoCommit(false);
            try {
                // Concurrency lock on (assistant + companyCode + invoiceNo) in PostgreSQL
                if (!companyCode.isEmpty() && !normInv.isEmpty()) {
                    try (PreparedStatement lockPs = conn.prepareStatement("SELECT pg_advisory_xact_lock(hashtext(?))")) {
                        lockPs.setString(1, clean + "|" + companyCode + "|" + normInv);
                        lockPs.execute();
                    } catch (SQLException ignored) {
                        // Non-PostgreSQL test DBs may not have pg_advisory_xact_lock; unique index still protects
                    }

                    Map<String, Object> dup = checkLiveDuplicateOnConnection(conn, clean, prefix, companyCode, normInv);
                    if (Boolean.TRUE.equals(dup.get("duplicate"))) {
                        conn.rollback();
                        res.putAll(dup);
                        res.put("success", false);
                        return res;
                    }
                }

                String receivedDate = String.valueOf(bill.getOrDefault("receivedDate", "")).trim();
                String brDate = String.valueOf(bill.getOrDefault("brDate", receivedDate)).trim();
                String invoiceDate = String.valueOf(bill.getOrDefault("invoiceDate", "")).trim();
                String companyName = String.valueOf(bill.getOrDefault("companyName", "")).trim();
                String address = String.valueOf(bill.getOrDefault("address", bill.getOrDefault("companyAddress", ""))).trim();

                BigDecimal amount = BigDecimal.ZERO;
                try {
                    Object amtObj = bill.get("amount");
                    if (amtObj != null) amount = new BigDecimal(amtObj.toString());
                } catch (Exception ignored) {}

                String status = String.valueOf(bill.getOrDefault("status", "FORWARDED_TO_" + ("B1".equals(clean) ? "A1" : "A4"))).trim();
                String batchNo = String.valueOf(bill.getOrDefault("batchNo", "")).trim();
                String supplyOrderNo = String.valueOf(bill.getOrDefault("supplyOrderNo", "")).trim();
                String supplyOrderDate = String.valueOf(bill.getOrDefault("supplyOrderDate", "")).trim();
                String forwardTo = String.valueOf(bill.getOrDefault("billForwardTo", clean)).trim();

                String json = "";
                try { json = objectMapper.writeValueAsString(bill); } catch (Exception ignored) {}

                String sql = "INSERT INTO " + prefix + "pending_bills "
                        + "(bill_register_no, received_date, br_date, invoice_no, invoice_date, company_code, company_name, company_address, "
                        + "amount, pending_days, status, batch_no, supply_order_no, supply_order_date, bill_forward_to, "
                        + "transaction_id, request_id, is_live, is_deleted, is_archived, is_historical, is_hidden, bill_data_json, updated_at) "
                        + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, TRUE, FALSE, FALSE, FALSE, FALSE, ?, CURRENT_TIMESTAMP) "
                        + "ON CONFLICT (bill_register_no) DO UPDATE SET "
                        + "company_code = EXCLUDED.company_code, invoice_no = EXCLUDED.invoice_no, "
                        + "status = EXCLUDED.status, transaction_id = EXCLUDED.transaction_id, request_id = EXCLUDED.request_id, "
                        + "is_live = TRUE, is_deleted = FALSE, is_archived = FALSE, is_historical = FALSE, is_hidden = FALSE, "
                        + "bill_data_json = EXCLUDED.bill_data_json, updated_at = CURRENT_TIMESTAMP;";

                try (PreparedStatement ps = conn.prepareStatement(sql)) {
                    ps.setString(1, regNo);
                    ps.setString(2, receivedDate);
                    ps.setString(3, brDate);
                    ps.setString(4, invoiceNo);
                    ps.setString(5, invoiceDate);
                    ps.setString(6, companyCode);
                    ps.setString(7, companyName);
                    ps.setString(8, address);
                    ps.setBigDecimal(9, amount);
                    ps.setString(10, status);
                    ps.setString(11, batchNo);
                    ps.setString(12, supplyOrderNo);
                    ps.setString(13, supplyOrderDate);
                    ps.setString(14, forwardTo);
                    ps.setString(15, txId);
                    ps.setString(16, reqId);
                    ps.setString(17, json);
                    ps.executeUpdate();
                }

                conn.commit();
                recordAudit(clean, regNo, "ATOMIC_FORWARD", "SYSTEM", "Atomically forwarded " + regNo + " (" + companyCode + " / " + invoiceNo + ") tx=" + txId);
                res.put("success", true);
                res.put("duplicate", false);
                res.put("assistantType", clean);
                res.put("billRegisterNo", regNo);
                res.put("transactionId", txId);
                res.put("requestId", reqId);
                return res;
            } catch (SQLException ex) {
                conn.rollback();
                if ("23505".equals(ex.getSQLState())) {
                    res.put("success", false);
                    res.put("duplicate", true);
                    res.put("assistantType", clean);
                    res.put("message", "Duplicate Invoice detected in " + clean + " Assistant LIVE records (" + companyCode + " / " + normInv + ").");
                    return res;
                }
                throw ex;
            } finally {
                try { conn.setAutoCommit(origAutoCommit); } catch (SQLException ignored) {}
            }
        } catch (SQLException e) {
            log.error("Atomic forward failed for {} ({}): {}", regNo, clean, e.getMessage());
            res.put("success", false);
            res.put("duplicate", false);
            res.put("message", "Destination database error: " + e.getMessage());
            return res;
        }
    }

    public List<Map<String, Object>> getPaidBills(String assistantType) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);

        List<Map<String, Object>> list = new ArrayList<>();
        String sql = "SELECT * FROM " + prefix + "paid_bills ORDER BY id DESC";

        try (Connection conn = ds.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                String json = rs.getString("bill_data_json");
                Map<String, Object> billMap = new LinkedHashMap<>();
                if (json != null && !json.trim().isEmpty()) {
                    try {
                        billMap = objectMapper.readValue(json, new TypeReference<Map<String, Object>>() {});
                    } catch (Exception ignored) {}
                }

                billMap.put("id", rs.getLong("id"));
                billMap.put("billRegisterNo", rs.getString("bill_register_no"));
                billMap.put("receivedDate", rs.getString("received_date"));
                billMap.put("brDate", rs.getString("br_date"));
                billMap.put("invoiceNo", rs.getString("invoice_no"));
                billMap.put("invoiceDate", rs.getString("invoice_date"));
                billMap.put("companyName", rs.getString("company_name"));
                billMap.put("address", rs.getString("company_address"));
                billMap.put("amount", rs.getBigDecimal("amount"));
                billMap.put("chequeNo", rs.getString("cheque_no"));
                billMap.put("chequeDate", rs.getString("cheque_date"));
                billMap.put("paidDate", rs.getString("paid_date"));
                billMap.put("voucherNo", rs.getString("voucher_no"));
                billMap.put("batchNo", rs.getString("batch_no"));
                billMap.put("status", rs.getString("status"));
                list.add(billMap);
            }
        } catch (SQLException e) {
            log.error("Failed to fetch paid bills for {}: {}", clean, e.getMessage());
        }
        return list;
    }

    public boolean savePaidBill(String assistantType, Map<String, Object> bill) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);

        String regNo = String.valueOf(bill.getOrDefault("billRegisterNo", "")).trim();
        if (regNo.isEmpty()) return false;

        String receivedDate = String.valueOf(bill.getOrDefault("receivedDate", "")).trim();
        String brDate = String.valueOf(bill.getOrDefault("brDate", receivedDate)).trim();
        String invoiceNo = String.valueOf(bill.getOrDefault("invoiceNo", "")).trim();
        String invoiceDate = String.valueOf(bill.getOrDefault("invoiceDate", "")).trim();
        String companyName = String.valueOf(bill.getOrDefault("companyName", "")).trim();
        String address = String.valueOf(bill.getOrDefault("address", bill.getOrDefault("companyAddress", ""))).trim();

        BigDecimal amount = BigDecimal.ZERO;
        try {
            Object amtObj = bill.get("amount");
            if (amtObj != null) amount = new BigDecimal(amtObj.toString());
        } catch (Exception ignored) {}

        String chequeNo = String.valueOf(bill.getOrDefault("chequeNo", "")).trim();
        String chequeDate = String.valueOf(bill.getOrDefault("chequeDate", "")).trim();
        String paidDate = String.valueOf(bill.getOrDefault("paidDate", "")).trim();
        String voucherNo = String.valueOf(bill.getOrDefault("voucherNo", "")).trim();
        String batchNo = String.valueOf(bill.getOrDefault("batchNo", "")).trim();
        String status = String.valueOf(bill.getOrDefault("status", "PAID")).trim();

        String json = "";
        try {
            json = objectMapper.writeValueAsString(bill);
        } catch (Exception ignored) {}

        String sql = "INSERT INTO " + prefix + "paid_bills "
                + "(bill_register_no, received_date, br_date, invoice_no, invoice_date, company_name, company_address, "
                + "amount, cheque_no, cheque_date, paid_date, voucher_no, batch_no, status, bill_data_json, updated_at) "
                + "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP) "
                + "ON CONFLICT (bill_register_no) DO UPDATE SET "
                + "received_date = EXCLUDED.received_date, "
                + "br_date = EXCLUDED.br_date, "
                + "invoice_no = EXCLUDED.invoice_no, "
                + "invoice_date = EXCLUDED.invoice_date, "
                + "company_name = EXCLUDED.company_name, "
                + "company_address = EXCLUDED.company_address, "
                + "amount = EXCLUDED.amount, "
                + "cheque_no = EXCLUDED.cheque_no, "
                + "cheque_date = EXCLUDED.cheque_date, "
                + "paid_date = EXCLUDED.paid_date, "
                + "voucher_no = EXCLUDED.voucher_no, "
                + "batch_no = EXCLUDED.batch_no, "
                + "status = EXCLUDED.status, "
                + "bill_data_json = EXCLUDED.bill_data_json, "
                + "updated_at = CURRENT_TIMESTAMP;";

        try (Connection conn = ds.getConnection(); PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, regNo);
            ps.setString(2, receivedDate);
            ps.setString(3, brDate);
            ps.setString(4, invoiceNo);
            ps.setString(5, invoiceDate);
            ps.setString(6, companyName);
            ps.setString(7, address);
            ps.setBigDecimal(8, amount);
            ps.setString(9, chequeNo);
            ps.setString(10, chequeDate);
            ps.setString(11, paidDate);
            ps.setString(12, voucherNo);
            ps.setString(13, batchNo);
            ps.setString(14, status);
            ps.setString(15, json);
            ps.executeUpdate();

            // Also delete from pending_bills in the same assistant database
            try (PreparedStatement delPs = conn.prepareStatement("DELETE FROM " + prefix + "pending_bills WHERE bill_register_no = ?")) {
                delPs.setString(1, regNo);
                delPs.executeUpdate();
            }

            recordAudit(clean, regNo, "MOVE_TO_PAID", "SYSTEM", "Permanently recorded paid bill " + regNo + " in " + prefix + "paid_bills");
            return true;
        } catch (SQLException e) {
            log.error("Failed to save paid bill {} for {}: {}", regNo, clean, e.getMessage());
            return false;
        }
    }

    public List<Map<String, Object>> getAuditHistory(String assistantType) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);

        List<Map<String, Object>> list = new ArrayList<>();
        String sql = "SELECT * FROM " + prefix + "audit_history ORDER BY id DESC LIMIT 500";

        try (Connection conn = ds.getConnection();
             PreparedStatement ps = conn.prepareStatement(sql);
             ResultSet rs = ps.executeQuery()) {

            while (rs.next()) {
                Map<String, Object> map = new LinkedHashMap<>();
                map.put("id", rs.getLong("id"));
                map.put("billRegisterNo", rs.getString("bill_register_no"));
                map.put("action", rs.getString("action"));
                map.put("performedBy", rs.getString("performed_by"));
                map.put("details", rs.getString("details"));
                map.put("timestamp", rs.getTimestamp("timestamp") != null ? rs.getTimestamp("timestamp").toString() : "");
                map.put("ipAddress", rs.getString("ip_address"));
                list.add(map);
            }
        } catch (SQLException e) {
            log.error("Failed to fetch audit history for {}: {}", clean, e.getMessage());
        }
        return list;
    }

    public void recordAudit(String assistantType, String billRegisterNo, String action, String performedBy, String details) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        DataSource ds = getDataSource(clean);

        String sql = "INSERT INTO " + prefix + "audit_history (bill_register_no, action, performed_by, details, timestamp) "
                + "VALUES (?, ?, ?, ?, CURRENT_TIMESTAMP)";

        try (Connection conn = ds.getConnection(); PreparedStatement ps = conn.prepareStatement(sql)) {
            ps.setString(1, billRegisterNo);
            ps.setString(2, action);
            ps.setString(3, performedBy);
            ps.setString(4, details);
            ps.executeUpdate();
        } catch (SQLException e) {
            log.warn("Could not insert audit log into {}: {}", prefix + "audit_history", e.getMessage());
        }
    }

    public String generateSqlBackup(String assistantType) {
        String clean = normalizeAssistantType(assistantType);
        String prefix = getPrefix(clean);
        String dbName = dbConfig.getDatabaseName(clean);
        StringBuilder sb = new StringBuilder();

        sb.append("-- ==========================================================================\n");
        sb.append("-- GOVERNMENT HOSPITAL VIRUDHACHALAM\n");
        sb.append("-- INDEPENDENT DATABASE BACKUP: ").append("B1".equals(clean) ? "B1 (Assistant-1)" : "CMCHIS (Assistant-4)").append("\n");
        sb.append("-- Target PostgreSQL Database: ").append(dbName).append("\n");
        sb.append("-- Generated At: ").append(LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME)).append("\n");
        sb.append("-- Note: Common Storage or Cross-Assistant Sharing is prohibited.\n");
        sb.append("-- ==========================================================================\n\n");

        List<Map<String, Object>> pending = getPendingBills(clean);
        List<Map<String, Object>> paid = getPaidBills(clean);
        List<Map<String, Object>> audit = getAuditHistory(clean);

        // 1. Pending Bills
        sb.append("-- --------------------------------------------------------------------------\n");
        sb.append("-- 1. PENDING BILLS STORAGE (").append(prefix).append("pending_bills) - Count: ").append(pending.size()).append("\n");
        sb.append("-- --------------------------------------------------------------------------\n");
        for (Map<String, Object> b : pending) {
            sb.append("INSERT INTO ").append(prefix).append("pending_bills ")
                    .append("(bill_register_no, received_date, br_date, invoice_no, invoice_date, company_name, company_address, amount, pending_days, status, batch_no) VALUES (")
                    .append(escapeSql(b.get("billRegisterNo"))).append(", ")
                    .append(escapeSql(b.get("receivedDate"))).append(", ")
                    .append(escapeSql(b.get("brDate"))).append(", ")
                    .append(escapeSql(b.get("invoiceNo"))).append(", ")
                    .append(escapeSql(b.get("invoiceDate"))).append(", ")
                    .append(escapeSql(b.get("companyName"))).append(", ")
                    .append(escapeSql(b.get("address"))).append(", ")
                    .append(b.get("amount") != null ? b.get("amount") : "0").append(", ")
                    .append(b.get("pendingDays") != null ? b.get("pendingDays") : "0").append(", ")
                    .append(escapeSql(b.get("status"))).append(", ")
                    .append(escapeSql(b.get("batchNo")))
                    .append(") ON CONFLICT (bill_register_no) DO UPDATE SET updated_at = CURRENT_TIMESTAMP;\n");
        }
        sb.append("\n");

        // 2. Paid Bills
        sb.append("-- --------------------------------------------------------------------------\n");
        sb.append("-- 2. PAID BILLS STORAGE (").append(prefix).append("paid_bills) - Count: ").append(paid.size()).append("\n");
        sb.append("-- --------------------------------------------------------------------------\n");
        for (Map<String, Object> b : paid) {
            sb.append("INSERT INTO ").append(prefix).append("paid_bills ")
                    .append("(bill_register_no, received_date, br_date, invoice_no, invoice_date, company_name, company_address, amount, cheque_no, cheque_date, paid_date, voucher_no, batch_no, status) VALUES (")
                    .append(escapeSql(b.get("billRegisterNo"))).append(", ")
                    .append(escapeSql(b.get("receivedDate"))).append(", ")
                    .append(escapeSql(b.get("brDate"))).append(", ")
                    .append(escapeSql(b.get("invoiceNo"))).append(", ")
                    .append(escapeSql(b.get("invoiceDate"))).append(", ")
                    .append(escapeSql(b.get("companyName"))).append(", ")
                    .append(escapeSql(b.get("address"))).append(", ")
                    .append(b.get("amount") != null ? b.get("amount") : "0").append(", ")
                    .append(escapeSql(b.get("chequeNo"))).append(", ")
                    .append(escapeSql(b.get("chequeDate"))).append(", ")
                    .append(escapeSql(b.get("paidDate"))).append(", ")
                    .append(escapeSql(b.get("voucherNo"))).append(", ")
                    .append(escapeSql(b.get("batchNo"))).append(", ")
                    .append(escapeSql(b.get("status")))
                    .append(") ON CONFLICT (bill_register_no) DO UPDATE SET updated_at = CURRENT_TIMESTAMP;\n");
        }
        sb.append("\n");

        // 3. Audit History
        sb.append("-- --------------------------------------------------------------------------\n");
        sb.append("-- 3. AUDIT HISTORY STORAGE (").append(prefix).append("audit_history) - Count: ").append(audit.size()).append("\n");
        sb.append("-- --------------------------------------------------------------------------\n");
        for (Map<String, Object> a : audit) {
            sb.append("INSERT INTO ").append(prefix).append("audit_history ")
                    .append("(bill_register_no, action, performed_by, details) VALUES (")
                    .append(escapeSql(a.get("billRegisterNo"))).append(", ")
                    .append(escapeSql(a.get("action"))).append(", ")
                    .append(escapeSql(a.get("performedBy"))).append(", ")
                    .append(escapeSql(a.get("details")))
                    .append(");\n");
        }

        return sb.toString();
    }

    private String escapeSql(Object val) {
        if (val == null) return "NULL";
        String s = String.valueOf(val).replace("'", "''");
        return "'" + s + "'";
    }

    public Map<String, Object> generateJsonBackup(String assistantType) {
        String clean = normalizeAssistantType(assistantType);
        Map<String, Object> backup = new LinkedHashMap<>();
        backup.put("system", "Government Hospital Virudhachalam");
        backup.put("assistantType", clean);
        backup.put("dashboardTitle", "B1".equals(clean) ? "B1 (Assistant-1) Dashboard" : "CMCHIS (Assistant-4) Dashboard");
        backup.put("databaseName", dbConfig.getDatabaseName(clean));
        backup.put("generatedAt", LocalDateTime.now().format(DateTimeFormatter.ISO_LOCAL_DATE_TIME));
        backup.put("status", getDatabaseStatus(clean));
        backup.put("pendingBills", getPendingBills(clean));
        backup.put("paidBills", getPaidBills(clean));
        backup.put("auditHistory", getAuditHistory(clean));
        return backup;
    }

    @SuppressWarnings("unchecked")
    public Map<String, Object> restoreBackup(String assistantType, Map<String, Object> backupData) {
        String clean = normalizeAssistantType(assistantType);
        Map<String, Object> result = new LinkedHashMap<>();

        // Validate assistant target matches to prevent cross-contamination
        String incomingAssistant = normalizeAssistantType(String.valueOf(backupData.getOrDefault("assistantType", clean)));
        if (!incomingAssistant.equals(clean)) {
            result.put("success", false);
            result.put("message", "RESTORE BLOCKED: Backup data belongs to " + incomingAssistant + " but target is " + clean + ". Cross-database restoration is strictly prohibited.");
            return result;
        }

        int pendingRestored = 0;
        int paidRestored = 0;

        List<?> pendingList = (List<?>) backupData.get("pendingBills");
        if (pendingList != null) {
            for (Object obj : pendingList) {
                if (obj instanceof Map) {
                    if (savePendingBill(clean, (Map<String, Object>) obj)) {
                        pendingRestored++;
                    }
                }
            }
        }

        List<?> paidList = (List<?>) backupData.get("paidBills");
        if (paidList != null) {
            for (Object obj : paidList) {
                if (obj instanceof Map) {
                    if (savePaidBill(clean, (Map<String, Object>) obj)) {
                        paidRestored++;
                    }
                }
            }
        }

        recordAudit(clean, "ALL", "RESTORE_DATABASE", "USER", "Restored " + pendingRestored + " pending and " + paidRestored + " paid bills into " + clean + " database");

        result.put("success", true);
        result.put("assistantType", clean);
        result.put("pendingRestored", pendingRestored);
        result.put("paidRestored", paidRestored);
        result.put("databaseName", dbConfig.getDatabaseName(clean));
        result.put("message", "Database successfully restored into " + clean + " independent permanent storage.");
        return result;
    }

    public List<Map<String, Object>> getLiveScopeBills() {
        List<Map<String, Object>> all = new ArrayList<>();

        List<Map<String, Object>> b1Pending = getPendingBills("B1");
        b1Pending.forEach(b -> {
            b.put("dashboardScope", "B1");
            b.put("currentStatus", "Pending");
        });
        all.addAll(b1Pending);

        List<Map<String, Object>> b1Paid = getPaidBills("B1");
        b1Paid.forEach(b -> {
            b.put("dashboardScope", "B1");
            b.put("currentStatus", "Paid");
        });
        all.addAll(b1Paid);

        List<Map<String, Object>> cmchisPending = getPendingBills("CMCHIS");
        cmchisPending.forEach(b -> {
            b.put("dashboardScope", "CMCHIS");
            b.put("currentStatus", "Pending");
        });
        all.addAll(cmchisPending);

        List<Map<String, Object>> cmchisPaid = getPaidBills("CMCHIS");
        cmchisPaid.forEach(b -> {
            b.put("dashboardScope", "CMCHIS");
            b.put("currentStatus", "Paid");
        });
        all.addAll(cmchisPaid);

        return all;
    }

    private String normalizeComparisonKey(String s) {
        if (s == null) return "";
        return s.trim().toUpperCase().replaceAll("[^A-Z0-9]", "");
    }

    public Map<String, Object> checkDuplicate(String companyName, String invoiceNo) {
        return checkDuplicate("", companyName, invoiceNo);
    }

    public Map<String, Object> checkDuplicate(String companyCode, String companyName, String invoiceNo) {
        Map<String, Object> res = new LinkedHashMap<>();
        res.put("duplicate", false);

        if (invoiceNo == null || invoiceNo.trim().isEmpty()) {
            return res;
        }

        String normInv = normalizeComparisonKey(invoiceNo);
        String normCode = normalizeComparisonKey(companyCode);
        String normComp = normalizeComparisonKey(companyName);

        List<Map<String, Object>> scopeBills = getLiveScopeBills();
        for (Map<String, Object> b : scopeBills) {
            String bInv = normalizeComparisonKey(String.valueOf(b.getOrDefault("invoiceNo", "")));
            if (normInv.isEmpty() || !normInv.equals(bInv)) {
                continue;
            }

            String bCode = normalizeComparisonKey(String.valueOf(b.getOrDefault("companyCode", "")));
            String bComp = normalizeComparisonKey(String.valueOf(b.getOrDefault("companyName", "")));

            boolean matched = false;
            if (!normCode.isEmpty() && !bCode.isEmpty()) {
                matched = normCode.equals(bCode);
            } else if (!normComp.isEmpty() && !bComp.isEmpty()) {
                matched = normComp.contains(bComp) || bComp.contains(normComp);
            } else {
                matched = true;
            }

            if (matched) {
                res.put("duplicate", true);
                res.put("existingBillReferenceNo", b.getOrDefault("billRegisterNo", ""));
                res.put("companyCode", b.getOrDefault("companyCode", ""));
                res.put("supplierName", b.getOrDefault("companyName", ""));
                res.put("invoiceNo", b.getOrDefault("invoiceNo", ""));
                res.put("currentStatus", b.getOrDefault("currentStatus", "Pending"));
                res.put("dashboardScope", b.getOrDefault("dashboardScope", ""));
                res.put("billEntryDate", b.getOrDefault("brDate", b.getOrDefault("receivedDate", b.getOrDefault("invoiceDate", ""))));
                res.put("paidDate", b.getOrDefault("paidDate", ""));
                res.put("amount", b.getOrDefault("amount", 0));
                res.put("rawBill", b);
                return res;
            }
        }
        return res;
    }
}
