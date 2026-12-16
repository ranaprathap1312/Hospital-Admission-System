Attribute VB_Name = "Cashbookghvdm_Module"
Option Explicit

' ============================================================================
' Government Hospital, Virudhachalam - Cashbookghvdm Excel VBA Software
' Matches Google Sheet: "upto 30.10.2024" (31 Columns: A to AE)
' ============================================================================

Public Sub SetupCashBookSheet()
    Dim ws As Worksheet
    Dim colHeaders As Variant
    Dim shortCodes As Variant
    Dim numCodes As Variant
    Dim i As Long

    Application.ScreenUpdating = False

    On Error Resume Next
    Set ws = ThisWorkbook.Sheets("CashBook")
    On Error GoTo 0
    If ws Is Nothing Then
        Set ws = ThisWorkbook.Sheets.Add(After:=ThisWorkbook.Sheets(ThisWorkbook.Sheets.Count))
        ws.Name = "CashBook"
    End If

    ws.Cells.Clear

    colHeaders = Array( _
        "Sl", "DD", "MM", "YYYY", "CR No.", "Details", "Head Label", "Sub. Code", _
        "Cash/Bank Code", "Direct Adj (Y)", "Credits", "Debits", _
        "UDPR Balance", "PA GEN Balance", "Bank Interest", "BLOOD BANK Balance", _
        "Training Pharmacist/Staff Nurse", "Hospital Service Lab+Diet+HS+Medicine", _
        "Sale of X-Ray films+ECG", "Other Receipts+EB+AUDIT+ACTION", _
        "Subsidiary Cash Book", "HMF BANK BALANCE", "DNB", "PWS", _
        "PCPNT ACT BANK BALANCE", "TOTAL", "Cash Balance", "Due Sheet Total", _
        "General Bank Account", "Total Bank+Cash+Duesheet", "TOTAL BALANCE" _
    )

    shortCodes = Array( _
        "b", "1", "2", "3", "4", "6", "", "8", "9", "", "10", "11", _
        "UDP", "PA", "Interest", "Blood", "Training", "HS", "XRay", "ROP", _
        "SBook", "HMF", "DNB", "PWS", "PCPNT", "TOTAL", "Cash", "Duesheet", _
        "Bank", "Bank", "TOTAL" _
    )

    numCodes = Array( _
        "a", "1", "2", "3", "4", "6", "", "8", "9", "", "10", "11", _
        51, 52, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63, 62, _
        101, 64, 102, 115, "TOTAL" _
    )

    For i = 0 To 30
        ws.Cells(1, i + 1).Value = colHeaders(i)
        ws.Cells(2, i + 1).Value = shortCodes(i)
        ws.Cells(3, i + 1).Value = numCodes(i)
    Next i

    With ws.Range("A1:AE3")
        .Font.Bold = True
        .Font.Size = 10
        .HorizontalAlignment = xlCenter
        .VerticalAlignment = xlCenter
        .WrapText = True
        .Borders.LineStyle = xlContinuous
    End With
    ws.Range("A1:AE1").Interior.Color = RGB(15, 41, 74)
    ws.Range("A1:AE1").Font.Color = RGB(255, 255, 255)
    ws.Range("A2:AE3").Interior.Color = RGB(219, 234, 254)
    ws.Range("A2:AE3").Font.Color = RGB(15, 23, 42)

    ' Row 4: Opening Balance Row
    ws.Cells(4, 1).Value = "OB"
    ws.Cells(4, 6).Value = "Opening Balance"
    ws.Range("M4:AE4").Value = 0
    ws.Range("M4:AE4").NumberFormat = "#,##0.00"
    ws.Range("A4:AE4").Font.Bold = True
    ws.Range("A4:AE4").Interior.Color = RGB(241, 245, 249)
    ws.Range("A4:AE4").Borders.LineStyle = xlContinuous

    ws.Columns("A:AE").AutoFit
    ws.Columns("F").ColumnWidth = 28
    ws.Activate
    ws.Range("A5").Select
    ActiveWindow.FreezePanes = True

    Application.ScreenUpdating = True
    MsgBox "CashBook Sheet (31 Columns A:AE) Setup Completed! Enter Opening Balances in Row 4, then run AddCashBookEntry.", vbInformation, "Cashbookghvdm"
End Sub

Public Sub AddCashBookEntry()
    Dim ws As Worksheet
    Dim nextRow As Long
    Dim prevRow As Long
    Dim dStr As String, mStr As String, yStr As String
    Dim crNo As String, details As String
    Dim subCode As Long, bankCode As Long
    Dim directAdj As String
    Dim creditAmt As Double, debitAmt As Double

    On Error GoTo ErrHandler
    Set ws = ThisWorkbook.Sheets("CashBook")

    nextRow = ws.Cells(ws.Rows.Count, "B").End(xlUp).Row + 1
    If nextRow < 5 Then nextRow = 5
    prevRow = nextRow - 1

    dStr = InputBox("Enter Day (DD):", "Cash Book Entry - Day", Format(Date, "dd"))
    If dStr = "" Then Exit Sub
    mStr = InputBox("Enter Month (MM):", "Cash Book Entry - Month", Format(Date, "mm"))
    If mStr = "" Then Exit Sub
    yStr = InputBox("Enter Year (YYYY):", "Cash Book Entry - Year", Format(Date, "yyyy"))
    If yStr = "" Then Exit Sub

    crNo = InputBox("Enter CR No. / Voucher No.:", "Cash Book Entry - CR No.")
    details = InputBox("Enter Particulars / Details:", "Cash Book Entry - Details")
    If details = "" Then Exit Sub

    subCode = Val(InputBox( _
        "Enter Sub. Code (51=UDPR, 52=PA, 53=Interest, 54=Blood, 55=Training, 56=HS, 57=XRay, 58=ROP, 59=SBook, 60=HMF, 61=DNB, 62=PWS, 63=PCPNT, 64=Duesheet):", _
        "Cash Book Entry - Sub. Code", "54"))

    bankCode = Val(InputBox("Enter Cash/Bank Code (101=Cash, 102=General Bank, 103=Other Bank):", "Cash/Bank Code", "101"))
    directAdj = UCase(Trim(InputBox("Direct Adjusted Duesheet? (Y or N):", "Direct Adjusted", "N")))
    creditAmt = Val(InputBox("Enter Credit Amount (0 if Debit):", "Credits", "0"))
    debitAmt = Val(InputBox("Enter Debit Amount (0 if Credit):", "Debits", "0"))

    Application.ScreenUpdating = False

    ws.Cells(nextRow, 1).Value = nextRow - 4
    ws.Cells(nextRow, 2).Value = Val(dStr)
    ws.Cells(nextRow, 3).Value = Val(mStr)
    ws.Cells(nextRow, 4).Value = Val(yStr)
    ws.Cells(nextRow, 5).Value = crNo
    ws.Cells(nextRow, 6).Value = details
    ws.Cells(nextRow, 7).Value = subCode & "=" & GetHeadName(subCode)
    ws.Cells(nextRow, 8).Value = subCode
    ws.Cells(nextRow, 9).Value = bankCode
    ws.Cells(nextRow, 10).Value = IIf(directAdj = "Y", "Y", "")
    ws.Cells(nextRow, 11).Value = creditAmt
    ws.Cells(nextRow, 12).Value = debitAmt

    ' Apply exact Cashbookghvdm running-balance formulas (Columns M to AE)
    Dim colIdx As Long
    Dim colLtr As String
    For colIdx = 13 To 25 ' Columns M (51) through Y (63)
        colLtr = Split(ws.Cells(1, colIdx).Address(True, False), "$")(0)
        ws.Cells(nextRow, colIdx).Formula = "=IF($" & colLtr & "$3=$H" & nextRow & ",($K" & nextRow & "+" & colLtr & prevRow & ")-$L" & nextRow & "," & colLtr & prevRow & ")"
    Next colIdx

    ' Z: TOTAL = SUM(M:Y)
    ws.Cells(nextRow, 26).Formula = "=SUM(M" & nextRow & ":Y" & nextRow & ")"
    ' AA: Cash Balance (101)
    ws.Cells(nextRow, 27).Formula = "=IF(J" & nextRow & "=""Y"",AA" & prevRow & ",IF($AA$3=I" & nextRow & ",(K" & nextRow & "+AA" & prevRow & ")-L" & nextRow & ",AA" & prevRow & "))"
    ' AB: Due Sheet Total (64)
    ws.Cells(nextRow, 28).Formula = "=IF($AB$3=H" & nextRow & ",(K" & nextRow & "+AB" & prevRow & ")-L" & nextRow & ",AB" & prevRow & ")"
    ' AC: General Bank Account (102)
    ws.Cells(nextRow, 29).Formula = "=IF(J" & nextRow & "=""Y"",AC" & prevRow & ",IF($AC$3=I" & nextRow & ",(K" & nextRow & "+AC" & prevRow & ")-L" & nextRow & ",AC" & prevRow & "))"
    ' AE: TOTAL BALANCE = SUM(AA:AC) + V (HMF) + Y (PCPNT)
    ws.Cells(nextRow, 31).Formula = "=SUM(AA" & nextRow & ":AC" & nextRow & ")+V" & nextRow & "+Y" & nextRow

    ws.Range("K" & nextRow & ":AE" & nextRow).NumberFormat = "#,##0.00"
    ws.Range("A" & nextRow & ":AE" & nextRow).Borders.LineStyle = xlContinuous
    ws.Range("A" & nextRow & ":AE" & nextRow).Select

    Application.ScreenUpdating = True
    MsgBox "Entry Saved at Row " & nextRow & "! Total Balance: " & Format(ws.Cells(nextRow, 31).Value, "#,##0.00"), vbInformation, "Saved"
    Exit Sub

ErrHandler:
    Application.ScreenUpdating = True
    MsgBox "Error: " & Err.Description & vbCrLf & "Run SetupCashBookSheet first if CashBook sheet does not exist.", vbExclamation
End Sub

Private Function GetHeadName(ByVal code As Long) As String
    Select Case code
        Case 51: GetHeadName = "UDPR"
        Case 52: GetHeadName = "PA GEN"
        Case 53: GetHeadName = "Interest"
        Case 54: GetHeadName = "Blood"
        Case 55: GetHeadName = "Training"
        Case 56: GetHeadName = "HS"
        Case 57: GetHeadName = "XRay"
        Case 58: GetHeadName = "ROP"
        Case 59: GetHeadName = "SBook"
        Case 60: GetHeadName = "HMF"
        Case 61: GetHeadName = "DNB"
        Case 62: GetHeadName = "PWS"
        Case 63: GetHeadName = "PCPNT"
        Case 64: GetHeadName = "Duesheet"
        Case Else: GetHeadName = "Other"
    End Select
End Function

Public Sub ExportCashBookPDF()
    Dim ws As Worksheet
    Set ws = ThisWorkbook.Sheets("CashBook")
    ws.PageSetup.Orientation = xlLandscape
    ws.PageSetup.FitToPagesWide = 1
    ws.PageSetup.FitToPagesTall = False
    ws.ExportAsFixedFormat Type:=xlTypePDF, Filename:=ThisWorkbook.Path & "\Cashbookghvdm_Report_" & Format(Now, "yyyymmdd_hhnn") & ".pdf", OpenAfterPublish:=True
End Sub
