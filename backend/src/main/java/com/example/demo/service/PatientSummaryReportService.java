package com.example.demo.service;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;

@Service
public class PatientSummaryReportService {

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @PostConstruct
    public void initTable() {
        try {
            jdbcTemplate.execute(
                    "CREATE TABLE IF NOT EXISTS patient_summary_reports ("
                            + "id BIGSERIAL PRIMARY KEY, "
                            + "patient_id VARCHAR(128) UNIQUE NOT NULL, "
                            + "patient_name VARCHAR(255) DEFAULT '', "
                            + "age VARCHAR(64) DEFAULT '', "
                            + "gender VARCHAR(64) DEFAULT '', "
                            + "ward_name VARCHAR(128) DEFAULT '', "
                            + "case_type VARCHAR(128) DEFAULT '', "
                            + "mobile_no VARCHAR(128) DEFAULT '', "
                            + "mother_name VARCHAR(255) DEFAULT '', "
                            + "address TEXT DEFAULT '', "
                            + "admission_date VARCHAR(64) DEFAULT '', "
                            + "admission_time VARCHAR(64) DEFAULT '', "
                            + "discharge_type VARCHAR(128) DEFAULT 'Normal Discharge', "
                            + "discharge_date VARCHAR(64) DEFAULT '', "
                            + "discharge_time VARCHAR(64) DEFAULT '', "
                            + "condition_at_discharge VARCHAR(255) DEFAULT 'Stable / Improved', "
                            + "custom_condition TEXT DEFAULT '', "
                            + "clinical_summary TEXT DEFAULT '', "
                            + "saved_by VARCHAR(255) DEFAULT '', "
                            + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                            + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                            + ")"
            );
        } catch (Exception e) {
            System.err.println("Error initializing patient_summary_reports table: " + e.getMessage());
        }
    }

    private Map<String, Object> mapRow(Map<String, Object> row) {
        Map<String, Object> item = new LinkedHashMap<>();
        item.put("id", row.get("id"));
        item.put("patientId", str(row.get("patient_id")));
        item.put("patientName", str(row.get("patient_name")));
        item.put("age", str(row.get("age")));
        item.put("gender", str(row.get("gender")));
        item.put("wardName", str(row.get("ward_name")));
        item.put("caseType", str(row.get("case_type")));
        item.put("mobileNo", str(row.get("mobile_no")));
        item.put("motherName", str(row.get("mother_name")));
        item.put("address", str(row.get("address")));
        item.put("admissionDate", str(row.get("admission_date")));
        item.put("admissionTime", str(row.get("admission_time")));
        item.put("dischargeType", strOrDefault(row.get("discharge_type"), "Normal Discharge"));
        item.put("dischargeDate", str(row.get("discharge_date")));
        item.put("dischargeTime", str(row.get("discharge_time")));
        item.put("conditionAtDischarge", strOrDefault(row.get("condition_at_discharge"), "Stable / Improved"));
        item.put("customCondition", str(row.get("custom_condition")));
        item.put("clinicalSummary", str(row.get("clinical_summary")));
        item.put("savedBy", str(row.get("saved_by")));
        item.put("createdAt", row.get("created_at") != null ? row.get("created_at").toString() : "");
        item.put("updatedAt", row.get("updated_at") != null ? row.get("updated_at").toString() : "");
        return item;
    }

    private String str(Object val) {
        return val == null ? "" : String.valueOf(val);
    }

    private String strOrDefault(Object val, String def) {
        String s = str(val).trim();
        return s.isEmpty() ? def : s;
    }

    public Map<String, Object> getByPatientId(String patientId) {
        String cleanId = str(patientId).trim();
        if (cleanId.isEmpty()) return null;
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(
                "SELECT * FROM patient_summary_reports WHERE LOWER(TRIM(patient_id)) = LOWER(TRIM(?)) LIMIT 1",
                cleanId
        );
        return rows.isEmpty() ? null : mapRow(rows.get(0));
    }

    public List<Map<String, Object>> listReports(String search) {
        String cleanSearch = str(search).trim();
        List<Map<String, Object>> rows;
        if (cleanSearch.isEmpty()) {
            rows = jdbcTemplate.queryForList(
                    "SELECT * FROM patient_summary_reports ORDER BY updated_at DESC, id DESC LIMIT 500"
            );
        } else {
            String like = "%" + cleanSearch.toLowerCase() + "%";
            rows = jdbcTemplate.queryForList(
                    "SELECT * FROM patient_summary_reports WHERE LOWER(patient_id) LIKE ? OR LOWER(patient_name) LIKE ? ORDER BY updated_at DESC, id DESC LIMIT 500",
                    like, like
            );
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Map<String, Object> r : rows) {
            out.add(mapRow(r));
        }
        return out;
    }

    public Map<String, Object> saveReport(Map<String, Object> body) {
        String patientId = str(body.get("patientId")).trim();
        if (patientId.isEmpty()) {
            throw new IllegalArgumentException("Patient IP Number (patientId) is required.");
        }

        String patientName = str(body.get("patientName")).trim();
        String age = str(body.get("age")).trim();
        String gender = str(body.get("gender")).trim();
        String wardName = str(body.get("wardName")).trim();
        String caseType = str(body.get("caseType")).trim();
        String mobileNo = str(body.get("mobileNo")).trim();
        String motherName = str(body.get("motherName")).trim();
        String address = str(body.get("address")).trim();
        String admissionDate = str(body.get("admissionDate")).trim();
        String admissionTime = str(body.get("admissionTime")).trim();
        String dischargeType = strOrDefault(body.get("dischargeType"), "Normal Discharge");
        String dischargeDate = str(body.get("dischargeDate")).trim();
        String dischargeTime = str(body.get("dischargeTime")).trim();
        String conditionAtDischarge = strOrDefault(body.get("conditionAtDischarge"), "Stable / Improved");
        String customCondition = str(body.get("customCondition")).trim();
        String clinicalSummary = str(body.get("clinicalSummary"));
        String savedBy = str(body.get("savedBy")).trim();

        jdbcTemplate.update(
                "INSERT INTO patient_summary_reports ("
                        + "patient_id, patient_name, age, gender, ward_name, case_type, "
                        + "mobile_no, mother_name, address, admission_date, admission_time, "
                        + "discharge_type, discharge_date, discharge_time, "
                        + "condition_at_discharge, custom_condition, clinical_summary, saved_by, "
                        + "created_at, updated_at"
                        + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP) "
                        + "ON CONFLICT (patient_id) DO UPDATE SET "
                        + "patient_name = COALESCE(NULLIF(EXCLUDED.patient_name, ''), patient_summary_reports.patient_name), "
                        + "age = COALESCE(NULLIF(EXCLUDED.age, ''), patient_summary_reports.age), "
                        + "gender = COALESCE(NULLIF(EXCLUDED.gender, ''), patient_summary_reports.gender), "
                        + "ward_name = COALESCE(NULLIF(EXCLUDED.ward_name, ''), patient_summary_reports.ward_name), "
                        + "case_type = COALESCE(NULLIF(EXCLUDED.case_type, ''), patient_summary_reports.case_type), "
                        + "mobile_no = COALESCE(NULLIF(EXCLUDED.mobile_no, ''), patient_summary_reports.mobile_no), "
                        + "mother_name = COALESCE(NULLIF(EXCLUDED.mother_name, ''), patient_summary_reports.mother_name), "
                        + "address = COALESCE(NULLIF(EXCLUDED.address, ''), patient_summary_reports.address), "
                        + "admission_date = COALESCE(NULLIF(EXCLUDED.admission_date, ''), patient_summary_reports.admission_date), "
                        + "admission_time = COALESCE(NULLIF(EXCLUDED.admission_time, ''), patient_summary_reports.admission_time), "
                        + "discharge_type = EXCLUDED.discharge_type, "
                        + "discharge_date = EXCLUDED.discharge_date, "
                        + "discharge_time = EXCLUDED.discharge_time, "
                        + "condition_at_discharge = EXCLUDED.condition_at_discharge, "
                        + "custom_condition = EXCLUDED.custom_condition, "
                        + "clinical_summary = EXCLUDED.clinical_summary, "
                        + "saved_by = COALESCE(NULLIF(EXCLUDED.saved_by, ''), patient_summary_reports.saved_by), "
                        + "updated_at = CURRENT_TIMESTAMP",
                patientId, patientName, age, gender, wardName, caseType,
                mobileNo, motherName, address, admissionDate, admissionTime,
                dischargeType, dischargeDate, dischargeTime,
                conditionAtDischarge, customCondition, clinicalSummary, savedBy
        );

        // Also mirror clinical summary into discharge_entry if a record exists for this patient
        try {
            jdbcTemplate.update(
                    "UPDATE discharge_entry SET summary = ? WHERE LOWER(TRIM(custom_patient_id)) = LOWER(TRIM(?))",
                    clinicalSummary, patientId
            );
        } catch (Exception ignored) {
        }

        return getByPatientId(patientId);
    }
}
