package com.example.demo.entity;

import jakarta.persistence.*;
import java.time.LocalDate;

@MappedSuperclass
public class AssistantBaseTable {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "bill_register_no")
    private String billRegisterNo;

    @Column(name = "received_date")
    private LocalDate receivedDate;

    @Column(name = "company_code", length = 100)
    private String companyCode;

    @Column(name = "company_name_address", length = 500)
    private String companyNameAndAddress;

    @Column(name = "transaction_id", length = 100)
    private String transactionId;

    @Column(name = "request_id", length = 150)
    private String requestId;

    @Column(name = "is_live")
    private Boolean isLive = true;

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

    @Column(name = "invoice_date")
    private LocalDate invoiceDate;

    @Column(name = "amount")
    private Double amount;

    @Column(name = "supply_order_no")
    private String supplyOrderNo;

    @Column(name = "supply_order_date")
    private LocalDate supplyOrderDate;

    @Column(name = "supply_to")
    private String supplyTo;

    @Column(name = "stock_book_name")
    private String stockBookName;

    @Column(name = "stock_book_page_no")
    private String stockBookPageNo;

    // Added columns from the image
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

    @Column(name = "batch_no")
    private String batchNo;

    @Column(name = "sub_head")
    private String subHead;

    @Column(name = "gross_amount")
    private Double grossAmount;

    @Column(name = "operating_date")
    private LocalDate operatingDate;

    @Column(name = "payment_ref")
    private String paymentRef;

    @Column(name = "bill_category")
    private String billCategory;

    @Column(name = "bill_description", length = 500)
    private String billDescription;

    @Column(name = "cheque_no")
    private String chequeNo;

    @Column(name = "cheque_date")
    private LocalDate chequeDate;

    @Column(name = "ifsc_code")
    private String ifscCode;

    @Column(name = "token_no")
    private String tokenNo;

    @Column(name = "supporting_doc_name")
    private String supportingDocName;

    @Column(name = "proceeding_file_name")
    private String proceedingFileName;

    @Column(name = "forwarded_by")
    private String forwardedBy;

    @Column(name = "return_reason", length = 1000)
    private String returnReason;

    @Column(name = "returned_by")
    private String returnedBy;

    @Column(name = "returned_at")
    private java.time.LocalDateTime returnedAt;

    @Column(name = "status")
    private String status = "PENDING";

    @Column(name = "stock_1_received_at")
    private java.time.LocalDateTime stock1ReceivedAt;
    @Column(name = "stock_2_received_at")
    private java.time.LocalDateTime stock2ReceivedAt;
    @Column(name = "stock_3_received_at")
    private java.time.LocalDateTime stock3ReceivedAt;
    @Column(name = "stock_4_received_at")
    private java.time.LocalDateTime stock4ReceivedAt;
    @Column(name = "stock_5_received_at")
    private java.time.LocalDateTime stock5ReceivedAt;

    @Column(name = "record_clerk_received_at")
    private java.time.LocalDateTime recordClerkReceivedAt;

    @Column(name = "b1_received_at")
    private java.time.LocalDateTime b1ReceivedAt;
    @Column(name = "b2_received_at")
    private java.time.LocalDateTime b2ReceivedAt;
    @Column(name = "b3_received_at")
    private java.time.LocalDateTime b3ReceivedAt;
    @Column(name = "cmchis_received_at")
    private java.time.LocalDateTime cmchisReceivedAt;

    @Column(name = "bill_section_officer_received_at")
    private java.time.LocalDateTime billSectionOfficerReceivedAt;

    public java.time.LocalDateTime getStock1ReceivedAt() { return stock1ReceivedAt; }
    public void setStock1ReceivedAt(java.time.LocalDateTime stock1ReceivedAt) { this.stock1ReceivedAt = stock1ReceivedAt; }

    public java.time.LocalDateTime getStock2ReceivedAt() { return stock2ReceivedAt; }
    public void setStock2ReceivedAt(java.time.LocalDateTime stock2ReceivedAt) { this.stock2ReceivedAt = stock2ReceivedAt; }

    public java.time.LocalDateTime getStock3ReceivedAt() { return stock3ReceivedAt; }
    public void setStock3ReceivedAt(java.time.LocalDateTime stock3ReceivedAt) { this.stock3ReceivedAt = stock3ReceivedAt; }

    public java.time.LocalDateTime getStock4ReceivedAt() { return stock4ReceivedAt; }
    public void setStock4ReceivedAt(java.time.LocalDateTime stock4ReceivedAt) { this.stock4ReceivedAt = stock4ReceivedAt; }

    public java.time.LocalDateTime getStock5ReceivedAt() { return stock5ReceivedAt; }
    public void setStock5ReceivedAt(java.time.LocalDateTime stock5ReceivedAt) { this.stock5ReceivedAt = stock5ReceivedAt; }

    public java.time.LocalDateTime getRecordClerkReceivedAt() { return recordClerkReceivedAt; }
    public void setRecordClerkReceivedAt(java.time.LocalDateTime recordClerkReceivedAt) { this.recordClerkReceivedAt = recordClerkReceivedAt; }

    public java.time.LocalDateTime getB1ReceivedAt() { return b1ReceivedAt; }
    public void setB1ReceivedAt(java.time.LocalDateTime b1ReceivedAt) { this.b1ReceivedAt = b1ReceivedAt; }

    public java.time.LocalDateTime getB2ReceivedAt() { return b2ReceivedAt; }
    public void setB2ReceivedAt(java.time.LocalDateTime b2ReceivedAt) { this.b2ReceivedAt = b2ReceivedAt; }

    public java.time.LocalDateTime getB3ReceivedAt() { return b3ReceivedAt; }
    public void setB3ReceivedAt(java.time.LocalDateTime b3ReceivedAt) { this.b3ReceivedAt = b3ReceivedAt; }

    public java.time.LocalDateTime getCmchisReceivedAt() { return cmchisReceivedAt; }
    public void setCmchisReceivedAt(java.time.LocalDateTime cmchisReceivedAt) { this.cmchisReceivedAt = cmchisReceivedAt; }

    public java.time.LocalDateTime getBillSectionOfficerReceivedAt() { return billSectionOfficerReceivedAt; }
    public void setBillSectionOfficerReceivedAt(java.time.LocalDateTime billSectionOfficerReceivedAt) { this.billSectionOfficerReceivedAt = billSectionOfficerReceivedAt; }  // ACTIVE, FORWARDED_TO_DISTRIBUTE

    @Transient
    private String assistantTypeSource;

    public String getAssistantTypeSource() { return assistantTypeSource; }
    public void setAssistantTypeSource(String assistantTypeSource) { this.assistantTypeSource = assistantTypeSource; }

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

    public LocalDate getInvoiceDate() { return invoiceDate; }
    public void setInvoiceDate(LocalDate invoiceDate) { this.invoiceDate = invoiceDate; }

    public Double getAmount() { return amount; }
    public void setAmount(Double amount) { this.amount = amount; }

    public String getSupplyOrderNo() { return supplyOrderNo; }
    public void setSupplyOrderNo(String supplyOrderNo) { this.supplyOrderNo = supplyOrderNo; }

    public LocalDate getSupplyOrderDate() { return supplyOrderDate; }
    public void setSupplyOrderDate(LocalDate supplyOrderDate) { this.supplyOrderDate = supplyOrderDate; }

    public String getSupplyTo() { return supplyTo; }
    public void setSupplyTo(String supplyTo) { this.supplyTo = supplyTo; }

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

    public String getStatus() { return status; }
    public void setStatus(String status) { this.status = status; }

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

    public String getBatchNo() { return batchNo; }
    public void setBatchNo(String batchNo) { this.batchNo = batchNo; }

    public String getSubHead() { return subHead; }
    public void setSubHead(String subHead) { this.subHead = subHead; }

    public Double getGrossAmount() { return grossAmount; }
    public void setGrossAmount(Double grossAmount) { this.grossAmount = grossAmount; }

    public LocalDate getOperatingDate() { return operatingDate; }
    public void setOperatingDate(LocalDate operatingDate) { this.operatingDate = operatingDate; }

    public String getPaymentRef() { return paymentRef; }
    public void setPaymentRef(String paymentRef) { this.paymentRef = paymentRef; }

    public String getBillCategory() { return billCategory; }
    public void setBillCategory(String billCategory) { this.billCategory = billCategory; }

    public String getBillDescription() { return billDescription; }
    public void setBillDescription(String billDescription) { this.billDescription = billDescription; }

    public String getChequeNo() { return chequeNo; }
    public void setChequeNo(String chequeNo) { this.chequeNo = chequeNo; }

    public LocalDate getChequeDate() { return chequeDate; }
    public void setChequeDate(LocalDate chequeDate) { this.chequeDate = chequeDate; }

    public String getIfscCode() { return ifscCode; }
    public void setIfscCode(String ifscCode) { this.ifscCode = ifscCode; }

    public String getTokenNo() { return tokenNo; }
    public void setTokenNo(String tokenNo) { this.tokenNo = tokenNo; }

    public String getSupportingDocName() { return supportingDocName; }
    public void setSupportingDocName(String supportingDocName) { this.supportingDocName = supportingDocName; }

    public String getProceedingFileName() { return proceedingFileName; }
    public void setProceedingFileName(String proceedingFileName) { this.proceedingFileName = proceedingFileName; }

    public String getForwardedBy() { return forwardedBy; }
    public void setForwardedBy(String forwardedBy) { this.forwardedBy = forwardedBy; }

    public String getReturnReason() { return returnReason; }
    public void setReturnReason(String returnReason) { this.returnReason = returnReason; }

    public String getReturnedBy() { return returnedBy; }
    public void setReturnedBy(String returnedBy) { this.returnedBy = returnedBy; }

    public java.time.LocalDateTime getReturnedAt() { return returnedAt; }
    public void setReturnedAt(java.time.LocalDateTime returnedAt) { this.returnedAt = returnedAt; }

    public byte[] getAttachedSupplyOrderData() { return attachedSupplyOrderData; }
    public void setAttachedSupplyOrderData(byte[] attachedSupplyOrderData) { this.attachedSupplyOrderData = attachedSupplyOrderData; }

    public String getCompanyCode() { return companyCode; }
    public void setCompanyCode(String companyCode) { this.companyCode = companyCode; }

    public String getTransactionId() { return transactionId; }
    public void setTransactionId(String transactionId) { this.transactionId = transactionId; }

    public String getRequestId() { return requestId; }
    public void setRequestId(String requestId) { this.requestId = requestId; }

    public Boolean getIsLive() { return isLive; }
    public void setIsLive(Boolean isLive) { this.isLive = isLive; }

    public Boolean getIsDeleted() { return isDeleted; }
    public void setIsDeleted(Boolean isDeleted) { this.isDeleted = isDeleted; }

    public Boolean getIsArchived() { return isArchived; }
    public void setIsArchived(Boolean isArchived) { this.isArchived = isArchived; }

    public Boolean getIsHistorical() { return isHistorical; }
    public void setIsHistorical(Boolean isHistorical) { this.isHistorical = isHistorical; }

    public Boolean getIsHidden() { return isHidden; }
    public void setIsHidden(Boolean isHidden) { this.isHidden = isHidden; }
}
