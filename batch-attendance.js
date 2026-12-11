// Eduneers — shared batch attendance logic.
// Extracted from batch-attendance.html so the same code runs on both
// batch-attendance.html (standalone page) and index.html (batch view).
// Loaded AFTER index.js on index.html, so showToast / playBeep /
// toggleDarkMode / toggleSidebar / logout from index.js are reused;
// on the standalone page those helpers are provided by its small
// inline script. Nothing in this file redefines them.

// ---- API endpoints (from config.js, with hardcoded fallback) ----
var _EDUNEERS_CFG = (typeof window !== 'undefined' && window.EDUNEERS_CONFIG) || {};
var BATCH_ATTENDANCE_API = _EDUNEERS_CFG.ATTENDANCE_API_URL || "https://script.google.com/macros/s/AKfycbw6v50o3s8mR5_D4-L9wE8j6D7eM8lO7fE2zK_O5I8S71577H3T4F9M49D6B8o/exec";
var BATCH_GRADES_API = _EDUNEERS_CFG.GRADES_API_URL || "https://script.google.com/macros/s/AKfycbyATAge8KOnxJorTSRBKhp01ZNC292S0ScLyUGqyAO8WIJaDbNJi_8htuQhoRNooHrI/exec";
// Compatibility aliases (window properties only — never redeclare a
// lexical `let GRADES_API` from grades.js).
if (typeof window !== 'undefined') {
    if (typeof window.ATTENDANCE_API === 'undefined') window.ATTENDANCE_API = BATCH_ATTENDANCE_API;
    if (typeof window.GRADES_API === 'undefined') window.GRADES_API = BATCH_GRADES_API;
}

var _xlsxLibLoaded = false;
window.lastBatchResults = null;

// ---- Small helpers: reuse the page's showToast / playBeep if present ----
function batchToast(text, type) {
    if (typeof showToast === 'function') { showToast(text, type); return; }
    var t = document.getElementById('toast');
    if (t) {
        t.innerText = text;
        t.style.display = 'block';
        setTimeout(function () { t.style.display = 'none'; }, 4000);
    } else if (typeof alert === 'function') {
        alert(text);
    }
}

function batchBeep(type) {
    if (typeof playBeep === 'function') {
        try { playBeep(type); } catch (e) { /* audio is best-effort */ }
    }
}

// ---- Group API helpers (only define if the page hasn't already) ----
if (typeof getEffectiveApi === 'undefined') {
    window.getEffectiveApi = function (originalUrl) {
        var currentGroup = localStorage.getItem('userGroup') || 'Group A';
        var groupOverride = localStorage.getItem('GROUP_API_' + currentGroup);
        return groupOverride || originalUrl;
    };
}

if (typeof getApiForGroup === 'undefined') {
    window.getApiForGroup = function (groupName) {
        var override = localStorage.getItem('GROUP_API_' + groupName);
        return override || BATCH_GRADES_API;
    };
}

if (typeof getAttendanceApiForGroup === 'undefined') {
    window.getAttendanceApiForGroup = function (groupName) {
        var override = localStorage.getItem('GROUP_ATT_API_' + groupName);
        return override || BATCH_ATTENDANCE_API;
    };
}

if (typeof getAuthParams === 'undefined') {
    window.getAuthParams = function () {
        return '&email=' + encodeURIComponent(localStorage.getItem('userEmail')) + '&token=' + encodeURIComponent(localStorage.getItem('sessionToken')) + '&group=' + encodeURIComponent(localStorage.getItem('userGroup'));
    };
}

if (typeof getAuthParamsForGroup === 'undefined') {
    window.getAuthParamsForGroup = function (groupName) {
        return '&email=' + encodeURIComponent(localStorage.getItem('userEmail')) + '&token=' + encodeURIComponent(localStorage.getItem('sessionToken')) + '&group=' + encodeURIComponent(groupName);
    };
}

function loadXlsxLib() {
    return new Promise(function (resolve, reject) {
        if (typeof XLSX !== 'undefined') { _xlsxLibLoaded = true; resolve(); return; }
        var script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
        script.onload = function () { _xlsxLibLoaded = true; resolve(); };
        script.onerror = function () { reject(new Error('Failed to load XLSX library')); };
        document.head.appendChild(script);
    });
}

function normalizeCode(val) {
    if (!val) return null;
    var trimmed = val.toString().trim().toUpperCase();
    var arabicMap = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9' };
    trimmed = trimmed.replace(/[٠-٩]/g, function(c) { return arabicMap[c]; });
    var match = trimmed.match(/^([A-Z]\d+)(EDUR9)?$/);
    if (match) return match[1] + 'EDUR9';
    var numMatch = trimmed.match(/^(\d+)$/);
    if (numMatch) {
        var group = localStorage.getItem('userGroup') || 'Group A';
        var letter = group.replace('Group ', '').trim();
        return letter + numMatch[1] + 'EDUR9';
    }
    return null;
}

function extractCodesFromSheet(rows) {
    var codes = [];
    var codeCol = -1;
    for (var r = 0; r < Math.min(10, rows.length); r++) {
        var row = rows[r];
        if (!row) continue;
        for (var c = 0; c < row.length; c++) {
            var cell = (row[c] || '').toString().trim();
            if (/^codes?$/i.test(cell)) { codeCol = c; break; }
        }
        if (codeCol !== -1) break;
    }
    if (codeCol === -1) {
        for (var r2 = 0; r2 < rows.length; r2++) {
            var row2 = rows[r2];
            if (!row2) continue;
            for (var c2 = 0; c2 < row2.length; c2++) {
                var cell2 = (row2[c2] || '').toString().trim();
                var code = normalizeCode(cell2);
                if (code) codes.push(code);
            }
        }
    } else {
        for (var r3 = 0; r3 < rows.length; r3++) {
            var row3 = rows[r3];
            if (!row3 || !row3[codeCol]) continue;
            var cell3 = row3[codeCol].toString().trim();
            var code = normalizeCode(cell3);
            if (code) codes.push(code);
        }
    }
    return codes.filter(function (v, i, a) { return a.indexOf(v) === i; });
}

function showBatchResults(results, logLines) {
    var container = document.getElementById('batchAttResults');
    var foundEl = document.getElementById('batchAttFoundCount');
    var successEl = document.getElementById('batchAttSuccessCount');
    var failEl = document.getElementById('batchAttFailCount');
    var crossedEl = document.getElementById('batchAttCrossedCount');
    var logEl = document.getElementById('batchAttLog');
    if (!container) return;
    container.style.display = 'block';
    var total = results.success + results.fail + (results.crossed || 0);
    if (foundEl) foundEl.innerText = '📌 الإجمالي: ' + total + ' كود';
    if (successEl) successEl.innerText = '✅ تم بنجاح: ' + results.success;
    if (crossedEl) {
        if (results.crossed) {
            crossedEl.style.display = 'inline-block';
            crossedEl.innerText = '🚫 خارج الصلاحيات: ' + results.crossed;
        } else {
            crossedEl.style.display = 'none';
        }
    }
    if (failEl) failEl.innerText = results.fail ? '❌ فشل: ' + results.fail : '';
    if (logEl) logEl.innerText = logLines.join('\n');
    var csvBtn = document.getElementById('batchAttCsvBtn');
    if (csvBtn) {
        var hasRows = window.lastBatchResults && window.lastBatchResults.rows && window.lastBatchResults.rows.length > 0;
        csvBtn.style.display = hasRows ? 'inline-block' : 'none';
    }
}

// ---- CSV export for batch results (new feature) ----
window.exportBatchResultsCsv = function () {
    var data = window.lastBatchResults;
    if (!data || !data.rows || data.rows.length === 0) {
        batchToast('❌ لا توجد نتائج بعد لتحميلها', 'error');
        return;
    }
    function esc(v) {
        v = (v === null || v === undefined) ? '' : String(v);
        return '"' + v.replace(/"/g, '""') + '"';
    }
    var lines = ['\uFEFFcode,status,note,lecture,group'];
    data.rows.forEach(function (r) {
        lines.push([esc(r.code), esc(r.status), esc(r.note), esc(data.lecture), esc(data.group)].join(','));
    });
    var blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = 'batch-attendance-lecture-' + data.lecture + '-' + data.date + '.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
};

window.processBatchAttendance = async function () {
    var lecEl = document.getElementById('batchAttLec');
    var lec = lecEl ? lecEl.value.trim() : '';
    if (!lec) return batchToast('❌ أدخل رقم المحاضرة', 'error');
    var fileInput = document.getElementById('batchAttFileInput');
    var sheetUrl = document.getElementById('batchAttSheetUrl').value.trim();
    var manualCodes = document.getElementById('batchAttManualCodes').value.trim();
    var addBehavior = document.getElementById('batchAttAddBehavior').checked;
    var btn = document.getElementById('batchAttSubmitBtn');

    if (!fileInput.files.length && !sheetUrl && !manualCodes) return batchToast('❌ ارفع ملف Excel أو أدخل رابط Google Sheet أو أدخل أكواد يدوياً', 'error');
    if (!confirm('هل أنت متأكد من تسجيل الحضور والسلوك للمحاضرة رقم ' + lec + ' للمتدربين المدخلين؟')) return;

    btn.disabled = true;
    btn.innerText = 'جاري المعالجة والرصد⏳';
    batchToast('⏳ جاري قراءة البيانات وتحديد الأكواد...', 'info');

    try {
        var codes = [];
        if (fileInput.files.length) {
            await loadXlsxLib();
            var file = fileInput.files[0];
            var data = await file.arrayBuffer();
            var workbook = XLSX.read(data, { type: 'array' });
            var sheet = workbook.Sheets[workbook.SheetNames[0]];
            var json = XLSX.utils.sheet_to_json(sheet, { header: 1 });
            codes = extractCodesFromSheet(json);
        } else if (sheetUrl) {
            var resp = await fetch(sheetUrl);
            if (!resp.ok) throw new Error('فشل تحميل رابط الشيت');
            var csvText = await resp.text();
            var rows = csvText.split('\n').map(function (r) { return r.split(','); });
            codes = extractCodesFromSheet(rows);
        } else if (manualCodes) {
            var lines = manualCodes.split(/[\n,;]+/);
            for (var i = 0; i < lines.length; i++) {
                var code = normalizeCode(lines[i]);
                if (code) codes.push(code);
            }
            codes = codes.filter(function (v, idx, a) { return a.indexOf(v) === idx; });
        }

        if (codes.length === 0) {
            btn.disabled = false;
            btn.innerText = '🚀 تنفيذ رصد الحضور والسلوك على جميع الطلاب';
            return batchToast('❌ لم يتم العثور على أكواد طلاب في التنسيق المدخل', 'error');
        }

        batchToast('✅ تم العثور على ' + codes.length + ' كود، جاري تسجيل الحضور والسلوك...', 'success');

        var userGroup = localStorage.getItem('userGroup') || 'Group A';
        var groupLetter = userGroup.replace('Group ', '').trim();
        var groupName = 'Group ' + groupLetter;
        var centralGradesApi = getApiForGroup(groupName);
        var centralAttApi = getAttendanceApiForGroup(groupName);
        var auth = getAuthParamsForGroup(groupName);

        var results = { success: 0, fail: 0, crossed: 0 };
        var logLines = [];
        var batchRows = [];

        for (var c = 0; c < codes.length; c++) {
            var code = codes[c];
            // Validate authorization group
            if (code.charAt(0) !== groupLetter) {
                results.crossed++;
                logLines.push('❌ ' + code + ' - خارج الصلاحيات (المجموعة ' + code.charAt(0) + ')');
                batchRows.push({ code: code, status: 'crossed', note: 'خارج الصلاحيات (المجموعة ' + code.charAt(0) + ')' });
                continue;
            }

            try {
                var scanTime = new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' });
                // 1. Central Attendance API
                var attRes = await fetch(centralAttApi + '?action=scan&qrCode=' + encodeURIComponent(code) + '&lectureNum=' + encodeURIComponent(lec) + '&group=' + encodeURIComponent(groupName) + '&time=' + encodeURIComponent(scanTime) + auth).then(function (r) { return r.json(); }).catch(function() { return { status: 'error' }; });

                // 2. Diploma Sheet (GRADES_API) — scan for attendance
                await fetch(centralGradesApi + '?action=scan&qrCode=' + encodeURIComponent(code) + '&lectureNum=' + encodeURIComponent(lec) + '&weight=15&group=' + encodeURIComponent(groupName) + auth).then(function (r) { return r.json(); }).catch(function() {});

                // 3. Central Extra API for Attitude (Behavior 5 pts)
                var existingF = localStorage.getItem('fb_' + code + '_' + lec) ? 5 : 0;
                if (addBehavior) {
                    await fetch(centralGradesApi + '?action=saveExtra&qrCode=' + encodeURIComponent(code) + '&lectureNum=' + encodeURIComponent(lec) + '&feedback=' + (existingF ? 1 : 0) + '&attitude=5&bonus=0&group=' + encodeURIComponent(groupName) + auth).catch(function() {});
                    localStorage.setItem('att_' + code + '_' + lec, '1');
                }

                // 4. Sync to Personal Sheet
                var linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
                var personalApi = linksMap[code] || localStorage.getItem('PERSONAL_API') || '';
                var personalSynced = !!personalApi;
                if (personalApi) {
                    var taskName = 'TASK ' + lec;
                    // Sync Attendance (15) (Fire and forget, match index.js)
                    fetch(personalApi + '?action=update&qrCode=' + encodeURIComponent(code) + '&taskName=' + encodeURIComponent(taskName) + '&category=' + encodeURIComponent('attendance .15') + '&val=15', {mode: 'no-cors'}).catch(function() {});

                    if (addBehavior) {
                        // Sync Attitude (5 or 10 if FB exists)
                        var combinedAtt = 5 + (existingF ? 5 : 0);
                        // Delay the attitude request by 2 seconds to avoid concurrent write locks on the same Google Sheet
                        setTimeout(function() {
                            fetch(personalApi + '?action=update&qrCode=' + encodeURIComponent(code) + '&taskName=' + encodeURIComponent(taskName) + '&category=' + encodeURIComponent('attitude .10') + '&val=' + combinedAtt, {mode: 'no-cors'}).catch(function() {});
                        }, 2000);
                    }
                } else {
                    logLines.push('⚠️ [' + groupName + '] ' + code + ' - لم يتم مزامنة الشيت الفردي (رابط غير موجود)');
                }

                results.success++;
                logLines.push('✅ [' + groupName + '] ' + code + ' - تم رصد الحضور' + (addBehavior ? ' والسلوك' : ''));
                batchRows.push({
                    code: code,
                    status: personalSynced ? 'success' : 'warning',
                    note: personalSynced ? ('تم رصد الحضور' + (addBehavior ? ' والسلوك' : '')) : 'لم يتم مزامنة الشيت الفردي (رابط غير موجود)'
                });
            } catch (e) {
                results.fail++;
                logLines.push('❌ [' + groupName + '] ' + code + ' - فشل الاتصال');
                batchRows.push({ code: code, status: 'fail', note: 'فشل الاتصال' });
            }
        }

        window.lastBatchResults = {
            lecture: lec,
            group: groupName,
            date: new Date().toISOString().slice(0, 10),
            results: results,
            rows: batchRows
        };
        showBatchResults(results, logLines);
        batchBeep('success');
        batchToast('✅ تم رصد الحضور والسلوك لـ ' + results.success + ' طالب بنجاح' + (results.fail ? '، فشل ' + results.fail : ''), 'success');
    } catch (e) {
        console.error('Batch attendance error:', e);
        batchToast('❌ حدث خطأ: ' + e.message, 'error');
    }

    btn.disabled = false;
    btn.innerText = '🚀 تنفيذ رصد الحضور والسلوك على جميع الطلاب';
};
