<?php
/**
 * NailFlow CRM Online — Multi-User Real-time Sync API (PHP 7+ / PHP 8+)
 * Chỉ cần upload toàn bộ thư mục lên Hostinger / cPanel / Web Hosting bất kỳ,
 * hệ thống tự động kích hoạt đồng bộ dữ liệu trực tuyến 24/7 cho toàn bộ đội Sale!
 */
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Private-Network: true');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type');
header('Cache-Control: no-cache, no-store, must-revalidate');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

$dataDir = __DIR__ . DIRECTORY_SEPARATOR . 'data';
if (!is_dir($dataDir)) {
    @mkdir($dataDir, 0755, true);
}
$dbFile = $dataDir . DIRECTORY_SEPARATOR . 'shared-online-db.json';
$smtpFile = $dataDir . DIRECTORY_SEPARATOR . 'smtp-config.local.json';
$mediaFile = $dataDir . DIRECTORY_SEPARATOR . 'media-library.json';
$aiCfgFile = $dataDir . DIRECTORY_SEPARATOR . 'ai-config.local.json';
$aiKbFile = $dataDir . DIRECTORY_SEPARATOR . 'ai-knowledge.json';
$emailTrackFile = $dataDir . DIRECTORY_SEPARATOR . 'email-tracking.json';
$commCfgFile = $dataDir . DIRECTORY_SEPARATOR . 'commission-settings.json';
$dailyBackupDir = $dataDir . DIRECTORY_SEPARATOR . 'daily-backups';
if (!is_dir($dailyBackupDir)) {
    @mkdir($dailyBackupDir, 0755, true);
}

function saveDailyBackupPhp($dailyDir, $db) {
    $today = date('Y-m-d');
    $file = $dailyDir . DIRECTORY_SEPARATOR . 'SimpleCRM-Backup-' . $today . '.json';
    $leadsCount = isset($db['leads']) && is_array($db['leads']) ? count($db['leads']) : 0;
    $wonCount = 0;
    $rev = 0;
    if (!empty($db['leads']) && is_array($db['leads'])) {
        foreach ($db['leads'] as $l) {
            if (is_array($l) && ($l['status'] ?? '') === 'won') {
                $wonCount++;
                $rev += (float)($l['dealValue'] ?? 0);
            }
        }
    }
    $snap = [
        'date' => $today,
        'savedAt' => gmdate('c'),
        'revision' => (int)($db['revision'] ?? 1),
        'leadsCount' => $leadsCount,
        'wonCount' => $wonCount,
        'totalRevenue' => $rev,
        'salesTeam' => $db['salesTeam'] ?? ['Leon', 'Sully'],
        'leads' => empty($db['leads']) ? new stdClass() : $db['leads'],
        'deletedIds' => empty($db['deletedIds']) ? new stdClass() : $db['deletedIds']
    ];
    @file_put_contents($file, json_encode($snap, JSON_UNESCAPED_UNICODE));
}

function listDailyBackupsPhp($dailyDir) {
    $files = glob($dailyDir . DIRECTORY_SEPARATOR . 'SimpleCRM-Backup-*.json') ?: [];
    rsort($files);
    $out = [];
    foreach (array_slice($files, 0, 90) as $fp) {
        $base = basename($fp, '.json');
        $dateStr = str_replace('SimpleCRM-Backup-', '', $base);
        $dec = json_decode((string)@file_get_contents($fp), true) ?: [];
        $out[] = [
            'date' => $dateStr,
            'filename' => basename($fp),
            'sizeBytes' => (int)@filesize($fp),
            'updatedAt' => gmdate('c', (int)@filemtime($fp)),
            'leadsCount' => (int)($dec['leadsCount'] ?? 0),
            'wonCount' => (int)($dec['wonCount'] ?? 0),
            'totalRevenue' => (float)($dec['totalRevenue'] ?? 0),
            'revision' => (int)($dec['revision'] ?? 0)
        ];
    }
    return $out;
}

function readSmtpConfig($file) {
    $cfg = [
        'host' => 'smtp.hostinger.com',
        'port' => 465,
        'user' => 'info@simplemarketingus.com',
        'pass' => '',
        'fromName' => 'Simple Marketing US',
        'fromEmail' => 'info@simplemarketingus.com'
    ];
    if (file_exists($file)) {
        $raw = @file_get_contents($file);
        $dec = json_decode($raw, true);
        if (is_array($dec)) {
            foreach (['host', 'port', 'user', 'pass', 'fromName', 'fromEmail'] as $k) {
                if (!empty($dec[$k])) $cfg[$k] = $dec[$k];
            }
        }
    }
    return $cfg;
}

function smtpReadResp($fp) {
    $text = '';
    $code = 0;
    while (!feof($fp)) {
        $line = fgets($fp, 1024);
        if ($line === false) break;
        $text .= trim($line) . ' ';
        if (preg_match('/^(\d{3})\s/', $line, $m)) {
            $code = (int)$m[1];
            break;
        }
    }
    return ['code' => $code, 'text' => trim($text)];
}

function sendHostingerSmtpPhp($payload, $smtpFile) {
    $cfg = readSmtpConfig($smtpFile);
    if (!empty($payload['smtpPass'])) $cfg['pass'] = (string)$payload['smtpPass'];
    if (!empty($payload['smtpUser'])) {
        $cfg['user'] = trim((string)$payload['smtpUser']);
        $cfg['fromEmail'] = $cfg['user'];
    }
    if (empty($cfg['pass'])) {
        return ['ok' => false, 'error' => 'Chưa cấu hình mật khẩu SMTP Hostinger trên Hosting.'];
    }

    $toRaw = isset($payload['to']) ? (string)$payload['to'] : '';
    $ccRaw = isset($payload['cc']) ? (string)$payload['cc'] : '';
    $bccRaw = isset($payload['bcc']) ? (string)$payload['bcc'] : '';
    $subject = isset($payload['subject']) ? (string)$payload['subject'] : 'Invoice from Simple Marketing US';
    $htmlBody = isset($payload['htmlBody']) ? (string)$payload['htmlBody'] : '';
    $textBody = isset($payload['textBody']) ? (string)$payload['textBody'] : '';

    $filterEmails = function($str) {
        $out = [];
        foreach (preg_split('/[,;]+/', $str) as $part) {
            $e = trim($part);
            if ($e !== '' && filter_var($e, FILTER_VALIDATE_EMAIL)) $out[] = $e;
        }
        return $out;
    };
    $toList = $filterEmails($toRaw);
    $ccList = $filterEmails($ccRaw);
    $bccList = $filterEmails($bccRaw);
    if (empty($toList)) {
        return ['ok' => false, 'error' => 'Địa chỉ Email người nhận không hợp lệ.'];
    }

    $inlineParts = [];
    $idx = 0;
    $htmlProcessed = preg_replace_callback('/src\s*=\s*"data:(image\/[a-zA-Z0-9.+-]+);base64,([^"]+)"/', function($m) use (&$inlineParts, &$idx) {
        $idx++;
        $mimeType = $m[1];
        $b64 = preg_replace('/\s+/', '', $m[2]);
        $ext = (stripos($mimeType, 'jp') !== false) ? 'jpg' : 'png';
        $cid = 'qr_inline_' . $idx . '_' . substr(md5(uniqid('', true)), 0, 8) . '@simplemarketingus.com';
        $inlineParts[] = ['cid' => $cid, 'mimeType' => $mimeType, 'filename' => "payment-qr-$idx.$ext", 'base64' => $b64];
        return 'src="cid:' . $cid . '"';
    }, $htmlBody);

    if (trim($textBody) === '') {
        $textBody = strip_tags(preg_replace('/<br\s*\/?>|<\/p>|<\/div>/i', "\r\n", $htmlProcessed));
    }

    $uid = md5(uniqid((string)mt_rand(), true));
    $bndMixed = "=_SM_Mixed_$uid";
    $bndRel = "=_SM_Related_$uid";
    $bndAlt = "=_SM_Alt_$uid";

    $encHeader = function($s, $quoteAscii = false) {
        $clean = trim(preg_replace('/[\r\n]+/', ' ', (string)$s));
        if ($clean === '') return '';
        if (preg_match('/^[\x20-\x7E]+$/', $clean)) {
            if ($quoteAscii) {
                return '"' . addcslashes($clean, '\\"') . '"';
            }
            return $clean;
        }
        if (function_exists('mb_encode_mimeheader')) {
            return mb_encode_mimeheader($clean, 'UTF-8', 'B', "\r\n ");
        }
        return '=?UTF-8?B?' . base64_encode($clean) . '?=';
    };
    $mime = "From: " . $encHeader($cfg['fromName'], true) . " <" . $cfg['fromEmail'] . ">\r\n";
    $mime .= "To: " . implode(', ', $toList) . "\r\n";
    if (!empty($ccList)) $mime .= "Cc: " . implode(', ', $ccList) . "\r\n";
    $mime .= "Reply-To: " . $cfg['fromEmail'] . "\r\n";
    $mime .= "Subject: " . $encHeader($subject, false) . "\r\n";
    $mime .= "Date: " . date('r') . "\r\n";
    $mime .= "Message-ID: <$uid@simplemarketingus.com>\r\n";
    $mime .= "MIME-Version: 1.0\r\n";
    $mime .= "Content-Type: multipart/mixed; boundary=\"$bndMixed\"\r\n\r\n";

    $mime .= "--$bndMixed\r\nContent-Type: multipart/related; boundary=\"$bndRel\"\r\n\r\n";
    $mime .= "--$bndRel\r\nContent-Type: multipart/alternative; boundary=\"$bndAlt\"\r\n\r\n";

    $mime .= "--$bndAlt\r\nContent-Type: text/plain; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n";
    $mime .= rtrim(chunk_split(base64_encode($textBody), 76, "\r\n")) . "\r\n\r\n";

    $wrappedHtml = '<!DOCTYPE html><html><head><meta charset="UTF-8"></head><body style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.55;color:#111827;">' . $htmlProcessed . '</body></html>';
    $mime .= "--$bndAlt\r\nContent-Type: text/html; charset=\"UTF-8\"\r\nContent-Transfer-Encoding: base64\r\n\r\n";
    $mime .= rtrim(chunk_split(base64_encode($wrappedHtml), 76, "\r\n")) . "\r\n\r\n";
    $mime .= "--$bndAlt--\r\n";

    foreach ($inlineParts as $inl) {
        $mime .= "--$bndRel\r\nContent-Type: {$inl['mimeType']}; name=\"{$inl['filename']}\"\r\n";
        $mime .= "Content-Transfer-Encoding: base64\r\nContent-ID: <{$inl['cid']}>\r\n";
        $mime .= "Content-Disposition: inline; filename=\"{$inl['filename']}\"\r\n\r\n";
        $mime .= rtrim(chunk_split($inl['base64'], 76, "\r\n")) . "\r\n\r\n";
    }
    $mime .= "--$bndRel--\r\n";

    if (!empty($payload['attachments']) && is_array($payload['attachments'])) {
        foreach ($payload['attachments'] as $att) {
            if (empty($att['base64'])) continue;
            $rawB64 = preg_replace('/^data:[^;]+;base64,/', '', (string)$att['base64']);
            $rawB64 = preg_replace('/\s+/', '', $rawB64);
            if ($rawB64 === '') continue;
            $fn = !empty($att['filename']) ? preg_replace('/["\r\n]/', '', (string)$att['filename']) : 'Invoice.pdf';
            $ct = !empty($att['contentType']) ? (string)$att['contentType'] : 'application/pdf';
            $mime .= "--$bndMixed\r\nContent-Type: $ct; name=\"$fn\"\r\nContent-Transfer-Encoding: base64\r\n";
            $mime .= "Content-Disposition: attachment; filename=\"$fn\"\r\n\r\n";
            $mime .= rtrim(chunk_split($rawB64, 76, "\r\n")) . "\r\n\r\n";
        }
    }
    $mime .= "--$bndMixed--\r\n";

    $fp = @stream_socket_client('ssl://' . $cfg['host'] . ':' . (int)$cfg['port'], $errno, $errstr, 20);
    if (!$fp) {
        return ['ok' => false, 'error' => "Không thể kết nối SMTP Hostinger: $errstr ($errno)"];
    }
    stream_set_timeout($fp, 25);
    $b = smtpReadResp($fp);
    if ($b['code'] !== 220) { fclose($fp); return ['ok' => false, 'error' => 'SMTP Banner lỗi: ' . $b['text']]; }

    fwrite($fp, "EHLO simplemarketingus.com\r\n");
    $e = smtpReadResp($fp);
    fwrite($fp, "AUTH LOGIN\r\n");
    smtpReadResp($fp);
    fwrite($fp, base64_encode($cfg['user']) . "\r\n");
    smtpReadResp($fp);
    fwrite($fp, base64_encode($cfg['pass']) . "\r\n");
    $auth = smtpReadResp($fp);
    if ($auth['code'] !== 235) {
        fclose($fp);
        return ['ok' => false, 'error' => 'Xác thực Hostinger thất bại: ' . $auth['text']];
    }

    fwrite($fp, "MAIL FROM:<{$cfg['fromEmail']}>\r\n");
    $mf = smtpReadResp($fp);
    if ($mf['code'] !== 250) { fclose($fp); return ['ok' => false, 'error' => 'MAIL FROM lỗi: ' . $mf['text']]; }

    foreach (array_merge($toList, $ccList, $bccList) as $rcpt) {
        fwrite($fp, "RCPT TO:<$rcpt>\r\n");
        $rc = smtpReadResp($fp);
        if ($rc['code'] !== 250 && $rc['code'] !== 251) {
            fclose($fp);
            return ['ok' => false, 'error' => "Người nhận $rcpt bị từ chối: " . $rc['text']];
        }
    }

    fwrite($fp, "DATA\r\n");
    $dt = smtpReadResp($fp);
    if ($dt['code'] !== 354) { fclose($fp); return ['ok' => false, 'error' => 'SMTP DATA lỗi: ' . $dt['text']]; }

    $dotStuffed = preg_replace('/^\./m', '..', $mime);
    fwrite($fp, $dotStuffed . "\r\n.\r\n");
    $q = smtpReadResp($fp);
    fwrite($fp, "QUIT\r\n");
    fclose($fp);

    if ($q['code'] !== 250) {
        return ['ok' => false, 'error' => 'Gửi thư thất bại: ' . $q['text']];
    }

    // Tự động lưu bản sao vào INBOX.Sent trên Hostinger Webmail qua IMAP SSL 993
    $savedToSent = false;
    $imapFp = @stream_socket_client('ssl://imap.hostinger.com:993', $ie, $is, 10);
    if ($imapFp) {
        stream_set_timeout($imapFp, 10);
        @fgets($imapFp, 1024);
        $qU = '"' . addcslashes($cfg['user'], '\\"') . '"';
        $qP = '"' . addcslashes($cfg['pass'], '\\"') . '"';
        fwrite($imapFp, "S1 LOGIN $qU $qP\r\n");
        $logged = false;
        while (!feof($imapFp)) {
            $ln = fgets($imapFp, 1024);
            if ($ln === false || preg_match('/^S1 (NO|BAD)/', $ln)) break;
            if (preg_match('/^S1 OK/', $ln)) { $logged = true; break; }
        }
        if ($logged) {
            $len = strlen($mime);
            fwrite($imapFp, "S2 APPEND \"INBOX.Sent\" (\\Seen) {{$len}}\r\n");
            $cont = fgets($imapFp, 1024);
            if ($cont !== false && strpos($cont, '+') === 0) {
                fwrite($imapFp, $mime . "\r\n");
                while (!feof($imapFp)) {
                    $ln2 = fgets($imapFp, 1024);
                    if ($ln2 === false || preg_match('/^S2 (NO|BAD)/', $ln2)) break;
                    if (preg_match('/^S2 OK/', $ln2)) { $savedToSent = true; break; }
                }
            }
        }
        @fwrite($imapFp, "S3 LOGOUT\r\n");
        @fclose($imapFp);
    }

    return ['ok' => true, 'fromEmail' => $cfg['fromEmail'], 'recipients' => $toList, 'queuedInfo' => $q['text'], 'savedToSent' => $savedToSent];
}

function isDemoLeadPhp($item) {
    if (!is_array($item)) return false;
    if (!empty($item['isDemo'])) return true;
    $id = (string)($item['id'] ?? '');
    if (strpos($id, 'DEMO_') === 0) return true;
    $bName = (string)($item['businessName'] ?? $item['salonName'] ?? '');
    if (stripos($bName, '[MẪU]') !== false || stripos($bName, 'Sync Test') !== false) return true;
    return false;
}

function readSharedDb($file) {
    $default = [
        'revision' => 1,
        'updatedAt' => gmdate('c'),
        'leads' => new stdClass(),
        'deletedIds' => new stdClass(),
        'salesTeam' => ['Leon', 'Sully']
    ];
    if (!file_exists($file)) {
        return $default;
    }
    $fp = @fopen($file, 'r');
    if (!$fp) return $default;
    flock($fp, LOCK_SH);
    $raw = stream_get_contents($fp);
    flock($fp, LOCK_UN);
    fclose($fp);

    $decoded = json_decode($raw, true);
    if (!is_array($decoded)) return $default;
    if (!isset($decoded['revision'])) $decoded['revision'] = 1;
    if (!isset($decoded['leads']) || !is_array($decoded['leads'])) $decoded['leads'] = [];
    if (!isset($decoded['deletedIds']) || !is_array($decoded['deletedIds'])) $decoded['deletedIds'] = [];
    foreach (array_keys($decoded['leads']) as $lid) {
        if (strpos((string)$lid, 'DEMO_') === 0 || isDemoLeadPhp($decoded['leads'][$lid])) {
            unset($decoded['leads'][$lid]);
            $decoded['deletedIds'][(string)$lid] = '2099-12-31T23:59:59.000Z';
        }
    }
    for ($di = 1; $di <= 12; $di++) {
        $dKey = 'DEMO_' . str_pad((string)$di, 2, '0', STR_PAD_LEFT);
        $decoded['deletedIds'][$dKey] = '2099-12-31T23:59:59.000Z';
    }
    return $decoded;
}

function writeSharedDb($file, $state) {
    $fp = @fopen($file, 'c+');
    if (!$fp) return false;
    flock($fp, LOCK_EX);
    ftruncate($fp, 0);
    rewind($fp);
    fwrite($fp, json_encode($state, JSON_UNESCAPED_UNICODE));
    fflush($fp);
    flock($fp, LOCK_UN);
    fclose($fp);
    return true;
}

$action = isset($_GET['action']) ? $_GET['action'] : 'sync';
$scheme = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') ? 'https' : 'http';
$host = isset($_SERVER['HTTP_HOST']) ? $_SERVER['HTTP_HOST'] : 'localhost';
$basePath = rtrim(dirname($_SERVER['SCRIPT_NAME']), '/\\');
$publicUrl = $scheme . '://' . $host . $basePath . '/';

if ($action === 'sale_sms_templates') {
    $tplFile = $dataDir . DIRECTORY_SEPARATOR . 'sale-sms-templates.json';
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $in = json_decode((string)file_get_contents('php://input'), true);
        if (is_array($in) && isset($in['templates']) && is_array($in['templates'])) {
            @file_put_contents($tplFile, json_encode([
                'updatedAt'  => gmdate('c'),
                'templates'  => $in['templates'],
                'deletedIds' => isset($in['deletedIds']) && is_array($in['deletedIds']) ? $in['deletedIds'] : new stdClass()
            ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
        }
        echo json_encode(['ok' => true], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $list = [];
    $delMap = new stdClass();
    if (file_exists($tplFile)) {
        $dec = json_decode((string)@file_get_contents($tplFile), true);
        if (is_array($dec)) {
            if (isset($dec['templates']) && is_array($dec['templates'])) $list = $dec['templates'];
            if (isset($dec['deletedIds']) && is_array($dec['deletedIds']) && !empty($dec['deletedIds'])) $delMap = $dec['deletedIds'];
        }
    }
    echo json_encode(['ok' => true, 'templates' => $list, 'deletedIds' => $delMap], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'media') {
    $defMedia = [
        'folders' => [
            ['id' => 'fld_posters', 'name' => 'Poster Khuyến Mãi', 'icon' => '🎨', 'createdAt' => '2026-01-01T00:00:00.000Z'],
            ['id' => 'fld_products', 'name' => 'Ảnh Sản Phẩm & POS', 'icon' => '💅', 'createdAt' => '2026-01-01T00:01:00.000Z'],
            ['id' => 'fld_reviews', 'name' => 'Review & Feedback', 'icon' => '⭐', 'createdAt' => '2026-01-01T00:02:00.000Z'],
            ['id' => 'fld_designs', 'name' => 'Mẫu Website / Design', 'icon' => '📱', 'createdAt' => '2026-01-01T00:03:00.000Z']
        ],
        'items' => []
    ];
    $mState = $defMedia;
    if (file_exists($mediaFile)) {
        $dec = json_decode(@file_get_contents($mediaFile), true);
        if (is_array($dec)) {
            $mState['folders'] = isset($dec['folders']) && is_array($dec['folders']) ? $dec['folders'] : $defMedia['folders'];
            $mState['items'] = isset($dec['items']) && is_array($dec['items']) ? $dec['items'] : [];
        }
    }
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $p = json_decode(file_get_contents('php://input'), true);
        if (is_array($p)) {
            $op = isset($p['op']) ? $p['op'] : '';
            if ($op === 'save_folder' && !empty($p['folder']['id'])) {
                $found = false;
                foreach ($mState['folders'] as $k => $f) {
                    if ($f['id'] === $p['folder']['id']) { $mState['folders'][$k] = $p['folder']; $found = true; break; }
                }
                if (!$found) $mState['folders'][] = $p['folder'];
            } elseif ($op === 'delete_folder' && !empty($p['folderId'])) {
                $delId = $p['folderId'];
                $fbId = isset($p['fallbackFolderId']) ? $p['fallbackFolderId'] : '';
                $mState['folders'] = array_values(array_filter($mState['folders'], function($f) use ($delId) { return $f['id'] !== $delId; }));
                foreach ($mState['items'] as $k => $it) {
                    if (isset($it['folderId']) && $it['folderId'] === $delId) $mState['items'][$k]['folderId'] = $fbId;
                }
            } elseif ($op === 'save_item' && !empty($p['item']['id'])) {
                $found = false;
                foreach ($mState['items'] as $k => $it) {
                    if ($it['id'] === $p['item']['id']) { $mState['items'][$k] = $p['item']; $found = true; break; }
                }
                if (!$found) array_unshift($mState['items'], $p['item']);
            } elseif ($op === 'delete_item' && !empty($p['itemId'])) {
                $delId = $p['itemId'];
                $mState['items'] = array_values(array_filter($mState['items'], function($it) use ($delId) { return $it['id'] !== $delId; }));
            }
            @file_put_contents($mediaFile, json_encode($mState, JSON_UNESCAPED_UNICODE));
        }
        echo json_encode(['ok' => true], JSON_UNESCAPED_UNICODE);
        exit;
    }
    echo json_encode(['ok' => true, 'folders' => $mState['folders'], 'items' => $mState['items']], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'mail_inbox') {
    $mCfg = readSmtpConfig($smtpFile);
    if (empty($mCfg['pass'])) {
        echo json_encode(['ok' => false, 'error' => 'Chưa cấu hình mật khẩu Email công ty.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $fld = (isset($_GET['folder']) && ($_GET['folder'] === 'Sent' || $_GET['folder'] === 'INBOX.Sent')) ? 'INBOX.Sent' : 'INBOX';
    $fp = @stream_socket_client('ssl://imap.hostinger.com:993', $errno, $errstr, 12);
    if (!$fp) {
        echo json_encode(['ok' => false, 'error' => "Lỗi kết nối IMAP: $errstr"], JSON_UNESCAPED_UNICODE);
        exit;
    }
    stream_set_timeout($fp, 12);
    @fgets($fp, 1024);
    $qU = '"' . addcslashes($mCfg['user'], '\\"') . '"';
    $qP = '"' . addcslashes($mCfg['pass'], '\\"') . '"';
    fwrite($fp, "M1 LOGIN $qU $qP\r\n");
    $ok = false;
    while (!feof($fp)) {
        $ln = fgets($fp, 1024);
        if ($ln === false || preg_match('/^M1 (NO|BAD)/', $ln)) break;
        if (preg_match('/^M1 OK/', $ln)) { $ok = true; break; }
    }
    if (!$ok) {
        fclose($fp);
        echo json_encode(['ok' => false, 'error' => 'Không đăng nhập được IMAP Hostinger.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    fwrite($fp, "M2 EXAMINE \"$fld\"\r\n");
    $exists = 0;
    while (!feof($fp)) {
        $ln = fgets($fp, 1024);
        if ($ln === false) break;
        if (preg_match('/^\*\s+(\d+)\s+EXISTS/', $ln, $m)) $exists = (int)$m[1];
        if (preg_match('/^M2 /', $ln)) break;
    }
    $emails = [];
    if ($exists > 0) {
        $start = max(1, $exists - 14);
        fwrite($fp, "M3 FETCH $start:$exists (FLAGS BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE)])\r\n");
        $rawMsgs = [];
        $cur = null;
        while (!feof($fp)) {
            $ln = fgets($fp, 2048);
            if ($ln === false || preg_match('/^M3 /', $ln)) {
                if ($cur) $rawMsgs[] = $cur;
                break;
            }
            if (preg_match('/^\*\s+(\d+)\s+FETCH\s+\((.*)$/', trim($ln), $m)) {
                if ($cur) $rawMsgs[] = $cur;
                $cur = ['seq' => (int)$m[1], 'seen' => (strpos($m[2], '\\Seen') !== false), 'hdr' => ''];
                continue;
            }
            if ($cur && trim($ln) !== ')') {
                $cur['hdr'] .= $ln;
            }
        }
        foreach (array_reverse($rawMsgs) as $rm) {
            $unfolded = preg_replace("/\r?\n[ \t]+/", ' ', $rm['hdr']);
            $f = ''; $t = ''; $s = ''; $d = '';
            foreach (preg_split("/\r?\n/", $unfolded) as $hl) {
                if (stripos($hl, 'From:') === 0) $f = function_exists('iconv_mime_decode') ? @iconv_mime_decode(trim(substr($hl, 5)), 0, 'UTF-8') : trim(substr($hl, 5));
                elseif (stripos($hl, 'To:') === 0) $t = function_exists('iconv_mime_decode') ? @iconv_mime_decode(trim(substr($hl, 3)), 0, 'UTF-8') : trim(substr($hl, 3));
                elseif (stripos($hl, 'Subject:') === 0) $s = function_exists('iconv_mime_decode') ? @iconv_mime_decode(trim(substr($hl, 8)), 0, 'UTF-8') : trim(substr($hl, 8));
                elseif (stripos($hl, 'Date:') === 0) $d = trim(substr($hl, 5));
            }
            $emails[] = ['seq' => $rm['seq'], 'seen' => $rm['seen'], 'from' => $f, 'to' => $t, 'subject' => $s ?: '(Không tiêu đề)', 'date' => $d];
        }
    }
    @fwrite($fp, "M4 LOGOUT\r\n");
    @fclose($fp);
    echo json_encode(['ok' => true, 'folder' => $fld, 'total' => $exists, 'emails' => $emails], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'mail_tracking_feed') {
    $st = file_exists($emailTrackFile) ? (json_decode((string)@file_get_contents($emailTrackFile), true) ?: ['revision' => 1, 'messages' => [], 'events' => []]) : ['revision' => 1, 'messages' => [], 'events' => []];
    $since = isset($_GET['since']) ? (int)$_GET['since'] : 0;
    $newEvs = array_values(array_filter($st['events'] ?? [], function ($ev) use ($since) { return (int)($ev['rev'] ?? 0) > $since; }));
    echo json_encode(['ok' => true, 'revision' => (int)($st['revision'] ?? 1), 'events' => $newEvs, 'messages' => array_slice(array_reverse(array_values($st['messages'] ?? [])), 0, 100)], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'commission_settings') {
    $defComm = ['defaultRatePct' => 10, 'monthlyGoalUsd' => 1000, 'repRates' => new stdClass(), 'manualAdjustments' => [], 'updatedAt' => gmdate('c')];
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $in = json_decode((string)file_get_contents('php://input'), true) ?: [];
        $saveObj = [
            'defaultRatePct' => isset($in['defaultRatePct']) ? max(0, min(100, (float)$in['defaultRatePct'])) : 10,
            'monthlyGoalUsd' => isset($in['monthlyGoalUsd']) ? max(0, (float)$in['monthlyGoalUsd']) : 1000,
            'repRates' => (!empty($in['repRates']) && is_array($in['repRates'])) ? $in['repRates'] : new stdClass(),
            'manualAdjustments' => (!empty($in['manualAdjustments']) && is_array($in['manualAdjustments'])) ? array_values($in['manualAdjustments']) : [],
            'updatedAt' => gmdate('c')
        ];
        @file_put_contents($commCfgFile, json_encode($saveObj, JSON_UNESCAPED_UNICODE));
        echo json_encode(['ok' => true, 'settings' => $saveObj], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $curComm = file_exists($commCfgFile) ? array_merge($defComm, json_decode((string)@file_get_contents($commCfgFile), true) ?: []) : $defComm;
    echo json_encode(['ok' => true, 'settings' => $curComm], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'mail_status') {
    $mCfg = readSmtpConfig($smtpFile);
    echo json_encode([
        'ok' => true,
        'configured' => !empty($mCfg['pass']),
        'host' => $mCfg['host'],
        'port' => (int)$mCfg['port'],
        'fromEmail' => $mCfg['fromEmail'],
        'fromName' => $mCfg['fromName']
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'save_smtp_config' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $payload = json_decode(file_get_contents('php://input'), true);
    $cur = readSmtpConfig($smtpFile);
    if (!empty($payload['user'])) { $cur['user'] = trim($payload['user']); $cur['fromEmail'] = $cur['user']; }
    if (!empty($payload['pass'])) { $cur['pass'] = (string)$payload['pass']; }
    if (!empty($payload['fromName'])) { $cur['fromName'] = trim($payload['fromName']); }
    @file_put_contents($smtpFile, json_encode($cur, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    echo json_encode(['ok' => true, 'fromEmail' => $cur['fromEmail']], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'send_mail' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $payload = json_decode(file_get_contents('php://input'), true);
    if (!is_array($payload)) {
        echo json_encode(['ok' => false, 'error' => 'Payload không hợp lệ.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    echo json_encode(sendHostingerSmtpPhp($payload, $smtpFile), JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'ping') {
    $db = readSharedDb($dbFile);
    echo json_encode([
        'ok' => true,
        'app' => 'NailFlowCRM',
        'mode' => 'server_php',
        'revision' => (int)$db['revision'],
        'publicUrl' => $publicUrl
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'daily_backups') {
    $db = readSharedDb($dbFile);
    if ($_SERVER['REQUEST_METHOD'] === 'GET' && !empty($_GET['download'])) {
        $dlDate = preg_replace('/[^0-9\-]/', '', (string)$_GET['download']);
        $dlFile = $dailyBackupDir . DIRECTORY_SEPARATOR . 'SimpleCRM-Backup-' . $dlDate . '.json';
        if (file_exists($dlFile)) {
            echo file_get_contents($dlFile);
            exit;
        }
    }
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $in = json_decode(file_get_contents('php://input'), true) ?: [];
        $bAct = (string)($in['action'] ?? 'snapshot_now');
        if ($bAct === 'restore' && !empty($in['date'])) {
            $rDate = preg_replace('/[^0-9\-]/', '', (string)$in['date']);
            $rFile = $dailyBackupDir . DIRECTORY_SEPARATOR . 'SimpleCRM-Backup-' . $rDate . '.json';
            if (file_exists($rFile)) {
                $rData = json_decode((string)file_get_contents($rFile), true);
                if (is_array($rData) && isset($rData['leads'])) {
                    $db['leads'] = is_array($rData['leads']) ? $rData['leads'] : [];
                    $db['deletedIds'] = is_array($rData['deletedIds'] ?? null) ? $rData['deletedIds'] : [];
                    if (!empty($rData['salesTeam'])) $db['salesTeam'] = $rData['salesTeam'];
                    $db['revision'] = (int)$db['revision'] + 1;
                    $db['updatedAt'] = gmdate('c');
                    writeSharedDb($dbFile, $db);
                }
            }
        }
    }
    saveDailyBackupPhp($dailyBackupDir, $db);
    echo json_encode(['ok' => true, 'today' => date('Y-m-d'), 'revision' => (int)$db['revision'], 'backups' => listDailyBackupsPhp($dailyBackupDir)], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'ai_knowledge') {
    $docs = [];
    if (file_exists($aiKbFile)) {
        $dec = json_decode(@file_get_contents($aiKbFile), true);
        if (is_array($dec)) $docs = $dec;
    }
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $in = json_decode(file_get_contents('php://input'), true);
        if (is_array($in)) {
            $kbAct = isset($in['action']) ? (string)$in['action'] : 'upsert';
            if ($kbAct === 'delete' && !empty($in['id'])) {
                $delId = (string)$in['id'];
                $docs = array_values(array_filter($docs, function($d) use ($delId) { return ($d['id'] ?? '') !== $delId; }));
            } elseif (!empty($in['doc']) && is_array($in['doc'])) {
                $newDoc = $in['doc'];
                $newId = (string)($newDoc['id'] ?? '');
                $docs = array_values(array_filter($docs, function($d) use ($newId) { return ($d['id'] ?? '') !== $newId; }));
                array_unshift($docs, $newDoc);
            }
            @file_put_contents($aiKbFile, json_encode($docs, JSON_UNESCAPED_UNICODE));
        }
    }
    echo json_encode(['ok' => true, 'docs' => $docs], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'ai_config') {
    $cur = ['provider' => 'auto', 'apiKey' => ''];
    if (file_exists($aiCfgFile)) {
        $dec = json_decode(@file_get_contents($aiCfgFile), true);
        if (is_array($dec)) $cur = array_merge($cur, $dec);
    }
    if ($_SERVER['REQUEST_METHOD'] === 'POST') {
        $in = json_decode(file_get_contents('php://input'), true);
        if (is_array($in)) {
            if (!empty($in['provider'])) $cur['provider'] = (string)$in['provider'];
            if (!empty($in['apiKey'])) $cur['apiKey'] = trim((string)$in['apiKey']);
            @file_put_contents($aiCfgFile, json_encode($cur, JSON_UNESCAPED_UNICODE));
        }
    }
    $k = (string)$cur['apiKey'];
    $masked = strlen($k) > 8 ? (substr($k, 0, 4) . '...' . substr($k, -4)) : ($k !== '' ? '****' : '');
    echo json_encode(['ok' => true, 'provider' => $cur['provider'], 'hasServerKey' => ($k !== ''), 'maskedKey' => $masked], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'ai_extract' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $cur = ['provider' => 'gemini_ultra', 'apiKey' => ''];
    if (file_exists($aiCfgFile)) {
        $dec = json_decode(@file_get_contents($aiCfgFile), true);
        if (is_array($dec)) $cur = array_merge($cur, $dec);
    }
    $in = json_decode(file_get_contents('php://input'), true);
    $useKey = !empty($in['apiKey']) ? trim((string)$in['apiKey']) : (string)$cur['apiKey'];
    $isGemKey = ($useKey !== '') && strpos($useKey, 'sk-') !== 0 && strpos($useKey, 'gsk_') !== 0;
    if (!$isGemKey || !function_exists('curl_init')) {
        echo json_encode(['ok' => false, 'noKey' => true], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $mimeT = !empty($in['mimeType']) ? (string)$in['mimeType'] : 'image/jpeg';
    $b64D = isset($in['base64Data']) ? (string)$in['base64Data'] : '';
    $prompt = 'Trích xuất đầy đủ, rõ ràng và chính xác toàn bộ nội dung văn bản, kịch bản sale, bảng giá hoặc kiến thức quan trọng trong tài liệu/hình ảnh này. Giữ nguyên ngôn ngữ gốc, đi thẳng vào nội dung chính, không bình luận thừa.';
    $body = [
        'contents' => [['role' => 'user', 'parts' => [['text' => $prompt], ['inline_data' => ['mime_type' => $mimeT, 'data' => $b64D]]]]],
        'generationConfig' => ['temperature' => 0.2, 'maxOutputTokens' => 4096]
    ];
    $extText = '';
    $usedM = '';
    foreach (['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro'] as $mName) {
        $ch = curl_init('https://generativelanguage.googleapis.com/v1beta/models/' . $mName . ':generateContent?key=' . urlencode($useKey));
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
            CURLOPT_POSTFIELDS => json_encode($body),
            CURLOPT_TIMEOUT => 35
        ]);
        $raw = curl_exec($ch);
        curl_close($ch);
        $dec = json_decode((string)$raw, true);
        if (!empty($dec['candidates'][0]['content']['parts'])) {
            foreach ($dec['candidates'][0]['content']['parts'] as $p) $extText .= ($p['text'] ?? '');
            if (trim($extText) !== '') { $usedM = $mName; break; }
        }
    }
    echo json_encode(['ok' => (trim($extText) !== ''), 'text' => $extText, 'modelUsed' => $usedM], JSON_UNESCAPED_UNICODE);
    exit;
}

$callAudioDir = $dataDir . DIRECTORY_SEPARATOR . 'call-audio';
if (!is_dir($callAudioDir)) {
    @mkdir($callAudioDir, 0755, true);
}

if ($action === 'upload_call_audio' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $in = json_decode((string)file_get_contents('php://input'), true);
    if (!is_array($in) || empty($in['base64Audio'])) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'Thiếu dữ liệu âm thanh cuộc gọi.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $rawId = isset($in['recId']) ? preg_replace('/[^a-zA-Z0-9_-]/', '', (string)$in['recId']) : ('rec_' . time() . '_' . mt_rand(1000, 9999));
    if ($rawId === '') $rawId = 'rec_' . time();
    $mimeClean = strtolower(trim(explode(';', (string)($in['mimeType'] ?? 'audio/webm'))[0]));
    $extMap = ['audio/webm' => 'webm', 'video/webm' => 'webm', 'audio/ogg' => 'ogg', 'audio/mpeg' => 'mp3', 'audio/mp3' => 'mp3', 'audio/mp4' => 'm4a', 'audio/x-m4a' => 'm4a', 'audio/aac' => 'm4a', 'audio/wav' => 'wav'];
    $ext = isset($extMap[$mimeClean]) ? $extMap[$mimeClean] : 'webm';
    $b64 = (string)$in['base64Audio'];
    if (strpos($b64, ',') !== false) $b64 = substr($b64, strpos($b64, ',') + 1);
    $bin = base64_decode($b64, true);
    if ($bin === false || strlen($bin) < 64) {
        http_response_code(400);
        echo json_encode(['ok' => false, 'error' => 'Dữ liệu âm thanh không hợp lệ.'], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $safeFile = substr($rawId, 0, 72) . '.' . $ext;
    @file_put_contents($callAudioDir . DIRECTORY_SEPARATOR . $safeFile, $bin);
    echo json_encode([
        'ok'        => true,
        'fileName'  => $safeFile,
        'sizeBytes' => strlen($bin),
        'streamUrl' => 'api.php?action=stream_call_audio&file=' . rawurlencode($safeFile)
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'stream_call_audio' && $_SERVER['REQUEST_METHOD'] === 'GET') {
    $fileReq = isset($_GET['file']) ? basename((string)$_GET['file']) : '';
    $fp = $callAudioDir . DIRECTORY_SEPARATOR . $fileReq;
    if (!preg_match('/^[a-zA-Z0-9_-]{3,80}\.(webm|ogg|mp3|m4a|wav|mp4)$/', $fileReq) || !is_file($fp)) {
        http_response_code(404);
        exit;
    }
    $ext = strtolower(pathinfo($fp, PATHINFO_EXTENSION));
    $ctMap = ['webm' => 'audio/webm', 'ogg' => 'audio/ogg', 'mp3' => 'audio/mpeg', 'm4a' => 'audio/mp4', 'mp4' => 'audio/mp4', 'wav' => 'audio/wav'];
    header('Content-Type: ' . ($ctMap[$ext] ?? 'application/octet-stream'));
    header('Content-Length: ' . filesize($fp));
    readfile($fp);
    exit;
}

if ($action === 'ai_call_analyze' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $cur = ['provider' => 'gemini_ultra', 'apiKey' => ''];
    if (file_exists($aiCfgFile)) {
        $dec = json_decode((string)@file_get_contents($aiCfgFile), true);
        if (is_array($dec)) $cur = array_merge($cur, $dec);
    }
    $in = json_decode((string)file_get_contents('php://input'), true);
    if (!is_array($in)) $in = [];
    $useKey = !empty($in['apiKey']) ? trim((string)$in['apiKey']) : (string)$cur['apiKey'];
    $isGemKey = ($useKey !== '') && strpos($useKey, 'sk-') !== 0 && strpos($useKey, 'gsk_') !== 0;
    if (!$isGemKey || !function_exists('curl_init')) {
        echo json_encode(['ok' => false, 'noKey' => true], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $mimeT = strtolower(trim(explode(';', (string)($in['mimeType'] ?? 'audio/webm'))[0]));
    if ($mimeT === 'video/webm' || $mimeT === '') $mimeT = 'audio/webm';
    $b64Audio = isset($in['base64Audio']) ? (string)$in['base64Audio'] : '';
    if (strpos($b64Audio, ',') !== false) $b64Audio = substr($b64Audio, strpos($b64Audio, ',') + 1);
    $parts = [['text' => (string)($in['prompt'] ?? '')]];
    if ($b64Audio !== '') $parts[] = ['inline_data' => ['mime_type' => $mimeT, 'data' => $b64Audio]];
    $body = [
        'contents' => [['role' => 'user', 'parts' => $parts]],
        'generationConfig' => ['temperature' => 0.1, 'maxOutputTokens' => 4096, 'responseMimeType' => 'application/json']
    ];
    $rawText = '';
    $usedModel = '';
    foreach (['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-2.5-pro'] as $mCandidate) {
        $ch = curl_init('https://generativelanguage.googleapis.com/v1beta/models/' . $mCandidate . ':generateContent?key=' . urlencode($useKey));
        curl_setopt_array($ch, [
            CURLOPT_POST           => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER     => ['Content-Type: application/json'],
            CURLOPT_POSTFIELDS     => json_encode($body),
            CURLOPT_TIMEOUT        => 55
        ]);
        $respRaw = curl_exec($ch);
        curl_close($ch);
        $dec = json_decode((string)$respRaw, true);
        if (!empty($dec['candidates'][0]['content']['parts'])) {
            foreach ($dec['candidates'][0]['content']['parts'] as $p) {
                if (empty($p['thought'])) $rawText .= ($p['text'] ?? '');
            }
            if (trim($rawText) === '') {
                foreach ($dec['candidates'][0]['content']['parts'] as $p) $rawText .= ($p['text'] ?? '');
            }
            if (trim($rawText) !== '') { $usedModel = $mCandidate; break; }
        }
    }
    echo json_encode(['ok' => (trim($rawText) !== ''), 'rawJson' => $rawText, 'modelUsed' => $usedModel], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($action === 'ai_chat' && $_SERVER['REQUEST_METHOD'] === 'POST') {
    $cur = ['provider' => 'gemini_ultra', 'apiKey' => ''];
    if (file_exists($aiCfgFile)) {
        $dec = json_decode(@file_get_contents($aiCfgFile), true);
        if (is_array($dec)) $cur = array_merge($cur, $dec);
    }
    $in = json_decode(file_get_contents('php://input'), true);
    $prov = !empty($in['provider']) ? (string)$in['provider'] : $cur['provider'];
    $useKey = !empty($in['apiKey']) ? trim((string)$in['apiKey']) : (string)$cur['apiKey'];
    if ($useKey === '' || $prov === 'builtin' || !function_exists('curl_init')) {
        echo json_encode(['ok' => false, 'noKey' => true], JSON_UNESCAPED_UNICODE);
        exit;
    }
    $sys = isset($in['systemPrompt']) ? (string)$in['systemPrompt'] : '';
    $msgs = (isset($in['messages']) && is_array($in['messages'])) ? $in['messages'] : [];
    $looksGem = strpos($useKey, 'sk-') !== 0 && strpos($useKey, 'gsk_') !== 0;
    $isGemini = ($prov !== 'openai') && (strpos($prov, 'gemini') === 0 || $looksGem);
    $reply = '';
    $usedModel = '';
    if ($isGemini) {
        $contents = [];
        foreach ($msgs as $m) {
            $txt = trim((string)($m['content'] ?? ''));
            if ($txt === '') continue;
            $role = (($m['role'] ?? '') === 'assistant' || ($m['role'] ?? '') === 'model') ? 'model' : 'user';
            if (empty($contents) && $role === 'model') continue;
            $lastIdx = count($contents) - 1;
            if ($lastIdx >= 0 && $contents[$lastIdx]['role'] === $role) {
                $contents[$lastIdx]['parts'][0]['text'] .= "\n\n" . $txt;
            } else {
                $contents[] = ['role' => $role, 'parts' => [['text' => $txt]]];
            }
        }
        if (empty($contents)) $contents[] = ['role' => 'user', 'parts' => [['text' => 'Xin chào']]];
        $cascade = ($prov === 'gemini_flash')
            ? ['gemini-3.5-flash-lite', 'gemini-3-flash-preview', 'gemini-3.1-flash-lite', 'gemini-2.5-flash', 'gemini-2.5-pro']
            : ['gemini-3-flash-preview', 'gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-2.5-pro', 'gemini-2.5-flash'];
        foreach ($cascade as $mCandidate) {
            $ch = curl_init('https://generativelanguage.googleapis.com/v1beta/models/' . $mCandidate . ':generateContent?key=' . urlencode($useKey));
            curl_setopt_array($ch, [
                CURLOPT_POST => true,
                CURLOPT_RETURNTRANSFER => true,
                CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
                CURLOPT_POSTFIELDS => json_encode(['systemInstruction' => ['parts' => [['text' => $sys]]], 'contents' => $contents, 'generationConfig' => ['temperature' => 0.7, 'maxOutputTokens' => 4096]]),
                CURLOPT_TIMEOUT => 35
            ]);
            $raw = curl_exec($ch);
            curl_close($ch);
            $dec = json_decode((string)$raw, true);
            if (!empty($dec['candidates'][0]['content']['parts'])) {
                foreach ($dec['candidates'][0]['content']['parts'] as $p) {
                    if (empty($p['thought'])) $reply .= ($p['text'] ?? '');
                }
                if (trim($reply) === '') {
                    foreach ($dec['candidates'][0]['content']['parts'] as $p) $reply .= ($p['text'] ?? '');
                }
                if (trim($reply) !== '') { $usedModel = $mCandidate; break; }
            }
        }
    } else {
        $isGroq = strpos($useKey, 'gsk_') === 0;
        $url = $isGroq ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
        $model = $isGroq ? 'llama-3.3-70b-versatile' : 'gpt-4o-mini';
        $oaMsgs = [['role' => 'system', 'content' => $sys]];
        foreach ($msgs as $m) $oaMsgs[] = ['role' => (string)($m['role'] ?? 'user'), 'content' => (string)($m['content'] ?? '')];
        $ch = curl_init($url);
        curl_setopt_array($ch, [
            CURLOPT_POST => true,
            CURLOPT_RETURNTRANSFER => true,
            CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Authorization: Bearer ' . $useKey],
            CURLOPT_POSTFIELDS => json_encode(['model' => $model, 'temperature' => 0.7, 'messages' => $oaMsgs]),
            CURLOPT_TIMEOUT => 28
        ]);
        $raw = curl_exec($ch);
        curl_close($ch);
        $dec = json_decode((string)$raw, true);
        $reply = (string)($dec['choices'][0]['message']['content'] ?? '');
        $usedModel = $model;
    }
    echo json_encode(['ok' => ($reply !== ''), 'reply' => $reply, 'modelUsed' => $usedModel], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $since = isset($_GET['since']) ? (int)$_GET['since'] : 0;
    $db = readSharedDb($dbFile);
    $srvInfo = [
        'ok' => true,
        'mode' => 'server_php',
        'revision' => (int)$db['revision'],
        'publicUrl' => $publicUrl
    ];
    if ($since > 0 && $since >= (int)$db['revision']) {
        echo json_encode([
            'ok' => true,
            'upToDate' => true,
            'revision' => (int)$db['revision'],
            'serverInfo' => $srvInfo
        ], JSON_UNESCAPED_UNICODE);
        exit;
    }

    echo json_encode([
        'ok' => true,
        'upToDate' => false,
        'revision' => (int)$db['revision'],
        'updatedAt' => isset($db['updatedAt']) ? $db['updatedAt'] : gmdate('c'),
        'leads' => empty($db['leads']) ? new stdClass() : $db['leads'],
        'deletedIds' => empty($db['deletedIds']) ? new stdClass() : $db['deletedIds'],
        'salesTeam' => isset($db['salesTeam']) ? $db['salesTeam'] : ['Leon', 'Sully'],
        'serverInfo' => $srvInfo
    ], JSON_UNESCAPED_UNICODE);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    $rawBody = file_get_contents('php://input');
    $payload = json_decode($rawBody, true);
    $db = readSharedDb($dbFile);
    $nowIso = gmdate('c');

    if (is_array($payload)) {
        $act = isset($payload['action']) ? $payload['action'] : 'push';
        if ($act === 'reset') {
            $db['leads'] = [];
            $db['deletedIds'] = [];
            $db['revision'] = (int)$db['revision'] + 1;
            $db['updatedAt'] = $nowIso;
            writeSharedDb($dbFile, $db);
        } else {
            $changed = false;
            if (!empty($payload['deletedIds']) && is_array($payload['deletedIds'])) {
                foreach ($payload['deletedIds'] as $delId) {
                    $idStr = (string)$delId;
                    if ($idStr !== '') {
                        $db['deletedIds'][$idStr] = $nowIso;
                        unset($db['leads'][$idStr]);
                        $changed = true;
                    }
                }
            }
            if (!empty($payload['upserts']) && is_array($payload['upserts'])) {
                foreach ($payload['upserts'] as $item) {
                    if (is_array($item) && !empty($item['id'])) {
                        if (isDemoLeadPhp($item)) {
                            $dId = (string)$item['id'];
                            unset($db['leads'][$dId]);
                            $db['deletedIds'][$dId] = '2099-12-31T23:59:59.000Z';
                            continue;
                        }
                        $idStr = (string)$item['id'];
                        if (($item['status'] ?? 'raw') !== 'won') {
                            $item['wonAt'] = '';
                            unset($item['fulfillment']);
                        }
                        if (isset($db['leads'][$idStr]) && is_array($db['leads'][$idStr])) {
                            $prev = $db['leads'][$idStr];
                            $recMap = [];
                            foreach ([$item['callRecordings'] ?? [], $prev['callRecordings'] ?? []] as $rArr) {
                                if (is_array($rArr)) {
                                    foreach ($rArr as $rc) {
                                        if (!is_array($rc)) continue;
                                        $rk = !empty($rc['id']) ? (string)$rc['id'] : (($rc['url'] ?? '') . '_' . ($rc['at'] ?? ''));
                                        if ($rk !== '' && !isset($recMap[$rk])) $recMap[$rk] = $rc;
                                    }
                                }
                            }
                            if (!empty($recMap)) {
                                $mergedRecs = array_values($recMap);
                                usort($mergedRecs, function($a, $b) { return strcmp((string)($b['at'] ?? ''), (string)($a['at'] ?? '')); });
                                $item['callRecordings'] = $mergedRecs;
                            }
                            $prevCare = isset($prev['lastCaredAt']) ? (int)$prev['lastCaredAt'] : 0;
                            $itemCare = isset($item['lastCaredAt']) ? (int)$item['lastCaredAt'] : 0;
                            if ($itemCare <= 0 && $prevCare > 0) {
                                $item['lastCaredAt'] = $prevCare;
                            }
                        }
                        unset($db['deletedIds'][$idStr]);
                        $db['leads'][$idStr] = $item;
                        $changed = true;
                    }
                }
            }
            if (!empty($payload['salesTeam']) && is_array($payload['salesTeam'])) {
                $db['salesTeam'] = array_values(array_filter(array_map('trim', $payload['salesTeam'])));
                $changed = true;
            }
            if ($changed) {
                $db['revision'] = (int)$db['revision'] + 1;
                $db['updatedAt'] = $nowIso;
                writeSharedDb($dbFile, $db);
                saveDailyBackupPhp($dailyBackupDir, $db);
            }
        }
    }

    echo json_encode([
        'ok' => true,
        'revision' => (int)$db['revision']
    ], JSON_UNESCAPED_UNICODE);
    exit;
}
