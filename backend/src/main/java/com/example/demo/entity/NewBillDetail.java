package com.example.demo.entity;

import jakarta.persistence.*;
import java.time.LocalDate;
import java.time.LocalDateTime;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@Entity
@Table(name = "new_bill_details")
@JsonIgnoreProperties(ignoreUnknown = true)
public class NewBillDetail {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "bill_register_no", unique = true, nullable = false)
    private String billRegisterNo;

    @Column(name = "received_date")
    private LocalDate receivedDate;

    @Column(name = "company_code", length = 100)
    private String companyCode;

    @Column(name = "company_name_address", length = 500)
    private String companyNameAndAddress;

    @Column(name = "transaction_id", length = 100)
    private String transactionId;

    @Column(name = "idempotency_key", length = 150)
    private String idempotencyKey;

    @Column(name = "is_live_db_master")
    private Boolean isLiveDbMaster = true;

    @Column(name = "is_deleted")
    private Boolean isDeleted = false;

    @Column(name = "is_archived")
    private Boolean isArchived = false;

    @Column(name = "is_historical")
    private Boolean isHistorical = false;

    @Column(name = "is_hidden")
    private Boolean isHidden = false;

    @Column(name = "invoice_no")
    private String invoiceNo;

    @Column(name = "invoice_sub_no")
    private String invoiceSubNo;

    @Column(name = "invoice_date")
    private LocalDate invoiceDate;

    @Column(name = "amount")
    private Double amount;

    // File Storage Fields
    @Column(name = "attached_invoice_name")
    private String attachedInvoiceName;

    @Column(name = "attached_invoice_type")
    private String attachedInvoiceType;

    @Lob
    @Column(name = "attached_invoice_data")
    private byte[] attachedInvoiceData;

    @Column(name = "attached_supply_order_name")
    private String attachedSupplyOrderName;

    @Column(name = "attached_supply_order_type")
    private String attachedSupplyOrderType;

    @Lob
    @Column(name = "attached_supply_order_data")
    private byte[] attachedSupplyOrderData;

    @Column(name = "supply_order_no")
    private String supplyOrderNo;

    @Column(name = "supply_order_date")
    private LocalDate supplyOrderDate;

    @Column(name = "supply_to")
    private String supplyTo;

    @Column(name = "bill_forward_to")
    private String billForwardTo;

    @Column(name = "stock_book_name")
    private String stockBookName;

    @Column(name = "stock_book_page_no")
    private String stockBookPageNo;

    @Column(name = "pending_paid")
    private String pendingPaid = "Pending";

    @Column(name = "payment_mode")
    private String paymentMode;

    @Column(name = "paid_invoice_amount")
    private Double paidInvoiceAmount;

    @Column(name = "bill_net_amount")
    private Double billNetAmount;

    @Column(name = "paid_date")
    private LocalDate paidDate;

    @Column(name = "payment_cheque_token_no")
    private String paymentChequeTokenNo;

    @Column(name = "bill_status")
    private String billStatus = "PENDING";

    @Column(name = "workflow_type")
    private String workflowType = "WAY_1"; // WAY_1 (Medical Officer required) or WAY_2 (JAO direct)

    @Column(name = "current_stage")
    private String currentStage = "REGISTERING";

    @Column(name = "target_stock_officer")
    private String targetStockOfficer;

    @Column(name = "return_reason", length = 1000)
    private String returnReason;

    @Column(name = "created_at")
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @Column(name = "route1_status")
    private String route1Status = "PENDING";

    @Column(name = "stock_1_received_at")
    private LocalDateTime stock1ReceivedAt;

    @Column(name = "stock_2_received_at")
    private LocalDateTime stock2ReceivedAt;

    @Column(name = "stock_3_received_at")
    private LocalDateTime stock3ReceivedAt;

    @Column(name = "stock_4_received_at")
    private LocalDateTime stock4ReceivedAt;

    @Column(name = "stock_5_received_at")
    private LocalDateTime stock5ReceivedAt;

    @Column(name = "record_clerk_received_at")
    private LocalDateTime recordClerkReceivedAt;

    @Column(name = "b1_received_at")
    private LocalDateTime b1ReceivedAt;

    @Column(name = "b2_received_at")
    private LocalDateTime b2ReceivedAt;

    @Column(name = "b3_received_at")
    private LocalDateTime b3ReceivedAt;

    @Column(name = "cmchis_received_at")
    private LocalDateTime cmchisReceivedAt;

    @Column(name = "bill_section_officer_received_at")
    private LocalDateTime billSectionOfficerReceivedAt;

    public String getRoute1Status() { return route1Status; }
    public void setRoute1Status(String route1Status) { this.route1Status = route1Status; }

    public LocalDateTime getStock1ReceivedAt() { return stock1ReceivedAt; }
    public void setStock1ReceivedAt(LocalDateTime stock1ReceivedAt) { this.stock1ReceivedAt = stock1ReceivedAt; }

    public LocalDateTime getStock2ReceivedAt() { return stock2ReceivedAt; }
    public void setStock2ReceivedAt(LocalDateTime stock2ReceivedAt) { this.stock2ReceivedAt = stock2ReceivedAt; }

    public LocalDateTime getStock3ReceivedAt() { return stock3ReceivedAt; }
    public void setStock3ReceivedAt(LocalDateTime stock3ReceivedAt) { this.stock3ReceivedAt = stock3ReceivedAt; }

    public LocalDateTime getStock4ReceivedAt() { return stock4ReceivedAt; }
    public void setStock4ReceivedAt(LocalDateTime stock4ReceivedAt) { this.stock4ReceivedAt = stock4ReceivedAt; }

    public LocalDateTime getStock5ReceivedAt() { return stock5ReceivedAt; }
    public void setStock5ReceivedAt(LocalDateTime stock5ReceivedAt) { this.stock5ReceivedAt = stock5ReceivedAt; }

    public LocalDateTime getRecordClerkReceivedAt() { return recordClerkReceivedAt; }
    public void setRecordClerkReceivedAt(LocalDateTime recordClerkReceivedAt) { this.recordClerkReceivedAt = recordClerkReceivedAt; }

    public LocalDateTime getB1ReceivedAt() { return b1ReceivedAt; }
    public void setB1ReceivedAt(LocalDateTime b1ReceivedAt) { this.b1ReceivedAt = b1ReceivedAt; }

    public LocalDateTime getB2ReceivedAt() { return b2ReceivedAt; }
    public void setB2ReceivedAt(LocalDateTime b2ReceivedAt) { this.b2ReceivedAt = b2ReceivedAt; }

    public LocalDateTime getB3ReceivedAt() { return b3ReceivedAt; }
    public void setB3ReceivedAt(LocalDateTime b3ReceivedAt) { this.b3ReceivedAt = b3ReceivedAt; }

    public LocalDateTime getCmchisReceivedAt() { return cmchisReceivedAt; }
    public void setCmchisReceivedAt(LocalDateTime cmchisReceivedAt) { this.cmchisReceivedAt = cmchisReceivedAt; }

    public LocalDateTime getBillSectionOfficerReceivedAt() { return billSectionOfficerReceivedAt; }
    public void setBillSectionOfficerReceivedAt(LocalDateTime billSectionOfficerReceivedAt) { this.billSectionOfficerReceivedAt = billSectionOfficerReceivedAt; }

    public String getWorkflowType() { return workflowType; }
    public void setWorkflowType(String workflowType) { this.workflowType = workflowType; }

    public String getCurrentStage() { return currentStage; }
    public void setCurrentStage(String currentStage) { this.currentStage = currentStage; }

    public String getTargetStockOfficer() { return targetStockOfficer; }
    public void setTargetStockOfficer(String targetStockOfficer) { this.targetStockOfficer = targetStockOfficer; }

    public String getReturnReason() { return returnReason; }
    public void setReturnReason(String returnReason) { this.returnReason = returnReason; }

    // Getters and Setters
    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public String getBillRegisterNo() { return billRegisterNo; }
    public void setBillRegisterNo(String billRegisterNo) { this.billRegisterNo = billRegisterNo; }

    public LocalDate getReceivedDate() { return receivedDate; }
    public void setReceivedDate(LocalDate receivedDate) { this.receivedDate = receivedDate; }

    public String getCompanyNameAndAddress() { return companyNameAndAddress; }
    public void setCompanyNameAndAddress(String companyNameAndAddress) { this.companyNameAndAddress = companyNameAndAddress; }

    public String getInvoiceNo() { return invoiceNo; }
    public void setInvoiceNo(String invoiceNo) { this.invoiceNo = invoiceNo; }

    public String getInvoiceSubNo() { return invoiceSubNo; }
    public void setInvoiceSubNo(String invoiceSubNo) { this.invoiceSubNo = invoiceSubNo; }

    public LocalDate getInvoiceDate() { return invoiceDate; }
    public void setInvoiceDate(LocalDate invoiceDate) { this.invoiceDate = invoiceDate; }

    public Double getAmount() { return amount; }
    public void setAmount(Double amount) { this.amount = amount; }

    public String getAttachedInvoiceName() { return attachedInvoiceName; }
    public void setAttachedInvoiceName(String attachedInvoiceName) { this.attachedInvoiceName = attachedInvoiceName; }

    public String getAttachedInvoiceType() { return attachedInvoiceType; }
    public void setAttachedInvoiceType(String attachedInvoiceType) { this.attachedInvoiceType = attachedInvoiceType; }

    public byte[] getAttachedInvoiceData() { return attachedInvoiceData; }
    public void setAttachedInvoiceData(byte[] attachedInvoiceData) { this.attachedInvoiceData = attachedInvoiceData; }

    public String getAttachedSupplyOrderName() { return attachedSupplyOrderName; }
    public void setAttachedSupplyOrderName(String attachedSupplyOrderName) { this.attachedSupplyOrderName = attachedSupplyOrderName; }

    public String getAttachedSupplyOrderType() { return attachedSupplyOrderType; }
    public void setAttachedSupplyOrderType(String attachedSupplyOrderType) { this.attachedSupplyOrderType = attachedSupplyOrderType; }

    public byte[] getAttachedSupplyOrderData() { return attachedSupplyOrderData; }
    public void setAttachedSupplyOrderData(byte[] attachedSupplyOrderData) { this.attachedSupplyOrderData = attachedSupplyOrderData; }

    public String getSupplyOrderNo() { return supplyOrderNo; }
    public void setSupplyOrderNo(String supplyOrderNo) { this.supplyOrderNo = supplyOrderNo; }

    public LocalDate getSupplyOrderDate() { return supplyOrderDate; }
    public void setSupplyOrderDate(LocalDate supplyOrderDate) { this.supplyOrderDate = supplyOrderDate; }

    public String getSupplyTo() { return supplyTo; }
    public void setSupplyTo(String supplyTo) { this.supplyTo = supplyTo; }

    public String getBillForwardTo() { return billForwardTo; }
    public void setBillForwardTo(String billForwardTo) { this.billForwardTo = billForwardTo; }

    public LocalDateTime getCreatedAt() { return createdAt; }
    public void setCreatedAt(LocalDateTime createdAt) { this.createdAt = createdAt; }

    public LocalDateTime getUpdatedAt() { return updatedAt; }
    public void setUpdatedAt(LocalDateTime updatedAt) { this.updatedAt = updatedAt; }

    public String getStockBookName() { return stockBookName; }
    public void setStockBookName(String stockBookName) { this.stockBookName = stockBookName; }

    public String getStockBookPageNo() { return stockBookPageNo; }
    public void setStockBookPageNo(String stockBookPageNo) { this.stockBookPageNo = stockBookPageNo; }

    public String getPendingPaid() { return pendingPaid; }
    public void setPendingPaid(String pendingPaid) { this.pendingPaid = pendingPaid; }

    public String getPaymentMode() { return paymentMode; }
    public void setPaymentMode(String paymentMode) { this.paymentMode = paymentMode; }

    public Double getPaidInvoiceAmount() { return paidInvoiceAmount; }
    public void setPaidInvoiceAmount(Double paidInvoiceAmount) { this.paidInvoiceAmount = paidInvoiceAmount; }

    public Double getBillNetAmount() { return billNetAmount; }
    public void setBillNetAmount(Double billNetAmount) { this.billNetAmount = billNetAmount; }

    public LocalDate getPaidDate() { return paidDate; }
    public void setPaidDate(LocalDate paidDate) { this.paidDate = paidDate; }

    public String getPaymentChequeTokenNo() { return paymentChequeTokenNo; }
    public void setPaymentChequeTokenNo(String paymentChequeTokenNo) { this.paymentChequeTokenNo = paymentChequeTokenNo; }

    public String getBillStatus() { return billStatus; }
    public void setBillStatus(String billStatus) { this.billStatus = billStatus; }

    public String getCompanyCode() { return companyCode; }
    public void setCompanyCode(String companyCode) { this.companyCode = companyCode; }

    public String getTransactionId() { return transactionId; }
    public void setTransactionId(String transactionId) { this.transactionId = transactionId; }

    public String getIdempotencyKey() { return idempotencyKey; }
    public void setIdempotencyKey(String idempotencyKey) { this.idempotencyKey = idempotencyKey; }

    public Boolean getIsLiveDbMaster() { return isLiveDbMaster; }
    public void setIsLiveDbMaster(Boolean isLiveDbMaster) { this.isLiveDbMaster = isLiveDbMaster; }

    public Boolean getIsDeleted() { return isDeleted; }
    public void setIsDeleted(Boolean isDeleted) { this.isDeleted = isDeleted; }

    public Boolean getIsArchived() { return isArchived; }
    public void setIsArchived(Boolean isArchived) { this.isArchived = isArchived; }

    public Boolean getIsHistorical() { return isHistorical; }
    public void setIsHistorical(Boolean isHistorical) { this.isHistorical = isHistorical; }

    public Boolean getIsHidden() { return isHidden; }
    public void setIsHidden(Boolean isHidden) { this.isHidden = isHidden; }
}
