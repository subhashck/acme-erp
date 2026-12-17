$word = New-Object -ComObject Word.Application
$word.Visible = $false
try {
    $docxFiles = Get-ChildItem -Path "data\sops" -Filter "*.docx"
    Write-Output "Found $($docxFiles.Count) DOCX files to convert to PDF..."
    $count = 0
    foreach ($f in $docxFiles) {
        $pdfPath = [System.IO.Path]::ChangeExtension($f.FullName, ".pdf")
        if (!(Test-Path $pdfPath) -or ((Get-Item $pdfPath).Length -eq 0)) {
            Write-Output "Converting ($($count+1)/$($docxFiles.Count)): $($f.Name) -> $([System.IO.Path]::GetFileName($pdfPath))"
            $doc = $word.Documents.Open($f.FullName, $false, $true)
            $doc.SaveAs2($pdfPath, 17) # 17 = wdFormatPDF
            $doc.Close()
            $count++
        } else {
            Write-Output "PDF already exists: $([System.IO.Path]::GetFileName($pdfPath))"
        }
    }
    Write-Output "PDF conversion finished! Converted $count files."
} finally {
    $word.Quit()
    [System.Runtime.Interopservices.Marshal]::ReleaseComObject($word) | Out-Null
    [System.GC]::Collect()
    [System.GC]::WaitForPendingFinalizers()
}
