param(
    [int]$Port = 8895,
    [switch]$NoBrowser,
    [switch]$AllowLan
)

$ErrorActionPreference = "Stop"
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -AssemblyName System.Web.Extensions

$Root = (Resolve-Path (Split-Path -Parent $MyInvocation.MyCommand.Path)).Path
$DataDir = Join-Path $Root "data"
$SharedDbFile = Join-Path $DataDir "shared-online-db.json"
$FulfillmentDbFile = Join-Path $DataDir "fulfillment-online-db.json"
$PublicUrlFile = Join-Path $DataDir "public-url.json"
$SmtpConfigFile = Join-Path $DataDir "smtp-config.local.json"
$SentLogFile = Join-Path $DataDir "sent-emails-log.json"
$MediaLibFile = Join-Path $DataDir "media-library.json"
$AiConfigFile = Join-Path $DataDir "ai-config.local.json"
$AiKbFile = Join-Path $DataDir "ai-knowledge.json"
$SaleSmsTplFile = Join-Path $DataDir "sale-sms-templates.json"
$DailyBackupDir = Join-Path $DataDir "daily-backups"
$TunnelLogFile = Join-Path $DataDir "tunnel.log"
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

if (-not (Test-Path $DataDir)) {
    New-Item -ItemType Directory -Force -Path $DataDir | Out-Null
}
if (-not (Test-Path $DailyBackupDir)) {
    New-Item -ItemType Directory -Force -Path $DailyBackupDir | Out-Null
}
$Script:LastDailyBackupEpoch = 0

$JsonSer = New-Object System.Web.Script.Serialization.JavaScriptSerializer
$JsonSer.MaxJsonLength = 67108864

function Convert-ToJsonSafe {
    param($Obj)
    if ($null -eq $Obj) { return "{}" }
    return ([string]($Obj | ConvertTo-Json -Depth 12 -Compress))
}

function Test-IsDemoOrVirtualRecord {
    param($Rec)
    if ($null -eq $Rec) { return $false }
    if ($Rec.ContainsKey("isDemo") -and [bool]$Rec["isDemo"]) { return $true }
    $idVal = if ($Rec.ContainsKey("id")) { [string]$Rec["id"] } else { "" }
    $extVal = if ($Rec.ContainsKey("external_lead_id")) { [string]$Rec["external_lead_id"] } else { "" }
    $salonVal = if ($Rec.ContainsKey("salonName")) { [string]$Rec["salonName"] } else { "" }
    $rawPhoneVal = if ($Rec.ContainsKey("phone")) { [string]$Rec["phone"] } else { "" }
    $phoneVal = ($rawPhoneVal -replace '\D', '')
    if ($idVal.StartsWith("DEMO_") -or $extVal.StartsWith("DEMO_") -or $idVal.StartsWith("client_seed_")) { return $true }
    $mauTag = "\[M$([char]0x1EAA)U\]"
    if ($salonVal -match $mauTag -or $salonVal -match '\[M\?U\]' -or $salonVal -match 'Sync Test') { return $true }
    if ($phoneVal.Length -ge 10 -and $phoneVal.Substring($phoneVal.Length - 10) -match '^\d{3}55501\d{2}$') { return $true }
    return $false
}

function Ensure-DemoIdsTombstoned {
    $ts = (Get-Date).ToUniversalTime().ToString("o")
    for ($dIdx = 1; $dIdx -le 12; $dIdx++) {
        $did = "DEMO_" + $dIdx.ToString("00")
        if ($SharedState.leads.ContainsKey($did)) {
            $SharedState.leads.Remove($did) | Out-Null
        }
        if (-not $SharedState.deletedIds.ContainsKey($did)) {
            $SharedState.deletedIds[$did] = $ts
        }
    }
}

# Bộ nhớ đệm trạng thái Online Đa Người Dùng
$SharedState = @{
    revision   = 1
    updatedAt  = (Get-Date).ToUniversalTime().ToString("o")
    leads      = @{}
    deletedIds = @{}
    salesTeam  = @("Leon", "Sully")
}

if (Test-Path $SharedDbFile -PathType Leaf) {
    try {
        $RawJson = [System.IO.File]::ReadAllText($SharedDbFile, [System.Text.Encoding]::UTF8)
        $Loaded = $JsonSer.DeserializeObject($RawJson)
        if ($null -ne $Loaded) {
            if ($Loaded.ContainsKey("revision")) { $SharedState.revision = [int]$Loaded["revision"] }
            if ($Loaded.ContainsKey("updatedAt")) { $SharedState.updatedAt = [string]$Loaded["updatedAt"] }
            $PurgedDemoCount = 0
            if ($Loaded.ContainsKey("leads") -and $null -ne $Loaded["leads"]) {
                foreach ($kv in $Loaded["leads"].GetEnumerator()) {
                    if (Test-IsDemoOrVirtualRecord $kv.Value) {
                        $PurgedDemoCount++
                    } else {
                        $SharedState.leads[$kv.Key] = $kv.Value
                    }
                }
            }
            if ($Loaded.ContainsKey("deletedIds") -and $null -ne $Loaded["deletedIds"]) {
                foreach ($kv in $Loaded["deletedIds"].GetEnumerator()) {
                    $SharedState.deletedIds[$kv.Key] = $kv.Value
                }
            }
            if ($Loaded.ContainsKey("salesTeam") -and $null -ne $Loaded["salesTeam"]) {
                $SharedState.salesTeam = $Loaded["salesTeam"]
            }
            Ensure-DemoIdsTombstoned
            if ($PurgedDemoCount -gt 0) {
                $SharedState.revision = [int]$SharedState.revision + 1
                $SharedState.updatedAt = (Get-Date).ToUniversalTime().ToString("o")
            }
        }
    } catch {
        Write-Host "Khoi tao file du lieu dong bo moi..." -ForegroundColor Yellow
    }
}
Ensure-DemoIdsTombstoned

# Bộ nhớ đệm trạng thái Online Đa Thiết Bị cho CRM Vận Hành & CSKH (Fulfillment)
$FulfillmentState = @{
    revision   = 1
    updatedAt  = (Get-Date).ToUniversalTime().ToString("o")
    clients    = @{}
    deletedIds = @{}
}

if (Test-Path $FulfillmentDbFile -PathType Leaf) {
    try {
        $RawFJson = [System.IO.File]::ReadAllText($FulfillmentDbFile, [System.Text.Encoding]::UTF8)
        $LoadedF = $JsonSer.DeserializeObject($RawFJson)
        if ($null -ne $LoadedF) {
            if ($LoadedF.ContainsKey("revision")) { $FulfillmentState.revision = [int]$LoadedF["revision"] }
            if ($LoadedF.ContainsKey("updatedAt")) { $FulfillmentState.updatedAt = [string]$LoadedF["updatedAt"] }
            $PurgedFDemo = $false
            if ($LoadedF.ContainsKey("clients") -and $null -ne $LoadedF["clients"]) {
                foreach ($kv in $LoadedF["clients"].GetEnumerator()) {
                    if (Test-IsDemoOrVirtualRecord $kv.Value) {
                        $FulfillmentState.deletedIds[$kv.Key] = (Get-Date).ToUniversalTime().ToString("o")
                        $PurgedFDemo = $true
                    } else {
                        $FulfillmentState.clients[$kv.Key] = $kv.Value
                    }
                }
            }
            if ($LoadedF.ContainsKey("deletedIds") -and $null -ne $LoadedF["deletedIds"]) {
                foreach ($kv in $LoadedF["deletedIds"].GetEnumerator()) {
                    $FulfillmentState.deletedIds[$kv.Key] = $kv.Value
                }
            }
            if ($PurgedFDemo) {
                $FulfillmentState.revision = [int]$FulfillmentState.revision + 1
                $FulfillmentState.updatedAt = (Get-Date).ToUniversalTime().ToString("o")
            }
        }
    } catch {}
}

function Save-FulfillmentState {
    $TmpF = "$FulfillmentDbFile.tmp"
    $OutFJson = Convert-ToJsonSafe $FulfillmentState
    [System.IO.File]::WriteAllText($TmpF, $OutFJson, (New-Object System.Text.UTF8Encoding($false)))
    [System.IO.File]::Copy($TmpF, $FulfillmentDbFile, $true)
    Remove-Item $TmpF -Force -ErrorAction SilentlyContinue
}

function Merge-FulfillmentClientServer {
    param($Existing, $Incoming)
    if ($null -eq $Existing) { return $Incoming }
    if ($null -eq $Incoming) { return $Existing }

    $eTime = if ($Existing.ContainsKey("lastUpdatedAt") -and $Existing["lastUpdatedAt"]) { [string]$Existing["lastUpdatedAt"] } else { "" }
    $iTime = if ($Incoming.ContainsKey("lastUpdatedAt") -and $Incoming["lastUpdatedAt"]) { [string]$Incoming["lastUpdatedAt"] } else { "" }

    $primary = if ($iTime -ge $eTime) { $Incoming } else { $Existing }
    $secondary = if ($iTime -ge $eTime) { $Existing } else { $Incoming }

    $merged = @{}
    foreach ($kv in $secondary.GetEnumerator()) { $merged[$kv.Key] = $kv.Value }
    foreach ($kv in $primary.GetEnumerator()) {
        if ($null -ne $kv.Value) { $merged[$kv.Key] = $kv.Value }
    }

    # Gộp dòng thời gian Nhật ký vận hành (logs) không mất bất kỳ ghi chú nào giữa các máy
    $logMap = @{}
    $logList = New-Object System.Collections.ArrayList
    foreach ($srcLogs in @($primary["logs"], $secondary["logs"])) {
        if ($null -ne $srcLogs) {
            foreach ($lg in $srcLogs) {
                if ($null -ne $lg) {
                    $lid = if ($lg["id"]) { [string]$lg["id"] } else { ([string]$lg["at"] + "_" + [string]$lg["text"]) }
                    if (-not $logMap.ContainsKey($lid)) {
                        $logMap[$lid] = $lg
                        [void]$logList.Add($lg)
                    }
                }
            }
        }
    }
    $merged["logs"] = @($logList.ToArray() | Sort-Object { [string]$_["at"] } -Descending)
    return $merged
}

function Save-DailySnapshot {
    param([switch]$Force)
    try {
        $nowEpoch = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
        $todayStr = (Get-Date).ToString("yyyy-MM-dd")
        $dayFile = Join-Path $DailyBackupDir "SimpleCRM-Backup-$todayStr.json"
        if (-not $Force -and (Test-Path $dayFile -PathType Leaf) -and (($nowEpoch - $Script:LastDailyBackupEpoch) -lt 10)) {
            return $dayFile
        }
        $Script:LastDailyBackupEpoch = $nowEpoch

        $leadCount = 0
        $wonCount = 0
        $revenue = 0
        foreach ($kv in $SharedState.leads.GetEnumerator()) {
            $leadCount++
            $v = $kv.Value
            if ($null -ne $v -and $v["status"] -eq "won") {
                $wonCount++
                if ($v["dealValue"]) { $revenue += [double]$v["dealValue"] }
            }
        }

        $snapObj = [ordered]@{
            date         = $todayStr
            savedAt      = (Get-Date).ToUniversalTime().ToString("o")
            revision     = $SharedState.revision
            leadsCount   = $leadCount
            wonCount     = $wonCount
            totalRevenue = $revenue
            salesTeam    = @($SharedState.salesTeam)
            leads        = $SharedState.leads
            deletedIds   = $SharedState.deletedIds
        }
        $tmpDay = "$dayFile.tmp"
        [System.IO.File]::WriteAllText($tmpDay, (Convert-ToJsonSafe $snapObj), (New-Object System.Text.UTF8Encoding($false)))
        [System.IO.File]::Copy($tmpDay, $dayFile, $true)
        Remove-Item $tmpDay -Force -ErrorAction SilentlyContinue

        # Giữ tối đa 90 bản lưu trữ theo ngày gần nhất
        $allFiles = @(Get-ChildItem $DailyBackupDir -Filter "SimpleCRM-Backup-*.json" -ErrorAction SilentlyContinue | Sort-Object Name -Descending)
        if ($allFiles.Count -gt 90) {
            for ($idx = 90; $idx -lt $allFiles.Count; $idx++) {
                Remove-Item $allFiles[$idx].FullName -Force -ErrorAction SilentlyContinue
            }
        }
        return $dayFile
    } catch {
        return ""
    }
}

function Get-DailyBackupsSummary {
    $list = New-Object System.Collections.ArrayList
    $files = @(Get-ChildItem $DailyBackupDir -Filter "SimpleCRM-Backup-*.json" -ErrorAction SilentlyContinue | Sort-Object Name -Descending)
    foreach ($f in $files) {
        $dStr = $f.BaseName -replace '^SimpleCRM-Backup-', ''
        $lCnt = 0
        $wCnt = 0
        $revSum = 0
        $revNum = 0
        try {
            $rawHead = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
            if ($rawHead -match '"leadsCount"\s*:\s*(\d+)') { $lCnt = [int]$Matches[1] }
            if ($rawHead -match '"wonCount"\s*:\s*(\d+)') { $wCnt = [int]$Matches[1] }
            if ($rawHead -match '"totalRevenue"\s*:\s*([0-9\.]+)') { $revSum = [double]$Matches[1] }
            if ($rawHead -match '"revision"\s*:\s*(\d+)') { $revNum = [int]$Matches[1] }
        } catch {}
        [void]$list.Add([ordered]@{
            date         = $dStr
            filename     = $f.Name
            sizeBytes    = $f.Length
            updatedAt    = $f.LastWriteTimeUtc.ToString("o")
            leadsCount   = $lCnt
            wonCount     = $wCnt
            totalRevenue = $revSum
            revision     = $revNum
        })
    }
    return [object[]]$list.ToArray()
}

function Merge-LeadRecordsServer {
    param($Existing, $Incoming)
    if ($null -eq $Existing) { return $Incoming }
    if ($null -eq $Incoming) { return $Existing }

    $eTime = if ($Existing.ContainsKey("updatedAt") -and $Existing["updatedAt"]) { [string]$Existing["updatedAt"] } else { "" }
    $iTime = if ($Incoming.ContainsKey("updatedAt") -and $Incoming["updatedAt"]) { [string]$Incoming["updatedAt"] } else { "" }

    $primary = if ($iTime -ge $eTime) { $Incoming } else { $Existing }
    $secondary = if ($iTime -ge $eTime) { $Existing } else { $Incoming }

    $merged = @{}
    foreach ($kv in $secondary.GetEnumerator()) { $merged[$kv.Key] = $kv.Value }
    foreach ($kv in $primary.GetEnumerator()) {
        $val = $kv.Value
        if ($null -ne $val -and ([string]$val -ne "" -or -not $merged.ContainsKey($kv.Key) -or $kv.Key -in @("followUpAt", "status", "assignedTo"))) {
            $merged[$kv.Key] = $val
        }
    }

    # Gộp toàn bộ lịch sử cuộc gọi (callLogs) theo id để không bao giờ mất ghi chú của bất kỳ máy nào
    $logMap = @{}
    $logOrder = New-Object System.Collections.ArrayList
    foreach ($srcLogs in @($primary["callLogs"], $secondary["callLogs"])) {
        if ($null -ne $srcLogs) {
            foreach ($lg in $srcLogs) {
                if ($null -ne $lg) {
                    $lid = if ($lg["id"]) { [string]$lg["id"] } else { ([string]$lg["at"] + "_" + [string]$lg["note"]) }
                    if (-not $logMap.ContainsKey($lid)) {
                        $logMap[$lid] = $lg
                        [void]$logOrder.Add($lg)
                    }
                }
            }
        }
    }
    $sortedLogs = @($logOrder.ToArray() | Sort-Object { [string]$_["at"] } -Descending)
    $merged["callLogs"] = $sortedLogs
    $merged["callCount"] = [Math]::Max([Math]::Max([int]($primary["callCount"]), [int]($secondary["callCount"])), $sortedLogs.Count)

    # Cho phép Sale đổi từ Chốt Thành Công ("won") về Kho Data Mới ("raw") hoặc bất kỳ trạng thái nào khác khi khách đổi ý
    $mStatus = if ($merged.ContainsKey("status") -and $merged["status"]) { [string]$merged["status"] } else { "raw" }
    if ($mStatus -ne "won") {
        $merged["wonAt"] = ""
        if ($merged.ContainsKey("fulfillment")) { $merged.Remove("fulfillment") | Out-Null }
    }

    # Gộp thẻ Quick Tags
    $tagSet = New-Object System.Collections.ArrayList
    foreach ($srcTags in @($primary["tags"], $secondary["tags"])) {
        if ($null -ne $srcTags) {
            foreach ($t in $srcTags) {
                $ts = ([string]$t).Trim()
                if ($ts -and -not $tagSet.Contains($ts)) { [void]$tagSet.Add($ts) }
            }
        }
    }
    $merged["tags"] = [object[]]$tagSet.ToArray()
    return $merged
}

function Forward-ClosedWonToInternalFulfillment {
    param($LeadObj)
    try {
        if ($null -eq $LeadObj -or $LeadObj["status"] -ne "won" -or [bool]$LeadObj["isDemo"]) { return }
        $notesList = New-Object System.Collections.ArrayList
        if ($LeadObj["callLogs"]) {
            foreach ($lg in ($LeadObj["callLogs"] | Select-Object -First 3)) {
                if ($lg -and $lg["note"]) {
                    $prefix = if ($lg["by"]) { "[$($lg['by'])] " } else { "" }
                    [void]$notesList.Add("$prefix$($lg['note'])")
                }
            }
        }
        $whPayload = [ordered]@{
            external_lead_id   = [string]$LeadObj["id"]
            salonName          = if ($LeadObj["salonName"]) { [string]$LeadObj["salonName"] } else { "Tiệm Nail $($LeadObj['phone'])" }
            ownerName          = if ($LeadObj["ownerName"]) { [string]$LeadObj["ownerName"] } else { "Chủ tiệm" }
            phone              = [string]$LeadObj["phone"]
            email              = if ($LeadObj["email"]) { [string]$LeadObj["email"] } else { "" }
            address            = if ($LeadObj["region"]) { [string]$LeadObj["region"] } else { "" }
            stateCode          = if ($LeadObj["stateCode"]) { [string]$LeadObj["stateCode"] } else { "" }
            salesRep           = if ($LeadObj["assignedTo"]) { [string]$LeadObj["assignedTo"] } elseif ($LeadObj["updatedBy"]) { [string]$LeadObj["updatedBy"] } else { "Leon" }
            packageName        = if ($LeadObj["dealPackage"]) { [string]$LeadObj["dealPackage"] } else { "Google Maps Review Lẻ - 50 Reviews" }
            dealValue          = if ($LeadObj["dealValue"]) { [double]$LeadObj["dealValue"] } else { 149 }
            paymentStatus      = if ($LeadObj["paymentStatus"]) { [string]$LeadObj["paymentStatus"] } else { "Đã thanh toán" }
            salesHandoverNotes = if ($notesList.Count -gt 0) { ($notesList.ToArray() -join "`n") } else { "Đồng bộ Realtime từ Simple CRM Cold Call" }
            wonAt              = if ($LeadObj["wonAt"]) { [string]$LeadObj["wonAt"] } else { (Get-Date).ToUniversalTime().ToString("o") }
        }
        $whBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $whPayload))
        Invoke-RestMethod -Uri "http://127.0.0.1:8896/api/webhook/closed-deal" -Method POST -ContentType "application/json; charset=utf-8" -Body $whBytes -TimeoutSec 2 | Out-Null
    } catch {}
}

function Revoke-ClosedWonFromInternalFulfillment {
    param([string]$LeadId, [string]$Phone)
    try {
        $cleanPhone = ($Phone -replace '\D', '')
        if ($cleanPhone.Length -gt 10) { $cleanPhone = $cleanPhone.Substring($cleanPhone.Length - 10) }
        $nowIso = (Get-Date).ToUniversalTime().ToString("o")
        $fRemoved = $false

        foreach ($ck in @($FulfillmentState.clients.Keys)) {
            $cObj = $FulfillmentState.clients[$ck]
            if ($null -eq $cObj) { continue }
            $cExt = if ($cObj.ContainsKey("external_lead_id")) { [string]$cObj["external_lead_id"] } else { "" }
            $rawCPhone = if ($cObj.ContainsKey("normalizedPhone")) { [string]$cObj["normalizedPhone"] } elseif ($cObj.ContainsKey("phone")) { [string]$cObj["phone"] } else { "" }
            $cPhone = ($rawCPhone -replace '\D', '')
            if ($cPhone.Length -gt 10) { $cPhone = $cPhone.Substring($cPhone.Length - 10) }

            if (($LeadId -and $cExt -eq $LeadId) -or ($cleanPhone -and $cleanPhone.Length -eq 10 -and $cPhone -eq $cleanPhone)) {
                $FulfillmentState.clients.Remove($ck) | Out-Null
                $FulfillmentState.deletedIds[[string]$ck] = $nowIso
                $fRemoved = $true
            }
        }

        if ($fRemoved) {
            $FulfillmentState.revision = [int]$FulfillmentState.revision + 1
            $FulfillmentState.updatedAt = $nowIso
            Save-FulfillmentState
        }

        $revBody = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{
            external_lead_id = $LeadId
            phone            = $cleanPhone
        })))
        Invoke-RestMethod -Uri "http://127.0.0.1:8896/api/webhook/revoke-deal" -Method POST -ContentType "application/json; charset=utf-8" -Body $revBody -TimeoutSec 2 | Out-Null
    } catch {}
}

function Save-SharedState {
    $Tmp = "$SharedDbFile.tmp"
    $OutJson = Convert-ToJsonSafe $SharedState
    [System.IO.File]::WriteAllText($Tmp, $OutJson, (New-Object System.Text.UTF8Encoding($false)))
    [System.IO.File]::Copy($Tmp, $SharedDbFile, $true)
    Remove-Item $Tmp -Force -ErrorAction SilentlyContinue
    Save-DailySnapshot | Out-Null
}

Save-SharedState
Save-FulfillmentState
Save-DailySnapshot -Force | Out-Null

function Get-LanIpAddress {
    try {
        $ip = Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
              Where-Object { $_.IPAddress -ne "127.0.0.1" -and $_.IPAddress -notlike "169.254.*" -and $_.PrefixOrigin -ne "WellKnown" } |
              Select-Object -First 1 -ExpandProperty IPAddress
        return [string]$ip
    } catch {
        return ""
    }
}

function Get-ActivePublicUrl {
    if (Test-Path $PublicUrlFile -PathType Leaf) {
        try {
            $txt = [System.IO.File]::ReadAllText($PublicUrlFile, [System.Text.Encoding]::UTF8)
            $obj = $JsonSer.DeserializeObject($txt)
            if ($null -ne $obj) {
                if ($obj.ContainsKey("publicUrl") -and $obj["publicUrl"]) { return [string]$obj["publicUrl"] }
                if ($obj.ContainsKey("url") -and $obj["url"]) { return [string]$obj["url"] }
            }
        } catch {}
    }
    if (Test-Path $TunnelLogFile -PathType Leaf) {
        try {
            $rawLog = [System.IO.File]::ReadAllText($TunnelLogFile, [System.Text.Encoding]::UTF8)
            if ($rawLog -match '(https://[a-zA-Z0-9\-]+\.trycloudflare\.com)') {
                return $Matches[1]
            }
        } catch {}
    }
    return ""
}

$LanIp = Get-LanIpAddress
$LanUrl = if ($LanIp) { "http://${LanIp}:${Port}/" } else { "" }

$MimeTypes = @{
    ".html"        = "text/html; charset=utf-8"
    ".css"         = "text/css; charset=utf-8"
    ".js"          = "application/javascript; charset=utf-8"
    ".json"        = "application/json; charset=utf-8"
    ".webmanifest" = "application/manifest+json; charset=utf-8"
    ".svg"         = "image/svg+xml"
    ".png"         = "image/png"
    ".webp"        = "image/webp"
    ".ico"         = "image/x-icon"
    ".xlsx"        = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
    ".csv"         = "text/csv; charset=utf-8"
    ".zip"         = "application/zip"
}

function Send-Response {
    param($Stream, [int]$Code, [string]$Text, [string]$Type, [byte[]]$Bytes, [string]$CacheControl = "no-cache")
    $Hdr = "HTTP/1.1 $Code $Text`r`n" +
           "Content-Type: $Type`r`n" +
           "Content-Length: $($Bytes.Length)`r`n" +
           "Access-Control-Allow-Origin: *`r`n" +
           "Access-Control-Allow-Private-Network: true`r`n" +
           "Access-Control-Allow-Methods: GET, POST, OPTIONS`r`n" +
           "Access-Control-Allow-Headers: Content-Type, Authorization, Cache-Control, Pragma`r`n" +
           "Access-Control-Max-Age: 86400`r`n" +
           "Cache-Control: $CacheControl`r`n" +
           "Connection: close`r`n`r`n"
    $HdrBytes = [System.Text.Encoding]::ASCII.GetBytes($Hdr)
    $Stream.Write($HdrBytes, 0, $HdrBytes.Length)
    if ($Bytes.Length -gt 0) {
        $Stream.Write($Bytes, 0, $Bytes.Length)
    }
    $Stream.Flush()
}

function Get-SmtpConfig {
    $cfg = @{
        host      = "smtp.hostinger.com"
        port      = 465
        ssl       = $true
        user      = "info@simplemarketingus.com"
        pass      = ""
        fromName  = "Simple Marketing US"
        fromEmail = "info@simplemarketingus.com"
    }
    if (Test-Path $SmtpConfigFile -PathType Leaf) {
        try {
            $raw = [System.IO.File]::ReadAllText($SmtpConfigFile, [System.Text.Encoding]::UTF8)
            $obj = $JsonSer.DeserializeObject($raw)
            if ($null -ne $obj) {
                if ($obj.ContainsKey("host") -and $obj["host"]) { $cfg.host = [string]$obj["host"] }
                if ($obj.ContainsKey("port") -and $obj["port"]) { $cfg.port = [int]$obj["port"] }
                if ($obj.ContainsKey("user") -and $obj["user"]) { $cfg.user = [string]$obj["user"] }
                if ($obj.ContainsKey("pass") -and $obj["pass"]) { $cfg.pass = [string]$obj["pass"] }
                if ($obj.ContainsKey("fromName") -and $obj["fromName"]) { $cfg.fromName = [string]$obj["fromName"] }
                if ($obj.ContainsKey("fromEmail") -and $obj["fromEmail"]) { $cfg.fromEmail = [string]$obj["fromEmail"] }
            }
        } catch {}
    }
    return $cfg
}

function Format-Base64Lines {
    param([string]$B64)
    $clean = ($B64 -replace '\s+', '')
    $sb = New-Object System.Text.StringBuilder
    for ($i = 0; $i -lt $clean.Length; $i += 76) {
        $len = [Math]::Min(76, $clean.Length - $i)
        [void]$sb.Append($clean.Substring($i, $len)).Append("`r`n")
    }
    return $sb.ToString().TrimEnd("`r", "`n")
}

function Encode-MimeHeaderUtf8 {
    param([string]$Val, [switch]$QuoteAsciiPhrase)
    if ([string]::IsNullOrEmpty($Val)) { return "" }
    $clean = ($Val -replace '[\r\n]+', ' ').Trim()
    if ([string]::IsNullOrEmpty($clean)) { return "" }

    # Nếu chỉ gồm ký tự ASCII chuẩn (VD: Simple Marketing US), xuất thẳng RFC 5322 sạch tuyệt đối
    if ($clean -match '^[\x20-\x7E]+$') {
        if ($QuoteAsciiPhrase) {
            $escaped = ($clean -replace '\\', '\\\\' -replace '"', '\"')
            return "`"$escaped`""
        }
        return $clean
    }

    # Nếu có ký tự Unicode / Tiếng Việt: chia khối an toàn theo chuẩn RFC 2047 (<= 75 ký tự/từ)
    # Lưu ý: Tuyệt đối KHÔNG viết "$b64?=" vì PowerShell hiểu "$b64?" là tên biến rỗng!
    $parts = New-Object System.Collections.ArrayList
    $chunkSize = 30
    for ($i = 0; $i -lt $clean.Length; $i += $chunkSize) {
        $len = [Math]::Min($chunkSize, $clean.Length - $i)
        # Không cắt ngang cặp Surrogate UTF-16 (Emoji)
        if (($i + $len) -lt $clean.Length -and [char]::IsHighSurrogate($clean[$i + $len - 1])) {
            $len++
        }
        $sub = $clean.Substring($i, $len)
        $b64 = [Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($sub))
        [void]$parts.Add('=?UTF-8?B?' + $b64 + '?=')
    }
    return ($parts -join "`r`n ")
}

function Read-SmtpResponse {
    param([System.IO.StreamReader]$Reader)
    $lines = @()
    while ($true) {
        $line = $Reader.ReadLine()
        if ($null -eq $line) { break }
        $lines += $line
        if ($line.Length -ge 4 -and $line[3] -eq ' ') { break }
    }
    $full = ($lines -join " ")
    $code = 0
    if ($lines.Count -gt 0 -and $lines[$lines.Count - 1] -match '^(\d{3})') {
        $code = [int]$Matches[1]
    }
    return @{ code = $code; text = $full }
}

function Send-HostingerSmtpMail {
    param($Payload)
    $cfg = Get-SmtpConfig
    if ($Payload.ContainsKey("smtpPass") -and -not [string]::IsNullOrWhiteSpace([string]$Payload["smtpPass"])) {
        $cfg.pass = [string]$Payload["smtpPass"]
    }
    if ($Payload.ContainsKey("smtpUser") -and -not [string]::IsNullOrWhiteSpace([string]$Payload["smtpUser"])) {
        $cfg.user = [string]$Payload["smtpUser"]
        $cfg.fromEmail = [string]$Payload["smtpUser"]
    }
    if ([string]::IsNullOrWhiteSpace($cfg.pass)) {
        return @{ ok = $false; error = "Chưa cấu hình mật khẩu SMTP Hostinger trên máy chủ." }
    }

    $toRaw = if ($Payload.ContainsKey("to")) { [string]$Payload["to"] } else { "" }
    $ccRaw = if ($Payload.ContainsKey("cc")) { [string]$Payload["cc"] } else { "" }
    $bccRaw = if ($Payload.ContainsKey("bcc")) { [string]$Payload["bcc"] } else { "" }
    $subject = if ($Payload.ContainsKey("subject")) { [string]$Payload["subject"] } else { "Invoice from Simple Marketing US" }
    $htmlBody = if ($Payload.ContainsKey("htmlBody")) { [string]$Payload["htmlBody"] } else { "" }
    $textBody = if ($Payload.ContainsKey("textBody")) { [string]$Payload["textBody"] } else { "" }
    $dryRun = if ($Payload.ContainsKey("dryRun")) { [bool]$Payload["dryRun"] } else { $false }

    $toListObj = New-Object System.Collections.Generic.List[string]
    foreach ($p in ($toRaw -split '[,;]')) {
        $e = $p.Trim()
        if ($e -match '^[^@\s]+@[^@\s]+\.[^@\s]+$') { $toListObj.Add($e) }
    }
    $ccListObj = New-Object System.Collections.Generic.List[string]
    foreach ($p in ($ccRaw -split '[,;]')) {
        $e = $p.Trim()
        if ($e -match '^[^@\s]+@[^@\s]+\.[^@\s]+$') { $ccListObj.Add($e) }
    }
    $bccListObj = New-Object System.Collections.Generic.List[string]
    foreach ($p in ($bccRaw -split '[,;]')) {
        $e = $p.Trim()
        if ($e -match '^[^@\s]+@[^@\s]+\.[^@\s]+$') { $bccListObj.Add($e) }
    }
    [string[]]$toList = $toListObj.ToArray()
    [string[]]$ccList = $ccListObj.ToArray()
    [string[]]$bccList = $bccListObj.ToArray()

    if ($toList.Count -eq 0) {
        return @{ ok = $false; error = "Địa chỉ Email người nhận không hợp lệ." }
    }

    # Chuyển ảnh dán trực tiếp (data:image/...;base64,...) như Mã QR sang chuẩn inline cid: để Gmail/Outlook hiển thị 100%
    $inlineParts = New-Object System.Collections.ArrayList
    $imgIdx = 0
    $htmlProcessed = $htmlBody
    $imgMatches = [regex]::Matches($htmlBody, 'src\s*=\s*["'']data:(image/[a-zA-Z0-9.+-]+);base64,([^"'']+)["'']')
    foreach ($m in $imgMatches) {
        $imgIdx++
        $mimeType = $m.Groups[1].Value
        $b64Data = $m.Groups[2].Value
        $ext = if ($mimeType -match 'jpeg|jpg') { 'jpg' } elseif ($mimeType -match 'webp') { 'webp' } else { 'png' }
        $cid = "qr_inline_${imgIdx}_$([Guid]::NewGuid().ToString('N').Substring(0,8))@simplemarketingus.com"
        [void]$inlineParts.Add(@{
            cid      = $cid
            mimeType = $mimeType
            filename = "payment-qr-${imgIdx}.${ext}"
            base64   = $b64Data
        })
        $htmlProcessed = $htmlProcessed.Replace($m.Value, "src=`"cid:$cid`"")
    }

    if ([string]::IsNullOrWhiteSpace($textBody)) {
        $textBody = ($htmlProcessed -replace '<br\s*/?>', "`r`n" -replace '</p>|</div>', "`r`n" -replace '<[^>]+>', '')
    }

    $uidHex = [Guid]::NewGuid().ToString("N")
    $bndMixed = "=_SM_Mixed_$uidHex"
    $bndRel   = "=_SM_Related_$uidHex"
    $bndAlt   = "=_SM_Alt_$uidHex"

    $fromNameFormatted = Encode-MimeHeaderUtf8 -Val $cfg.fromName -QuoteAsciiPhrase
    $fromDisplay = if ($fromNameFormatted) { "$fromNameFormatted <$($cfg.fromEmail)>" } else { $cfg.fromEmail }
    $subjEncoded = Encode-MimeHeaderUtf8 -Val $subject
    $rfcDate = [DateTimeOffset]::Now.ToString("ddd, dd MMM yyyy HH:mm:ss zzz", [System.Globalization.CultureInfo]::InvariantCulture) -replace ':(\d{2})$', '$1'
    $msgId = "<$uidHex@simplemarketingus.com>"

    $mime = New-Object System.Text.StringBuilder
    [void]$mime.Append("From: $fromDisplay`r`n")
    [void]$mime.Append("To: $($toList -join ', ')`r`n")
    if ($ccList.Count -gt 0) {
        [void]$mime.Append("Cc: $($ccList -join ', ')`r`n")
    }
    [void]$mime.Append("Reply-To: $($cfg.fromEmail)`r`n")
    [void]$mime.Append("Subject: $subjEncoded`r`n")
    [void]$mime.Append("Date: $rfcDate`r`n")
    [void]$mime.Append("Message-ID: $msgId`r`n")
    [void]$mime.Append("MIME-Version: 1.0`r`n")
    [void]$mime.Append("Content-Type: multipart/mixed; boundary=`"$bndMixed`"`r`n`r`n")

    # Part 1: multipart/related (contains multipart/alternative + any inline cid QR images)
    [void]$mime.Append("--$bndMixed`r`n")
    [void]$mime.Append("Content-Type: multipart/related; boundary=`"$bndRel`"`r`n`r`n")

    [void]$mime.Append("--$bndRel`r`n")
    [void]$mime.Append("Content-Type: multipart/alternative; boundary=`"$bndAlt`"`r`n`r`n")

    # Plain Text fallback
    $txtB64 = Format-Base64Lines ([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($textBody)))
    [void]$mime.Append("--$bndAlt`r`n")
    [void]$mime.Append("Content-Type: text/plain; charset=`"UTF-8`"`r`n")
    [void]$mime.Append("Content-Transfer-Encoding: base64`r`n`r`n")
    [void]$mime.Append("$txtB64`r`n`r`n")

    # Rich HTML Body
    $wrappedHtml = "<!DOCTYPE html><html><head><meta charset=`"UTF-8`"></head><body style=`"font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.55; color: #111827;`">$htmlProcessed</body></html>"
    $htmlB64 = Format-Base64Lines ([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($wrappedHtml)))
    [void]$mime.Append("--$bndAlt`r`n")
    [void]$mime.Append("Content-Type: text/html; charset=`"UTF-8`"`r`n")
    [void]$mime.Append("Content-Transfer-Encoding: base64`r`n`r`n")
    [void]$mime.Append("$htmlB64`r`n`r`n")
    [void]$mime.Append("--$bndAlt--`r`n")

    # Inline CID images (QR Code)
    foreach ($inl in $inlineParts) {
        $inlB64 = Format-Base64Lines ([string]$inl.base64)
        [void]$mime.Append("--$bndRel`r`n")
        [void]$mime.Append("Content-Type: $($inl.mimeType); name=`"$($inl.filename)`"`r`n")
        [void]$mime.Append("Content-Transfer-Encoding: base64`r`n")
        [void]$mime.Append("Content-ID: <$($inl.cid)>`r`n")
        [void]$mime.Append("Content-Disposition: inline; filename=`"$($inl.filename)`"`r`n`r`n")
        [void]$mime.Append("$inlB64`r`n`r`n")
    }
    [void]$mime.Append("--$bndRel--`r`n")

    # File Attachments (Invoice PDF, etc.)
    if ($Payload.ContainsKey("attachments") -and $null -ne $Payload["attachments"]) {
        foreach ($att in $Payload["attachments"]) {
            if ($null -eq $att -or -not $att.ContainsKey("base64")) { continue }
            $rawAttB64 = [string]$att["base64"]
            if ($rawAttB64 -match '^data:[^;]+;base64,(.+)$') {
                $rawAttB64 = $Matches[1]
            }
            if ([string]::IsNullOrWhiteSpace($rawAttB64)) { continue }
            $attName = if ($att.ContainsKey("filename") -and $att["filename"]) { ([string]$att["filename"] -replace '["\r\n]', '') } else { "Invoice.pdf" }
            $attType = if ($att.ContainsKey("contentType") -and $att["contentType"]) { [string]$att["contentType"] } else { "application/pdf" }
            $attFormatted = Format-Base64Lines $rawAttB64

            [void]$mime.Append("--$bndMixed`r`n")
            [void]$mime.Append("Content-Type: $attType; name=`"$attName`"`r`n")
            [void]$mime.Append("Content-Transfer-Encoding: base64`r`n")
            [void]$mime.Append("Content-Disposition: attachment; filename=`"$attName`"`r`n`r`n")
            [void]$mime.Append("$attFormatted`r`n`r`n")
        }
    }

    [void]$mime.Append("--$bndMixed--`r`n")
    $mimePayload = $mime.ToString()

    $tcp = $null
    $ssl = $null
    try {
        $tcp = New-Object System.Net.Sockets.TcpClient
        $tcp.ReceiveTimeout = 25000
        $tcp.SendTimeout = 25000
        $tcp.Connect($cfg.host, $cfg.port)

        $ssl = New-Object System.Net.Security.SslStream($tcp.GetStream(), $false)
        $ssl.AuthenticateAsClient($cfg.host)

        $reader = New-Object System.IO.StreamReader($ssl, [System.Text.Encoding]::ASCII)
        $writer = New-Object System.IO.StreamWriter($ssl, (New-Object System.Text.UTF8Encoding($false)))
        $writer.NewLine = "`r`n"
        $writer.AutoFlush = $true

        $banner = Read-SmtpResponse $reader
        if ($banner.code -ne 220) {
            return @{ ok = $false; error = "SMTP Banner lỗi: $($banner.text)" }
        }

        $writer.WriteLine("EHLO simplemarketingus.com")
        $ehlo = Read-SmtpResponse $reader
        if ($ehlo.code -ne 250) {
            return @{ ok = $false; error = "SMTP EHLO lỗi: $($ehlo.text)" }
        }

        $writer.WriteLine("AUTH LOGIN")
        $a1 = Read-SmtpResponse $reader
        $writer.WriteLine([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($cfg.user)))
        $a2 = Read-SmtpResponse $reader
        $writer.WriteLine([Convert]::ToBase64String([System.Text.Encoding]::UTF8.GetBytes($cfg.pass)))
        $auth = Read-SmtpResponse $reader
        if ($auth.code -ne 235) {
            return @{ ok = $false; error = "Xác thực tài khoản Hostinger ($($cfg.user)) thất bại: $($auth.text)" }
        }

        if ($dryRun) {
            $writer.WriteLine("QUIT")
            return @{
                ok            = $true
                dryRun        = $true
                fromEmail     = [string]$cfg.fromEmail
                recipients    = [string[]]$toList
                fromHeader    = [string]$fromDisplay
                subjectHeader = [string]$subjEncoded
                inlineImages  = [int]$inlineParts.Count
                mimeBytes     = [int]$mimePayload.Length
            }
        }

        $writer.WriteLine("MAIL FROM:<$($cfg.fromEmail)>")
        $mf = Read-SmtpResponse $reader
        if ($mf.code -ne 250) {
            return @{ ok = $false; error = "SMTP MAIL FROM lỗi: $($mf.text)" }
        }

        $allRcpts = @() + $toList + $ccList + $bccList
        foreach ($rcpt in $allRcpts) {
            $writer.WriteLine("RCPT TO:<$rcpt>")
            $rc = Read-SmtpResponse $reader
            if ($rc.code -ne 250 -and $rc.code -ne 251) {
                return @{ ok = $false; error = "Địa chỉ nhận ($rcpt) bị từ chối: $($rc.text)" }
            }
        }

        $writer.WriteLine("DATA")
        $dt = Read-SmtpResponse $reader
        if ($dt.code -ne 354) {
            return @{ ok = $false; error = "SMTP DATA lỗi: $($dt.text)" }
        }

        # Dot-stuffing per RFC 5321 + gửi nguyên khối buffer 1 lần (nhanh gấp 150 lần so với WriteLine từng dòng!)
        $dotStuffed = [regex]::Replace($mimePayload, '(?m)^\.', '..')
        $dataBytes = [System.Text.Encoding]::UTF8.GetBytes($dotStuffed + "`r`n.`r`n")
        $ssl.Write($dataBytes, 0, $dataBytes.Length)
        $ssl.Flush()

        $queued = Read-SmtpResponse $reader
        $writer.WriteLine("QUIT")

        if ($queued.code -ne 250) {
            return @{ ok = $false; error = "Máy chủ từ chối nội dung thư: $($queued.text)" }
        }

        # Tự động lưu bản sao vào thư mục Sent (INBOX.Sent) trên Hostinger Webmail qua IMAP SSL 993
        $savedToSent = $false
        try {
            $savedToSent = Save-HostingerImapSent -Cfg $cfg -MimeString $mimePayload
        } catch {}

        # Ghi nhận vào nhật ký Email đã gửi trên CRM
        try {
            $byWho = if ($Payload.ContainsKey("by") -and $Payload["by"]) { [string]$Payload["by"] } else { "Simple CRM" }
            $attNames = @()
            if ($Payload.ContainsKey("attachments") -and $null -ne $Payload["attachments"]) {
                foreach ($a in $Payload["attachments"]) {
                    if ($null -ne $a -and $a.ContainsKey("filename") -and $a["filename"]) { $attNames += [string]$a["filename"] }
                }
            }
            Append-SentEmailLog @{
                id          = "mail_" + [Guid]::NewGuid().ToString("N").Substring(0, 10)
                at          = (Get-Date).ToUniversalTime().ToString("o")
                by          = $byWho
                from        = $cfg.fromEmail
                to          = ($toList -join ", ")
                subject     = $subject
                attachments = $attNames
                savedImap   = $savedToSent
            }
        } catch {}

        return @{
            ok          = $true
            fromEmail   = [string]$cfg.fromEmail
            recipients  = [string[]]$toList
            queuedInfo  = [string]$queued.text
            savedToSent = [bool]$savedToSent
        }
    } catch {
        return @{ ok = $false; error = "Lỗi kết nối SMTP Hostinger: $($_.Exception.Message)" }
    } finally {
        if ($null -ne $ssl) { try { $ssl.Dispose() } catch {} }
        if ($null -ne $tcp) { try { $tcp.Close() } catch {} }
    }
}

function Save-HostingerImapSent {
    param($Cfg, [string]$MimeString)
    $imapHost = "imap.hostinger.com"
    $tcpI = New-Object System.Net.Sockets.TcpClient
    $tcpI.ReceiveTimeout = 12000
    $tcpI.SendTimeout = 12000
    try {
        $tcpI.Connect($imapHost, 993)
        $sslI = New-Object System.Net.Security.SslStream($tcpI.GetStream(), $false)
        $sslI.AuthenticateAsClient($imapHost)
        $rI = New-Object System.IO.StreamReader($sslI, [System.Text.Encoding]::ASCII)
        $wI = New-Object System.IO.StreamWriter($sslI, [System.Text.Encoding]::ASCII)
        $wI.NewLine = "`r`n"; $wI.AutoFlush = $true
        [void]$rI.ReadLine()

        $qUser = '"' + ($Cfg.user -replace '\\','\\\\' -replace '"','\"') + '"'
        $qPass = '"' + ($Cfg.pass -replace '\\','\\\\' -replace '"','\"') + '"'
        $wI.WriteLine("S1 LOGIN $qUser $qPass")
        $okLogin = $false
        while ($true) {
            $ln = $rI.ReadLine()
            if ($null -eq $ln) { break }
            if ($ln -match '^S1 OK') { $okLogin = $true; break }
            if ($ln -match '^S1 (NO|BAD)') { break }
        }
        if (-not $okLogin) { return $false }

        $mimeBytes = [System.Text.Encoding]::UTF8.GetBytes($MimeString)
        $wI.WriteLine("S2 APPEND `"INBOX.Sent`" (\Seen) {$($mimeBytes.Length)}")
        $cont = $rI.ReadLine()
        $appended = $false
        if ($null -ne $cont -and $cont.StartsWith("+")) {
            $sslI.Write($mimeBytes, 0, $mimeBytes.Length)
            $crlf = [System.Text.Encoding]::ASCII.GetBytes("`r`n")
            $sslI.Write($crlf, 0, $crlf.Length)
            $sslI.Flush()
            while ($true) {
                $ln2 = $rI.ReadLine()
                if ($null -eq $ln2) { break }
                if ($ln2 -match '^S2 OK') { $appended = $true; break }
                if ($ln2 -match '^S2 (NO|BAD)') { break }
            }
        }
        $wI.WriteLine("S3 LOGOUT")
        $sslI.Dispose()
        return $appended
    } finally {
        try { $tcpI.Close() } catch {}
    }
}

function Decode-MimeHeaderText {
    param([string]$Raw)
    if ([string]::IsNullOrWhiteSpace($Raw)) { return "" }
    $decoded = [regex]::Replace($Raw, '=\?([A-Za-z0-9_-]+)\?([BbQq])\?([^?]+)\?=', {
        param($m)
        try {
            $cs = $m.Groups[1].Value
            $encType = $m.Groups[2].Value.ToUpperInvariant()
            $payload = $m.Groups[3].Value
            $enc = [System.Text.Encoding]::GetEncoding($cs)
            if ($encType -eq 'B') {
                return $enc.GetString([Convert]::FromBase64String($payload))
            } else {
                $qp = $payload -replace '_', ' '
                $bytes = New-Object System.Collections.Generic.List[byte]
                for ($k = 0; $k -lt $qp.Length; $k++) {
                    if ($qp[$k] -eq '=' -and ($k + 2) -lt $qp.Length) {
                        $hex = $qp.Substring($k + 1, 2)
                        $bytes.Add([Convert]::ToByte($hex, 16))
                        $k += 2
                    } else {
                        $bytes.Add([byte][char]$qp[$k])
                    }
                }
                return $enc.GetString($bytes.ToArray())
            }
        } catch {
            return $m.Value
        }
    })
    return ($decoded -replace '\s+', ' ').Trim()
}

function Get-HostingerImapFolderList {
    param([string]$Folder = "INBOX", [int]$Limit = 15)
    $cfg = Get-SmtpConfig
    if ([string]::IsNullOrWhiteSpace($cfg.pass)) {
        return @{ ok = $false; error = "Chưa cấu hình mật khẩu Email công ty." }
    }
    $safeFolder = if ($Folder -eq "Sent" -or $Folder -eq "INBOX.Sent") { "INBOX.Sent" } else { "INBOX" }
    $tcpI = New-Object System.Net.Sockets.TcpClient
    $tcpI.ReceiveTimeout = 15000
    $tcpI.SendTimeout = 15000
    try {
        $tcpI.Connect("imap.hostinger.com", 993)
        $sslI = New-Object System.Net.Security.SslStream($tcpI.GetStream(), $false)
        $sslI.AuthenticateAsClient("imap.hostinger.com")
        $rI = New-Object System.IO.StreamReader($sslI, [System.Text.Encoding]::UTF8)
        $wI = New-Object System.IO.StreamWriter($sslI, [System.Text.Encoding]::ASCII)
        $wI.NewLine = "`r`n"; $wI.AutoFlush = $true
        [void]$rI.ReadLine()

        $qUser = '"' + ($cfg.user -replace '\\','\\\\' -replace '"','\"') + '"'
        $qPass = '"' + ($cfg.pass -replace '\\','\\\\' -replace '"','\"') + '"'
        $wI.WriteLine("M1 LOGIN $qUser $qPass")
        $ok = $false
        while ($true) {
            $ln = $rI.ReadLine()
            if ($null -eq $ln) { break }
            if ($ln -match '^M1 OK') { $ok = $true; break }
            if ($ln -match '^M1 (NO|BAD)') { break }
        }
        if (-not $ok) { return @{ ok = $false; error = "Không đăng nhập được IMAP Hostinger." } }

        $wI.WriteLine("M2 EXAMINE `"$safeFolder`"")
        $existsCount = 0
        while ($true) {
            $ln = $rI.ReadLine()
            if ($null -eq $ln) { break }
            if ($ln -match '^\*\s+(\d+)\s+EXISTS') { $existsCount = [int]$Matches[1] }
            if ($ln -match '^M2 ') { break }
        }

        $items = New-Object System.Collections.ArrayList
        if ($existsCount -gt 0) {
            $startSeq = [Math]::Max(1, $existsCount - $Limit + 1)
            $wI.WriteLine("M3 FETCH ${startSeq}:${existsCount} (FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])")
            $curMsg = $null
            $inHeaders = $false
            $hdrLines = New-Object System.Collections.ArrayList
            while ($true) {
                $ln = $rI.ReadLine()
                if ($null -eq $ln) { break }
                if ($ln -match '^M3 ') {
                    if ($null -ne $curMsg) {
                        $curMsg.headersRaw = ($hdrLines -join "`n")
                        [void]$items.Add($curMsg)
                    }
                    break
                }
                if ($ln -match '^\*\s+(\d+)\s+FETCH\s+\((.*)$') {
                    if ($null -ne $curMsg) {
                        $curMsg.headersRaw = ($hdrLines -join "`n")
                        [void]$items.Add($curMsg)
                    }
                    $seqNum = [int]$Matches[1]
                    $rest = $Matches[2]
                    $isSeen = ($rest -match '\\Seen')
                    $curMsg = @{ seq = $seqNum; seen = $isSeen; from = ""; to = ""; subject = ""; date = ""; headersRaw = "" }
                    $hdrLines.Clear()
                    $inHeaders = $true
                    continue
                }
                if ($inHeaders) {
                    if ($ln -eq ")") {
                        $inHeaders = $false
                    } else {
                        [void]$hdrLines.Add($ln)
                    }
                }
            }
        }

        $wI.WriteLine("M4 LOGOUT")
        $sslI.Dispose()

        $parsedList = New-Object System.Collections.ArrayList
        for ($idx = $items.Count - 1; $idx -ge 0; $idx--) {
            $it = $items[$idx]
            $unfolded = ($it.headersRaw -replace "`r?`n[ `t]+", " ")
            $fromVal = ""; $toVal = ""; $subjVal = ""; $dateVal = ""
            foreach ($hLn in ($unfolded -split "`r?`n")) {
                if ($hLn -match '^From:\s*(.+)$') { $fromVal = Decode-MimeHeaderText $Matches[1] }
                elseif ($hLn -match '^To:\s*(.+)$') { $toVal = Decode-MimeHeaderText $Matches[1] }
                elseif ($hLn -match '^Subject:\s*(.+)$') { $subjVal = Decode-MimeHeaderText $Matches[1] }
                elseif ($hLn -match '^Date:\s*(.+)$') { $dateVal = $Matches[1].Trim() }
            }
            [void]$parsedList.Add(@{
                seq     = $it.seq
                seen    = $it.seen
                from    = $fromVal
                to      = $toVal
                subject = if ($subjVal) { $subjVal } else { "(Không tiêu đề)" }
                date    = $dateVal
            })
        }

        return @{
            ok     = $true
            folder = $safeFolder
            total  = $existsCount
            emails = [object[]]$parsedList.ToArray()
        }
    } catch {
        return @{ ok = $false; error = "Lỗi tải hộp thư Hostinger: $($_.Exception.Message)" }
    } finally {
        try { $tcpI.Close() } catch {}
    }
}

function Get-SentEmailsLog {
    if (Test-Path $SentLogFile -PathType Leaf) {
        try {
            $raw = [System.IO.File]::ReadAllText($SentLogFile, [System.Text.Encoding]::UTF8)
            $arr = $JsonSer.DeserializeObject($raw)
            if ($null -ne $arr) { return $arr }
        } catch {}
    }
    return @()
}

function Append-SentEmailLog {
    param($Entry)
    $existing = New-Object System.Collections.ArrayList
    foreach ($x in (Get-SentEmailsLog)) { [void]$existing.Add($x) }
    $existing.Insert(0, $Entry)
    while ($existing.Count -gt 100) { $existing.RemoveAt($existing.Count - 1) }
    $out = Convert-ToJsonSafe ([object[]]$existing.ToArray())
    [System.IO.File]::WriteAllText($SentLogFile, $out, (New-Object System.Text.UTF8Encoding($false)))
}

function Get-MediaLibraryState {
    $def = @{
        folders = @(
            @{ id = "fld_posters"; name = "Poster Khuyến Mãi"; icon = "🎨"; createdAt = "2026-01-01T00:00:00.000Z" },
            @{ id = "fld_products"; name = "Ảnh Sản Phẩm & POS"; icon = "💅"; createdAt = "2026-01-01T00:01:00.000Z" },
            @{ id = "fld_reviews"; name = "Review & Feedback"; icon = "⭐"; createdAt = "2026-01-01T00:02:00.000Z" },
            @{ id = "fld_designs"; name = "Mẫu Website / Design"; icon = "📱"; createdAt = "2026-01-01T00:03:00.000Z" }
        )
        items = @()
    }
    if (Test-Path $MediaLibFile -PathType Leaf) {
        try {
            $raw = [System.IO.File]::ReadAllText($MediaLibFile, [System.Text.Encoding]::UTF8)
            $dec = $JsonSer.DeserializeObject($raw)
            if ($null -ne $dec) {
                $fList = if ($dec.ContainsKey("folders") -and $null -ne $dec["folders"]) { $dec["folders"] } else { $def.folders }
                $iList = if ($dec.ContainsKey("items") -and $null -ne $dec["items"]) { $dec["items"] } else { @() }
                return @{ folders = $fList; items = $iList }
            }
        } catch {}
    }
    return $def
}

function Save-MediaLibraryState {
    param($StateObj)
    $tmp = "$MediaLibFile.tmp"
    $jsonOut = Convert-ToJsonSafe $StateObj
    [System.IO.File]::WriteAllText($tmp, $jsonOut, (New-Object System.Text.UTF8Encoding($false)))
    [System.IO.File]::Copy($tmp, $MediaLibFile, $true)
    Remove-Item $tmp -Force -ErrorAction SilentlyContinue
}

# Tự động dọn tiến trình cũ còn chiếm cổng $Port (tránh xung đột 127.0.0.1 vs 0.0.0.0 trên Windows)
try {
    $OldConns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
    if ($OldConns) {
        $OldPids = $OldConns | Select-Object -ExpandProperty OwningProcess -Unique | Where-Object { $_ -and $_ -ne $PID -and $_ -gt 4 }
        foreach ($opid in $OldPids) {
            Stop-Process -Id $opid -Force -ErrorAction SilentlyContinue
        }
        Start-Sleep -Milliseconds 350
    }
} catch {}

$BindAddr = if ($AllowLan) { [System.Net.IPAddress]::Any } else { [System.Net.IPAddress]::Loopback }
try {
    $Listener = [System.Net.Sockets.TcpListener]::new($BindAddr, $Port)
    $Listener.ExclusiveAddressUse = $true
    $Listener.Start()
} catch {
    # Fallback về Loopback nếu Windows Firewall hạn chế Any không cần quyền Admin
    $BindAddr = [System.Net.IPAddress]::Loopback
    $Listener = [System.Net.Sockets.TcpListener]::new($BindAddr, $Port)
    $Listener.ExclusiveAddressUse = $true
    $Listener.Start()
}

$Url = "http://127.0.0.1:$Port/"
Write-Host "==========================================================" -ForegroundColor Cyan
Write-Host "  NAILFLOW CRM ONLINE - MULTI-USER SYNC SERVER" -ForegroundColor Green
Write-Host "  Truy cap tren may nay : $Url" -ForegroundColor Yellow
if ($AllowLan -and $LanUrl) {
    Write-Host "  Link chia se cung WiFi: $LanUrl" -ForegroundColor Magenta
}
Write-Host "  Du lieu dong bo tai   : data\shared-online-db.json" -ForegroundColor Gray
Write-Host "==========================================================" -ForegroundColor Cyan

if (-not $NoBrowser) {
    Start-Process $Url | Out-Null
}

try {
    while ($true) {
        $Client = $null
        try {
            $Client = $Listener.AcceptTcpClient()
        } catch {
            Start-Sleep -Milliseconds 35
            continue
        }
        try {
            $Stream = $Client.GetStream()
            $Stream.ReadTimeout = 6000
            $Stream.WriteTimeout = 20000

            $Mem = New-Object System.IO.MemoryStream
            $Buf = New-Object byte[] 65536
            $HdrEnd = -1

            while ($HdrEnd -lt 0) {
                $Read = $Stream.Read($Buf, 0, $Buf.Length)
                if ($Read -le 0) { break }
                $Mem.Write($Buf, 0, $Read)
                $Arr = $Mem.ToArray()
                for ($i = 0; $i -le $Arr.Length - 4; $i++) {
                    if ($Arr[$i] -eq 13 -and $Arr[$i+1] -eq 10 -and $Arr[$i+2] -eq 13 -and $Arr[$i+3] -eq 10) {
                        $HdrEnd = $i + 4
                        break
                    }
                }
                if ($Mem.Length -gt 65536 -and $HdrEnd -lt 0) { break }
            }

            if ($HdrEnd -lt 0) {
                $Mem.Dispose()
                $Client.Close()
                continue
            }

            $All = $Mem.ToArray()
            $HdrStr = [System.Text.Encoding]::ASCII.GetString($All, 0, $HdrEnd)
            $Lines = $HdrStr -split "`r`n"
            $Parts = $Lines[0] -split " "
            $Method = if ($Parts.Length -ge 1) { $Parts[0].ToUpperInvariant() } else { "GET" }
            $RawUrl = if ($Parts.Length -ge 2) { $Parts[1] } else { "/" }
            $UrlSplit = $RawUrl -split "\?", 2
            $PathOnly = [System.Uri]::UnescapeDataString($UrlSplit[0])
            $QueryStr = if ($UrlSplit.Length -gt 1) { $UrlSplit[1] } else { "" }

            $ContentLen = 0
            $ExpectContinue = $false
            foreach ($ln in $Lines) {
                if ($ln -match '^Content-Length:\s*(\d+)') {
                    $ContentLen = [int]$Matches[1]
                } elseif ($ln -match '^Expect:\s*100-continue') {
                    $ExpectContinue = $true
                }
            }
            if ($ExpectContinue) {
                $contBytes = [System.Text.Encoding]::ASCII.GetBytes("HTTP/1.1 100 Continue`r`n`r`n")
                $Stream.Write($contBytes, 0, $contBytes.Length)
                $Stream.Flush()
            }

            $BodyRead = $All.Length - $HdrEnd
            while ($BodyRead -lt $ContentLen) {
                $Read = $Stream.Read($Buf, 0, $Buf.Length)
                if ($Read -le 0) { break }
                $Mem.Write($Buf, 0, $Read)
                $BodyRead += $Read
            }

            $FullReq = $Mem.ToArray()
            $Mem.Dispose()

            if ($Method -eq "OPTIONS") {
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "text/plain" -Bytes ([byte[]]@())
                continue
            }

            if ($PathOnly -eq "/api/ai-knowledge" -and ($Method -eq "GET" -or $Method -eq "POST")) {
                try {
                    $kbDocs = New-Object System.Collections.ArrayList
                    if (Test-Path $AiKbFile -PathType Leaf) {
                        try {
                            $parsedKb = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($AiKbFile, [System.Text.Encoding]::UTF8))
                            if ($null -ne $parsedKb) {
                                foreach ($d in $parsedKb) { [void]$kbDocs.Add($d) }
                            }
                        } catch {}
                    }
                    if ($Method -eq "POST" -and $ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                        if ($null -ne $Payload) {
                            $kbAct = if ($Payload.ContainsKey("action")) { [string]$Payload["action"] } else { "upsert" }
                            if ($kbAct -eq "delete" -and $Payload.ContainsKey("id")) {
                                $delId = [string]$Payload["id"]
                                $nextKb = New-Object System.Collections.ArrayList
                                foreach ($d in $kbDocs) {
                                    if ([string]$d["id"] -ne $delId) { [void]$nextKb.Add($d) }
                                }
                                $kbDocs = $nextKb
                            } elseif ($Payload.ContainsKey("doc") -and $null -ne $Payload["doc"]) {
                                $newDoc = $Payload["doc"]
                                $newId = [string]$newDoc["id"]
                                $nextKb = New-Object System.Collections.ArrayList
                                [void]$nextKb.Add($newDoc)
                                foreach ($d in $kbDocs) {
                                    if ([string]$d["id"] -ne $newId) { [void]$nextKb.Add($d) }
                                }
                                $kbDocs = $nextKb
                            }
                            [System.IO.File]::WriteAllText($AiKbFile, (Convert-ToJsonSafe ([object[]]$kbDocs.ToArray())), (New-Object System.Text.UTF8Encoding($false)))
                        }
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{ ok = $true; docs = [object[]]$kbDocs.ToArray() })))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/ai-config" -and $Method -eq "GET") {
                $prov = "auto"
                $key = ""
                if (Test-Path $AiConfigFile -PathType Leaf) {
                    try {
                        $ac = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($AiConfigFile, [System.Text.Encoding]::UTF8))
                        if ($null -ne $ac) {
                            if ($ac.ContainsKey("provider") -and $ac["provider"]) { $prov = [string]$ac["provider"] }
                            if ($ac.ContainsKey("apiKey") -and $ac["apiKey"]) { $key = [string]$ac["apiKey"] }
                        }
                    } catch {}
                }
                $masked = if ($key.Length -gt 8) { $key.Substring(0, 4) + "..." + $key.Substring($key.Length - 4) } elseif ($key.Length -gt 0) { "****" } else { "" }
                $outCfg = [ordered]@{ ok = $true; provider = $prov; hasServerKey = ($key.Length -gt 0); maskedKey = $masked }
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $outCfg))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/ai-config" -and $Method -eq "POST") {
                try {
                    $existingKey = ""
                    $existingProv = "gemini_ultra"
                    $doVerify = $false
                    if (Test-Path $AiConfigFile -PathType Leaf) {
                        try {
                            $ac = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($AiConfigFile, [System.Text.Encoding]::UTF8))
                            if ($null -ne $ac) {
                                if ($ac.ContainsKey("provider") -and $ac["provider"]) { $existingProv = [string]$ac["provider"] }
                                if ($ac.ContainsKey("apiKey") -and $ac["apiKey"]) { $existingKey = [string]$ac["apiKey"] }
                            }
                        } catch {}
                    }
                    if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                        if ($null -ne $Payload) {
                            if ($Payload.ContainsKey("provider") -and $Payload["provider"]) { $existingProv = [string]$Payload["provider"] }
                            if ($Payload.ContainsKey("clearKey") -and [bool]$Payload["clearKey"]) {
                                $existingKey = ""
                            } elseif ($Payload.ContainsKey("apiKey") -and ([string]$Payload["apiKey"]).Trim().Length -gt 0) {
                                $existingKey = ([string]$Payload["apiKey"]).Trim()
                            }
                            if ($Payload.ContainsKey("verify") -and [bool]$Payload["verify"]) { $doVerify = $true }
                        }
                    }

                    $verifiedOk = $false
                    $bestModel = ""
                    $verifyErr = ""
                    $looksGeminiKey = ($existingKey.StartsWith("AIza") -or $existingKey.StartsWith("AQ.") -or (-not $existingKey.StartsWith("sk-") -and -not $existingKey.StartsWith("gsk_")))
                    if ($doVerify -and $existingKey.Length -gt 0) {
                        if ($looksGeminiKey -and $existingProv -ne "openai") {
                            try {
                                $listUri = "https://generativelanguage.googleapis.com/v1beta/models?pageSize=100&key=" + [uri]::EscapeDataString($existingKey)
                                $mList = Invoke-RestMethod -Uri $listUri -Method GET -TimeoutSec 12
                                if ($null -ne $mList -and $mList.models) {
                                    $verifiedOk = $true
                                    $names = @($mList.models | ForEach-Object { [string]$_.name })
                                    foreach ($prefM in @("models/gemini-3-flash-preview", "models/gemini-3.5-flash-lite", "models/gemini-3.1-flash-lite", "models/gemini-2.5-pro", "models/gemini-2.5-flash")) {
                                        if ($names -contains $prefM) {
                                            $bestModel = $prefM.Replace("models/", "")
                                            break
                                        }
                                    }
                                    if (-not $bestModel) { $bestModel = "gemini-3.5-flash-lite" }
                                }
                            } catch {
                                $verifyErr = $_.Exception.Message
                            }
                        } else {
                            $verifiedOk = $true
                            $bestModel = if ($existingKey.StartsWith("gsk_")) { "llama-3.3-70b-versatile" } else { "gpt-4o-mini" }
                        }
                    }

                    $saveAc = [ordered]@{ provider = $existingProv; apiKey = $existingKey; bestModel = $bestModel; updatedAt = (Get-Date).ToUniversalTime().ToString("o") }
                    [System.IO.File]::WriteAllText($AiConfigFile, (Convert-ToJsonSafe $saveAc), (New-Object System.Text.UTF8Encoding($false)))
                    $masked = if ($existingKey.Length -gt 8) { $existingKey.Substring(0, 4) + "..." + $existingKey.Substring($existingKey.Length - 4) } elseif ($existingKey.Length -gt 0) { "****" } else { "" }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{
                        ok           = $true
                        provider     = $existingProv
                        hasServerKey = ($existingKey.Length -gt 0)
                        maskedKey    = $masked
                        verified     = $verifiedOk
                        bestModel    = $bestModel
                        verifyError  = $verifyErr
                    })))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/ai-extract" -and $Method -eq "POST") {
                try {
                    $savedKey = ""
                    if (Test-Path $AiConfigFile -PathType Leaf) {
                        try {
                            $ac = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($AiConfigFile, [System.Text.Encoding]::UTF8))
                            if ($null -ne $ac -and $ac.ContainsKey("apiKey") -and $ac["apiKey"]) { $savedKey = [string]$ac["apiKey"] }
                        } catch {}
                    }
                    $Payload = $null
                    if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                    }
                    $useKey = if ($null -ne $Payload -and $Payload.ContainsKey("apiKey") -and ([string]$Payload["apiKey"]).Trim().Length -gt 0) { ([string]$Payload["apiKey"]).Trim() } else { $savedKey }
                    $isGemKey = (-not [string]::IsNullOrWhiteSpace($useKey)) -and (-not $useKey.StartsWith("sk-")) -and (-not $useKey.StartsWith("gsk_"))
                    if (-not $isGemKey) {
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; noKey = $true }))
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                        continue
                    }
                    $mimeT = if ($Payload.ContainsKey("mimeType") -and $Payload["mimeType"]) { [string]$Payload["mimeType"] } else { "image/jpeg" }
                    $b64D = if ($Payload.ContainsKey("base64Data")) { [string]$Payload["base64Data"] } else { "" }
                    $extPrompt = "Trích xuất đầy đủ, rõ ràng và chính xác toàn bộ nội dung văn bản, kịch bản sale, bảng giá hoặc kiến thức quan trọng trong tài liệu/hình ảnh này. Giữ nguyên ngôn ngữ gốc, đi thẳng vào nội dung chính, không bình luận thừa."

                    $extBody = [ordered]@{
                        contents = @(
                            @{
                                role  = "user"
                                parts = @(
                                    @{ text = $extPrompt },
                                    @{ inline_data = @{ mime_type = $mimeT; data = $b64D } }
                                )
                            }
                        )
                        generationConfig = @{ temperature = 0.2; maxOutputTokens = 4096 }
                    }
                    $extText = ""
                    $usedM = ""
                    $extBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $extBody))
                    foreach ($mName in @("gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-2.5-flash", "gemini-2.5-pro")) {
                        try {
                            $u = "https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent?key=" + [uri]::EscapeDataString($useKey)
                            $r = Invoke-RestMethod -Uri $u -Method POST -ContentType "application/json; charset=utf-8" -Body $extBytes -TimeoutSec 35
                            if ($null -ne $r -and $r.candidates -and $r.candidates.Count -gt 0) {
                                $extText = ($r.candidates[0].content.parts | ForEach-Object { $_.text }) -join ""
                                if (-not [string]::IsNullOrWhiteSpace($extText)) {
                                    $usedM = $mName
                                    break
                                }
                            }
                        } catch {}
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{ ok = (-not [string]::IsNullOrWhiteSpace($extText)); text = $extText; modelUsed = $usedM })))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/call-audio") {
                $CallAudioDir = Join-Path $DataDir "call-audio"
                if (-not (Test-Path $CallAudioDir -PathType Container)) {
                    New-Item -ItemType Directory -Path $CallAudioDir -Force | Out-Null
                }
                if ($Method -eq "POST") {
                    try {
                        $Payload = $null
                        if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                            $BodyBytes = New-Object byte[] $ContentLen
                            [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                            $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                        }
                        if ($null -eq $Payload -or -not $Payload.ContainsKey("base64Audio") -or -not $Payload["base64Audio"]) {
                            throw "Missing base64Audio"
                        }
                        $rawId = if ($Payload.ContainsKey("recId") -and $Payload["recId"]) { ([string]$Payload["recId"]) -replace '[^a-zA-Z0-9_-]', '' } else { "rec_" + [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
                        $mimeClean = if ($Payload.ContainsKey("mimeType") -and $Payload["mimeType"]) { (([string]$Payload["mimeType"]).Split(';')[0]).Trim().ToLower() } else { "audio/webm" }
                        $ext = switch ($mimeClean) {
                            "audio/ogg"  { "ogg" }
                            "audio/mpeg" { "mp3" }
                            "audio/mp3"  { "mp3" }
                            "audio/mp4"  { "m4a" }
                            "audio/x-m4a"{ "m4a" }
                            "audio/wav"  { "wav" }
                            default      { "webm" }
                        }
                        $b64 = [string]$Payload["base64Audio"]
                        if ($b64.Contains(",")) { $b64 = $b64.Substring($b64.IndexOf(",") + 1) }
                        $bin = [Convert]::FromBase64String($b64)
                        $safeFile = $rawId + "." + $ext
                        [System.IO.File]::WriteAllBytes((Join-Path $CallAudioDir $safeFile), $bin)
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{
                            ok        = $true
                            fileName  = $safeFile
                            sizeBytes = $bin.Length
                            streamUrl = "/api/call-audio?file=" + [uri]::EscapeDataString($safeFile)
                        })))
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                    } catch {
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                        Send-Response -Stream $Stream -Code 400 -Text "Bad Request" -Type "application/json; charset=utf-8" -Bytes $Resp
                    }
                    continue
                }
                if ($Method -eq "GET") {
                    $fileReq = ""
                    if ($RawTarget -match '[?&]file=([^&]+)') {
                        $fileReq = [System.IO.Path]::GetFileName([uri]::UnescapeDataString($Matches[1]))
                    }
                    $fp = Join-Path $CallAudioDir $fileReq
                    if (-not ($fileReq -match '^[a-zA-Z0-9_-]{3,80}\.(webm|ogg|mp3|m4a|wav|mp4)$') -or -not (Test-Path $fp -PathType Leaf)) {
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes('{"ok":false}')
                        Send-Response -Stream $Stream -Code 404 -Text "Not Found" -Type "application/json; charset=utf-8" -Bytes $Resp
                        continue
                    }
                    $ext = [System.IO.Path]::GetExtension($fp).TrimStart('.').ToLower()
                    $ct = switch ($ext) {
                        "ogg" { "audio/ogg" }
                        "mp3" { "audio/mpeg" }
                        "m4a" { "audio/mp4" }
                        "mp4" { "audio/mp4" }
                        "wav" { "audio/wav" }
                        default { "audio/webm" }
                    }
                    $audioBytes = [System.IO.File]::ReadAllBytes($fp)
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type $ct -Bytes $audioBytes
                    continue
                }
            }

            if ($PathOnly -eq "/api/ai-call-analyze" -and $Method -eq "POST") {
                try {
                    $savedKey = ""
                    if (Test-Path $AiConfigFile -PathType Leaf) {
                        try {
                            $ac = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($AiConfigFile, [System.Text.Encoding]::UTF8))
                            if ($null -ne $ac -and $ac.ContainsKey("apiKey") -and $ac["apiKey"]) { $savedKey = [string]$ac["apiKey"] }
                        } catch {}
                    }
                    $Payload = $null
                    if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                    }
                    $useKey = if ($null -ne $Payload -and $Payload.ContainsKey("apiKey") -and ([string]$Payload["apiKey"]).Trim().Length -gt 0) { ([string]$Payload["apiKey"]).Trim() } else { $savedKey }
                    $isGemKey = (-not [string]::IsNullOrWhiteSpace($useKey)) -and (-not $useKey.StartsWith("sk-")) -and (-not $useKey.StartsWith("gsk_"))
                    if (-not $isGemKey) {
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; noKey = $true }))
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                        continue
                    }
                    $mimeT = if ($Payload.ContainsKey("mimeType") -and $Payload["mimeType"]) { (([string]$Payload["mimeType"]).Split(';')[0]).Trim().ToLower() } else { "audio/webm" }
                    if ($mimeT -eq "video/webm" -or [string]::IsNullOrWhiteSpace($mimeT)) { $mimeT = "audio/webm" }
                    $b64A = if ($Payload.ContainsKey("base64Audio")) { [string]$Payload["base64Audio"] } else { "" }
                    if ($b64A.Contains(",")) { $b64A = $b64A.Substring($b64A.IndexOf(",") + 1) }
                    $promptTxt = if ($Payload.ContainsKey("prompt")) { [string]$Payload["prompt"] } else { "" }
                    $partsArr = New-Object System.Collections.ArrayList
                    [void]$partsArr.Add(@{ text = $promptTxt })
                    if (-not [string]::IsNullOrWhiteSpace($b64A)) {
                        [void]$partsArr.Add(@{ inline_data = @{ mime_type = $mimeT; data = $b64A } })
                    }
                    $anBody = [ordered]@{
                        contents = @( @{ role = "user"; parts = [object[]]$partsArr.ToArray() } )
                        generationConfig = @{ temperature = 0.1; maxOutputTokens = 4096; responseMimeType = "application/json" }
                    }
                    $anBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $anBody))
                    $rawText = ""
                    $usedM = ""
                    foreach ($mName in @("gemini-2.5-flash", "gemini-2.0-flash", "gemini-2.5-pro")) {
                        try {
                            $u = "https://generativelanguage.googleapis.com/v1beta/models/${mName}:generateContent?key=" + [uri]::EscapeDataString($useKey)
                            $r = Invoke-RestMethod -Uri $u -Method POST -ContentType "application/json; charset=utf-8" -Body $anBytes -TimeoutSec 55
                            if ($null -ne $r -and $r.candidates -and $r.candidates.Count -gt 0) {
                                $rawText = (($r.candidates[0].content.parts | Where-Object { -not $_.thought } | ForEach-Object { $_.text }) -join "").Trim()
                                if ([string]::IsNullOrWhiteSpace($rawText)) {
                                    $rawText = (($r.candidates[0].content.parts | ForEach-Object { $_.text }) -join "").Trim()
                                }
                                if (-not [string]::IsNullOrWhiteSpace($rawText)) { $usedM = $mName; break }
                            }
                        } catch {}
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{ ok = (-not [string]::IsNullOrWhiteSpace($rawText)); rawJson = $rawText; modelUsed = $usedM })))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/ai-chat" -and $Method -eq "POST") {
                try {
                    $savedKey = ""
                    $savedProv = "gemini_ultra"
                    if (Test-Path $AiConfigFile -PathType Leaf) {
                        try {
                            $ac = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($AiConfigFile, [System.Text.Encoding]::UTF8))
                            if ($null -ne $ac) {
                                if ($ac.ContainsKey("provider") -and $ac["provider"]) { $savedProv = [string]$ac["provider"] }
                                if ($ac.ContainsKey("apiKey") -and $ac["apiKey"]) { $savedKey = [string]$ac["apiKey"] }
                            }
                        } catch {}
                    }
                    $Payload = $null
                    if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                    }
                    $prov = if ($null -ne $Payload -and $Payload.ContainsKey("provider") -and $Payload["provider"]) { [string]$Payload["provider"] } else { $savedProv }
                    $useKey = if ($null -ne $Payload -and $Payload.ContainsKey("apiKey") -and ([string]$Payload["apiKey"]).Trim().Length -gt 0) { ([string]$Payload["apiKey"]).Trim() } else { $savedKey }

                    if ([string]::IsNullOrWhiteSpace($useKey) -or $prov -eq "builtin") {
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; noKey = $true }))
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                        continue
                    }

                    $sysPrompt = if ($Payload.ContainsKey("systemPrompt")) { [string]$Payload["systemPrompt"] } else { "" }
                    $rawMsgs = if ($Payload.ContainsKey("messages") -and $null -ne $Payload["messages"]) { $Payload["messages"] } else { @() }
                    $looksGem = (-not $useKey.StartsWith("sk-")) -and (-not $useKey.StartsWith("gsk_"))
                    $isGemini = ($prov -ne "openai") -and (($prov -like "gemini*") -or $looksGem)
                    $replyText = ""
                    $usedModel = ""
                    $lastErrMsg = ""

                    if ($isGemini) {
                        # Chuẩn hóa hội thoại đa lượt cho Gemini: bắt đầu bằng 'user' và gộp các lượt cùng vai trò liên tiếp
                        $contentsArr = New-Object System.Collections.ArrayList
                        foreach ($m in $rawMsgs) {
                            $mText = ([string]$m["content"]).Trim()
                            if ([string]::IsNullOrWhiteSpace($mText)) { continue }
                            $rRole = if ([string]$m["role"] -eq "assistant" -or [string]$m["role"] -eq "model") { "model" } else { "user" }
                            if ($contentsArr.Count -eq 0 -and $rRole -eq "model") { continue }
                            if ($contentsArr.Count -gt 0 -and $contentsArr[$contentsArr.Count - 1]["role"] -eq $rRole) {
                                $prevTxt = [string]$contentsArr[$contentsArr.Count - 1]["parts"][0]["text"]
                                $contentsArr[$contentsArr.Count - 1]["parts"][0]["text"] = ($prevTxt + "`n`n" + $mText)
                            } else {
                                [void]$contentsArr.Add(@{ role = $rRole; parts = @( @{ text = $mText } ) })
                            }
                        }
                        if ($contentsArr.Count -eq 0) {
                            [void]$contentsArr.Add(@{ role = "user"; parts = @( @{ text = "Xin chào" } ) })
                        }

                        $gemBody = [ordered]@{
                            systemInstruction = @{ parts = @( @{ text = $sysPrompt } ) }
                            contents          = [object[]]$contentsArr.ToArray()
                            generationConfig  = @{ temperature = 0.7; maxOutputTokens = 4096 }
                        }
                        $modelCascade = if ($prov -eq "gemini_flash") {
                            @("gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-3.1-flash-lite", "gemini-2.5-flash", "gemini-2.5-pro")
                        } else {
                            @("gemini-3-flash-preview", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite", "gemini-2.5-pro", "gemini-2.5-flash")
                        }
                        $bodyBytesUtf8 = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $gemBody))
                        foreach ($mCandidate in $modelCascade) {
                            try {
                                $gemUri = "https://generativelanguage.googleapis.com/v1beta/models/${mCandidate}:generateContent?key=" + [uri]::EscapeDataString($useKey)
                                $gemRes = Invoke-RestMethod -Uri $gemUri -Method POST -ContentType "application/json; charset=utf-8" -Body $bodyBytesUtf8 -TimeoutSec 35
                                if ($null -ne $gemRes -and $gemRes.candidates -and $gemRes.candidates.Count -gt 0) {
                                    $replyText = (($gemRes.candidates[0].content.parts | Where-Object { -not $_.thought } | ForEach-Object { $_.text }) -join "").Trim()
                                    if ([string]::IsNullOrWhiteSpace($replyText)) {
                                        $replyText = (($gemRes.candidates[0].content.parts | ForEach-Object { $_.text }) -join "").Trim()
                                    }
                                    if (-not [string]::IsNullOrWhiteSpace($replyText)) {
                                        $usedModel = $mCandidate
                                        break
                                    }
                                }
                            } catch {
                                $lastErrMsg = $_.Exception.Message
                            }
                        }
                    } else {
                        $isGroq = $useKey.StartsWith("gsk_")
                        $oaUri = if ($isGroq) { "https://api.groq.com/openai/v1/chat/completions" } else { "https://api.openai.com/v1/chat/completions" }
                        $oaModel = if ($isGroq) { "llama-3.3-70b-versatile" } else { "gpt-4o-mini" }
                        $oaMsgs = New-Object System.Collections.ArrayList
                        [void]$oaMsgs.Add(@{ role = "system"; content = $sysPrompt })
                        foreach ($m in $rawMsgs) {
                            [void]$oaMsgs.Add(@{ role = [string]$m["role"]; content = [string]$m["content"] })
                        }
                        $oaBody = [ordered]@{ model = $oaModel; temperature = 0.7; messages = [object[]]$oaMsgs.ToArray() }
                        $oaHeaders = @{ Authorization = "Bearer $useKey" }
                        $oaRes = Invoke-RestMethod -Uri $oaUri -Method POST -Headers $oaHeaders -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $oaBody))) -TimeoutSec 28
                        if ($null -ne $oaRes -and $oaRes.choices -and $oaRes.choices.Count -gt 0) {
                            $replyText = [string]$oaRes.choices[0].message.content
                            $usedModel = $oaModel
                        }
                    }

                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{
                        ok        = ([string]::IsNullOrWhiteSpace($replyText) -eq $false)
                        reply     = $replyText
                        modelUsed = $usedModel
                        error     = if ([string]::IsNullOrWhiteSpace($replyText)) { $lastErrMsg } else { "" }
                    })))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if (($PathOnly -eq "/api/web-grounding" -or $PathOnly -eq "/api/ai-competitor-audit") -and $Method -eq "POST") {
                try {
                    $Payload = $null
                    if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                    }
                    $salonName = if ($null -ne $Payload -and $Payload.ContainsKey("salonName")) { ([string]$Payload["salonName"]).Trim() } else { "" }
                    $zipcode = if ($null -ne $Payload -and $Payload.ContainsKey("zipcode")) { (([string]$Payload["zipcode"]) -replace '\D','').Trim() } else { "" }
                    if ($zipcode.Length -gt 5) { $zipcode = $zipcode.Substring(0, 5) }
                    $cityState = if ($null -ne $Payload -and $Payload.ContainsKey("cityState")) { ([string]$Payload["cityState"]).Trim() } else { "" }
                    $preferTier = if ($null -ne $Payload -and $Payload.ContainsKey("modelTier") -and $Payload["modelTier"]) { [string]$Payload["modelTier"] } else { "ultra_pro" }

                    $loc = (($cityState + " " + $zipcode) -replace '\s+',' ').Trim()
                    $ua = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
                    $queries = @(
                        @{ tag = "HO SO & REVIEW TIEM MUC TIEU"; q = "`"$salonName`" $loc nail salon reviews rating address phone website" },
                        @{ tag = "DOI CHIEU BIRDEYE / GOOGLE / YELP / CHAMBER"; q = "`"$salonName`" $zipcode birdeye OR chamberofcommerce OR bestprosintown OR yelp reviews rating" },
                        @{ tag = "DOI THU TIEM NAIL CUNG ZIPCODE (RESULTS NEAR)"; q = $(if ($zipcode) { "nail salon near $zipcode reviews" } else { "best nail salons $loc reviews rating address" }) }
                    )

                    $evidenceBlocks = New-Object System.Collections.ArrayList
                    $sourcesList = New-Object System.Collections.ArrayList
                    $seenUrls = @{}

                    foreach ($qObj in $queries) {
                        $wRes = $null
                        for ($att = 1; $att -le 2 -and $null -eq $wRes; $att++) {
                            try {
                                $sUrl = "https://search.yahoo.com/search?p=" + [uri]::EscapeDataString($qObj.q.Trim())
                                $wRes = Invoke-WebRequest -Uri $sUrl -UserAgent $ua -UseBasicParsing -TimeoutSec 8
                            } catch { Start-Sleep -Milliseconds 900 }
                        }
                        try {
                            if ($null -ne $wRes -and $wRes.StatusCode -ge 200 -and $wRes.StatusCode -lt 400 -and $wRes.Content) {
                                $rawHtml = [string]$wRes.Content
                                $ruHits = [regex]::Matches($rawHtml, '/RU=(https?%3[aA]%2[fF]%2[fF][^/"''&]+)')
                                foreach ($rm in $ruHits) {
                                    $decU = [uri]::UnescapeDataString($rm.Groups[1].Value)
                                    try {
                                        $uHost = ([uri]$decU).Host.ToLowerInvariant()
                                        if ($uHost -and $uHost -notmatch 'yahoo\.|bing\.|gemini\.' -and -not $seenUrls.ContainsKey($decU) -and $sourcesList.Count -lt 8) {
                                            $seenUrls[$decU] = $true
                                            [void]$sourcesList.Add(@{ title = ($uHost -replace '^www\.',''); url = $decU })
                                        }
                                    } catch {}
                                }
                                $cl = $rawHtml -replace '(?is)<script[\s\S]*?</script>',' ' -replace '(?is)<style[\s\S]*?</style>',' ' -replace '<[^>]+>',' '
                                $cl = [System.Net.WebUtility]::HtmlDecode($cl)
                                $cl = ($cl -replace '\s+',' ').Trim()
                                $idxNear = $cl.IndexOf("Results near")
                                $idxSr = $cl.IndexOf("Search Results")
                                if ($qObj.tag -like "*RESULTS NEAR*" -and $idxNear -ge 0) { $cl = $cl.Substring($idxNear) }
                                elseif ($idxSr -gt 0) { $cl = $cl.Substring($idxSr) }
                                elseif ($idxNear -gt 0) { $cl = $cl.Substring($idxNear) }
                                elseif ($cl.Length -gt 750) { $cl = $cl.Substring(700) }
                                if ($cl.Length -gt 3400) { $cl = $cl.Substring(0, 3400) }
                                if ($cl.Length -gt 40) {
                                    [void]$evidenceBlocks.Add("=== [" + $qObj.tag + "] ===`n" + $cl)
                                }
                            }
                        } catch {}
                    }

                    $evidenceText = ($evidenceBlocks -join "`n`n").Trim()

                    if ($PathOnly -eq "/api/web-grounding") {
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{
                            ok           = ($evidenceText.Length -gt 0)
                            evidenceText = $evidenceText
                            sources      = [object[]]$sourcesList.ToArray()
                        })))
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                        continue
                    }

                    # /api/ai-competitor-audit -> Gọi Gemini Ultra/Pro trước + Live Web Evidence chống ảo giác 100%
                    $savedKey = ""
                    if (Test-Path $AiConfigFile -PathType Leaf) {
                        try {
                            $ac = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($AiConfigFile, [System.Text.Encoding]::UTF8))
                            if ($null -ne $ac -and $ac.ContainsKey("apiKey") -and $ac["apiKey"]) { $savedKey = [string]$ac["apiKey"] }
                        } catch {}
                    }
                    $useKey = if ($null -ne $Payload -and $Payload.ContainsKey("apiKey") -and ([string]$Payload["apiKey"]).Trim().Length -gt 0) { ([string]$Payload["apiKey"]).Trim() } else { $savedKey }
                    if ([string]::IsNullOrWhiteSpace($useKey)) {
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; noKey = $true }))
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                        continue
                    }

                    $customPrompt = if ($null -ne $Payload -and $Payload.ContainsKey("prompt") -and $Payload["prompt"]) { [string]$Payload["prompt"] } else { "" }
                    $fullPrompt = $customPrompt + "`n`nQUY TAC CHONG SAI SO LIEU TUYET DOI:`n1. CHI su dung dung dia chi (kem dung Suite/Unit), so dien thoai, diem sao, so luong review va ten cac tiem doi thu CO THAT trong du lieu tra cuu truc tuyen duoi day.`n2. Khi tiem co nhieu nguon review (Google/ChamberOfCommerce/BestPros, Birdeye, Yelp), uu tien lay con so Google Reviews / Birdeye chinh xac cua dung dia chi do (KHONG nham sang chi nhanh thanh pho khac!) va ghi ro chi tiet cac nguon vao truong data_source_note.`n3. Danh sach competitors BAT BUOC lay tu khoi [DOI THU TIEM NAIL CUNG ZIPCODE (RESULTS NEAR)] (dung ten, sao, so review, dia chi that), uu tien tiem co dia chi cung Zipcode; KHONG dua chinh tiem muc tieu vao danh sach doi thu.`n4. TUYET DOI KHONG tu bia hay doan mo so lieu tu tri nho cu.`n`nDU LIEU WEB & DANH BA THUC TE VUA QUET TRUC TUYEN:`n" + $evidenceText

                    $modelsOrder = if ($preferTier -eq "flash_fast") {
                        @("gemini-3-flash-preview", "gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-pro-preview", "gemini-2.5-pro")
                    } else {
                        @("gemini-3.1-pro-preview", "gemini-pro-latest", "gemini-2.5-pro", "gemini-3-flash-preview", "gemini-2.5-flash", "gemini-3.5-flash-lite", "gemini-3.1-flash-lite")
                    }

                    $rawText = ""
                    $usedModel = ""
                    $usedNativeSearch = $false

                    # Thử native google_search trên Pro/Ultra trước (nếu Key bật Billing Tier 1)
                    foreach ($mCand in ($modelsOrder | Select-Object -First 3)) {
                        try {
                            $gUri = "https://generativelanguage.googleapis.com/v1beta/models/${mCand}:generateContent?key=" + [uri]::EscapeDataString($useKey)
                            $gBody = [ordered]@{
                                contents         = @( @{ role = "user"; parts = @( @{ text = $fullPrompt } ) } )
                                tools            = @( @{ google_search = @{} } )
                                generationConfig = @{ temperature = 0.05; maxOutputTokens = 4096 }
                            }
                            $gRes = Invoke-RestMethod -Uri $gUri -Method POST -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $gBody))) -TimeoutSec 30
                            if ($null -ne $gRes -and $gRes.candidates -and $gRes.candidates.Count -gt 0) {
                                $rawText = (($gRes.candidates[0].content.parts | Where-Object { -not $_.thought } | ForEach-Object { $_.text }) -join "").Trim()
                                if ($gRes.candidates[0].groundingMetadata -and $gRes.candidates[0].groundingMetadata.groundingChunks) {
                                    foreach ($gc in $gRes.candidates[0].groundingMetadata.groundingChunks) {
                                        if ($gc.web -and $gc.web.uri -and -not $seenUrls.ContainsKey([string]$gc.web.uri)) {
                                            $seenUrls[[string]$gc.web.uri] = $true
                                            $sourcesList.Insert(0, @{ title = [string]$gc.web.title; url = [string]$gc.web.uri })
                                            $usedNativeSearch = $true
                                        }
                                    }
                                }
                                if ($rawText) { $usedModel = $mCand; break }
                            }
                        } catch {}
                    }

                    # Nếu Key Free Tier bị 429 ở native google_search -> phân tích trên dữ liệu Live Web Evidence thực tế vừa quét!
                    if ([string]::IsNullOrWhiteSpace($rawText)) {
                        foreach ($mCand in $modelsOrder) {
                            try {
                                $gUri = "https://generativelanguage.googleapis.com/v1beta/models/${mCand}:generateContent?key=" + [uri]::EscapeDataString($useKey)
                                $gBody = [ordered]@{
                                    contents         = @( @{ role = "user"; parts = @( @{ text = $fullPrompt } ) } )
                                    generationConfig = @{ temperature = 0.05; maxOutputTokens = 4096 }
                                }
                                $gRes = Invoke-RestMethod -Uri $gUri -Method POST -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $gBody))) -TimeoutSec 35
                                if ($null -ne $gRes -and $gRes.candidates -and $gRes.candidates.Count -gt 0) {
                                    $rawText = (($gRes.candidates[0].content.parts | Where-Object { -not $_.thought } | ForEach-Object { $_.text }) -join "").Trim()
                                    if ($rawText) { $usedModel = $mCand; break }
                                }
                            } catch {}
                        }
                    }

                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{
                        ok         = (-not [string]::IsNullOrWhiteSpace($rawText))
                        rawJson    = $rawText
                        modelUsed  = $usedModel
                        grounded   = ($usedNativeSearch -or ($evidenceText.Length -gt 0))
                        groundMode = if ($usedNativeSearch) { "google_search_native" } elseif ($evidenceText.Length -gt 0) { "live_web_verified" } else { "none" }
                        sources    = [object[]]($sourcesList | Select-Object -First 6)
                        evidenceText = $evidenceText
                    })))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/sale-sms-templates" -and ($Method -eq "GET" -or $Method -eq "POST")) {
                try {
                    if ($Method -eq "POST" -and $ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $BodyText = [System.Text.Encoding]::UTF8.GetString($BodyBytes)
                        $Payload = $JsonSer.DeserializeObject($BodyText)
                        if ($null -ne $Payload -and $Payload.ContainsKey("templates")) {
                            $SaveObj = [ordered]@{
                                updatedAt  = (Get-Date).ToUniversalTime().ToString("o")
                                templates  = @($Payload["templates"])
                                deletedIds = if ($Payload.ContainsKey("deletedIds") -and $null -ne $Payload["deletedIds"]) { $Payload["deletedIds"] } else { @{} }
                            }
                            [System.IO.File]::WriteAllText($SaleSmsTplFile, (Convert-ToJsonSafe $SaveObj), (New-Object System.Text.UTF8Encoding($false)))
                        }
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $true }))
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                        continue
                    }

                    $tplList = @()
                    $delObj = @{}
                    if (Test-Path $SaleSmsTplFile -PathType Leaf) {
                        $dec = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($SaleSmsTplFile, [System.Text.Encoding]::UTF8))
                        if ($null -ne $dec) {
                            if ($dec.ContainsKey("templates") -and $null -ne $dec["templates"]) { $tplList = @($dec["templates"]) }
                            if ($dec.ContainsKey("deletedIds") -and $null -ne $dec["deletedIds"]) { $delObj = $dec["deletedIds"] }
                        }
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{ ok = $true; templates = $tplList; deletedIds = $delObj })))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/media" -and $Method -eq "GET") {
                try {
                    $mState = Get-MediaLibraryState
                    $mOut = [ordered]@{
                        ok      = $true
                        folders = @($mState.folders)
                        items   = @($mState.items)
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $mOut))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/media" -and $Method -eq "POST") {
                try {
                    if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $BodyText = [System.Text.Encoding]::UTF8.GetString($BodyBytes)
                        $Payload = $JsonSer.DeserializeObject($BodyText)
                        if ($null -ne $Payload) {
                            $mState = Get-MediaLibraryState
                            $foldersArr = New-Object System.Collections.ArrayList
                            foreach ($f in $mState.folders) { [void]$foldersArr.Add($f) }
                            $itemsArr = New-Object System.Collections.ArrayList
                            foreach ($it in $mState.items) { [void]$itemsArr.Add($it) }

                            $op = if ($Payload.ContainsKey("op")) { [string]$Payload["op"] } else { "" }
                            if ($op -eq "save_folder" -and $Payload.ContainsKey("folder")) {
                                $nf = $Payload["folder"]
                                $foundIdx = -1
                                for ($k = 0; $k -lt $foldersArr.Count; $k++) {
                                    if ($foldersArr[$k]["id"] -eq $nf["id"]) { $foundIdx = $k; break }
                                }
                                if ($foundIdx -ge 0) { $foldersArr[$foundIdx] = $nf } else { [void]$foldersArr.Add($nf) }
                            } elseif ($op -eq "delete_folder" -and $Payload.ContainsKey("folderId")) {
                                $delFid = [string]$Payload["folderId"]
                                $fbFid = if ($Payload.ContainsKey("fallbackFolderId")) { [string]$Payload["fallbackFolderId"] } else { "" }
                                for ($k = $foldersArr.Count - 1; $k -ge 0; $k--) {
                                    if ($foldersArr[$k]["id"] -eq $delFid) { $foldersArr.RemoveAt($k) }
                                }
                                for ($k = 0; $k -lt $itemsArr.Count; $k++) {
                                    if ($itemsArr[$k]["folderId"] -eq $delFid) { $itemsArr[$k]["folderId"] = $fbFid }
                                }
                            } elseif ($op -eq "save_item" -and $Payload.ContainsKey("item")) {
                                $ni = $Payload["item"]
                                $foundIdx = -1
                                for ($k = 0; $k -lt $itemsArr.Count; $k++) {
                                    if ($itemsArr[$k]["id"] -eq $ni["id"]) { $foundIdx = $k; break }
                                }
                                if ($foundIdx -ge 0) { $itemsArr[$foundIdx] = $ni } else { $itemsArr.Insert(0, $ni) }
                            } elseif ($op -eq "delete_item" -and $Payload.ContainsKey("itemId")) {
                                $delIid = [string]$Payload["itemId"]
                                for ($k = $itemsArr.Count - 1; $k -ge 0; $k--) {
                                    if ($itemsArr[$k]["id"] -eq $delIid) { $itemsArr.RemoveAt($k) }
                                }
                            }

                            Save-MediaLibraryState @{
                                folders = [object[]]$foldersArr.ToArray()
                                items   = [object[]]$itemsArr.ToArray()
                            }
                        }
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $true }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/mail-inbox" -and $Method -eq "GET") {
                $fld = "INBOX"
                if ($QueryStr -match 'folder=([^&]+)') {
                    $fld = [System.Uri]::UnescapeDataString($Matches[1])
                }
                $BoxRes = Get-HostingerImapFolderList -Folder $fld -Limit 15
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $BoxRes))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/mail-track-open" -and $Method -eq "GET") {
                $EmailTrackFile = Join-Path $DataDir "email-tracking.json"
                $tid = ""
                if ($RawUrl -match '[?&]tid=([a-zA-Z0-9_-]+)') { $tid = $Matches[1] }
                if ($tid) {
                    try {
                        $tSt = @{ revision = 1; messages = @{}; events = @() }
                        if (Test-Path $EmailTrackFile -PathType Leaf) {
                            $d = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($EmailTrackFile, [System.Text.Encoding]::UTF8))
                            if ($null -ne $d) { $tSt = $d }
                        }
                        if ($tSt["messages"].ContainsKey($tid)) {
                            $mObj = $tSt["messages"][$tid]
                            $nowIso = (Get-Date).ToUniversalTime().ToString("o")
                            $mObj["openCount"] = ([int]$mObj["openCount"]) + 1
                            if (-not $mObj["firstOpenedAt"]) { $mObj["firstOpenedAt"] = $nowIso }
                            $mObj["lastOpenedAt"] = $nowIso
                            $nextRev = ([int]$tSt["revision"]) + 1
                            $tSt["revision"] = $nextRev
                            $evList = New-Object System.Collections.ArrayList
                            foreach ($eItem in $tSt["events"]) { [void]$evList.Add($eItem) }
                            [void]$evList.Add(@{ rev = $nextRev; type = "open"; tid = $tid; leadId = [string]$mObj["leadId"]; salonName = [string]$mObj["salonName"]; to = [string]$mObj["to"]; subject = [string]$mObj["subject"]; openCount = $mObj["openCount"]; at = $nowIso })
                            $tSt["events"] = [object[]]$evList.ToArray()
                            [System.IO.File]::WriteAllText($EmailTrackFile, (Convert-ToJsonSafe $tSt), (New-Object System.Text.UTF8Encoding($false)))
                        }
                    } catch {}
                }
                $gifBytes = [Convert]::FromBase64String("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "image/gif" -Bytes $gifBytes
                continue
            }

            if ($PathOnly -eq "/api/mail-tracking-feed") {
                $EmailTrackFile = Join-Path $DataDir "email-tracking.json"
                $tSt = @{ revision = 1; messages = @{}; events = @() }
                if (Test-Path $EmailTrackFile -PathType Leaf) {
                    try {
                        $d = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($EmailTrackFile, [System.Text.Encoding]::UTF8))
                        if ($null -ne $d) { $tSt = $d }
                    } catch {}
                }
                if ($Method -eq "POST") {
                    try {
                        $Payload = $null
                        if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                            $BodyBytes = New-Object byte[] $ContentLen
                            [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                            $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                        }
                        if ($null -ne $Payload -and [string]$Payload["op"] -eq "simulate_event") {
                            $evType = if ([string]$Payload["eventType"] -eq "click") { "click" } else { "open" }
                            $tid = if ($Payload.ContainsKey("tid") -and $Payload["tid"]) { [string]$Payload["tid"] } else { "trk_sim_" + [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() }
                            $nowIso = (Get-Date).ToUniversalTime().ToString("o")
                            if (-not $tSt["messages"].ContainsKey($tid)) {
                                $tSt["messages"][$tid] = @{
                                    trackId    = $tid
                                    leadId     = [string]$Payload["leadId"]
                                    salonName  = if ($Payload["salonName"]) { [string]$Payload["salonName"] } else { "Tiệm Nail Khách Hàng" }
                                    to         = if ($Payload["to"]) { [string]$Payload["to"] } else { "owner@nailsalon.com" }
                                    subject    = if ($Payload["subject"]) { [string]$Payload["subject"] } else { "Bảng giá & Hóa đơn Simple Marketing US" }
                                    by         = if ($Payload["by"]) { [string]$Payload["by"] } else { "Leon" }
                                    sentAt     = $nowIso
                                    openCount  = 0
                                    clickCount = 0
                                }
                            }
                            $mObj = $tSt["messages"][$tid]
                            if ($evType -eq "click") {
                                $mObj["clickCount"] = ([int]$mObj["clickCount"]) + 1
                                $mObj["lastClickedAt"] = $nowIso
                            } else {
                                $mObj["openCount"] = ([int]$mObj["openCount"]) + 1
                                $mObj["lastOpenedAt"] = $nowIso
                            }
                            $nextRev = ([int]$tSt["revision"]) + 1
                            $tSt["revision"] = $nextRev
                            $evList = New-Object System.Collections.ArrayList
                            foreach ($eItem in $tSt["events"]) { [void]$evList.Add($eItem) }
                            [void]$evList.Add(@{
                                rev        = $nextRev
                                type       = $evType
                                tid        = $tid
                                leadId     = [string]$mObj["leadId"]
                                salonName  = [string]$mObj["salonName"]
                                to         = [string]$mObj["to"]
                                subject    = [string]$mObj["subject"]
                                url        = if ($Payload["url"]) { [string]$Payload["url"] } else { "https://simplemarketingus.com/invoice" }
                                openCount  = [int]$mObj["openCount"]
                                clickCount = [int]$mObj["clickCount"]
                                at         = $nowIso
                            })
                            $tSt["events"] = [object[]]$evList.ToArray()
                            [System.IO.File]::WriteAllText($EmailTrackFile, (Convert-ToJsonSafe $tSt), (New-Object System.Text.UTF8Encoding($false)))
                        } elseif ($null -ne $Payload -and [string]$Payload["op"] -eq "register_sent") {
                            $tid = [string]$Payload["trackId"]
                            if ($tid) {
                                $tSt["messages"][$tid] = @{
                                    trackId    = $tid
                                    leadId     = [string]$Payload["leadId"]
                                    salonName  = [string]$Payload["salonName"]
                                    to         = [string]$Payload["to"]
                                    subject    = [string]$Payload["subject"]
                                    by         = [string]$Payload["by"]
                                    sentAt     = (Get-Date).ToUniversalTime().ToString("o")
                                    openCount  = 0
                                    clickCount = 0
                                }
                                $tSt["revision"] = ([int]$tSt["revision"]) + 1
                                [System.IO.File]::WriteAllText($EmailTrackFile, (Convert-ToJsonSafe $tSt), (New-Object System.Text.UTF8Encoding($false)))
                            }
                        }
                    } catch {}
                }
                $sinceRev = 0
                if ($RawUrl -match '[?&]since=(\d+)') { $sinceRev = [int]$Matches[1] }
                $newEvs = @($tSt["events"] | Where-Object { ([int]$_["rev"]) -gt $sinceRev })
                $msgArr = @($tSt["messages"].Values)
                [Array]::Reverse($msgArr)
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{
                    ok       = $true
                    revision = [int]$tSt["revision"]
                    events   = $newEvs
                    messages = $msgArr
                })))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/commission-settings") {
                $CommFile = Join-Path $DataDir "commission-settings.json"
                $defComm = [ordered]@{
                    defaultRatePct    = 10
                    monthlyGoalUsd    = 1000
                    repRates          = @{}
                    manualAdjustments = @()
                    updatedAt         = (Get-Date).ToUniversalTime().ToString("o")
                }
                if ($Method -eq "POST") {
                    try {
                        if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                            $BodyBytes = New-Object byte[] $ContentLen
                            [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                            $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                            if ($null -ne $Payload) {
                                $saveObj = [ordered]@{
                                    defaultRatePct    = if ($Payload.ContainsKey("defaultRatePct")) { [double]$Payload["defaultRatePct"] } else { 10 }
                                    monthlyGoalUsd    = if ($Payload.ContainsKey("monthlyGoalUsd")) { [double]$Payload["monthlyGoalUsd"] } else { 1000 }
                                    repRates          = if ($Payload.ContainsKey("repRates") -and $null -ne $Payload["repRates"]) { $Payload["repRates"] } else { @{} }
                                    manualAdjustments = if ($Payload.ContainsKey("manualAdjustments") -and $null -ne $Payload["manualAdjustments"]) { $Payload["manualAdjustments"] } else { @() }
                                    updatedAt         = (Get-Date).ToUniversalTime().ToString("o")
                                }
                                [System.IO.File]::WriteAllText($CommFile, (Convert-ToJsonSafe $saveObj), (New-Object System.Text.UTF8Encoding($false)))
                                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{ ok = $true; settings = $saveObj })))
                                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                                continue
                            }
                        }
                    } catch {}
                }
                $curComm = $defComm
                if (Test-Path $CommFile -PathType Leaf) {
                    try {
                        $loadedC = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($CommFile, [System.Text.Encoding]::UTF8))
                        if ($null -ne $loadedC) { $curComm = $loadedC }
                    } catch {}
                }
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe ([ordered]@{ ok = $true; settings = $curComm })))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/sent-history" -and $Method -eq "GET") {
                $HistObj = @{ ok = $true; items = (Get-SentEmailsLog) }
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $HistObj))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/mail-status" -and $Method -eq "GET") {
                $mCfg = Get-SmtpConfig
                $mStatus = @{
                    ok         = $true
                    configured = (-not [string]::IsNullOrWhiteSpace($mCfg.pass))
                    host       = $mCfg.host
                    port       = $mCfg.port
                    fromEmail  = $mCfg.fromEmail
                    fromName   = $mCfg.fromName
                }
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $mStatus))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/save-smtp-config" -and $Method -eq "POST") {
                if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                    $BodyBytes = New-Object byte[] $ContentLen
                    [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                    $BodyText = [System.Text.Encoding]::UTF8.GetString($BodyBytes)
                    $Payload = $JsonSer.DeserializeObject($BodyText)
                    if ($null -ne $Payload) {
                        $cur = Get-SmtpConfig
                        if ($Payload.ContainsKey("user") -and $Payload["user"]) {
                            $cur.user = ([string]$Payload["user"]).Trim()
                            $cur.fromEmail = $cur.user
                        }
                        if ($Payload.ContainsKey("pass") -and $Payload["pass"]) {
                            $cur.pass = [string]$Payload["pass"]
                        }
                        if ($Payload.ContainsKey("fromName") -and $Payload["fromName"]) {
                            $cur.fromName = ([string]$Payload["fromName"]).Trim()
                        }
                        $outCfg = $cur | ConvertTo-Json -Depth 5
                        [System.IO.File]::WriteAllText($SmtpConfigFile, $outCfg, (New-Object System.Text.UTF8Encoding($false)))
                        $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $true; fromEmail = $cur.fromEmail }))
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                        continue
                    }
                }
                $ErrB = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = "Dữ liệu cấu hình rỗng." }))
                Send-Response -Stream $Stream -Code 400 -Text "Bad Request" -Type "application/json; charset=utf-8" -Bytes $ErrB
                continue
            }

            if ($PathOnly -eq "/api/send-mail" -and $Method -eq "POST") {
                try {
                    if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $BodyText = [System.Text.Encoding]::UTF8.GetString($BodyBytes)
                        $Payload = $JsonSer.DeserializeObject($BodyText)
                        if ($null -ne $Payload) {
                            $SendRes = Send-HostingerSmtpMail -Payload $Payload
                            $RespBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $SendRes))
                            Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $RespBytes
                            continue
                        }
                    }
                    $ErrBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = "Payload không đầy đủ (ContentLen=$ContentLen, Received=$($FullReq.Length - $HdrEnd))." }))
                    Send-Response -Stream $Stream -Code 400 -Text "Bad Request" -Type "application/json; charset=utf-8" -Bytes $ErrBytes
                } catch {
                    Write-Host "[ERROR /api/send-mail] $($_.Exception.Message)" -ForegroundColor Red
                    $ExBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = "Lỗi xử lý máy chủ gửi Mail: $($_.Exception.Message)" }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $ExBytes
                }
                continue
            }

            if ($PathOnly -eq "/api/daily-backups" -and $Method -eq "GET") {
                if ($QueryStr -match 'download=([0-9]{4}-[0-9]{2}-[0-9]{2})') {
                    $dlDate = $Matches[1]
                    $dlPath = Join-Path $DailyBackupDir "SimpleCRM-Backup-$dlDate.json"
                    if (Test-Path $dlPath -PathType Leaf) {
                        $dlBytes = [System.IO.File]::ReadAllBytes($dlPath)
                        Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $dlBytes
                        continue
                    }
                }
                Save-DailySnapshot | Out-Null
                $bOut = [ordered]@{
                    ok      = $true
                    today   = (Get-Date).ToString("yyyy-MM-dd")
                    backups = @(Get-DailyBackupsSummary)
                }
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $bOut))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/daily-backups" -and $Method -eq "POST") {
                try {
                    $Payload = $null
                    if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                        $BodyBytes = New-Object byte[] $ContentLen
                        [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                        $Payload = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                    }
                    $bAct = if ($null -ne $Payload -and $Payload.ContainsKey("action")) { [string]$Payload["action"] } else { "snapshot_now" }
                    if ($bAct -eq "restore" -and $Payload.ContainsKey("date")) {
                        $rDate = [string]$Payload["date"]
                        if ($rDate -match '^[0-9]{4}-[0-9]{2}-[0-9]{2}$') {
                            $rPath = Join-Path $DailyBackupDir "SimpleCRM-Backup-$rDate.json"
                            if (Test-Path $rPath -PathType Leaf) {
                                $rData = $JsonSer.DeserializeObject([System.IO.File]::ReadAllText($rPath, [System.Text.Encoding]::UTF8))
                                if ($null -ne $rData -and $rData.ContainsKey("leads")) {
                                    $SharedState.leads = @{}
                                    foreach ($kv in $rData["leads"].GetEnumerator()) { $SharedState.leads[$kv.Key] = $kv.Value }
                                    $SharedState.deletedIds = @{}
                                    if ($rData.ContainsKey("deletedIds") -and $null -ne $rData["deletedIds"]) {
                                        foreach ($kv in $rData["deletedIds"].GetEnumerator()) { $SharedState.deletedIds[$kv.Key] = $kv.Value }
                                    }
                                    if ($rData.ContainsKey("salesTeam") -and $null -ne $rData["salesTeam"]) {
                                        $SharedState.salesTeam = $rData["salesTeam"]
                                    }
                                    $SharedState.revision = [int]$SharedState.revision + 1
                                    $SharedState.updatedAt = (Get-Date).ToUniversalTime().ToString("o")
                                    Save-SharedState
                                }
                            }
                        }
                    } else {
                        Save-DailySnapshot -Force | Out-Null
                    }
                    $bOut = [ordered]@{
                        ok       = $true
                        today    = (Get-Date).ToString("yyyy-MM-dd")
                        revision = $SharedState.revision
                        backups  = @(Get-DailyBackupsSummary)
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $bOut))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                } catch {
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $false; error = $_.Exception.Message }))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                }
                continue
            }

            if ($PathOnly -eq "/api/ping") {
                $PubUrl = Get-ActivePublicUrl
                $InfoObj = @{
                    ok        = $true
                    app       = "SimpleCRM"
                    mode      = "server_ps"
                    revision  = $SharedState.revision
                    localUrl  = $Url
                    lanUrl    = if ($BindAddr -eq [System.Net.IPAddress]::Any) { $LanUrl } else { "" }
                    lanIp     = $LanIp
                    publicUrl = $PubUrl
                }
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $InfoObj))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/fulfillment-sync" -and $Method -eq "GET") {
                $SinceFRev = 0
                if ($QueryStr -match 'since=(\d+)') {
                    $SinceFRev = [int]$Matches[1]
                }
                $SinceSRev = 0
                if ($QueryStr -match 'salesSince=(\d+)') {
                    $SinceSRev = [int]$Matches[1]
                }

                if ($SinceFRev -gt 0 -and $SinceFRev -ge $FulfillmentState.revision -and ($SinceSRev -le 0 -or $SinceSRev -ge $SharedState.revision)) {
                    $QuickF = [ordered]@{
                        ok            = $true
                        upToDate      = $true
                        revision      = $FulfillmentState.revision
                        salesRevision = $SharedState.revision
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $QuickF))
                    Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                    continue
                }

                $WonLeadsArr = New-Object System.Collections.ArrayList
                $ActiveWonIds = New-Object System.Collections.ArrayList
                $ActiveWonPhones = New-Object System.Collections.ArrayList
                foreach ($kv in $SharedState.leads.GetEnumerator()) {
                    $ld = $kv.Value
                    if ($null -ne $ld -and $ld["status"] -eq "won" -and (-not (Test-IsDemoOrVirtualRecord $ld))) {
                        [void]$WonLeadsArr.Add($ld)
                        if ($ld["id"]) { [void]$ActiveWonIds.Add([string]$ld["id"]) }
                        if ($ld["phone"]) {
                            $np = ([string]$ld["phone"] -replace '\D', '')
                            if ($np.Length -ge 10) { [void]$ActiveWonPhones.Add($np.Substring($np.Length - 10)) }
                        }
                    }
                }

                $FullF = [ordered]@{
                    ok               = $true
                    upToDate         = $false
                    revision         = $FulfillmentState.revision
                    salesRevision    = $SharedState.revision
                    updatedAt        = $FulfillmentState.updatedAt
                    clients          = $FulfillmentState.clients
                    deletedIds       = $FulfillmentState.deletedIds
                    wonLeads         = @($WonLeadsArr.ToArray())
                    activeWonLeadIds = @($ActiveWonIds.ToArray())
                    activeWonPhones  = @($ActiveWonPhones.ToArray())
                }
                $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $FullF))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/fulfillment-sync" -and $Method -eq "POST") {
                if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                    $BodyBytes = New-Object byte[] $ContentLen
                    [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                    $BodyText = [System.Text.Encoding]::UTF8.GetString($BodyBytes)
                    $Payload = $JsonSer.DeserializeObject($BodyText)

                    if ($null -ne $Payload) {
                        $Act = if ($Payload.ContainsKey("action")) { [string]$Payload["action"] } else { "push" }
                        $NowIso = (Get-Date).ToUniversalTime().ToString("o")
                        $FChanged = $false
                        $SChanged = $false

                        if ($Act -eq "clear_all") {
                            foreach ($ek in @($FulfillmentState.clients.Keys)) {
                                $FulfillmentState.deletedIds[[string]$ek] = $NowIso
                            }
                            $FulfillmentState.clients = @{}
                            $FChanged = $true
                        } else {
                            if ($Payload.ContainsKey("deletedIds") -and $null -ne $Payload["deletedIds"]) {
                                foreach ($delId in $Payload["deletedIds"]) {
                                    $idStr = [string]$delId
                                    if ($idStr) {
                                        $FulfillmentState.deletedIds[$idStr] = $NowIso
                                        if ($FulfillmentState.clients.ContainsKey($idStr)) {
                                            $FulfillmentState.clients.Remove($idStr) | Out-Null
                                        }
                                        $FChanged = $true
                                    }
                                }
                            }

                            if ($Payload.ContainsKey("upserts") -and $null -ne $Payload["upserts"]) {
                                foreach ($item in $Payload["upserts"]) {
                                    if ($null -ne $item -and $item.ContainsKey("id")) {
                                        if (Test-IsDemoOrVirtualRecord $item) { continue }
                                        $cid = [string]$item["id"]
                                        $extLid = if ($item.ContainsKey("external_lead_id")) { [string]$item["external_lead_id"] } else { "" }
                                        # Nếu hồ sơ từ Cold Call đã bị Sale chuyển khỏi trạng thái Won hoặc đã xóa -> từ chối nạp lại vào Vận Hành
                                        if ($extLid -and $extLid.StartsWith("L_") -and ((-not $SharedState.leads.ContainsKey($extLid)) -or ([string]$SharedState.leads[$extLid]["status"] -ne "won"))) {
                                            $FulfillmentState.deletedIds[$cid] = $NowIso
                                            if ($FulfillmentState.clients.ContainsKey($cid)) { $FulfillmentState.clients.Remove($cid) | Out-Null }
                                            $FChanged = $true
                                            continue
                                        }
                                        if ($FulfillmentState.deletedIds.ContainsKey($cid)) {
                                            $FulfillmentState.deletedIds.Remove($cid) | Out-Null
                                        }
                                        $existingC = if ($FulfillmentState.clients.ContainsKey($cid)) { $FulfillmentState.clients[$cid] } else { $null }
                                        $mergedC = Merge-FulfillmentClientServer -Existing $existingC -Incoming $item
                                        $FulfillmentState.clients[$cid] = $mergedC
                                        $FChanged = $true

                                        # Chỉ đồng bộ ngược sang leads của CRM Sale khi khách đó VẪN ĐANG ở trạng thái "won"
                                        if ($extLid -and $SharedState.leads.ContainsKey($extLid) -and [string]$SharedState.leads[$extLid]["status"] -eq "won") {
                                            $sLead = $SharedState.leads[$extLid]
                                            if ($mergedC["salonName"]) { $sLead["salonName"] = $mergedC["salonName"] }
                                            if ($mergedC["ownerName"]) { $sLead["ownerName"] = $mergedC["ownerName"] }
                                            if ($mergedC["email"]) { $sLead["email"] = $mergedC["email"] }
                                            if ($mergedC["dealValue"]) { $sLead["dealValue"] = $mergedC["dealValue"] }
                                            if ($mergedC["packageName"]) { $sLead["dealPackage"] = $mergedC["packageName"] }
                                            $SharedState.leads[$extLid] = $sLead
                                            $SChanged = $true
                                        }
                                    }
                                }
                            }
                        }

                        if ($FChanged) {
                            $FulfillmentState.revision = [int]$FulfillmentState.revision + 1
                            $FulfillmentState.updatedAt = $NowIso
                            Save-FulfillmentState
                        }
                        if ($SChanged) {
                            $SharedState.revision = [int]$SharedState.revision + 1
                            $SharedState.updatedAt = $NowIso
                            Save-SharedState
                        }
                    }
                }
                $OkF = [ordered]@{
                    ok            = $true
                    revision      = $FulfillmentState.revision
                    salesRevision = $SharedState.revision
                }
                $OkFBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $OkF))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $OkFBytes
                continue
            }

            if ($PathOnly -eq "/api/fulfillment-revoke" -and $Method -eq "POST") {
                if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                    $BodyBytes = New-Object byte[] $ContentLen
                    [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                    $RevReq = $JsonSer.DeserializeObject([System.Text.Encoding]::UTF8.GetString($BodyBytes))
                    if ($null -ne $RevReq) {
                        $rLid = if ($RevReq.ContainsKey("external_lead_id")) { [string]$RevReq["external_lead_id"] } else { "" }
                        $rPhone = if ($RevReq.ContainsKey("phone")) { [string]$RevReq["phone"] } else { "" }
                        Revoke-ClosedWonFromInternalFulfillment -LeadId $rLid -Phone $rPhone
                    }
                }
                $OkBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $true; fulfillmentRevision = $FulfillmentState.revision }))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $OkBytes
                continue
            }

            if ($PathOnly -eq "/api/fulfillment-reverse" -and $Method -eq "POST") {
                if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                    $BodyBytes = New-Object byte[] $ContentLen
                    [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                    $BodyText = [System.Text.Encoding]::UTF8.GetString($BodyBytes)
                    $Snap = $JsonSer.DeserializeObject($BodyText)
                    if ($null -ne $Snap -and (-not (Test-IsDemoOrVirtualRecord $Snap)) -and $Snap.ContainsKey("external_lead_id")) {
                        $lid = [string]$Snap["external_lead_id"]
                        # Chỉ cập nhật tiến độ ngược khi khách bên CRM Sale vẫn đang là "won"
                        if ($lid -and $SharedState.leads.ContainsKey($lid) -and [string]$SharedState.leads[$lid]["status"] -eq "won") {
                            $leadObj = $SharedState.leads[$lid]
                            $leadObj["fulfillment"] = $Snap
                            if ($Snap.ContainsKey("dealValue") -and $Snap["dealValue"]) { $leadObj["dealValue"] = $Snap["dealValue"] }
                            if ($Snap.ContainsKey("dealPackage") -and $Snap["dealPackage"]) { $leadObj["dealPackage"] = $Snap["dealPackage"] }
                            if ($Snap.ContainsKey("salonName") -and $Snap["salonName"]) { $leadObj["salonName"] = $Snap["salonName"] }
                            if ($Snap.ContainsKey("ownerName") -and $Snap["ownerName"]) { $leadObj["ownerName"] = $Snap["ownerName"] }
                            $SharedState.leads[$lid] = $leadObj
                            $SharedState.revision = [int]$SharedState.revision + 1
                            $SharedState.updatedAt = (Get-Date).ToUniversalTime().ToString("o")
                            Save-SharedState
                        }
                    }
                }
                $OkBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe @{ ok = $true }))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $OkBytes
                continue
            }

            if ($PathOnly -eq "/api/online-sync" -and $Method -eq "GET") {
                $SinceRev = 0
                if ($QueryStr -match 'since=(\d+)') {
                    $SinceRev = [int]$Matches[1]
                }
                $PubUrl = Get-ActivePublicUrl
                $SrvInfo = @{
                    ok        = $true
                    revision  = $SharedState.revision
                    localUrl  = $Url
                    lanUrl    = if ($BindAddr -eq [System.Net.IPAddress]::Any) { $LanUrl } else { "" }
                    publicUrl = $PubUrl
                }
                if ($SinceRev -gt 0 -and $SinceRev -ge $SharedState.revision) {
                    $Quick = [ordered]@{
                        ok         = $true
                        upToDate   = $true
                        revision   = $SharedState.revision
                        serverInfo = $SrvInfo
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $Quick))
                } else {
                    $FullPayload = [ordered]@{
                        ok         = $true
                        upToDate   = $false
                        revision   = $SharedState.revision
                        updatedAt  = $SharedState.updatedAt
                        leads      = $SharedState.leads
                        deletedIds = $SharedState.deletedIds
                        salesTeam  = @($SharedState.salesTeam)
                        serverInfo = $SrvInfo
                    }
                    $Resp = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $FullPayload))
                }
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $Resp
                continue
            }

            if ($PathOnly -eq "/api/online-sync" -and $Method -eq "POST") {
                if ($ContentLen -gt 0 -and ($FullReq.Length -ge ($HdrEnd + $ContentLen))) {
                    $BodyBytes = New-Object byte[] $ContentLen
                    [System.Array]::Copy($FullReq, $HdrEnd, $BodyBytes, 0, $ContentLen)
                    $BodyText = [System.Text.Encoding]::UTF8.GetString($BodyBytes)
                    $Payload = $JsonSer.DeserializeObject($BodyText)

                    if ($null -ne $Payload) {
                        $Act = if ($Payload.ContainsKey("action")) { [string]$Payload["action"] } else { "push" }
                        $NowIso = (Get-Date).ToUniversalTime().ToString("o")

                        if ($Act -eq "reset") {
                            $SharedState.leads = @{}
                            $SharedState.deletedIds = @{}
                            Ensure-DemoIdsTombstoned
                            $SharedState.salesTeam = @("Leon", "Sully")
                            $SharedState.revision = [int]$SharedState.revision + 1
                            $SharedState.updatedAt = $NowIso
                            Save-SharedState
                            $FulfillmentState.clients = @{}
                            $FulfillmentState.revision = [int]$FulfillmentState.revision + 1
                            $FulfillmentState.updatedAt = $NowIso
                            Save-FulfillmentState
                        } else {
                            $Changed = $false
                            if ($Payload.ContainsKey("deletedIds") -and $null -ne $Payload["deletedIds"]) {
                                foreach ($delId in $Payload["deletedIds"]) {
                                    $idStr = [string]$delId
                                    if ($idStr) {
                                        $oldPhone = if ($SharedState.leads.ContainsKey($idStr) -and $SharedState.leads[$idStr]["phone"]) { [string]$SharedState.leads[$idStr]["phone"] } else { "" }
                                        $SharedState.deletedIds[$idStr] = $NowIso
                                        if ($SharedState.leads.ContainsKey($idStr)) {
                                            $SharedState.leads.Remove($idStr) | Out-Null
                                        }
                                        Revoke-ClosedWonFromInternalFulfillment -LeadId $idStr -Phone $oldPhone
                                        $Changed = $true
                                    }
                                }
                            }
                            if ($Payload.ContainsKey("upserts") -and $null -ne $Payload["upserts"]) {
                                foreach ($item in $Payload["upserts"]) {
                                    if ($null -ne $item -and $item.ContainsKey("id")) {
                                        # Chặn tuyệt đối mọi bản ghi Mẫu / Ảo (DEMO_*, [MẪU]) không bao giờ cho ghi vào Server
                                        if (Test-IsDemoOrVirtualRecord $item) { continue }
                                        $idStr = [string]$item["id"]
                                        if ($SharedState.deletedIds.ContainsKey($idStr)) {
                                            $SharedState.deletedIds.Remove($idStr) | Out-Null
                                        }
                                        $wasWonBefore = ($SharedState.leads.ContainsKey($idStr) -and $SharedState.leads[$idStr]["status"] -eq "won")
                                        $existingLead = if ($SharedState.leads.ContainsKey($idStr)) { $SharedState.leads[$idStr] } else { $null }
                                        $mergedLead = Merge-LeadRecordsServer -Existing $existingLead -Incoming $item
                                        $SharedState.leads[$idStr] = $mergedLead
                                        $Changed = $true
                                        if ($mergedLead["status"] -eq "won" -and -not $wasWonBefore) {
                                            Forward-ClosedWonToInternalFulfillment -LeadObj $mergedLead
                                        } elseif ($mergedLead["status"] -ne "won") {
                                            Revoke-ClosedWonFromInternalFulfillment -LeadId $idStr -Phone ([string]$mergedLead["phone"])
                                        }
                                    }
                                }
                            }
                            if ($Payload.ContainsKey("salesTeam") -and $null -ne $Payload["salesTeam"]) {
                                $SharedState.salesTeam = $Payload["salesTeam"]
                                $Changed = $true
                            }
                            if ($Changed) {
                                $SharedState.revision = [int]$SharedState.revision + 1
                                $SharedState.updatedAt = $NowIso
                                Save-SharedState
                            }
                        }
                    }
                }
                $OkObj = [ordered]@{ ok = $true; revision = $SharedState.revision }
                $OkBytes = [System.Text.Encoding]::UTF8.GetBytes((Convert-ToJsonSafe $OkObj))
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type "application/json; charset=utf-8" -Bytes $OkBytes
                continue
            }

            if ($PathOnly -eq "/" -or [string]::IsNullOrWhiteSpace($PathOnly)) {
                $PathOnly = "/index.html"
            }

            $Rel = $PathOnly.TrimStart("/").Replace("/", [System.IO.Path]::DirectorySeparatorChar)
            $Target = [System.IO.Path]::GetFullPath((Join-Path $Root $Rel))

            if (-not $Target.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase) -or $Target.StartsWith($DataDir, [System.StringComparison]::OrdinalIgnoreCase) -or -not (Test-Path $Target -PathType Leaf)) {
                $Nf = [System.Text.Encoding]::UTF8.GetBytes("404 Not Found")
                Send-Response -Stream $Stream -Code 404 -Text "Not Found" -Type "text/plain; charset=utf-8" -Bytes $Nf
            } else {
                $Ext = [System.IO.Path]::GetExtension($Target).ToLowerInvariant()
                $Mime = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
                $Data = [System.IO.File]::ReadAllBytes($Target)
                $CacheHdr = if ($PathOnly -match '^/(js/vendor/|js/xlsx\.full\.min\.js|js/seed-phones\.js|js/us-area-codes\.js|assets/)') {
                    "public, max-age=86400"
                } else {
                    "no-cache"
                }
                Send-Response -Stream $Stream -Code 200 -Text "OK" -Type $Mime -Bytes $Data -CacheControl $CacheHdr
            }
        } catch {
            # Ignore client disconnect
        } finally {
            if ($null -ne $Client) {
                try { $Client.Close() } catch {}
            }
        }
    }
} finally {
    try { $Listener.Stop() } catch {}
}
