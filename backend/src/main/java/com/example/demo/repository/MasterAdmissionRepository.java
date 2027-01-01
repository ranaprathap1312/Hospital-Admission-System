package com.example.demo.repository;

import com.example.demo.entity.MasterAdmission;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

@Repository
public interface MasterAdmissionRepository extends JpaRepository<MasterAdmission, Long> {
    java.util.Optional<MasterAdmission> findByPatientId(String patientId);
    java.util.Optional<MasterAdmission> findFirstByPatientIdOrderByIdDesc(String patientId);

    @Query("SELECT m FROM MasterAdmission m WHERE m.patientId = :patientId OR m.patientId LIKE %:shortId ORDER BY m.id DESC")
    java.util.List<MasterAdmission> findByPatientIdOrSuffixOrderByIdDesc(
        @Param("patientId") String patientId, 
        @Param("shortId") String shortId
    );

    @Query("SELECT m.patientId FROM MasterAdmission m WHERE m.patientId LIKE :prefix%")
    java.util.List<String> findPatientIdsWithPrefix(@Param("prefix") String prefix);

    @Query("SELECT m FROM MasterAdmission m WHERE " +
           "LOWER(m.patientId) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "LOWER(m.patientName) LIKE LOWER(CONCAT('%', :query, '%')) " +
           "ORDER BY m.id DESC")
    org.springframework.data.domain.Page<MasterAdmission> searchPatients(@Param("query") String query, org.springframework.data.domain.Pageable pageable);

    @Query("SELECT m FROM MasterAdmission m ORDER BY m.id DESC")
    org.springframework.data.domain.Page<MasterAdmission> findAllOrderByIdDesc(org.springframework.data.domain.Pageable pageable);

    @Query("SELECT m FROM MasterAdmission m WHERE m.admissionDate >= :startDate AND m.admissionDate <= :endDate ORDER BY m.id DESC")
    java.util.List<MasterAdmission> findByAdmissionDateBetween(@Param("startDate") java.time.LocalDate startDate, @Param("endDate") java.time.LocalDate endDate);

    @Query("SELECT m FROM MasterAdmission m WHERE m.admissionDate <= :endDate ORDER BY m.id DESC")
    java.util.List<MasterAdmission> findDietEligibleAdmissions(@Param("endDate") java.time.LocalDate endDate);

    @Query(value = "SELECT COALESCE(MAX(CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER)), 17036) " +
           "FROM master_admission_table_of_patients m " +
           "WHERE m.patient_id IS NOT NULL AND TRIM(m.patient_id) ~ '^([0-9]+-)?[0-9]{1,8}$'",
           nativeQuery = true)
    Integer findMaxIpSequence();

    @Query(value = "SELECT COALESCE(MAX(CAST(split_part(TRIM(m.patient_id), '-', 2) AS INTEGER)), 0) " +
           "FROM master_admission_table_of_patients m " +
           "WHERE m.patient_id IS NOT NULL AND TRIM(m.patient_id) LIKE CONCAT(:prefix, '%') " +
           "AND TRIM(m.patient_id) ~ '^[0-9]{4}-[0-9]{1,8}$'",
           nativeQuery = true)
    Integer findMaxIpSequenceByPrefix(@Param("prefix") String prefix);

    @Query(value = "SELECT * FROM master_admission_table_of_patients m " +
           "WHERE m.patient_id IS NOT NULL AND TRIM(m.patient_id) ~ '^([0-9]+-)?[0-9]{1,8}$' " +
           "AND (:yearPrefix IS NULL OR :yearPrefix = '' OR TRIM(m.patient_id) LIKE CONCAT(:yearPrefix, '%')) " +
           "AND CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER) >= :fromIp " +
           "AND CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER) <= :toIp " +
           "AND (:query IS NULL OR :query = '' OR " +
           "     LOWER(m.patient_id) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "     LOWER(COALESCE(m.patient_name, '')) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "     LOWER(COALESCE(m.ward_name, '')) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "     LOWER(COALESCE(m.mobile_no, '')) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "     LOWER(COALESCE(m.case_type, '')) LIKE LOWER(CONCAT('%', :query, '%'))) " +
           "ORDER BY CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER) DESC",
           countQuery = "SELECT COUNT(*) FROM master_admission_table_of_patients m " +
           "WHERE m.patient_id IS NOT NULL AND TRIM(m.patient_id) ~ '^([0-9]+-)?[0-9]{1,8}$' " +
           "AND (:yearPrefix IS NULL OR :yearPrefix = '' OR TRIM(m.patient_id) LIKE CONCAT(:yearPrefix, '%')) " +
           "AND CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER) >= :fromIp " +
           "AND CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER) <= :toIp " +
           "AND (:query IS NULL OR :query = '' OR " +
           "     LOWER(m.patient_id) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "     LOWER(COALESCE(m.patient_name, '')) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "     LOWER(COALESCE(m.ward_name, '')) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "     LOWER(COALESCE(m.mobile_no, '')) LIKE LOWER(CONCAT('%', :query, '%')) OR " +
           "     LOWER(COALESCE(m.case_type, '')) LIKE LOWER(CONCAT('%', :query, '%')))",
           nativeQuery = true)
    org.springframework.data.domain.Page<MasterAdmission> findByIpRange(
        @Param("fromIp") int fromIp,
        @Param("toIp") int toIp,
        @Param("query") String query,
        @Param("yearPrefix") String yearPrefix,
        org.springframework.data.domain.Pageable pageable
    );

    @Query(value = "SELECT * FROM master_admission_table_of_patients m " +
           "WHERE m.patient_id IS NOT NULL AND TRIM(m.patient_id) ~ '^([0-9]+-)?[0-9]{1,8}$' " +
           "AND (:yearPrefix IS NULL OR :yearPrefix = '' OR TRIM(m.patient_id) LIKE CONCAT(:yearPrefix, '%')) " +
           "AND CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER) >= :fromIp " +
           "AND CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER) <= :toIp " +
           "ORDER BY CAST(CASE WHEN POSITION('-' IN TRIM(m.patient_id)) > 0 THEN split_part(TRIM(m.patient_id), '-', 2) ELSE TRIM(m.patient_id) END AS INTEGER) ASC",
           nativeQuery = true)
    java.util.List<MasterAdmission> findAllByIpRangeAsc(
        @Param("fromIp") int fromIp,
        @Param("toIp") int toIp,
        @Param("yearPrefix") String yearPrefix
    );
}
