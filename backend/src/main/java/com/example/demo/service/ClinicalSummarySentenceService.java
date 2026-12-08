package com.example.demo.service;

import jakarta.annotation.PostConstruct;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

import java.util.*;

@Service
public class ClinicalSummarySentenceService {

    private static final List<String> DEFAULT_SENTENCES = Arrays.asList(
            "The patient was treated with appropriate medications.",
            "The patient showed good clinical improvement.",
            "The patient remained stable and is fit for discharge.",
            "The patient is advised to continue the prescribed medications.",
            "The patient is advised to follow up in the concerned OPD.",
            "The patient was admitted with complaints of fever and body pain.",
            "The patient was maintained on regular medications and showed significant improvement.",
            "Vital signs were stable throughout the stay. The patient tolerated feeds well and had no new complaints.",
            "The patient is advised to continue the prescribed medications, maintain diet as advised and follow up in the concerned OPD after 7 days.",
            "All routine investigations were done and found to be within normal limits.",
            "IV fluids, antibiotics, and supportive treatment were administered.",
            "Wound dressing was done regularly and healing is satisfactory.",
            "Post-operative period was uneventful and patient recovered well.",
            "Normal vaginal delivery conducted; both mother and baby are healthy and stable.",
            "Patient is hemodynamically stable at the time of discharge."
    );

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @PostConstruct
    public void initTable() {
        try {
            jdbcTemplate.execute(
                    "CREATE TABLE IF NOT EXISTS clinical_summary_sentences ("
                            + "id BIGSERIAL PRIMARY KEY, "
                            + "sentence TEXT NOT NULL, "
                            + "status VARCHAR(20) NOT NULL DEFAULT 'Active', "
                            + "created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, "
                            + "updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP"
                            + ")"
            );

            Long count = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM clinical_summary_sentences", Long.class);
            if (count != null && count == 0L) {
                for (String s : DEFAULT_SENTENCES) {
                    jdbcTemplate.update(
                            "INSERT INTO clinical_summary_sentences (sentence, status) VALUES (?, 'Active')",
                            s
                    );
                }
            }
        } catch (Exception e) {
            System.err.println("Error initializing clinical_summary_sentences table: " + e.getMessage());
        }
    }

    public List<Map<String, Object>> listSentences(boolean activeOnly) {
        String sql = activeOnly
                ? "SELECT id, sentence, status, created_at, updated_at FROM clinical_summary_sentences WHERE LOWER(status) = 'active' ORDER BY id ASC"
                : "SELECT id, sentence, status, created_at, updated_at FROM clinical_summary_sentences ORDER BY id ASC";
        List<Map<String, Object>> rows = jdbcTemplate.queryForList(sql);
        List<Map<String, Object>> result = new ArrayList<>();
        for (Map<String, Object> row : rows) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", row.get("id"));
            item.put("sentence", row.get("sentence"));
            item.put("status", row.get("status"));
            item.put("createdAt", row.get("created_at") != null ? row.get("created_at").toString() : "");
            item.put("updatedAt", row.get("updated_at") != null ? row.get("updated_at").toString() : "");
            result.add(item);
        }
        return result;
    }

    public Map<String, Object> createSentence(String sentence, String status) {
        String clean = sentence == null ? "" : sentence.trim();
        if (clean.isEmpty()) {
            throw new IllegalArgumentException("Sentence cannot be empty.");
        }
        String normalizedStatus = "Inactive".equalsIgnoreCase(status) ? "Inactive" : "Active";

        Long dup = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM clinical_summary_sentences WHERE LOWER(TRIM(sentence)) = LOWER(?)",
                Long.class,
                clean
        );
        if (dup != null && dup > 0L) {
            throw new IllegalStateException("Duplicate sentence already exists in Sentence Master.");
        }

        Long newId = jdbcTemplate.queryForObject(
                "INSERT INTO clinical_summary_sentences (sentence, status, created_at, updated_at) VALUES (?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP) RETURNING id",
                Long.class,
                clean,
                normalizedStatus
        );

        Map<String, Object> created = new LinkedHashMap<>();
        created.put("id", newId);
        created.put("sentence", clean);
        created.put("status", normalizedStatus);
        return created;
    }

    public Map<String, Object> updateSentence(Long id, String sentence, String status) {
        String clean = sentence == null ? "" : sentence.trim();
        if (clean.isEmpty()) {
            throw new IllegalArgumentException("Sentence cannot be empty.");
        }
        String normalizedStatus = "Inactive".equalsIgnoreCase(status) ? "Inactive" : "Active";

        Long dup = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM clinical_summary_sentences WHERE LOWER(TRIM(sentence)) = LOWER(?) AND id <> ?",
                Long.class,
                clean,
                id
        );
        if (dup != null && dup > 0L) {
            throw new IllegalStateException("Duplicate sentence already exists in Sentence Master.");
        }

        int updated = jdbcTemplate.update(
                "UPDATE clinical_summary_sentences SET sentence = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                clean,
                normalizedStatus,
                id
        );
        if (updated == 0) {
            throw new NoSuchElementException("Sentence not found with id: " + id);
        }

        Map<String, Object> res = new LinkedHashMap<>();
        res.put("id", id);
        res.put("sentence", clean);
        res.put("status", normalizedStatus);
        return res;
    }

    public boolean deleteSentence(Long id) {
        int deleted = jdbcTemplate.update("DELETE FROM clinical_summary_sentences WHERE id = ?", id);
        return deleted > 0;
    }
}
