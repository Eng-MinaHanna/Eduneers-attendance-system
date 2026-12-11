// Added global gotoView for unified sidebar navigation
                function gotoView(page, view) {
                    localStorage.setItem('savedView', view);
                    if (window.location.pathname.endsWith(page)) {
                        switchView(view);
                        toggleSidebar();
                    } else {
                        window.location.href = page;
                    }
                }

// ==================== SECTION ====================
function initLecOptions() {
    let lecOptions = "";
    for (let i = 1; i <= 20; i++) lecOptions += `<option value="${i}">المحاضرة ${i}</option>`;
    
    const curLec = document.getElementById('currentLecNum');
    if (curLec && curLec.children.length === 0) curLec.innerHTML = lecOptions;

    let quizOptions = "";
    for (let i = 1; i <= 20; i++) quizOptions += `<option value="${i}">Quiz ${i}</option>`;
    
    const setQ = document.getElementById('setQNum');
    if (setQ && setQ.children.length === 0) setQ.innerHTML = quizOptions;
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initLecOptions);
} else {
    initLecOptions();
}

// ==================== SECTION ====================
// Backend URLs come from config.js (window.EDUNEERS_CONFIG); fall back to
// the same hardcoded deployments if config.js fails to load.
const EDUNEERS_CFG = (typeof window !== 'undefined' && window.EDUNEERS_CONFIG) || {};
const CENTRAL_LINKS_API = EDUNEERS_CFG.CENTRAL_LINKS_API || "https://script.google.com/macros/s/AKfycbxFT_0yMGQMp2tK_F3G_ndN-b5URC-PQOxaT63rLPExzCNyV6p9-UKGpKELVnJbc2LA/exec";

        // Single API for all operations - Grade Sheet handles scan/saveGrade/saveQuiz/saveExtra/getTop
        let GRADES_API = EDUNEERS_CFG.GRADES_API_URL || "https://script.google.com/macros/s/AKfycbyATAge8KOnxJorTSRBKhp01ZNC292S0ScLyUGqyAO8WIJaDbNJi_8htuQhoRNooHrI/exec";

        // 🔗 دالة اختيار الـ API المناسب (الافتراضي أو المخصص للجروب)
        function getEffectiveApi(originalUrl) {
            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            const groupOverride = localStorage.getItem(`GROUP_API_${currentGroup}`);
            // إذا وجد رابط للجروب، نستخدمه لجميع العمليات بدلاً من الروابط الافتراضية
            return groupOverride || originalUrl;
        }

        function getApiForGroup(groupName) {
            const override = localStorage.getItem(`GROUP_API_${groupName}`);
            return override || GRADES_API;
        }

        function getAuthParamsForGroup(groupName) {
            return `&email=${encodeURIComponent(localStorage.getItem('userEmail'))}&token=${encodeURIComponent(localStorage.getItem('sessionToken'))}&group=${encodeURIComponent(groupName)}`;
        }

        // 🔗 دالة جلب رابط الطالب الفردي
        function getPersonalApi(studentCode) {
            let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
            // Try the exact key, then with EDUR9 suffix/prefix
            let normalized = studentCode.includes('EDUR9') ? studentCode : studentCode + 'EDUR9';
            return linksMap[studentCode] || linksMap[normalized] || localStorage.getItem('PERSONAL_API') || "";
        }

        let myChart = null;

        // Smart caching system for grades
        const GRADES_CACHE = {
            leaderboard: { data: null, timestamp: 0, params: '' },
            search: { data: null, timestamp: 0, code: '' }
        };
        const GRADES_CACHE_TTL = 20000; // 20 seconds

        // Prefetch system for grades - loads data in background
        const GRADES_PREFETCH = {
            enabled: true,
            idleTime: 4000,
            timeout: null,

            start: function () {
                if (!this.enabled || this.timeout) return;
                this.timeout = setTimeout(() => this.prefetchData(), this.idleTime);
            },

            cancel: function () {
                if (this.timeout) {
                    clearTimeout(this.timeout);
                    this.timeout = null;
                }
            },

            prefetchData: function () {
                this.enabled = false;

                const auth = getAuthParams();
                const group = localStorage.getItem('userGroup') || "Group A";

                // Fire and forget prefetch for common ranges
                fetch(`${getEffectiveApi(GRADES_API)}?action=getTop&fromTask=1&toTask=5${auth}`, { method: 'HEAD' })
                    .catch(() => { });
                fetch(`${getEffectiveApi(GRADES_API)}?action=getTop&fromLec=1&toLec=5${auth}`, { method: 'HEAD' })
                    .catch(() => { });
            }
        };

        // Track activity to trigger prefetch
        ['click', 'keydown', 'scroll'].forEach(evt => {
            document.addEventListener(evt, () => GRADES_PREFETCH.start(), { passive: true });
        });

        function getGradesCached(key) {
            const cache = GRADES_CACHE[key];
            if (cache && cache.data && (Date.now() - cache.timestamp < GRADES_CACHE_TTL)) {
                return cache.data;
            }
            return null;
        }

        function setGradesCache(key, data, extra = '') {
            GRADES_CACHE[key] = { data, timestamp: Date.now(), params: extra };
        }

        function clearGradesCache(key) {
            if (key) {
                GRADES_CACHE[key] = { data: null, timestamp: 0, params: '' };
            } else {
                GRADES_CACHE.leaderboard = { data: null, timestamp: 0, params: '' };
                GRADES_CACHE.search = { data: null, timestamp: 0, code: '' };
            }
        }

        // 🔴 دالة تحويل الأرقام العربية إلى إنجليزية
        function convertNumerals(str) {
            const arabicNumbers = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
            return str.replace(/\/\d+$/, '').replace(/[٠-٩]/g, w => arabicNumbers.indexOf(w));
        }

        window.onload = () => {
            try {
                if (typeof renderSidebar === 'function') renderSidebar();
                if (localStorage.getItem('isLoggedIn') !== 'true') { window.location.href = 'index.html'; return; }
                if (localStorage.getItem('darkMode') === 'true') document.body.classList.add('dark-mode');
                if (localStorage.getItem('performanceMode') === 'true') { document.body.classList.add('performance-mode'); document.getElementById('perfToggle').innerText = '💤'; }

                const rawRole = localStorage.getItem('userRole') || "CADRE";
                const role = rawRole.toUpperCase();
                
                if (role === 'CADRE') {
                    window.location.href = 'index.html';
                    return;
                }

                const name = localStorage.getItem('userName') || "مهندس";

                document.getElementById('welcomeName').innerText = `| ${name}`;
                document.getElementById('sideRole').innerText = rawRole;

                const rBadge = document.getElementById('roleBadge');
                if (rBadge) {
                    rBadge.innerText = (role === 'OWNER') ? 'المالك 👑' : 
                                      (role === 'CO-FOUNDER') ? 'CO-Founder 🌟' : 
                                      (role === 'TEAM MANAGER' || role === 'ADMIN') ? 'Team Manager' : 
                                      (role === 'CADRE LEADER') ? 'Cadre Leader 🌟' : 
                                      (role === 'QUALITY CONTROL') ? 'Quality Control 👁️' :
                                      (role === 'COORDINATOR' || role === 'MANAGER') ? 'Coordinator' : 'Cadre';
                    rBadge.style.display = 'inline-block';
                }

                const groupVal = localStorage.getItem('userGroup') || "Group A";
                document.getElementById('groupBadge').innerText = groupVal;
                document.getElementById('groupBadge').style.display = "inline-block";

                if (role === 'OWNER') document.body.classList.add('role-owner');
                else if (role === 'CO-FOUNDER') document.body.classList.add('role-co-founder');
                else if (role === 'TEAM MANAGER' || role === 'ADMIN') document.body.classList.add('role-admin');
                else if (role === 'CADRE LEADER') {
                    document.body.classList.add('role-cadre-leader');
                }
                else if (role === 'QUALITY CONTROL' || role === 'QC') {
                    document.body.classList.add('role-qc');
                }
                else if (role === 'COORDINATOR' || role === 'MANAGER') document.body.classList.add('role-manager');
                else document.body.classList.add('role-user');

                fillGroupSelects();
                loadLinksDatabase();

                // Restore saved view or default to studentDashboard
                const savedView = localStorage.getItem('savedView');
                if (savedView && ['studentDashboard', 'searchView', 'topView', 'settings', 'taskRubric'].includes(savedView)) {
                    switchView(savedView);
                } else {
                    switchView('studentDashboard');
                }

                // Auto-load data for the default studentDashboard view
                setTimeout(() => loadDashboardStudents(true), 500);

                // 🚀 Background Prefetch: silently load data so views are instant
                setTimeout(() => prefetchGroupData(), 2000);
            } catch (error) {
                console.error("Grades System Error:", error);
                showToast("❌ حدث خطأ أثناء تهيئة النظام", "error");
            }
        };
        
        // Global error handler
        window.onerror = function(msg, url, lineNo, columnNo, error) {
            console.error('Global Error:', msg, url, lineNo, columnNo, error);
            try { 
                const cleanMsg = msg ? msg.toString() : "خطأ غير متوقع";
                showToast("⚠️ خطأ: " + cleanMsg, "warning"); 
            } catch(e) {}
            return false;
        };
        
        // Global unhandled promise rejection handler
        window.addEventListener('unhandledrejection', function(event) {
            console.error('Unhandled Promise Rejection:', event.reason);
            try { showToast("⚠️ خطأ في الاتصال", "warning"); } catch(e) {}
        });
        
        // PWA Service Worker
        if ('serviceWorker' in navigator) {
            window.addEventListener('load', () => {
                navigator.serviceWorker.register('sw.js')
                    .then((reg) => console.log('[PWA] SW registered'))
                    .catch((err) => console.log('[PWA] SW failed:', err));
            });
        }

        // Cache storage for prefetched data
        let _prefetchCache = {};
        let _prefetchDone = false;

        async function prefetchGroupData() {
            const auth = getAuthParams();
            const fl = 1, tl = 20;
            try {
                const [rTasks, rQuizzes, rAttend, rExtra] = await Promise.all([
                    fetch(`${getEffectiveApi(GRADES_API)}?action=getTop&fromTask=${fl}&toTask=${tl}${auth}`).then(r => r.json()).catch(() => ({})),
                    fetch(`${getEffectiveApi(GRADES_API)}?action=getTop&fromQuiz=${fl}&toQuiz=${tl}${auth}`).then(r => r.json()).catch(() => ({})),
                    fetch(`${getEffectiveApi(GRADES_API)}?action=getTop&fromLec=${fl}&toLec=${tl}&weight=15${auth}`).then(r => r.json()).catch(() => ({})),
                    fetch(`${getEffectiveApi(GRADES_API)}?action=getTop&extraOnly=1&fromLec=${fl}&toLec=${tl}${auth}`).then(r => r.json()).catch(() => ({}))
                ]);
                _prefetchCache = { tasks: rTasks, quizzes: rQuizzes, attendance: rAttend, extras: rExtra, params: `fl=${fl}&tl=${tl}` };
                _prefetchDone = true;
                console.log("✅ Background prefetch complete");
            } catch (e) {
                console.log("Prefetch skipped:", e);
            }
        }

        function loadLinksDatabase() {
            fetch(`${CENTRAL_LINKS_API}?action=getAllLinks`)
                .then(r => r.json())
                .then(data => {
                    if (data.status === "success") {
                        // Update Groups Cache
                        for (let g in data.groups) {
                            localStorage.setItem(`GROUP_API_${g}`, data.groups[g]);
                        }
                        // Update Individuals Cache — normalize codes to include EDUR9
                        let individuals = data.individuals || {};
                        let normalized = {};
                        for (let c in individuals) {
                            let key = c.includes('EDUR9') ? c : c + 'EDUR9';
                            normalized[key] = individuals[c];
                        }
                        localStorage.setItem('PERSONAL_LINKS_MAP', JSON.stringify(normalized));

                        // refresh UI if on settings view
                        if (document.getElementById('groupApiInput')) {
                            const currentGroup = localStorage.getItem('userGroup') || "Group A";
                            document.getElementById('groupApiInput').value = localStorage.getItem(`GROUP_API_${currentGroup}`) || "";
                        }
                        refreshLinksMonitor();
                    } else {
                        console.warn("Links DB returned non-success:", data);
                        refreshLinksMonitor(); // still render from local cache
                    }
                }).catch(e => {
                    console.error("Error loading links DB", e);
                    refreshLinksMonitor(); // fallback: render from local cache even if server is down
                });
        }

        function saveGroupApi() {
            const url = document.getElementById('groupApiInput').value.trim();
            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            if (!url) return showToast("❌ يرجى إدخال الرابط أولاً", "error");

            showToast("⏳ جاري الحفظ في الـ Database المركزية...", "info");
            fetch(`${CENTRAL_LINKS_API}?action=saveGroup&group=${encodeURIComponent(currentGroup)}&url=${encodeURIComponent(url)}`)
                .then(r => r.json())
                .then(res => {
                    if (res.status !== 'success') {
                        console.warn("Server save failed, saving locally:", res);
                    }
                    localStorage.setItem(`GROUP_API_${currentGroup}`, url);
                    showToast(`✅ تم حفظ رابط الجروب لـ ${currentGroup}! 🚀`, "success");
                }).catch(e => {
                    console.warn("Network error, saving locally:", e);
                    localStorage.setItem(`GROUP_API_${currentGroup}`, url);
                    showToast(`✅ تم حفظ رابط ${currentGroup} محلياً (السيرفر غير متاح)`, "success");
                });
        }

        function resetGroupApi() {
            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            showToast("⏳ جاري الحذف من الـ Database...", "info");
            fetch(`${CENTRAL_LINKS_API}?action=removeGroup&group=${encodeURIComponent(currentGroup)}`)
                .then(r => r.json())
                .then(res => {
                    if (res.status !== 'success') {
                        console.warn("Server delete failed, deleting locally:", res);
                    }
                    localStorage.removeItem(`GROUP_API_${currentGroup}`);
                    document.getElementById('groupApiInput').value = "";
                    showToast(`🔄 تم إرجاع ${currentGroup} للرابط الافتراضي`, "success");
                }).catch(e => {
                    console.warn("Network error, deleting locally:", e);
                    localStorage.removeItem(`GROUP_API_${currentGroup}`);
                    document.getElementById('groupApiInput').value = "";
                    showToast(`🔄 تم حذف رابط ${currentGroup} محلياً (السيرفر غير متاح)`, "success");
                });
        }

        function resetGroupApi() {
            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            showToast("⏳ جاري الحذف من الـ Database...", "info");
            fetch(`${CENTRAL_LINKS_API}?action=removeGroup&group=${encodeURIComponent(currentGroup)}`)
                .then(r => r.json())
                .then(res => {
                    localStorage.removeItem(`GROUP_API_${currentGroup}`);
                    document.getElementById('groupApiInput').value = "";
                    showToast(`🔄 تم إرجاع ${currentGroup} للرابط الافتراضي`, "success");
                }).catch(e => showToast("❌ خطأ في الاتصال بالشبكة", "error"));
        }

        function savePersonalApi() {
            const url = document.getElementById('personalApiInput').value.trim();
            let code = document.getElementById('targetStudentCode').value.trim().toUpperCase();
            const currentGroup = localStorage.getItem('userGroup') || "Group A";

            if (!code || !url) return showToast("❌ يرجى إدخال الكود والرابط معاً", "error");
            // Normalize: if they just typed "K1", append standard suffix
            if (!code.includes("EDUR")) code = code + "EDUR9";

            const groupLetter = currentGroup.replace("Group ", "").trim();
            if (!code.startsWith(groupLetter)) {
                return showToast("❌ لا تملك صلاحية التعديل على جروب آخر!", "error");
            }

            showToast("⏳ جاري الحفظ في الـ Database المركزية...", "info");
            fetch(`${CENTRAL_LINKS_API}?action=saveIndividual&code=${encodeURIComponent(code)}&url=${encodeURIComponent(url)}&group=${encodeURIComponent(currentGroup)}`)
                .then(r => r.json())
                .then(res => {
                    if (res.status !== 'success') {
                        // Save to localStorage anyway even if server fails
                        console.warn("Server save failed, saving locally:", res);
                    }
                    let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
                    linksMap[code] = url;
                    localStorage.setItem('PERSONAL_LINKS_MAP', JSON.stringify(linksMap));

                    showToast(`✅ تم بنجاح ربط الطالب ${code} 🔗`, "success");
                    document.getElementById('targetStudentCode').value = "";
                    document.getElementById('personalApiInput').value = "";
                    refreshLinksMonitor();
                }).catch(e => {
                    // Network error — save locally anyway
                    console.warn("Network error saving link, saving locally:", e);
                    let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
                    linksMap[code] = url;
                    localStorage.setItem('PERSONAL_LINKS_MAP', JSON.stringify(linksMap));
                    showToast(`✅ تم حفظ رابط ${code} محلياً (السيرفر غير متاح)`, "success");
                    document.getElementById('targetStudentCode').value = "";
                    document.getElementById('personalApiInput').value = "";
                    refreshLinksMonitor();
                });
        }

        function refreshLinksMonitor() {
            const tableBody = document.getElementById('mappedLinksMonitorTable');
            if (!tableBody) return;
            
            let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            const groupLetter = currentGroup.replace("Group ", "").trim();

            // Update stats in the Settings Dashboard
            const groupStat = document.getElementById('settings-stat-group');
            if (groupStat) groupStat.innerText = currentGroup;

            let groupKeys = Object.keys(linksMap).filter(code => code.startsWith(groupLetter));
            
            // Apply custom links order if exists
            let customOrder = JSON.parse(localStorage.getItem('PERSONAL_LINKS_ORDER_' + currentGroup) || '[]');
            if (customOrder.length > 0) {
                let filteredOrder = customOrder.filter(k => groupKeys.includes(k));
                groupKeys.forEach(k => {
                    if (!filteredOrder.includes(k)) {
                        filteredOrder.push(k);
                    }
                });
                groupKeys = filteredOrder;
                localStorage.setItem('PERSONAL_LINKS_ORDER_' + currentGroup, JSON.stringify(groupKeys));
            }

            const studentsStat = document.getElementById('settings-stat-students');
            if (studentsStat) studentsStat.innerText = groupKeys.length;

            // Build name map from dashboardStudents if available
            const nameMap = {};
            if (window.dashboardStudents && window.dashboardStudents.length) {
                window.dashboardStudents.forEach(s => {
                    if (s.id && s.name) nameMap[s.id] = s.name;
                });
            }

            let html = "";
            groupKeys.forEach((code, idx) => {
                const url = linksMap[code];
                const fullId = code.includes('EDUR9') ? code : code + 'EDUR9';
                const name = nameMap[fullId] || nameMap[code] || '—';
                const shortUrl = url.length > 45 ? url.substring(0, 45) + '...' : url;
                html += `
                    <tr class="link-row" draggable="true" data-code="${code}"
                        ondragstart="onLinkRowDragStart(event, '${code}')"
                        ondragover="onLinkRowDragOver(event)"
                        ondrop="onLinkRowDrop(event, '${code}')"
                        ondragend="onLinkRowDragEnd(event)"
                        style="border-bottom:1px solid rgba(255,255,255,0.05); transition: background 0.2s; cursor:grab;">
                        <td style="padding:10px; text-align:center; color:var(--text-muted); font-size:11px; font-weight:bold;">${idx + 1}</td>
                        <td style="padding:10px; font-weight:900; color:var(--electric-blue); font-family:monospace; font-size:13px; letter-spacing:0.5px;">${code}</td>
                        <td style="padding:10px; font-weight:600; font-size:12px; color:#fff;">${name}</td>
                        <td style="padding:10px; font-family:monospace; font-size:10px; color:var(--text-muted); direction:ltr; text-align:left; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:250px;" title="${url}">${shortUrl}</td>
                        <td style="padding:10px; text-align:center;">
                            <div style="display:flex; justify-content:center; gap:4px; align-items:center;">
                                <button onclick="moveLinkUp('${code}')" style="background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); color:var(--electric-blue); cursor:pointer; font-size:10px; padding:4px 6px; border-radius:4px; transition: all 0.2s;" title="排序 لأعلى">▲</button>
                                <button onclick="moveLinkDown('${code}')" style="background:rgba(255,255,255,0.05); border:1px solid rgba(255,255,255,0.1); color:var(--electric-blue); cursor:pointer; font-size:10px; padding:4px 6px; border-radius:4px; transition: all 0.2s;" title="排序 لأسفل">▼</button>
                                <div style="width:1px; height:14px; background:rgba(255,255,255,0.12); margin:0 2px;"></div>
                                <button onclick="editPersonalLink('${code}', '${url.replace(/'/g, "\\'")}')" style="background:none; border:none; color:var(--accent); cursor:pointer; font-size:13px; padding:2px 4px; border-radius:4px; transition:all 0.2s;" title="تعديل">✏️</button>
                                <button onclick="copyToClipboard('${url.replace(/'/g, "\\'")}')" style="background:none; border:none; color:var(--electric-blue); cursor:pointer; font-size:13px; padding:2px 4px; border-radius:4px; transition:all 0.2s;" title="نسخ الرابط">📋</button>
                                <button onclick="confirmRemoveLink('${code}')" style="background:none; border:none; color:#ef4444; cursor:pointer; font-size:13px; padding:2px 4px; border-radius:4px; transition:all 0.2s;" title="حذف">🗑️</button>
                            </div>
                        </td>
                    </tr>
                `;
            });

            tableBody.innerHTML = html || `<tr><td colspan="5" style="text-align:center; padding:30px; opacity:0.5; color:var(--text-muted);">لا يوجد روابط مسجلة حالياً لـ ${currentGroup}...</td></tr>`;
        }

        // Drag-and-Drop handlers for link rows
        let _draggedLinkCode = null;

        window.onLinkRowDragStart = function(e, code) {
            _draggedLinkCode = code;
            e.dataTransfer.effectAllowed = 'move';
            e.dataTransfer.setData('text/plain', code);
            e.target.style.opacity = '0.4';
        };

        window.onLinkRowDragOver = function(e) {
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            document.querySelectorAll('tr.link-row').forEach(r => r.classList.remove('drag-over'));
            const row = e.target.closest('tr.link-row');
            if (row) row.classList.add('drag-over');
        };

        window.onLinkRowDrop = function(e, targetCode) {
            e.preventDefault();
            if (!_draggedLinkCode || _draggedLinkCode === targetCode) return;

            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            let customOrder = JSON.parse(localStorage.getItem('PERSONAL_LINKS_ORDER_' + currentGroup) || '[]');
            let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
            const groupLetter = currentGroup.replace("Group ", "").trim();
            let groupKeys = Object.keys(linksMap).filter(c => c.startsWith(groupLetter));

            if (customOrder.length > 0) {
                let filteredOrder = customOrder.filter(k => groupKeys.includes(k));
                groupKeys.forEach(k => { if (!filteredOrder.includes(k)) filteredOrder.push(k); });
                groupKeys = filteredOrder;
            }

            const fromIdx = groupKeys.indexOf(_draggedLinkCode);
            const toIdx = groupKeys.indexOf(targetCode);
            if (fromIdx === -1 || toIdx === -1) return;

            groupKeys.splice(fromIdx, 1);
            groupKeys.splice(toIdx, 0, _draggedLinkCode);

            localStorage.setItem('PERSONAL_LINKS_ORDER_' + currentGroup, JSON.stringify(groupKeys));
            saveLinksOrderToServer(groupKeys);
            refreshLinksMonitor();
        };

        window.onLinkRowDragEnd = function(e) {
            _draggedLinkCode = null;
            e.target.style.opacity = '1';
            document.querySelectorAll('tr.link-row').forEach(r => r.classList.remove('drag-over'));
        };

        function saveLinksOrderToServer(orderArray) {
            const orderStr = orderArray.join(',');
            fetch(`${CENTRAL_LINKS_API}?action=reorderIndividuals&order=${encodeURIComponent(orderStr)}`)
                .then(r => r.json())
                .then(res => {
                    if (res.status === 'success') {
                        console.log('Order saved to server:', res.message);
                    }
                })
                .catch(e => console.error('Failed to save order to server', e));
        }

        window.moveLinkUp = function(code) {
            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            const groupLetter = currentGroup.replace("Group ", "").trim();
            let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
            let groupKeys = Object.keys(linksMap).filter(c => c.startsWith(groupLetter));
            
            let customOrder = JSON.parse(localStorage.getItem('PERSONAL_LINKS_ORDER_' + currentGroup) || '[]');
            if (customOrder.length > 0) {
                let filteredOrder = customOrder.filter(k => groupKeys.includes(k));
                groupKeys.forEach(k => {
                    if (!filteredOrder.includes(k)) filteredOrder.push(k);
                });
                groupKeys = filteredOrder;
            }

            const index = groupKeys.indexOf(code);
            if (index > 0) {
                const temp = groupKeys[index];
                groupKeys[index] = groupKeys[index - 1];
                groupKeys[index - 1] = temp;
                
                localStorage.setItem('PERSONAL_LINKS_ORDER_' + currentGroup, JSON.stringify(groupKeys));
                saveLinksOrderToServer(groupKeys);
                refreshLinksMonitor();
                
                if (window.dashboardStudents && window.dashboardStudents.length > 0) {
                    sortDashboardStudentsList();
                    if (window.dbActiveTab === 'excel') {
                        renderExcelGrid();
                    } else {
                        renderDashboardGrid(window.dashboardStudents);
                    }
                }
                
                showToast(`🔼 تم نقل كود ${code} للأعلى في الترتيب`, "success");
            } else {
                showToast("⚠️ العنصر موجود بالفعل في البداية!", "warning");
            }
        };

        window.moveLinkDown = function(code) {
            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            const groupLetter = currentGroup.replace("Group ", "").trim();
            let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
            let groupKeys = Object.keys(linksMap).filter(c => c.startsWith(groupLetter));
            
            let customOrder = JSON.parse(localStorage.getItem('PERSONAL_LINKS_ORDER_' + currentGroup) || '[]');
            if (customOrder.length > 0) {
                let filteredOrder = customOrder.filter(k => groupKeys.includes(k));
                groupKeys.forEach(k => {
                    if (!filteredOrder.includes(k)) filteredOrder.push(k);
                });
                groupKeys = filteredOrder;
            }

            const index = groupKeys.indexOf(code);
            if (index !== -1 && index < groupKeys.length - 1) {
                const temp = groupKeys[index];
                groupKeys[index] = groupKeys[index + 1];
                groupKeys[index + 1] = temp;
                
                localStorage.setItem('PERSONAL_LINKS_ORDER_' + currentGroup, JSON.stringify(groupKeys));
                saveLinksOrderToServer(groupKeys);
                refreshLinksMonitor();
                
                if (window.dashboardStudents && window.dashboardStudents.length > 0) {
                    sortDashboardStudentsList();
                    if (window.dbActiveTab === 'excel') {
                        renderExcelGrid();
                    } else {
                        renderDashboardGrid(window.dashboardStudents);
                    }
                }
                
                showToast(`🔽 تم نقل كود ${code} للأسفل في الترتيب`, "success");
            } else {
                showToast("⚠️ العنصر موجود بالفعل في النهاية!", "warning");
            }
        };

        function removePersonalLink(code) {
            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            const groupLetter = currentGroup.replace("Group ", "").trim();
            if (!code.startsWith(groupLetter)) {
                return showToast("❌ غير مصرح لك بحذف كود من جروب آخر!", "error");
            }

            showToast("⏳ جاري الحذف من الـ Database...", "info");
            fetch(`${CENTRAL_LINKS_API}?action=removeIndividual&code=${encodeURIComponent(code)}`)
                .then(r => r.json())
                .then(res => {
                    if (res.status !== 'success') {
                        console.warn("Server delete failed, deleting locally:", res);
                    }
                    let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
                    delete linksMap[code];
                    localStorage.setItem('PERSONAL_LINKS_MAP', JSON.stringify(linksMap));
                    refreshLinksMonitor();
                    showToast("🗑️ تم حذف الربط بنجاح", "success");
                }).catch(e => {
                    console.warn("Network error deleting link, deleting locally:", e);
                    let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
                    delete linksMap[code];
                    localStorage.setItem('PERSONAL_LINKS_MAP', JSON.stringify(linksMap));
                    refreshLinksMonitor();
                    showToast("🗑️ تم حذف الربط محلياً (السيرفر غير متاح)", "success");
                });
        }

        window.editPersonalLink = function(code, url) {
            document.getElementById('targetStudentCode').value = code;
            document.getElementById('personalApiInput').value = url;
            document.getElementById('personalApiInput').focus();
            showToast("✏️ تم تعبئة بيانات الطالب للتعديل", "info");
        };

        window.copyToClipboard = function(text) {
            navigator.clipboard.writeText(text).then(() => {
                showToast("📋 تم نسخ الرابط إلى الحافظة!", "success");
            }).catch(() => {
                showToast("❌ فشل النسخ التلقائي", "error");
            });
        };

        window.confirmRemoveLink = async function(code) {
            const confirmed = await showCustomConfirm(`هل أنت متأكد من رغبتك في حذف ربط الطالب ${code}؟`, "تأكيد حذف الربط");
            if (confirmed) {
                removePersonalLink(code);
            }
        };

        window.filterLinksMonitorTable = function() {
            const query = document.getElementById('searchLinksInput').value.trim().toUpperCase();
            const rows = document.querySelectorAll('#mappedLinksMonitorTable .link-row');
            rows.forEach(row => {
                const code = row.getAttribute('data-code') || "";
                const rowText = row.textContent.toUpperCase();
                if (code.toUpperCase().includes(query) || rowText.includes(query)) {
                    row.style.display = "";
                } else {
                    row.style.display = "none";
                }
            });
        };

        // Sort buttons for linked students list
        window.sortLinksBy = function(mode) {
            // Update active button styling
            document.querySelectorAll('[id^="sortLinks"]').forEach(b => {
                b.style.background = 'rgba(255,255,255,0.05)';
                b.style.color = 'var(--text-muted)';
            });
            const activeBtn = document.getElementById('sortLinks' + mode.split('-').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(''));
            if (activeBtn) {
                activeBtn.style.background = 'var(--electric-blue)';
                activeBtn.style.color = '#000';
            }

            const currentGroup = localStorage.getItem('userGroup') || "Group A";
            let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
            const groupLetter = currentGroup.replace("Group ", "").trim();
            let groupKeys = Object.keys(linksMap).filter(code => code.startsWith(groupLetter));

            // Build name map
            const nameMap = {};
            if (window.dashboardStudents && window.dashboardStudents.length) {
                window.dashboardStudents.forEach(s => { if (s.id && s.name) nameMap[s.id] = s.name; });
            }

            // Sort
            groupKeys.sort((a, b) => {
                const fullA = a.includes('EDUR9') ? a : a + 'EDUR9';
                const fullB = b.includes('EDUR9') ? b : b + 'EDUR9';
                const nameA = (nameMap[fullA] || '').toLowerCase();
                const nameB = (nameMap[fullB] || '').toLowerCase();
                const numA = parseInt(a.replace(/\D/g, '')) || 0;
                const numB = parseInt(b.replace(/\D/g, '')) || 0;

                if (mode === 'name-asc') return nameA.localeCompare(nameB, 'ar');
                if (mode === 'name-desc') return nameB.localeCompare(nameA, 'ar');
                if (mode === 'code-asc') return numA - numB;
                if (mode === 'code-desc') return numB - numA;
                return 0;
            });

            // Save order and refresh
            localStorage.setItem('PERSONAL_LINKS_ORDER_' + currentGroup, JSON.stringify(groupKeys));
            refreshLinksMonitor();
        };

        window.testGroupConnection = function() {
            const url = document.getElementById('groupApiInput').value.trim();
            if (!url) return showToast("❌ يرجى إدخال الرابط للاختبار", "error");

            showToast("⏳ جاري اختبار الاتصال بالشيت المركزي...", "info");
            
            const testUrl = `${url}${url.includes('?') ? '&' : '?'}action=getTop&fromLec=1&toLec=1`;
            
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 8000);

            fetch(testUrl, { signal: controller.signal })
                .then(r => r.json())
                .then(res => {
                    clearTimeout(timeoutId);
                    if (res && res.status === "success") {
                        showCustomAlert("✅ تم الاتصال بنجاح! الرابط متصل ومستقر وقاعدة البيانات جاهزة للاستجابة.", "اتصال ناجح ⚡", "success");
                    } else {
                        showCustomAlert(`⚠️ استجاب الرابط ولكن بنتيجة غير متوقعة: ${res.message || 'خطأ مجهول'}`, "تنبيه الاتصال", "warning");
                    }
                })
                .catch(err => {
                    clearTimeout(timeoutId);
                    showCustomAlert("❌ فشل الاتصال برابط الـ API المحدد. يرجى التأكد من نشر السكربت كـ Web App وتفعيل صلاحيات الوصول للجميع (Anyone).", "فشل الاتصال ⚠️", "warning");
                });
        };

        function switchView(viewId) {
            document.querySelectorAll('.view-section').forEach(v => v.classList.remove('active'));
            document.querySelectorAll('.sidebar a').forEach(a => a.classList.remove('active'));

            document.getElementById(`view-${viewId}`).classList.add('active');
            const navItem = document.getElementById(`nav-${viewId}`);
            if (navItem) navItem.classList.add('active');
        }

        function toggleDarkMode() {
            document.body.classList.toggle('dark-mode');
            localStorage.setItem('darkMode', document.body.classList.contains('dark-mode'));
            if (myChart) extractTop5();
        }

        function togglePerformanceMode() {
            const isPerf = document.body.classList.toggle('performance-mode');
            localStorage.setItem('performanceMode', isPerf);
            document.getElementById('perfToggle').innerText = isPerf ? '💤' : '⚡';
        }

        function toggleSidebar() { document.getElementById('sidebar').classList.toggle('open'); document.getElementById('overlay').classList.toggle('show'); }
        function logout() {
            // مسح بيانات الجلسة فقط والحفاظ على الإعدادات
            const keysToKeep = ['darkMode', 'PERSONAL_LINKS_MAP', 'PERSONAL_API'];
            // نحتفظ أيضاً بروابط الجروبات
            for (let i = 0; i < localStorage.length; i++) {
                const key = localStorage.key(i);
                if (key.startsWith('GROUP_API_')) keysToKeep.push(key);
            }

            const backup = {};
            keysToKeep.forEach(k => backup[k] = localStorage.getItem(k));

            localStorage.clear();

            Object.keys(backup).forEach(k => {
                if (backup[k] !== null) localStorage.setItem(k, backup[k]);
            });

            window.location.href = 'index.html';
        }

        function fillGroupSelects() {
            let options = ''; const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
            for (let i = 0; i < letters.length; i++) { let g = 'Group ' + letters[i]; options += `<option value="${g}">${g}</option>`; }
            const gSelect = document.getElementById('globalGroupSelect');
            if (gSelect) { gSelect.innerHTML = options; gSelect.value = localStorage.getItem('userGroup') || 'Group A'; }
        }

        function changeGlobalGroup(val) {
            localStorage.setItem('userGroup', val);
            const groupBadge = document.getElementById('groupBadge');
            if (groupBadge) groupBadge.innerText = val;

            // Refresh API input field for new group selection
            if (document.getElementById('groupApiInput')) {
                document.getElementById('groupApiInput').value = localStorage.getItem(`GROUP_API_${val}`) || "";
            }

            // Auto-refresh active views
            const activeTab = document.querySelector('.view-section.active');
            if (activeTab) {
                if (activeTab.id === 'view-settings') {
                    if (typeof loadLinksDatabase === 'function') loadLinksDatabase();
                    if (typeof refreshLinksMonitor === 'function') refreshLinksMonitor();
                } else if (activeTab.id === 'view-topView') {
                    if (typeof extractLeaderboard === 'function') extractLeaderboard(false);
                } else if (activeTab.id === 'view-searchView') {
                    const searchRes = document.getElementById('searchResult');
                    if (searchRes) searchRes.style.display = 'none';
                }
            }
        }

        function showLoader(show, msg = "جاري العمل...") {
            const l = document.getElementById('loader');
            if (show) {
                document.getElementById('loaderMsg').innerText = msg;
                l.style.display = 'flex';
                let p = 0; window.ldrItv = setInterval(() => { p += Math.floor(Math.random() * 10) + 1; if (p > 90) p = 90; document.getElementById('barFill').style.width = p + '%'; document.getElementById('percent').innerText = p + '%'; }, 100);
            } else {
                clearInterval(window.ldrItv);
                document.getElementById('barFill').style.width = '100%'; document.getElementById('percent').innerText = '100%';
                setTimeout(() => { l.style.display = 'none'; document.getElementById('barFill').style.width = '0%'; }, 300);
            }
        }

        function showCustomAlert(message, title = "تنبيه النظام", iconType = "info") {
            return new Promise((resolve) => {
                const existing = document.querySelector('.custom-modal-overlay');
                if (existing) existing.remove();

                const overlay = document.createElement('div');
                overlay.className = 'custom-modal-overlay';
                
                const icon = iconType === "warning" ? "⚠️" : "⚡";
                const iconClass = iconType === "warning" ? "warning" : "";

                overlay.innerHTML = `
                    <div class="custom-modal-card">
                        <div class="custom-modal-icon-container ${iconClass}">${icon}</div>
                        <h3 class="custom-modal-title">${title}</h3>
                        <p class="custom-modal-message">${message}</p>
                        <div class="custom-modal-actions">
                            <button class="custom-modal-btn custom-modal-btn-confirm" id="custom-modal-ok">حسناً 👍</button>
                        </div>
                    </div>
                `;

                document.body.appendChild(overlay);
                overlay.offsetHeight;
                overlay.classList.add('active');

                const okBtn = overlay.querySelector('#custom-modal-ok');
                if (okBtn) okBtn.focus();

                let resolved = false;

                function closeAlert() {
                    if (resolved) return;
                    resolved = true;
                    
                    overlay.style.pointerEvents = 'none';
                    resolve(true);

                    overlay.classList.remove('active');
                    document.removeEventListener('keydown', handleKeyDown);

                    setTimeout(() => {
                        overlay.remove();
                    }, 200);
                }

                function handleKeyDown(e) {
                    if (e.key === 'Enter' || e.key === 'Escape') {
                        e.preventDefault();
                        closeAlert();
                    }
                }

                if (okBtn) okBtn.addEventListener('click', closeAlert);
                document.addEventListener('keydown', handleKeyDown);
            });
        }

        function showCustomConfirm(message, title = "تأكيد الإجراء", iconType = "warning") {
            return new Promise((resolve) => {
                const existing = document.querySelector('.custom-modal-overlay');
                if (existing) existing.remove();

                const overlay = document.createElement('div');
                overlay.className = 'custom-modal-overlay';

                const icon = iconType === "warning" ? "⚠️" : "⚡";
                const iconClass = iconType === "warning" ? "warning" : "";

                overlay.innerHTML = `
                    <div class="custom-modal-card">
                        <div class="custom-modal-icon-container ${iconClass}">${icon}</div>
                        <h3 class="custom-modal-title">${title}</h3>
                        <p class="custom-modal-message">${message}</p>
                        <div class="custom-modal-actions">
                            <button class="custom-modal-btn custom-modal-btn-cancel" id="custom-modal-cancel">إلغاء ✖️</button>
                            <button class="custom-modal-btn custom-modal-btn-confirm" id="custom-modal-confirm">تأكيد 📥</button>
                        </div>
                    </div>
                `;

                document.body.appendChild(overlay);
                overlay.offsetHeight;
                overlay.classList.add('active');

                const confirmBtn = overlay.querySelector('#custom-modal-confirm');
                const cancelBtn = overlay.querySelector('#custom-modal-cancel');
                if (confirmBtn) confirmBtn.focus();

                let resolved = false;

                function handleDecision(decision) {
                    if (resolved) return;
                    resolved = true;

                    overlay.style.pointerEvents = 'none';
                    resolve(decision);

                    overlay.classList.remove('active');
                    document.removeEventListener('keydown', handleKeyDown);

                    setTimeout(() => {
                        overlay.remove();
                    }, 200);
                }

                function handleKeyDown(e) {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        handleDecision(true);
                    } else if (e.key === 'Escape') {
                        e.preventDefault();
                        handleDecision(false);
                    }
                }

                if (confirmBtn) confirmBtn.addEventListener('click', () => handleDecision(true));
                if (cancelBtn) cancelBtn.addEventListener('click', () => handleDecision(false));
                document.addEventListener('keydown', handleKeyDown);
            });
        }

        function playBeep(type) {
            if (navigator.vibrate) { 
                if (type === 'success') navigator.vibrate(150); 
                else navigator.vibrate([100, 50, 100, 50, 200]); 
            }
            try {
                const ctx = new (window.AudioContext || window.webkitAudioContext)(); 
                const osc = ctx.createOscillator(); 
                const gain = ctx.createGain();
                osc.connect(gain); 
                gain.connect(ctx.destination);
                if (type === 'success') { 
                    osc.type = 'sine'; 
                    osc.frequency.value = 800; 
                    gain.gain.value = 0.1; 
                    osc.start(); 
                    osc.stop(ctx.currentTime + 0.15); 
                } else { 
                    osc.type = 'sawtooth'; 
                    osc.frequency.value = 300; 
                    gain.gain.value = 0.1; 
                    osc.start(); 
                    osc.stop(ctx.currentTime + 0.3); 
                }
            } catch(e) {
                console.log("Audio play error", e);
            }
        }

        function showToast(text, type = "success") {
            const t = document.getElementById('toast'); t.innerText = text;
            t.style.background = type === "success" ? "linear-gradient(135deg, #10b981, #059669)" : "linear-gradient(135deg, #ef4444, #dc2626)";
            t.style.display = 'block'; setTimeout(() => { t.style.display = 'none'; }, 4000);
        }

        function getAuthParams() {
            return `&email=${encodeURIComponent(localStorage.getItem('userEmail'))}&token=${encodeURIComponent(localStorage.getItem('sessionToken'))}&group=${encodeURIComponent(localStorage.getItem('userGroup'))}`;
        }


        async function searchStudent() {
            let numRaw = document.getElementById('searchCode').value.trim();
            if (!numRaw) return showToast("❌ برجاء إدخال رقم الطالب", "error");

            let num = convertNumerals(numRaw);
            let fl = parseInt(document.getElementById('sfL').value);
            let tl = parseInt(document.getElementById('stL').value);
            if (fl > tl) return showToast("❌ نطاق المحاضرات غير صحيح", "error");

            const group = localStorage.getItem('userGroup');
            const code = group.replace("Group ", "").trim() + num + "EDUR9";
            const api = getEffectiveApi(GRADES_API);
            const absenceKey = `absence_${code}`;

            showLoader(true, "جاري استرجاع سجلات الطالب 🔍...");
            try {
                const auth = getAuthParams();

                const findScore = (res) => {
                    let s = (res.scores || []).find(x => x.id === code);
                    return {
                        val: (s && !isNaN(parseFloat(s.total))) ? parseFloat(s.total) : 0,
                        name: s ? s.name : null
                    };
                };

                const findExtras = (res) => {
                    let s = (res.scores || []).find(x => x.id === code);
                    if (!s) return { feedback: 0, attitude: 0, bonus: 0, name: null };
                    let fb = 0, att = 0, bon = 0;
                    if (s.feedback !== undefined) fb = parseFloat(s.feedback) >= 1 ? 5 : 0;
                    if (s.attitude !== undefined) att = parseFloat(s.attitude) >= 5 ? 5 : 0;
                    if (s.bonus !== undefined) bon = parseFloat(s.bonus) || 0;
                    if (s.feedback === undefined && s.attitude === undefined) {
                        const total = parseFloat(s.total) || 0;
                        if (total >= 10) { fb = 5; att = 5; }
                        else if (total >= 5) { att = 5; }
                        bon = Math.max(0, total - fb - att);
                    }
                    return { feedback: fb, attitude: att, bonus: bon, name: s.name || null };
                };

                const lectureData = [];
                for (let i = fl; i <= tl; i++) {
                    const batch = await Promise.all([
                        fetch(`${api}?action=getTop&fromLec=${i}&toLec=${i}&weight=15${auth}`).then(r => r.json()),
                        fetch(`${api}?action=getTop&fromTask=${i}&toTask=${i}${auth}`).then(r => r.json()),
                        fetch(`${api}?action=getTop&fromQuiz=${i}&toQuiz=${i}${auth}`).then(r => r.json()),
                        fetch(`${api}?action=getTop&extraOnly=1&fromLec=${i}&toLec=${i}${auth}`).then(r => r.json())
                    ]);
                    lectureData.push({
                        attend: findScore(batch[0]),
                        tasks: findScore(batch[1]),
                        quizzes: findScore(batch[2]),
                        extras: findExtras(batch[3])
                    });
                }

                window._searchLectureData = lectureData;
                window._searchCode = code;
                window._searchFL = fl;
                window._searchTL = tl;
                window._searchStudentName = lectureData[0]?.attend?.name || lectureData[0]?.extras?.name || null;
                renderSearchResults();
                showLoader(false);

            } catch (e) {
                console.error(e);
                showLoader(false);
                showToast("❌ خطأ في جلب البيانات", "error");
            }
        }

        function toggleSearchAbsence(lecIdx) {
            const code = window._searchCode;
            const absenceKey = `absence_${code}`;
            let absences = JSON.parse(localStorage.getItem(absenceKey) || '{}');
            if (absences[lecIdx]) {
                delete absences[lecIdx];
            } else {
                absences[lecIdx] = 1;
            }
            localStorage.setItem(absenceKey, JSON.stringify(absences));
            renderSearchResults();
            playBeep(absences[lecIdx] ? 'error' : 'success');
        }

        function renderSearchResults() {
            const lectureData = window._searchLectureData;
            const code = window._searchCode;
            const fl = window._searchFL;
            const tl = window._searchTL;
            const absenceKey = `absence_${code}`;
            const absences = JSON.parse(localStorage.getItem(absenceKey) || '{}');
            let html = "";
            const totals = { attend: 0, tasks: 0, quizzes: 0, feedback: 0, attitude: 0, bonus: 0 };
            let absenceCount = 0;

            for (let i = 0; i < lectureData.length; i++) {
                const d = lectureData[i];
                const lecNum = fl + i;
                const isAbsent = !!absences[i];
                if (isAbsent) absenceCount++;

                const att = isAbsent ? 0 : d.extras.attitude;
                const rowTotal = d.attend.val + d.tasks.val + d.quizzes.val + d.extras.feedback + att + d.extras.bonus;
                totals.attend += d.attend.val;
                totals.tasks += d.tasks.val;
                totals.quizzes += d.quizzes.val;
                totals.feedback += d.extras.feedback;
                totals.attitude += att;
                totals.bonus += d.extras.bonus;

                const absentStyle = isAbsent ? 'background:rgba(239,68,68,0.08);' : '';
                const attitudeStyle = isAbsent ? 'color:#ef4444; text-decoration:line-through; font-weight:800;' : '';

                html += `<tr style="${absentStyle}">
                    <td style="font-weight:700;">محاضرة ${lecNum}</td>
                    <td>${d.attend.val}</td>
                    <td>${d.tasks.val}</td>
                    <td>${d.quizzes.val}</td>
                    <td>${d.extras.feedback}</td>
                    <td style="${attitudeStyle}">${isAbsent ? '0 ❌' : att}</td>
                    <td>${d.extras.bonus}</td>
                    <td style="text-align:center;">
                        <button onclick="toggleSearchAbsence(${i})" style="
                            border:none; border-radius:8px; cursor:pointer; padding:4px 10px; font-size:12px; font-weight:800;
                            transition:all 0.2s; min-width:50px;
                            ${isAbsent
                                ? 'background:rgba(239,68,68,0.15); color:#ef4444; border:1px solid rgba(239,68,68,0.3);'
                                : 'background:rgba(16,185,129,0.1); color:var(--text-muted); border:1px solid rgba(255,255,255,0.05);'}
                        ">${isAbsent ? '❌ غياب' : '✓ حاضر'}</button>
                    </td>
                    <td style="font-weight:800; color:var(--electric-blue);">${rowTotal}</td>
                </tr>`;
            }

            const grandTotal = totals.attend + totals.tasks + totals.quizzes + totals.feedback + totals.attitude + totals.bonus;

            html += `<tr style="background:rgba(245,176,65,0.08); font-weight:900;">
                <td>الإجمالي</td>
                <td>${totals.attend}</td>
                <td>${totals.tasks}</td>
                <td>${totals.quizzes}</td>
                <td>${totals.feedback}</td>
                <td>${totals.attitude}</td>
                <td>${totals.bonus}</td>
                <td></td>
                <td style="color:var(--accent); font-size:1.2rem;">${grandTotal}</td>
            </tr>`;

            if (absenceCount > 0) {
                html = `<tr style="background:rgba(239,68,68,0.06); border-radius:8px;">
                    <td colspan="9" style="text-align:center; padding:10px;">
                        <span style="color:#ef4444; font-weight:800; font-size:13px;">⚠️ عدد مرات الغياب: <span style="font-size:1.1rem;">${absenceCount}</span> &nbsp;|&nbsp; خصم السلوك: <span style="font-size:1.1rem;">-${absenceCount * 5}</span> درجة</span>
                    </td>
                </tr>` + html;
            }

            document.getElementById('resName').innerText = window._searchStudentName || "لم يتم العثور على اسم";
            document.getElementById('resTotal').innerText = grandTotal;
            document.getElementById('searchResult').style.display = 'block';
            document.getElementById('resDetails').innerHTML = html;
        }

        let fullLeaderboard = [];
        async function extractLeaderboard(useCache = true) {
            let fl = parseInt(document.getElementById('fL').value);
            let tl = parseInt(document.getElementById('tL').value);
            if (fl > tl) return showToast("❌ نطاق المحاضرات غير صحيح", "error");

            // Check cache first
            const exLecVal = document.getElementById('exLec').value;
            const cacheParams = `fl=${fl}&tl=${tl}&ex=${exLecVal}`;
            if (useCache) {
                const cached = getGradesCached('leaderboard');
                if (cached && GRADES_CACHE.leaderboard.params === cacheParams) {
                    fullLeaderboard = cached;
                    renderLeaderboard(fullLeaderboard);
                    if (fullLeaderboard.length > 0) {
                        document.getElementById('chartWrapper').style.display = 'block';
                        let top5 = fullLeaderboard.slice(0, 5);
                        renderChart(top5.map(x => (x.n || "").split(" ")[0]), top5.map(x => x.t));
                    }
                    return;
                }
            }

            showLoader(true, "جاري تحليل بيانات الجروب لاستخراج الترتيب 🏆...");
            try {
                const auth = getAuthParams();
                const api = getEffectiveApi(GRADES_API);
                const pre = fl > 1 ? fl - 1 : 0;

                // Fetch cumulative totals (1→tl) and pre-range totals (1→fl-1) for subtraction
                const fetchPromises = [
                    fetch(`${api}?action=getTop&fromTask=1&toTask=${tl}${auth}`).then(r => r.json()),
                    fetch(`${api}?action=getTop&fromQuiz=1&toQuiz=${tl}${auth}`).then(r => r.json()),
                    fetch(`${api}?action=getTop&fromLec=1&toLec=${tl}&weight=15${auth}`).then(r => r.json()),
                    fetch(`${api}?action=getTop&extraOnly=1&fromLec=1&toLec=${tl}${auth}`).then(r => r.json())
                ];

                // Only fetch pre-range data if not starting from lecture 1
                if (pre > 0) {
                    fetchPromises.push(
                        fetch(`${api}?action=getTop&fromTask=1&toTask=${pre}${auth}`).then(r => r.json()),
                        fetch(`${api}?action=getTop&fromQuiz=1&toQuiz=${pre}${auth}`).then(r => r.json()),
                        fetch(`${api}?action=getTop&fromLec=1&toLec=${pre}&weight=15${auth}`).then(r => r.json()),
                        fetch(`${api}?action=getTop&extraOnly=1&fromLec=1&toLec=${pre}${auth}`).then(r => r.json())
                    );
                }

                const results = await Promise.all(fetchPromises);
                const [rTasks, rQuizzes, rAttend, rExtra] = results;

                // Build a map from cumulative scores
                const buildMap = (d) => {
                    const map = {};
                    if (d && d.status === 'success') {
                        d.scores.forEach(s => {
                            const val = parseFloat(s.total);
                            if (!isNaN(val)) map[s.id] = val;
                        });
                    }
                    return map;
                };

                const endTasks = buildMap(rTasks);
                const endQuizzes = buildMap(rQuizzes);
                const endAttend = buildMap(rAttend);
                const endExtra = buildMap(rExtra);

                let preTasks = {}, preQuizzes = {}, preAttend = {}, preExtra = {};
                if (pre > 0) {
                    preTasks = buildMap(results[4]);
                    preQuizzes = buildMap(results[5]);
                    preAttend = buildMap(results[6]);
                    preExtra = buildMap(results[7]);
                }

                // Merge: subtract pre from end to get the exact range
                let m = {};
                const allIds = new Set([...Object.keys(endTasks), ...Object.keys(endQuizzes), ...Object.keys(endAttend), ...Object.keys(endExtra)]);
                allIds.forEach(id => {
                    let total = 0;
                    total += (endTasks[id] || 0) - (preTasks[id] || 0);
                    total += (endQuizzes[id] || 0) - (preQuizzes[id] || 0);
                    total += (endAttend[id] || 0) - (preAttend[id] || 0);
                    total += (endExtra[id] || 0) - (preExtra[id] || 0);
                    if (total > 0) {
                        m[id] = { id, t: total };
                    }
                });

                // We need names - fetch them from the full range response
                const nameMap = {};
                [rTasks, rQuizzes, rAttend, rExtra].forEach(d => {
                    if (d && d.status === 'success') {
                        d.scores.forEach(s => { if (s.name && !nameMap[s.id]) nameMap[s.id] = s.name; });
                    }
                });
                Object.keys(m).forEach(id => { m[id].n = nameMap[id] || ''; });

                fullLeaderboard = Object.values(m).sort((a, b) => b.t - a.t);
                fullLeaderboard.forEach((s, idx) => s.rank = idx + 1);

                // Apply granular lecture exclusion if specified
                const exLec = parseInt(document.getElementById('exLec').value);
                if (exLec && exLec >= fl && exLec <= tl) {
                    const exTasks = document.getElementById('exTasks').checked;
                    const exQuiz = document.getElementById('exQuiz').checked;
                    const exAttend = document.getElementById('exAttend').checked;
                    const exExtra = document.getElementById('exExtra').checked;

                    const exclFetches = [];
                    if (exTasks) exclFetches.push(fetch(`${api}?action=getTop&fromTask=${exLec}&toTask=${exLec}${auth}`).then(r => r.json()));
                    if (exQuiz) exclFetches.push(fetch(`${api}?action=getTop&fromQuiz=${exLec}&toQuiz=${exLec}${auth}`).then(r => r.json()));
                    if (exAttend) exclFetches.push(fetch(`${api}?action=getTop&fromLec=${exLec}&toLec=${exLec}&weight=15${auth}`).then(r => r.json()));
                    if (exExtra) exclFetches.push(fetch(`${api}?action=getTop&extraOnly=1&fromLec=${exLec}&toLec=${exLec}${auth}`).then(r => r.json()));

                    if (exclFetches.length > 0) {
                        const exResults = await Promise.all(exclFetches);
                        exResults.forEach(d => {
                            if (d && d.status === 'success') {
                                d.scores.forEach(s => {
                                    const val = parseFloat(s.total);
                                    if (!isNaN(val) && m[s.id]) {
                                        m[s.id].t -= val;
                                    }
                                });
                            }
                        });
                        fullLeaderboard = Object.values(m).sort((a, b) => b.t - a.t);
                        fullLeaderboard.forEach((s, idx) => s.rank = idx + 1);
                    }
                }

                showLoader(false);

                if (fullLeaderboard.length === 0) {
                    document.getElementById('leaderboard').innerHTML = "<div style='text-align:center; padding:20px; color:var(--text-muted); font-weight:bold;'>لا توجد بيانات كافية لعرض الترتيب</div>";
                    document.getElementById('chartWrapper').style.display = 'none';
                    return;
                }

                renderLeaderboard(fullLeaderboard);
                document.getElementById('chartWrapper').style.display = 'block';
                let top5 = fullLeaderboard.slice(0, 5);
                renderChart(top5.map(x => (x.n || "").split(" ")[0]), top5.map(x => x.t));

                // Save to cache
                setGradesCache('leaderboard', fullLeaderboard, cacheParams);

            } catch (e) {
                console.error(e);
                showLoader(false);
                showToast("❌ فشل استخراج الترتيب", "error");
            }
        }

        function renderLeaderboard(dataArray) {
            let listHtml = "";
            if (dataArray.length === 0) {
                document.getElementById('leaderboard').innerHTML = "<div style='text-align:center; padding:20px;'>لا توجد نتائج متطابقة للبحث</div>"; return;
            }
            dataArray.forEach(s => {
                let rankClass = s.rank <= 3 ? `rank-${s.rank}` : `rank-other`;
                let rankIcon = s.rank === 1 ? "🥇" : s.rank === 2 ? "🥈" : s.rank === 3 ? "🥉" : `#${s.rank}`;
                listHtml += `
            <div class="leader-card ${rankClass}">
                <div class="leader-rank">${rankIcon}</div>
                <div class="leader-name" style="flex:1; padding-right:15px; text-align:right;">${s.n} <br><span style="font-size:11px; color:var(--text-muted); font-family:monospace;">${s.id}</span></div>
                <div class="leader-score">${s.t} Pt</div>
            </div>`;
            });
            document.getElementById('leaderboard').innerHTML = listHtml;
        }

        function filterLeaderboard() {
            const query = (document.getElementById('searchLeaderInput').value || "").toLowerCase();
            renderLeaderboard(fullLeaderboard.filter(s => (s.n || "").toLowerCase().includes(query) || (s.id || "").toLowerCase().includes(query)));
        }

        function renderChart(labels, data) {
            const ctx = document.getElementById('topChart').getContext('2d');
            if (myChart) myChart.destroy();
            const isDark = document.body.classList.contains('dark-mode');
            const barColor = isDark ? '#00d2ff' : '#0f172a';
            const textColor = isDark ? '#cbd5e1' : '#64748b';

            myChart = new Chart(ctx, {
                type: 'bar',
                data: { labels, datasets: [{ label: 'إجمالي النقاط', data, backgroundColor: ['#FFD700', '#C0C0C0', '#CD7F32', barColor, barColor], borderRadius: 8 }] },
                options: { responsive: true, maintainAspectRatio: false, scales: { y: { ticks: { color: textColor } }, x: { ticks: { color: textColor, font: { family: 'Cairo', weight: 'bold' } } } }, plugins: { legend: { display: false } } }
            });
        }

        function loadSettingMax() { }
        function saveMaxConfig() { showToast("✅ تم حفظ الإعدادات بنجاح"); }

// ==================== SECTION ====================
document.addEventListener('DOMContentLoaded', function () {
            if (typeof particlesJS !== 'undefined') {
                particlesJS('particles-js', {
                    "particles": {
                        "number": { "value": 80, "density": { "enable": true, "value_area": 800 } },
                        "color": { "value": ["#00d2ff", "#f5b041", "#ffffff"] },
                        "shape": { "type": "circle" },
                        "opacity": { "value": 0.8, "random": true, "anim": { "enable": true, "speed": 10, "opacity_min": 0.1, "sync": false } },
                        "size": { "value": 2, "random": true },
                        "line_linked": { "enable": true, "distance": 120, "color": "#00d2ff", "opacity": 0.6, "width": 1.5 },
                        "move": { "enable": true, "speed": 5, "direction": "none", "random": true, "out_mode": "out", "bounce": false, "attract": { "enable": true, "rotateX": 600, "rotateY": 1200 } }
                    },
                    "interactivity": {
                        "detect_on": "window",
                        "events": { "onhover": { "enable": true, "mode": "grab" }, "onclick": { "enable": true, "mode": "repulse" }, "resize": true },
                        "modes": { "grab": { "distance": 250, "line_linked": { "opacity": 1 } }, "repulse": { "distance": 200, "duration": 0.4 } }
                    },
                    "retina_detect": true
                });
            }
        });

// ==================== SECTION: COMPATIBLE STUDENT GRADE DASHBOARD ====================

// Global state variables
window.dashboardStudents = [];
window.currentEditingStudent = null;
window.dbSortAsc = true;

// 🎓 Populate lecture range inputs inside studentDashboard on load
function initDbLecOptions() {
    const from = document.getElementById('dbLecFrom');
    const to = document.getElementById('dbLecTo');
    const activeLec = document.getElementById('currentLecNum') ? document.getElementById('currentLecNum').value : "1";
    if (from && !from.value) from.value = activeLec || "1";
    if (to && !to.value) to.value = activeLec || "1";
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initDbLecOptions);
} else {
    initDbLecOptions();
}

// 🎓 Intercept gotoView to load dashboard data when appropriate
const originalGotoView = window.gotoView;
window.gotoView = function(page, view) {
    if (view === 'studentDashboard') {
        localStorage.setItem('savedView', 'studentDashboard');
        if (window.location.pathname.endsWith('grades.html')) {
            switchView('studentDashboard');
            toggleSidebar();
            loadDashboardStudents(true); // Load or reload student list
        } else {
            window.location.href = 'grades.html';
        }
    } else {
        if (typeof originalGotoView === 'function') {
            originalGotoView(page, view);
        }
    }
};

// 🎓 Override switchView to handle active nav styling for studentDashboard
const originalSwitchView = window.switchView;
window.switchView = function(viewId) {
    if (typeof originalSwitchView === 'function') {
        originalSwitchView(viewId);
    }
    
    // Manage sidebar active class
    document.querySelectorAll('.sidebar a').forEach(el => el.classList.remove('active'));
    const navItem = document.getElementById(`nav-${viewId}`);
    if (navItem) navItem.classList.add('active');

    // Render rubric checklist when entering grading view
    if (viewId === 'grading') renderRubricInGrading();
};

// 🎓 Load trainees from server central sheet
window.loadDashboardStudents = async function(useCache = true, forceRosterOnly = false) {
    if (window.dbActiveTab === 'excel' && !forceRosterOnly) {
        loadExcelDashboardSheet(useCache);
        return;
    }

    if (useCache && window.dashboardStudents && window.dashboardStudents.length > 0) {
        renderDashboardGrid(window.dashboardStudents);
        return;
    }

    const container = document.getElementById('dbStudentsContainer');
    if (container) {
        container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--text-muted); font-size: 15px;">⏳ جاري الاتصال بالسيرفر وجلب المتدربين...</div>`;
    }

    try {
        const auth = getAuthParams();
        const api = getEffectiveApi(GRADES_API);
        // Call getTop with task 1 to get a complete student directory
        const res = await fetch(`${api}?action=getTop&fromTask=1&toTask=1${auth}`).then(r => r.json());
        
        let serverStudents = [];
        if (res.status === 'success' && res.scores) {
            serverStudents = res.scores;
        }

        // Get the list of all student codes for the current group from local links map
        let linksMap = JSON.parse(localStorage.getItem('PERSONAL_LINKS_MAP') || '{}');
        const currentGroup = localStorage.getItem('userGroup') || "Group A";
        const groupLetter = currentGroup.replace("Group ", "").trim(); // e.g. "K"
        
        // Filter keys in PERSONAL_LINKS_MAP starting with active group letter
        let groupKeys = Object.keys(linksMap).filter(code => code.startsWith(groupLetter));

        // Build a unified roster with merging
        const mergedStudentsMap = new Map();

        // 1. Add students from server roster filtered by current group
        serverStudents.forEach(s => {
            if (s.id) {
                const cleanCode = s.id.replace("EDUR9", "");
                if (!cleanCode.startsWith(groupLetter)) return;
                mergedStudentsMap.set(s.id, {
                    name: s.name || `متدرب (${cleanCode})`,
                    id: s.id,
                    code: cleanCode
                });
            }
        });

        // 2. Add any students from PERSONAL_LINKS_MAP who are missing from the server roster
        groupKeys.forEach(code => {
            const fullId = code.includes("EDUR9") ? code : (code + "EDUR9");
            const cleanCode = code.replace("EDUR9", "");

            if (!mergedStudentsMap.has(fullId)) {
                mergedStudentsMap.set(fullId, {
                    name: `متدرب (${cleanCode})`,
                    id: fullId,
                    code: cleanCode
                });
            }
        });

        // Convert the map back to array
        window.dashboardStudents = Array.from(mergedStudentsMap.values());

        if (window.dashboardStudents.length > 0) {
            sortDashboardStudentsList();
            renderDashboardGrid(window.dashboardStudents);
        } else {
            showToast("❌ فشل تحميل الطلاب من السيرفر", "error");
            if (container) {
                container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: #ef4444; font-size: 15px;">❌ فشل الاتصال بالخادم. يرجى التحقق من إعدادات الجروب أو ربط شيت طالب أولاً</div>`;
            }
        }
    } catch (e) {
        console.error("Dashboard Students Load Error:", e);
        showToast("❌ خطأ في الاتصال بالسيرفر", "error");
        if (container) {
            container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: #ef4444; font-size: 15px;">❌ خطأ في الشبكة أو رابط الـ API غير صحيح</div>`;
        }
    }
};

// 🎓 Sort students numerically or by custom links order
function sortDashboardStudentsList() {
    const currentGroup = localStorage.getItem('userGroup') || "Group A";
    const customOrder = JSON.parse(localStorage.getItem('PERSONAL_LINKS_ORDER_' + currentGroup) || '[]');
    
    if (customOrder.length > 0) {
        window.dashboardStudents.sort((a, b) => {
            const aIndex = customOrder.indexOf(a.code);
            const bIndex = customOrder.indexOf(b.code);
            
            if (aIndex !== -1 && bIndex !== -1) {
                return window.dbSortAsc ? aIndex - bIndex : bIndex - aIndex;
            }
            if (aIndex !== -1) return window.dbSortAsc ? -1 : 1;
            if (bIndex !== -1) return window.dbSortAsc ? 1 : -1;
            
            const aNum = parseInt(a.code.replace(/\D/g, '')) || 0;
            const bNum = parseInt(b.code.replace(/\D/g, '')) || 0;
            
            if (aNum !== bNum) {
                return window.dbSortAsc ? aNum - bNum : bNum - aNum;
            }
            return window.dbSortAsc ? a.code.localeCompare(b.code) : b.code.localeCompare(a.code);
        });
    } else {
        window.dashboardStudents.sort((a, b) => {
            const aNum = parseInt(a.code.replace(/\D/g, '')) || 0;
            const bNum = parseInt(b.code.replace(/\D/g, '')) || 0;
            
            if (aNum !== bNum) {
                return window.dbSortAsc ? aNum - bNum : bNum - aNum;
            }
            return window.dbSortAsc ? a.code.localeCompare(b.code) : b.code.localeCompare(a.code);
        });
    }
}

// 🎓 Toggle sort order
window.toggleDashboardSort = function() {
    window.dbSortAsc = !window.dbSortAsc;
    const btnText = document.getElementById('dbSortText');
    if (btnText) {
        btnText.innerText = window.dbSortAsc ? "تصاعدي بالكود 🔢" : "تنازلي بالكود 🔢";
    }
    sortDashboardStudentsList();
    filterDashboardStudents();
};

// 🎓 Filter students by search query
window.filterDashboardStudents = function() {
    const query = (document.getElementById('dbSearchInput').value || "").trim().toLowerCase();
    if (!query) {
        renderDashboardGrid(window.dashboardStudents);
        return;
    }
    
    const filtered = window.dashboardStudents.filter(s => {
        return (s.name.toLowerCase().includes(query) || s.code.toLowerCase().includes(query));
    });
    renderDashboardGrid(filtered);
};

// 🎓 Render student cards
function renderDashboardGrid(students) {
    const container = document.getElementById('dbStudentsContainer');
    if (!container) return;
    
    if (students.length === 0) {
        container.innerHTML = `<div style="grid-column: 1 / -1; text-align: center; padding: 40px; color: var(--text-muted); font-size: 15px;">🔍 لم يتم العثور على متدربين يطابقون البحث</div>`;
        return;
    }
    
    let html = "";
    students.forEach(s => {
        html += `
        <div class="glass-panel dashboard-card" style="padding: 20px; border-radius: 16px; display: flex; flex-direction: column; justify-content: space-between; border: 1px solid rgba(255,255,255,0.05); transition: transform 0.2s, border-color 0.2s; position: relative; overflow: hidden; background: rgba(255,255,255,0.01);">
            <div style="display: flex; align-items: center; gap: 12px; margin-bottom: 15px; text-align: right;" dir="rtl">
                <div style="width: 42px; height: 42px; background: rgba(0, 210, 255, 0.1); border: 1px solid rgba(0, 210, 255, 0.2); border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 14px; color: var(--electric-blue); font-weight: bold; flex-shrink: 0;">
                    ${s.code.substring(0, 2).toUpperCase()}
                </div>
                <div style="flex: 1; min-width: 0;">
                    <div style="font-weight: 800; font-size: 14px; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${s.name}">${s.name}</div>
                    <div style="font-size: 12px; color: var(--accent); font-weight: bold; margin-top: 2px;">${s.code}</div>
                </div>
            </div>
            
            <button class="btn-submit" onclick="openDashboardGradeModal('${s.id}')" style="margin: 0; padding: 10px; font-size: 12px; width: 100%; border-radius: 8px; background: rgba(0, 210, 255, 0.1); border: 1px solid rgba(0, 210, 255, 0.3); color: var(--electric-blue); font-weight: bold; transition: all 0.2s ease; cursor: pointer;">
                رصد تقييم المتدرب ✍️
            </button>
        </div>
        `;
    });
    
    container.innerHTML = html;
}

// 🎓 Open grade editor modal
window.openDashboardGradeModal = async function(id) {
    const student = window.dashboardStudents.find(s => s.id === id);
    if (!student) {
        showToast("❌ لم يتم العثور على المتدرب", "error");
        return;
    }
    const { name, code } = student;
    window.currentEditingStudent = { id, name, code };
    
    const lec = document.getElementById('dbLecFrom').value;
    document.getElementById('dbModalStudentName').innerText = `${name} (${code})`;
    document.getElementById('dbModalLecNum').innerText = `محاضرة ${lec}`;
    
    // Clear styling on toggle buttons
    document.getElementById('dbModalAttBtn').classList.remove('active-att');
    document.getElementById('dbModalFeedBtn').classList.remove('active-att');
    document.getElementById('dbModalAttitBtn').classList.remove('active-att');
    
    // Show Modal
    const modal = document.getElementById('dbGradeModal');
    modal.style.display = 'flex';
    
    setModalInputsLoading(true);
    
    try {
        const auth = getAuthParams();
        const api = getEffectiveApi(GRADES_API);
        
        // Fetch current grades for this specific lecture L
        const [rAttend, rTasks, rQuizzes, rExtra, rAllExtra] = await Promise.all([
            fetch(`${api}?action=getTop&fromLec=${lec}&toLec=${lec}&weight=15${auth}`).then(r => r.json()).catch(e => ({})),
            fetch(`${api}?action=getTop&fromTask=${lec}&toTask=${lec}${auth}`).then(r => r.json()).catch(e => ({})),
            fetch(`${api}?action=getTop&fromQuiz=${lec}&toQuiz=${lec}${auth}`).then(r => r.json()).catch(e => ({})),
            fetch(`${api}?action=getTop&extraOnly=1&fromLec=${lec}&toLec=${lec}${auth}`).then(r => r.json()).catch(e => ({})),
            fetch(`${api}?action=getTop&fromLec=${lec}&toLec=${lec}${auth}`).then(r => r.json()).catch(e => null)
        ]);
        
        const findScore = (res) => (res && res.scores || []).find(x => x.id === id);
        const sAttend = findScore(rAttend);
        const sTask = findScore(rTasks);
        const sQuiz = findScore(rQuizzes);
        const sExtra = findScore(rExtra);
        const sAllExtra = findScore(rAllExtra);
        
        const attendVal = sAttend ? parseFloat(sAttend.total) : 0;
        const taskVal = sTask && sTask.total !== "" ? parseFloat(sTask.total) : "";
        const quizVal = sQuiz && sQuiz.total !== "" ? parseFloat(sQuiz.total) : "";
        let extraVal = sExtra ? parseFloat(sExtra.total) : 0;
        
        // Attendance
        if (attendVal >= 15) document.getElementById('dbModalAttBtn').classList.add('active-att');
        
        // Task
        document.getElementById('dbModalValTask').value = taskVal;
        
        // Quiz
        document.getElementById('dbModalValQuiz').value = quizVal;
        
    // Extra points: feedback (5) + attitude (5) + bonus
    // API returns individual columns in rExtra
    document.getElementById('dbModalFeedBtn').classList.remove('active-att');
    document.getElementById('dbModalAttitBtn').classList.remove('active-att');
    document.getElementById('dbModalValBonus').value = "";

    if (sExtra) {
        // Try individual columns
        let hasIndividual = sExtra.feedback !== undefined && sExtra.attitude !== undefined;
        if (hasIndividual) {
            if (parseFloat(sExtra.feedback) >= 1) document.getElementById('dbModalFeedBtn').classList.add('active-att');
            if (parseFloat(sExtra.attitude) >= 5) document.getElementById('dbModalAttitBtn').classList.add('active-att');
            if (parseFloat(sExtra.bonus) > 0) document.getElementById('dbModalValBonus').value = parseFloat(sExtra.bonus);
        } else {
            // Fallback: decompose total (feedback=5 + attitude=5) using localStorage hints
            let rem = parseFloat(sExtra.total) || 0;
            const hasFb = localStorage.getItem(`fb_${id}_${lec}`);
            const hasAtt = localStorage.getItem(`att_${id}_${lec}`);
            if (hasFb && rem >= 5) { document.getElementById('dbModalFeedBtn').classList.add('active-att'); rem -= 5; }
            if (hasAtt && rem >= 5) { document.getElementById('dbModalAttitBtn').classList.add('active-att'); rem -= 5; }
            if (!hasFb && !hasAtt) {
                if (rem >= 10) { document.getElementById('dbModalFeedBtn').classList.add('active-att'); document.getElementById('dbModalAttitBtn').classList.add('active-att'); rem -= 10; }
                else if (rem >= 5) { document.getElementById('dbModalAttitBtn').classList.add('active-att'); rem -= 5; }
            }
            if (rem > 0) document.getElementById('dbModalValBonus').value = rem;
        }
    }
        
        setModalInputsLoading(false);
    } catch (e) {
        console.error("Fetch individual student grade error:", e);
        setModalInputsLoading(false);
    }
};

function setModalInputsLoading(loading) {
    const inputs = ['dbModalValBonus', 'dbModalValTask', 'dbModalValQuiz'];
    inputs.forEach(id => {
        const el = document.getElementById(id);
        if (el) el.disabled = loading;
    });
    
    const btns = ['dbModalAttBtn', 'dbModalFeedBtn', 'dbModalAttitBtn'];
    btns.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            if (loading) el.style.pointerEvents = 'none';
            else el.style.pointerEvents = 'auto';
        }
    });
    
    const taskInput = document.getElementById('dbModalValTask');
    if (loading) {
        taskInput.placeholder = "جاري القراءة...";
    } else {
        taskInput.placeholder = "من 70";
    }
}

// 🎓 Save grades using legacy transactional calls
window.saveDashboardStudentGrade = async function() {
    if (!window.currentEditingStudent) return;
    
    const student = window.currentEditingStudent;
    const code = student.id;
    const lec = document.getElementById('dbLecFrom').value;
    const auth = getAuthParams();
    const centralApi = getEffectiveApi(GRADES_API);
    let promises = [];
    let taskName = "TASK " + lec;
    
    showLoader(true, "جاري حفظ ومزامنة التقييم... 💾");
    
    const attActive = document.getElementById('dbModalAttBtn').classList.contains('active-att');
    if (attActive) {
        promises.push(fetch(`${centralApi}?action=scan&qrCode=${code}&lectureNum=${lec}&weight=15${auth}`).then(r => r.json()).catch(e => ({})));
    }
    
    let taskValRaw = document.getElementById('dbModalValTask').value.trim();
    let quizValRaw = document.getElementById('dbModalValQuiz').value.trim();
    
    let isTaskEmpty = (taskValRaw === "");
    let isQuizEmpty = (quizValRaw === "");
    
    if (isTaskEmpty || isQuizEmpty) {
        let confirmZero = await showCustomConfirm("هل تريد وضع مجموع 0 درجات لهذا المتدرب ؟", "تأكيد رصد الدرجة");
        if (!confirmZero) {
            showLoader(false);
            return;
        }
        if (isTaskEmpty) taskValRaw = "0";
        if (isQuizEmpty) quizValRaw = "0";
    }
    
    let taskVal = convertNumerals(taskValRaw);
    if (taskVal !== "") {
        promises.push(fetch(`${centralApi}?action=saveGrade&qrCode=${code}&taskNum=${lec}&val=${taskVal}${auth}`).then(r => r.json()).catch(e => ({})));
    }
    
    let quizVal = convertNumerals(quizValRaw);
    if (quizVal !== "") {
        promises.push(fetch(`${centralApi}?action=saveQuiz&qrCode=${code}&quizNum=${lec}&val=${quizVal}${auth}`).then(r => r.json()).catch(e => ({})));
    }
    
    let f = document.getElementById('dbModalFeedBtn').classList.contains('active-att') ? 5 : 0;
    let a = document.getElementById('dbModalAttitBtn').classList.contains('active-att') ? 5 : 0;
    let b = convertNumerals(document.getElementById('dbModalValBonus').value) || 0;
    
    // Track feedback + attitude state locally (API may not return individual columns)
    if (f) localStorage.setItem(`fb_${code}_${lec}`, '1');
    else localStorage.removeItem(`fb_${code}_${lec}`);
    if (a) localStorage.setItem(`att_${code}_${lec}`, '1');
    else localStorage.removeItem(`att_${code}_${lec}`);
    
    promises.push(fetch(`${centralApi}?action=saveExtra&qrCode=${code}&lectureNum=${lec}&feedback=${f ? 1 : 0}&attitude=${a}&bonus=${b}${auth}`).then(r => r.json()).catch(e => ({})));
    
    // === SYNC to Individual Student Sheet ===
    let personalApi = getPersonalApi(code);
    if (personalApi) {
        if (attActive) {
            promises.push(
                fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('attendance .15')}&val=15`)
                        .then(r => r.json()).catch(e => ({}))
                );
        }
        if (taskVal !== "") {
            promises.push(
                fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('Main task. 70')}&val=${taskVal}`)
                    .then(r => r.json()).catch(e => ({}))
            );
        }
        if (quizVal !== "") {
            promises.push(
                fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('online quize 25')}&val=${quizVal}`)
                    .then(r => r.json()).catch(e => ({}))
            );
        }
        let combinedAtt = 0;
        if (f) combinedAtt += 5;
        if (a) combinedAtt += 5;
        promises.push(
            fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('attitude .10')}&val=${combinedAtt}`)
                .then(r => r.json()).catch(e => ({}))
        );
        promises.push(
            fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('bonus')}&val=${b}`)
                .then(r => r.json()).catch(e => ({}))
        );
    }
    
    if (promises.length === 0) {
        showLoader(false);
        playBeep('error');
        return showToast("⚠️ لم يتم إدخال أي تقييم لحفظه!", "error");
    }
    
    try {
        await Promise.all(promises);
        showLoader(false);
        playBeep('success');
        showToast(`✅ تم حفظ تقييم ${student.name} للمحاضرة ${lec} بنجاح!`, "success");
        closeDashboardGradeModal();
    } catch (e) {
        console.error("Save Dashboard Grade Error:", e);
        showLoader(false);
        showToast("❌ حدث خطأ في حفظ بعض التقييمات", "error");
        playBeep('error');
    }
};

window.closeDashboardGradeModal = function() {
    const modal = document.getElementById('dbGradeModal');
    if (modal) modal.style.display = 'none';
    window.currentEditingStudent = null;
};

window.onDashboardLectureChange = function() {
    const from = document.getElementById('dbLecFrom');
    const targetLecSelect = document.getElementById('currentLecNum');
    if (from && targetLecSelect) {
        targetLecSelect.value = from.value;
    }
    if (window.dbActiveTab === 'excel') {
        loadExcelDashboardSheet(true);
    }
};

// ==================== SECTION: EXCEL-STYLE INTERACTIVE SPREADSHEET DASHBOARD ====================

window.dbActiveTab = 'excel';
window.excelGradesMap = {};

window.switchDashboardTab = function(tabId) {
    window.dbActiveTab = tabId;
    const btnCards = document.getElementById('btnViewCards');
    const btnExcel = document.getElementById('btnViewExcel');
    const containerCards = document.getElementById('dbStudentsContainer');
    const containerExcel = document.getElementById('dbExcelContainer');

    if (tabId === 'cards') {
        if (containerCards) containerCards.style.display = 'grid';
        if (containerExcel) containerExcel.style.display = 'none';
        
        if (btnCards) {
            btnCards.style.background = 'var(--electric-blue)';
            btnCards.style.color = '#000';
            btnCards.style.border = 'none';
        }
        if (btnExcel) {
            btnExcel.style.background = 'rgba(255, 255, 255, 0.03)';
            btnExcel.style.color = '#fff';
            btnExcel.style.border = '1px solid rgba(255, 255, 255, 0.08)';
        }
        renderDashboardGrid(window.dashboardStudents);
    } else if (tabId === 'excel') {
        if (containerCards) containerCards.style.display = 'none';
        if (containerExcel) containerExcel.style.display = 'block';

        if (btnExcel) {
            btnExcel.style.background = 'var(--electric-blue)';
            btnExcel.style.color = '#000';
            btnExcel.style.border = 'none';
        }
        if (btnCards) {
            btnCards.style.background = 'rgba(255, 255, 255, 0.03)';
            btnCards.style.color = '#fff';
            btnCards.style.border = '1px solid rgba(255, 255, 255, 0.08)';
        }
        loadExcelDashboardSheet(true);
    }
};

window.loadExcelDashboardSheet = async function(useCache = true) {
    const container = document.getElementById('excelRowsContainer');
    if (!container) return;

    const lec = document.getElementById('dbLecFrom').value || "1";
    
    const badge = document.getElementById('excelLecBadge');
    if (badge) badge.innerText = `المحاضرة النشطة: ${lec}`;

    // Ensure roster is loaded
    if (!window.dashboardStudents || window.dashboardStudents.length === 0) {
        container.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 40px; color: var(--text-muted); font-size: 14px;">⏳ جاري جلب قائمة المتدربين لتجهيز الشيت...</td></tr>`;
        await loadDashboardStudents(true, true);
    }

    container.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 40px; color: var(--text-muted); font-size: 14px;">⏳ جاري تحميل درجات شيت الإكسيل للمحاضرة ${lec} من السيرفر المركزي...</td></tr>`;

    try {
        const auth = getAuthParams();
        const api = getEffectiveApi(GRADES_API);

        // Fetch all categories for the selected lecture
        // rAllExtra tries individual columns (some APIs return feedback/attitude/bonus separately)
        const [rAttend, rTasks, rQuizzes, rExtra, rAllExtra] = await Promise.all([
            fetch(`${api}?action=getTop&fromLec=${lec}&toLec=${lec}&weight=15${auth}`).then(r => r.json()).catch(e => ({})),
            fetch(`${api}?action=getTop&fromTask=${lec}&toTask=${lec}${auth}`).then(r => r.json()).catch(e => ({})),
            fetch(`${api}?action=getTop&fromQuiz=${lec}&toQuiz=${lec}${auth}`).then(r => r.json()).catch(e => ({})),
            fetch(`${api}?action=getTop&extraOnly=1&fromLec=${lec}&toLec=${lec}${auth}`).then(r => r.json()).catch(e => ({})),
            fetch(`${api}?action=getTop&fromLec=${lec}&toLec=${lec}${auth}`).then(r => r.json()).catch(e => null)
        ]);
        console.log('🧪 rExtra (extraOnly=1) first score:', rExtra?.scores?.[0], '🔑 keys:', Object.keys(rExtra?.scores?.[0] || {}));

        const gradesMap = {};
        // Default grades for everyone
        window.dashboardStudents.forEach(s => {
            gradesMap[s.id] = { attend: 0, task: "", quiz: "", feedback: 0, attitude: 0, bonus: 0 };
        });

        // Attendance (15)
        if (rAttend && rAttend.scores) {
            rAttend.scores.forEach(s => {
                if (gradesMap[s.id]) gradesMap[s.id].attend = parseFloat(s.total) >= 15 ? 15 : 0;
            });
        }
        // Task (70)
        if (rTasks && rTasks.scores) {
            rTasks.scores.forEach(s => {
                if (gradesMap[s.id]) gradesMap[s.id].task = s.total !== "" ? parseFloat(s.total) : "";
            });
        }
        // Quiz (25)
        if (rQuizzes && rQuizzes.scores) {
            rQuizzes.scores.forEach(s => {
                if (gradesMap[s.id]) gradesMap[s.id].quiz = s.total !== "" ? parseFloat(s.total) : "";
            });
        }
        // Extra (Feedback, Attitude, Bonus)
        if (rExtra && rExtra.scores) {
            const lecKey = document.getElementById('dbLecFrom')?.value || '1';
            rExtra.scores.forEach(s => {
                if (gradesMap[s.id]) {
                    // 1) Individual columns (some APIs return s.feedback / s.attitude)
                    if (s.feedback !== undefined) {
                        gradesMap[s.id].feedback = parseFloat(s.feedback) >= 1 ? 5 : 0;
                    }
                    if (s.attitude !== undefined) {
                        gradesMap[s.id].attitude = parseFloat(s.attitude) >= 5 ? 5 : 0;
                    }
                    if (s.bonus !== undefined) {
                        gradesMap[s.id].bonus = parseFloat(s.bonus) || 0;
                    }
                    
                    // 2) Fallback: decompose total if individual columns not available
                    if (s.feedback === undefined || s.attitude === undefined) {
                        const total = parseFloat(s.total) || 0;
                        const hasFb = localStorage.getItem(`fb_${s.id}_${lecKey}`);
                        const hasAtt = localStorage.getItem(`att_${s.id}_${lecKey}`);
                        
                        if (hasFb) gradesMap[s.id].feedback = 5;
                        if (hasAtt) gradesMap[s.id].attitude = 5;
                        
                        if (!hasFb && !hasAtt) {
                            // No localStorage hints: use total-based heuristics
                            if (total >= 10) { gradesMap[s.id].feedback = 5; gradesMap[s.id].attitude = 5; }
                            else if (total >= 5) { gradesMap[s.id].attitude = 5; }
                        } else if (hasFb && !hasAtt) {
                            // Only feedback: remaining goes to bonus
                            gradesMap[s.id].attitude = 0;
                        } else if (hasAtt && !hasFb) {
                            gradesMap[s.id].feedback = 0;
                        }
                        gradesMap[s.id].bonus = Math.max(0, total - gradesMap[s.id].feedback - gradesMap[s.id].attitude);
                    }
                }
            });
        }

        window.excelGradesMap = gradesMap;
        console.log('🧪 gradesMap sample:', window.dashboardStudents?.[0]?.id, gradesMap[window.dashboardStudents?.[0]?.id]);
        console.log('🧪 excelGradesMap N2:', window.excelGradesMap['N2EDUR9'], 'feedback', window.excelGradesMap['N2EDUR9']?.feedback, 'attitude', window.excelGradesMap['N2EDUR9']?.attitude);
        renderExcelGrid();
        calculateSubmitPct();
    } catch (e) {
        console.error("Load Excel Dashboard Grades Error:", e);
        showToast("❌ خطأ في تحميل درجات شيت الإكسيل", "error");
        container.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 40px; color: #ef4444; font-size: 14px;">❌ فشل الاتصال بالسيرفر. يرجى التحقق من الشبكة وإعادة المحاولة.</td></tr>`;
    }
};

window.calculateSubmitPct = async function() {
    const pctEl = document.getElementById('excelSubmitPct');
    if (!pctEl) return;

    const fromLec = document.getElementById('dbLecFrom').value || "1";
    const toLec = document.getElementById('dbLecTo').value || "1";

    try {
        const auth = getAuthParams();
        const api = getEffectiveApi(GRADES_API);

        const [rTasks] = await Promise.all([
            fetch(`${api}?action=getTop&fromTask=${fromLec}&toTask=${toLec}${auth}`).then(r => r.json()).catch(e => ({}))
        ]);

        const total = window.dashboardStudents ? window.dashboardStudents.length : 0;
        if (total === 0) {
            pctEl.innerHTML = '👥 0 متدرب';
            return;
        }

        const submitted = new Set();
        if (rTasks && rTasks.scores) rTasks.scores.forEach(s => { if (parseFloat(s.total) > 0) submitted.add(s.id); });

        const count = submitted.size;
        const pct = Math.round((count / total) * 100);
        const color = pct >= 80 ? '#10b981' : pct >= 50 ? 'var(--accent)' : '#ef4444';
        const rangeText = fromLec === toLec ? `المحاضرة ${fromLec}` : `المحاضرات ${fromLec}-${toLec}`;

        pctEl.innerHTML = `📊 تسليم ${rangeText}: <span style="font-weight:900;font-size:16px;color:${color};">${pct}%</span> (${count}/${total})`;
    } catch (e) {
        console.error("Submit % error:", e);
        pctEl.innerHTML = '❌ خطأ';
    }
};

window.renderExcelGrid = function() {
    const container = document.getElementById('excelRowsContainer');
    if (!container) return;

    if (!window.dashboardStudents || window.dashboardStudents.length === 0) {
        container.innerHTML = `<tr><td colspan="10" style="text-align: center; padding: 40px; color: var(--text-muted); font-size: 14px;">🔍 لا يوجد طلاب مسجلين في الجروب حالياً</td></tr>`;
        return;
    }

    let html = "";
    window.dashboardStudents.forEach(s => {
        const g = window.excelGradesMap[s.id] || { attend: 0, task: "", quiz: "", feedback: 0, attitude: 0, bonus: 0 };
        
        const attendChecked = g.attend >= 15 ? "checked" : "";
        const feedbackChecked = g.feedback >= 5 ? "checked" : "";
        const attitudeChecked = g.attitude >= 5 ? "checked" : "";
        
        const sum = (g.attend >= 15 ? 15 : 0) + (parseFloat(g.task) || 0) + (parseFloat(g.quiz) || 0) + (g.feedback >= 5 ? 5 : 0) + (g.attitude >= 5 ? 5 : 0) + (parseFloat(g.bonus) || 0);

        // Apply distinct sum colors based on performance
        let sumBg = 'rgba(0, 210, 255, 0.08)';
        let sumColor = 'var(--electric-blue)';
        let sumBorder = 'rgba(0, 210, 255, 0.2)';
        if (sum >= 115) {
            sumBg = 'rgba(16, 185, 129, 0.1)';
            sumColor = '#10b981';
            sumBorder = 'rgba(16, 185, 129, 0.3)';
        } else if (sum >= 70) {
            sumBg = 'rgba(245, 176, 65, 0.1)';
            sumColor = 'var(--accent)';
            sumBorder = 'rgba(245, 176, 65, 0.3)';
        }

        html += `
        <tr id="excel-row-${s.id}" style="border-bottom: 1px solid rgba(255, 255, 255, 0.05); transition: background 0.2s;" class="excel-tr">
            <td style="padding: 10px 8px; text-align: center; font-weight: bold; color: var(--accent); font-family: monospace; font-size: 13px;">${s.code}</td>
            <td style="padding: 10px 8px; font-weight: 800; color: #fff; font-size: 13px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 250px;" title="${s.name}">${s.name}</td>
            
            <!-- Attendance (15) -->
            <td style="padding: 10px 8px; text-align: center;">
                <input type="checkbox" ${attendChecked} id="excel-att-${s.id}" onchange="recalculateExcelSum('${s.id}')" style="width: 18px; height: 18px; cursor: pointer; accent-color: var(--electric-blue);">
            </td>
            
            <!-- Task (70) -->
            <td style="padding: 10px 8px; text-align: center;">
                <input type="number" value="${g.task}" id="excel-task-${s.id}" oninput="recalculateExcelSum('${s.id}')" style="width: 70px; text-align: center; border-radius: 6px; padding: 6px 4px; border: 1px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.4); color: #fff; font-weight: bold; font-size: 13px; outline: none; transition: border-color 0.2s;" min="0" max="70" placeholder="0">
            </td>
            
            <!-- Quiz (25) -->
            <td style="padding: 10px 8px; text-align: center;">
                <input type="number" value="${g.quiz}" id="excel-quiz-${s.id}" oninput="recalculateExcelSum('${s.id}')" onblur="autoSaveQuizField('${s.id}')" style="width: 70px; text-align: center; border-radius: 6px; padding: 6px 4px; border: 1px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.4); color: #fff; font-weight: bold; font-size: 13px; outline: none; transition: border-color 0.2s;" min="0" max="25" placeholder="0">
            </td>
            
            <!-- Feedback (5) -->
            <td style="padding: 10px 8px; text-align: center;">
                <input type="checkbox" ${feedbackChecked} id="excel-feed-${s.id}" onchange="recalculateExcelSum('${s.id}')" style="width: 18px; height: 18px; cursor: pointer; accent-color: var(--electric-blue);">
            </td>
            
            <!-- Attitude (5) -->
            <td style="padding: 10px 8px; text-align: center;">
                <input type="checkbox" ${attitudeChecked} id="excel-attit-${s.id}" onchange="recalculateExcelSum('${s.id}')" style="width: 18px; height: 18px; cursor: pointer; accent-color: var(--electric-blue);">
            </td>
            
            <!-- Bonus -->
            <td style="padding: 10px 8px; text-align: center;">
                <input type="number" value="${g.bonus || ''}" id="excel-bonus-${s.id}" oninput="recalculateExcelSum('${s.id}')" style="width: 65px; text-align: center; border-radius: 6px; padding: 6px 4px; border: 1px solid rgba(255,255,255,0.1); background: rgba(0,0,0,0.4); color: #fff; font-weight: bold; font-size: 13px; outline: none; transition: border-color 0.2s;" placeholder="0">
            </td>
            
            <!-- Sum -->
            <td style="padding: 10px 8px; text-align: center;">
                <span id="excel-sum-${s.id}" style="font-weight: 900; font-size: 12px; padding: 4px 10px; border-radius: 20px; background: ${sumBg}; color: ${sumColor}; border: 1px solid ${sumBorder}; font-family: monospace;">${sum}</span>
            </td>
            
            <!-- Actions -->
            <td style="padding: 10px 8px; text-align: center;">
                <button id="excel-save-btn-${s.id}" onclick="saveExcelRow('${s.id}')" style="background: rgba(0, 210, 255, 0.15); border: 1px solid rgba(0, 210, 255, 0.3); color: var(--electric-blue); padding: 6px 12px; border-radius: 8px; font-weight: bold; cursor: pointer; font-size: 11px; transition: all 0.2s ease; width: 85px;">حفظ 💾</button>
            </td>
        </tr>
        `;
    });
    container.innerHTML = html;
    
    if (!document.getElementById('excel-row-styles')) {
        const style = document.createElement('style');
        style.id = 'excel-row-styles';
        style.innerHTML = `
            .excel-tr:hover { background: rgba(255,255,255,0.03) !important; }
            .excel-tr input[type="number"]:focus { border-color: var(--electric-blue) !important; box-shadow: 0 0 8px rgba(0, 210, 255, 0.2); }
            .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
            .custom-scrollbar::-webkit-scrollbar-track { background: rgba(0,0,0,0.1); }
            .custom-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.1); border-radius: 4px; }
            .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: rgba(255,255,255,0.2); }
        `;
        document.head.appendChild(style);
    }
};

window.recalculateExcelSum = function(id) {
    const att = document.getElementById(`excel-att-${id}`).checked ? 15 : 0;
    const task = parseFloat(document.getElementById(`excel-task-${id}`).value) || 0;
    const quiz = parseFloat(document.getElementById(`excel-quiz-${id}`).value) || 0;
    const feed = document.getElementById(`excel-feed-${id}`).checked ? 5 : 0;
    const attit = document.getElementById(`excel-attit-${id}`).checked ? 5 : 0;
    const bonus = parseFloat(document.getElementById(`excel-bonus-${id}`).value) || 0;

    const sum = att + task + quiz + feed + attit + bonus;
    const sumEl = document.getElementById(`excel-sum-${id}`);
    if (sumEl) {
        sumEl.innerText = sum;
        if (sum >= 115) {
            sumEl.style.background = 'rgba(16, 185, 129, 0.1)';
            sumEl.style.color = '#10b981';
            sumEl.style.borderColor = 'rgba(16, 185, 129, 0.3)';
        } else if (sum >= 70) {
            sumEl.style.background = 'rgba(245, 176, 65, 0.1)';
            sumEl.style.color = 'var(--accent)';
            sumEl.style.borderColor = 'rgba(245, 176, 65, 0.3)';
        } else {
            sumEl.style.background = 'rgba(0, 210, 255, 0.08)';
            sumEl.style.color = 'var(--electric-blue)';
            sumEl.style.borderColor = 'rgba(0, 210, 255, 0.2)';
        }
    }
    
    if (window.excelGradesMap && window.excelGradesMap[id]) {
        window.excelGradesMap[id] = {
            attend: att,
            task: document.getElementById(`excel-task-${id}`).value,
            quiz: document.getElementById(`excel-quiz-${id}`).value,
            feedback: feed,
            attitude: attit,
            bonus: bonus
        };
    }
};

window.saveAllExcelRows = async function() {
    const students = window.dashboardStudents || [];
    if (students.length === 0) return showToast("❌ لا يوجد طلاب للحفظ", "error");

    const btn = document.getElementById('excelSaveAllBtn');
    if (!btn || btn.disabled) return;

    const lec = document.getElementById('dbLecFrom').value || "1";
    const auth = getAuthParams();
    const centralApi = getEffectiveApi(GRADES_API);
    let allPromises = [];
    let savedCount = 0;
    let skipCount = 0;
    let taskName = "TASK " + lec;

    btn.disabled = true;
    btn.innerText = "جاري الحفظ⏳";
    btn.style.background = 'rgba(245, 176, 65, 0.15)';
    btn.style.color = 'var(--accent)';
    btn.style.borderColor = 'rgba(245, 176, 65, 0.3)';

    for (const student of students) {
        const code = student.id;
        const attActive = document.getElementById(`excel-att-${code}`)?.checked || false;
        let taskValRaw = document.getElementById(`excel-task-${code}`)?.value.trim() || "";
        let quizValRaw = document.getElementById(`excel-quiz-${code}`)?.value.trim() || "";
        const f = document.getElementById(`excel-feed-${code}`)?.checked ? 5 : 0;
        const a = document.getElementById(`excel-attit-${code}`)?.checked ? 5 : 0;
        let bVal = document.getElementById(`excel-bonus-${code}`)?.value.trim() || "";
        const b = convertNumerals(bVal) || 0;

        // Track feedback + attitude state locally
        if (f) localStorage.setItem(`fb_${code}_${lec}`, '1');
        else localStorage.removeItem(`fb_${code}_${lec}`);
        if (a) localStorage.setItem(`att_${code}_${lec}`, '1');
        else localStorage.removeItem(`att_${code}_${lec}`);

        if (taskValRaw === "") taskValRaw = "0";
        if (quizValRaw === "") quizValRaw = "0";
        if (taskValRaw === "0" && quizValRaw === "0") skipCount++;

        const taskVal = convertNumerals(taskValRaw);
        const quizVal = convertNumerals(quizValRaw);

        let promises = [];

        if (attActive) {
            promises.push(fetch(`${centralApi}?action=scan&qrCode=${code}&lectureNum=${lec}&weight=15${auth}`).then(r => r.json()).catch(e => ({})));
        } else {
            promises.push(fetch(`${centralApi}?action=deleteAttendance&qrCode=${code}&lectureNum=${lec}${auth}`).then(r => r.json()).catch(e => ({})));
        }

        if (taskVal !== "") {
            promises.push(fetch(`${centralApi}?action=saveGrade&qrCode=${code}&taskNum=${lec}&val=${taskVal}${auth}`).then(r => r.json()).catch(e => ({})));
        }

        if (quizVal !== "") {
            promises.push(fetch(`${centralApi}?action=saveQuiz&qrCode=${code}&quizNum=${lec}&val=${quizVal}${auth}`).then(r => r.json()).catch(e => ({})));
        }

        const saveUrl = `${centralApi}?action=saveExtra&qrCode=${code}&lectureNum=${lec}&feedback=${f ? 1 : 0}&attitude=${a}&bonus=${b}${auth}`;
        console.log('🔍 saveAllExcelRows saveExtra URL:', saveUrl);
        promises.push(fetch(saveUrl).then(r => r.json().then(j => { console.log('🔍 saveAllExcelRows response:', j); return j; })).catch(e => ({})));

        let personalApi = getPersonalApi(code);
        if (personalApi) {
            promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('attendance .15')}&val=${attActive ? 15 : 0}`).then(r => r.json()).catch(e => ({})));
            if (taskVal !== "") {
                promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('Main task. 70')}&val=${taskVal}`).then(r => r.json()).catch(e => ({})));
            }
            if (quizVal !== "") {
                promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('online quize 25')}&val=${quizVal}`).then(r => r.json()).catch(e => ({})));
            }
            let combinedAtt = 0;
            if (f) combinedAtt += 5;
            if (a) combinedAtt += 5;
            promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('attitude .10')}&val=${combinedAtt}`).then(r => r.json()).catch(e => ({})));
            promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('bonus')}&val=${b}`).then(r => r.json()).catch(e => ({})));
        }

        allPromises.push(Promise.all(promises).then(() => { savedCount++; }));
    }

    if (allPromises.length === 0) {
        btn.disabled = false;
        btn.innerText = "حفظ الكل 💾";
        btn.style.background = '';
        btn.style.color = '';
        btn.style.borderColor = '';
        playBeep('error');
        return showToast("⚠️ لم يتم إدخال أي تقييم للحفظ!", "error");
    }

    try {
        await Promise.all(allPromises);
        playBeep('success');
        showToast(`✅ تم حفظ ${savedCount} طالب بنجاح${skipCount > 0 ? ` (${skipCount} بدون درجات تاسك/كويز) ` : ''}للمحاضرة ${lec}!`, "success");
    } catch (e) {
        console.error("Save All Excel Rows Error:", e);
        playBeep('error');
        showToast(`❌ حدث خطأ في حفظ ${savedCount} من أصل ${students.length} طالب`, "error");
    }

    btn.disabled = false;
    btn.innerText = "حفظ الكل 💾";
    btn.style.background = '';
    btn.style.color = '';
    btn.style.borderColor = '';
};

window.saveExcelRow = async function(id) {
    const student = window.dashboardStudents.find(s => s.id === id);
    if (!student) return showToast("❌ المتدرب غير موجود", "error");

    const btn = document.getElementById(`excel-save-btn-${id}`);
    if (!btn || btn.disabled) return;

    const code = id;
    const lec = document.getElementById('dbLecFrom').value || "1";
    const auth = getAuthParams();
    const centralApi = getEffectiveApi(GRADES_API);
    let promises = [];
    let taskName = "TASK " + lec;

    // Extract DOM inputs
    const attActive = document.getElementById(`excel-att-${id}`).checked;
    let taskValRaw = document.getElementById(`excel-task-${id}`).value.trim();
    let quizValRaw = document.getElementById(`excel-quiz-${id}`).value.trim();
    const f = document.getElementById(`excel-feed-${id}`).checked ? 5 : 0;
    const a = document.getElementById(`excel-attit-${id}`).checked ? 5 : 0;
    let bVal = document.getElementById(`excel-bonus-${id}`).value.trim();
    const b = convertNumerals(bVal) || 0;

    // Track feedback + attitude state locally
    if (f) localStorage.setItem(`fb_${code}_${lec}`, '1');
    else localStorage.removeItem(`fb_${code}_${lec}`);
    if (a) localStorage.setItem(`att_${code}_${lec}`, '1');
    else localStorage.removeItem(`att_${code}_${lec}`);

    let isTaskEmpty = (taskValRaw === "");
    let isQuizEmpty = (quizValRaw === "");

    if (isTaskEmpty || isQuizEmpty) {
        let confirmZero = await showCustomConfirm(`هل تريد رصد مجموع 0 درجات للمتدرب ${student.name}؟`, "تأكيد رصد الدرجة");
        if (!confirmZero) return;
        if (isTaskEmpty) { taskValRaw = "0"; document.getElementById(`excel-task-${id}`).value = "0"; }
        if (isQuizEmpty) { quizValRaw = "0"; document.getElementById(`excel-quiz-${id}`).value = "0"; }
    }

    // Set Saving Animation
    btn.disabled = true;
    btn.innerText = "جاري الحفظ⏳";
    btn.style.background = 'rgba(245, 176, 65, 0.15)';
    btn.style.color = 'var(--accent)';
    btn.style.borderColor = 'rgba(245, 176, 65, 0.3)';

    const rowInputs = [
        document.getElementById(`excel-att-${id}`),
        document.getElementById(`excel-task-${id}`),
        document.getElementById(`excel-quiz-${id}`),
        document.getElementById(`excel-feed-${id}`),
        document.getElementById(`excel-attit-${id}`),
        document.getElementById(`excel-bonus-${id}`)
    ];
    rowInputs.forEach(inp => { if (inp) inp.disabled = true; });

    // 1. Save Attendance Scan
    if (attActive) {
        promises.push(fetch(`${centralApi}?action=scan&qrCode=${code}&lectureNum=${lec}&weight=15${auth}`).then(r => r.json()).catch(e => ({})));
    } else {
        promises.push(fetch(`${centralApi}?action=deleteAttendance&qrCode=${code}&lectureNum=${lec}${auth}`).then(r => r.json()).catch(e => ({})));
    }
    
    // 2. Save Task
    let taskVal = convertNumerals(taskValRaw);
    if (taskVal !== "") {
        promises.push(fetch(`${centralApi}?action=saveGrade&qrCode=${code}&taskNum=${lec}&val=${taskVal}${auth}`).then(r => r.json()).catch(e => ({})));
    }

    // 3. Save Quiz
    let quizVal = convertNumerals(quizValRaw);
    if (quizVal !== "") {
        promises.push(fetch(`${centralApi}?action=saveQuiz&qrCode=${code}&quizNum=${lec}&val=${quizVal}${auth}`).then(r => r.json()).catch(e => ({})));
    }

    // 4. Save Extras (Feedback, Attitude, Bonus)
    const saveUrl = `${centralApi}?action=saveExtra&qrCode=${code}&lectureNum=${lec}&feedback=${f ? 1 : 0}&attitude=${a}&bonus=${b}${auth}`;
    console.log('🔍 saveExcelRow saveExtra URL:', saveUrl);
    promises.push(fetch(saveUrl).then(r => r.json().then(j => { console.log('🔍 saveExcelRow response:', j); return j; })).catch(e => ({})));

    // === SYNC to Personal Sheet ===
    let personalApi = getPersonalApi(code);
    if (personalApi) {
        promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('attendance .15')}&val=${attActive ? 15 : 0}`).then(r => r.json()).catch(e => ({})));
        if (taskVal !== "") {
            promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('Main task. 70')}&val=${taskVal}`).then(r => r.json()).catch(e => ({})));
        }
        if (quizVal !== "") {
            promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('online quize 25')}&val=${quizVal}`).then(r => r.json()).catch(e => ({})));
        }
        let combinedAtt = 0;
        if (f) combinedAtt += 5;
        if (a) combinedAtt += 5;
        promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('attitude .10')}&val=${combinedAtt}`).then(r => r.json()).catch(e => ({})));
        promises.push(fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('bonus')}&val=${b}`).then(r => r.json()).catch(e => ({})));
    }

    if (promises.length === 0) {
        btn.disabled = false;
        btn.innerText = "حفظ 💾";
        btn.style.background = '';
        btn.style.color = '';
        btn.style.borderColor = '';
        rowInputs.forEach(inp => { if (inp) inp.disabled = false; });
        playBeep('error');
        return showToast("⚠️ لم يتم إدخال أي تقييم لحفظه!", "error");
    }

    try {
        await Promise.all(promises);
        
        playBeep('success');
        btn.innerText = "تم الحفظ ✅";
        btn.style.background = 'rgba(16, 185, 129, 0.15)';
        btn.style.color = '#10b981';
        btn.style.borderColor = 'rgba(16, 185, 129, 0.3)';

        rowInputs.forEach(inp => { if (inp) inp.disabled = false; });
        showToast(`✅ تم حفظ ومزامنة تقييم ${student.name} للمحاضرة ${lec}!`, "success");

        setTimeout(() => {
            btn.disabled = false;
            btn.innerText = "حفظ 💾";
            btn.style.background = '';
            btn.style.color = '';
            btn.style.borderColor = '';
        }, 3000);

    } catch (e) {
        console.error("Save Excel Row Grade Error:", e);
        playBeep('error');
        btn.disabled = false;
        btn.innerText = "فشل ❌";
        btn.style.background = 'rgba(239, 68, 68, 0.15)';
        btn.style.color = '#f87171';
        btn.style.borderColor = 'rgba(239, 68, 68, 0.3)';
        rowInputs.forEach(inp => { if (inp) inp.disabled = false; });
        showToast("❌ حدث خطأ في حفظ بعض التقييمات", "error");

        setTimeout(() => {
            btn.innerText = "حفظ 💾";
            btn.style.background = '';
            btn.style.color = '';
            btn.style.borderColor = '';
        }, 3000);
    }
};

// ==========================================
// Feedback Bulk Import
// ==========================================
let _xlsxLibLoaded = false;

function loadXlsxLib() {
    return new Promise((resolve, reject) => {
        if (typeof XLSX !== 'undefined') { _xlsxLibLoaded = true; resolve(); return; }
        const script = document.createElement('script');
        script.src = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
        script.onload = () => { _xlsxLibLoaded = true; resolve(); };
        script.onerror = () => reject(new Error('Failed to load XLSX library'));
        document.head.appendChild(script);
    });
}

window.processFeedbackImport = async function() {
    const lec = document.getElementById('fbImportLec').value.trim();
    if (!lec) return showToast("❌ أدخل رقم المحاضرة", "error");

    const fileInput = document.getElementById('fbFileInput');
    const sheetUrl = document.getElementById('fbSheetUrl').value.trim();
    const manualCodesEl = document.getElementById('fbManualCodes');
    const manualCodes = manualCodesEl ? manualCodesEl.value.trim() : '';
    const btn = document.getElementById('fbSubmitBtn');

    if (!fileInput.files.length && !sheetUrl && !manualCodes) {
        return showToast("❌ ارفع ملف Excel أو أدخل رابط Google Sheet أو أدخل أكواد يدوياً", "error");
    }
    if (!confirm(`هل أنت متأكد من تطبيق Feedback على المحاضرة رقم ${lec}؟`)) return;

    btn.disabled = true;
    btn.innerText = "جاري المعالجة⏳";
    showToast("⏳ جاري قراءة البيانات...", "info");

    try {
        let codes = [];

        if (fileInput.files.length) {
            await loadXlsxLib();
            const file = fileInput.files[0];
            const data = await file.arrayBuffer();
            const workbook = XLSX.read(data, { type: 'array' });
            const sheet = workbook.Sheets[workbook.SheetNames[0]];
            const json = XLSX.utils.sheet_to_json(sheet, { header: 1 });
            codes = extractCodesFromSheet(json);
        } else if (sheetUrl) {
            const resp = await fetch(sheetUrl);
            if (!resp.ok) throw new Error('فشل تحميل الرابط');
            const csvText = await resp.text();
            const rows = csvText.split('\n').map(r => r.split(','));
            codes = extractCodesFromSheet(rows);
        } else if (manualCodes) {
            const lines = manualCodes.split('\n');
            for (const line of lines) {
                const code = normalizeCode(line);
                if (code) codes.push(code);
            }
        }

        if (codes.length === 0) {
            btn.disabled = false;
            btn.innerText = "🚀 تطبيق الفيدباك على جميع الطلاب";
            return showToast("❌ لم يتم العثور على أكواد طلاب في الملف", "error");
        }

        showToast(`✅ تم العثور على ${codes.length} كود، جاري تطبيق الفيدباك...`, "success");

        // Use coordinator's own group only
        const userGroup = localStorage.getItem('userGroup') || 'Group A';
        const groupLetter = userGroup.replace('Group ', '').trim();
        const groupName = 'Group ' + groupLetter;
        const centralApi = getApiForGroup(groupName);
        const auth = getAuthParamsForGroup(groupName);

        // Check if attendance filter is enabled
        const considerAttendance = document.getElementById('fbConsiderAttendance')?.checked ?? true;

        // Fetch attendance for this group
        const attendanceMap = {};
        if (considerAttendance) {
            try {
                const attResp = await fetch(`${centralApi}?action=getTop&fromLec=${lec}&toLec=${lec}&weight=15${auth}`).then(r => r.json());
                if (attResp && attResp.scores) {
                    for (const s of attResp.scores) {
                        if (parseFloat(s.total) >= 15) {
                            attendanceMap[s.id] = true;
                        }
                    }
                }
            } catch (e) {
                console.log(`فشل جلب بيانات الحضور لـ ${groupName}`);
            }
        }

        // Fetch existing extra data to preserve attitude + bonus when syncing feedback to personal sheets
        let existingExtraMap = {};
        let existingBonusMap = {};
        let hasIndividualCols = false;
        try {
            const extraResp = await fetch(`${centralApi}?action=getTop&extraOnly=1&fromLec=${lec}&toLec=${lec}${auth}`).then(r => r.json());
            if (extraResp && extraResp.scores) {
                hasIndividualCols = extraResp.scores[0] && extraResp.scores[0].attitude !== undefined;
                for (const s of extraResp.scores) {
                    if (hasIndividualCols) {
                        existingExtraMap[s.id] = parseFloat(s.attitude) || 0;
                        existingBonusMap[s.id] = parseFloat(s.bonus) || 0;
                    } else {
                        // Fallback: decompose total → feedback(5) + attitude(5) + bonus
                        const total = parseFloat(s.total) || 0;
                        existingExtraMap[s.id] = total;
                        const hasFb = localStorage.getItem(`fb_${s.id}_${lec}`);
                        const hasAtt = localStorage.getItem(`att_${s.id}_${lec}`);
                        let fb = hasFb ? 5 : 0;
                        let att = hasAtt ? 5 : 0;
                        // If no localStorage hints, use heuristics like the dashboard
                        if (!hasFb && !hasAtt) {
                            if (total >= 10) { fb = 5; att = 5; }
                            else if (total >= 5) { att = 5; }
                        }
                        existingBonusMap[s.id] = Math.max(0, total - fb - att);
                    }
                }
            }
        } catch (e) { /* ignore */ }

        let results = { success: 0, fail: 0, skipped: 0, crossed: 0 };
        let logLines = [];

        for (const code of codes) {
            // Reject codes from other groups
            if (code.charAt(0) !== groupLetter) {
                results.crossed++;
                logLines.push(`❌ ${code} - خارج الصلاحيات (المجموعة ${code.charAt(0)})`);
                continue;
            }
            if (considerAttendance && !attendanceMap[code]) {
                results.skipped++;
                logLines.push(`⏭️ [${groupName}] ${code} - لم يحضر المحاضرة ${lec}`);
                continue;
            }
            try {
                    // Preserve existing attitude in master sheet (attitude .5 column)
                    // Use localStorage as primary source (most up-to-date), then API
                    let existingAttitude = localStorage.getItem(`att_${code}_${lec}`) ? 5 : 0;
                    if (!existingAttitude) {
                        let existingExtra = existingExtraMap[code] || 0;
                        if (hasIndividualCols) {
                            existingAttitude = existingExtra >= 5 ? 5 : 0;
                        } else {
                            existingAttitude = (attendanceMap[code] || existingExtra >= 10) ? 5 : 0;
                        }
                    }
                    const existingBonus = existingBonusMap[code] || 0;
                    const saveExtraUrl = `${centralApi}?action=saveExtra&qrCode=${code}&lectureNum=${lec}&feedback=1&attitude=${existingAttitude}&bonus=${existingBonus}${auth}`;
                    console.log('🔍 feedbackImport saveExtra URL:', saveExtraUrl);
                    const res = await fetch(saveExtraUrl).then(r => r.json());
                    console.log('🔍 feedbackImport response:', res);
                if (res.status === 'success') {
                    // Track feedback + attitude state locally
                    localStorage.setItem(`fb_${code}_${lec}`, '1');
                    if (existingAttitude >= 5) localStorage.setItem(`att_${code}_${lec}`, '1');
                    else localStorage.removeItem(`att_${code}_${lec}`);
                    // Sync to personal sheet: combine existing attitude(5) + feedback(5)
                    const combinedAtt = existingAttitude + 5; // feedback 5
                    let personalApi = getPersonalApi(code);
                    if (personalApi) {
                        await fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent('TASK ' + lec)}&category=${encodeURIComponent('attitude .10')}&val=${combinedAtt}`).then(r => r.json()).catch(e => {});
                    }
                    results.success++;
                    logLines.push(`✅ [${groupName}] ${code} - تم`);
                } else {
                    results.fail++;
                    logLines.push(`❌ [${groupName}] ${code} - ${res.message || 'خطأ'}`);
                }
            } catch (e) {
                results.fail++;
                logLines.push(`❌ [${groupName}] ${code} - فشل الاتصال`);
            }
        }

        showResults(results, logLines);
        playBeep('success');
        showToast(`✅ تم تطبيق الفيدباك على ${results.success} طالب بنجاح${results.fail ? `، فشل ${results.fail}` : ''}`, "success");
    } catch (e) {
        console.error('Feedback import error:', e);
        showToast("❌ حدث خطأ: " + e.message, "error");
    }

    btn.disabled = false;
    btn.innerText = "🚀 تطبيق الفيدباك على جميع الطلاب";
};

function extractCodesFromSheet(rows) {
    let codes = [];
    let codeCol = -1;
    const codePattern = /^[A-Za-z]\d+.*$/;

    // Find header row containing "Codes" or "Code"
    for (let r = 0; r < Math.min(10, rows.length); r++) {
        const row = rows[r];
        if (!row) continue;
        for (let c = 0; c < row.length; c++) {
            const cell = (row[c] || '').toString().trim();
            if (/^codes?$/i.test(cell)) {
                codeCol = c;
                break;
            }
        }
        if (codeCol !== -1) break;
    }

    // If no "Codes" header, scan all cells for code patterns
    if (codeCol === -1) {
        for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            if (!row) continue;
            for (let c = 0; c < row.length; c++) {
                const cell = (row[c] || '').toString().trim();
                const code = normalizeCode(cell);
                if (code) codes.push(code);
            }
        }
    } else {
        // Scan below the header in the found column
        for (let r = 0; r < rows.length; r++) {
            const row = rows[r];
            if (!row || !row[codeCol]) continue;
            const cell = row[codeCol].toString().trim();
            const code = normalizeCode(cell);
            if (code) codes.push(code);
        }
    }

    // Deduplicate
    return [...new Set(codes)];
}

function normalizeCode(val) {
    if (!val) return null;
    let trimmed = val.toString().trim().toUpperCase();
    // Convert Arabic/Indian numerals to English
    const arabicMap = { '٠':'0','١':'1','٢':'2','٣':'3','٤':'4','٥':'5','٦':'6','٧':'7','٨':'8','٩':'9' };
    trimmed = trimmed.replace(/[٠-٩]/g, c => arabicMap[c]);
    // Full code: K1EDUR9 or K1
    const match = trimmed.match(/^([A-Z]\d+)(EDUR9)?$/);
    if (match) return match[1] + 'EDUR9';
    // Bare number: 1 → get group prefix from localStorage
    const numMatch = trimmed.match(/^(\d+)$/);
    if (numMatch) {
        const group = localStorage.getItem('userGroup') || 'Group A';
        const letter = group.replace('Group ', '').trim();
        return letter + numMatch[1] + 'EDUR9';
    }
    return null;
}

function showResults(results, logLines) {
    const container = document.getElementById('fbResults');
    const foundEl = document.getElementById('fbFoundCount');
    const successEl = document.getElementById('fbSuccessCount');
    const skippedEl = document.getElementById('fbSkippedCount');
    const failEl = document.getElementById('fbFailCount');
    const crossedEl = document.getElementById('fbCrossedCount');
    const logEl = document.getElementById('fbLog');

    if (!container) return;
    container.style.display = 'block';

    const total = results.success + results.fail + results.skipped + (results.crossed || 0);
    if (foundEl) foundEl.innerText = `📌 تم العثور على: ${total} كود`;
    if (successEl) successEl.innerText = `✅ تم بنجاح: ${results.success}`;
    if (skippedEl) {
        if (results.skipped) {
            skippedEl.style.display = 'inline-block';
            skippedEl.innerText = `⏭️ لم يحضر: ${results.skipped}`;
        } else {
            skippedEl.style.display = 'none';
        }
    }
    if (crossedEl) {
        if (results.crossed) {
            crossedEl.style.display = 'inline-block';
            crossedEl.innerText = `🚫 خارج الصلاحيات: ${results.crossed}`;
        } else {
            crossedEl.style.display = 'none';
        }
    }
    if (failEl) failEl.innerText = results.fail ? `❌ فشل: ${results.fail}` : '';
    if (logEl) logEl.innerText = logLines.join('\n');
}

// ==================== Task Rubric (Owner Config) ====================
function getTaskRubric() {
    try {
        return JSON.parse(localStorage.getItem('TASK_RUBRIC') || '[]');
    } catch (e) { return []; }
}

function saveTaskRubric(items) {
    localStorage.setItem('TASK_RUBRIC', JSON.stringify(items));
    renderRubricConfig();
    renderRubricInGrading();
}

function renderRubricConfig() {
    const container = document.getElementById('rubricItemsContainer');
    if (!container) return;
    const items = getTaskRubric();
    if (items.length === 0) {
        container.innerHTML = '<div style="text-align:center; padding:30px; color:var(--text-muted); font-size:13px;">❌ لم يتم إضافة أي بنود بعد. أضف البنود أدناه.</div>';
        document.getElementById('rubricTotalDisplay').innerText = '0 / 70';
        return;
    }
    let html = '';
    let total = 0;
    for (let i = 0; i < items.length; i++) {
        total += items[i].max;
        html += `<div style="display:flex; align-items:center; gap:10px; background:var(--card-bg); border-radius:10px; padding:12px 15px; margin-bottom:8px; border:1px solid rgba(128,128,128,0.1);">
            <span style="flex:1; font-size:13px; color:var(--text-main); font-weight:600;">${items[i].name}</span>
            <span style="font-size:13px; font-weight:900; color:var(--electric-blue);">${items[i].max} درجة</span>
            <button onclick="deleteRubricItem(${i})" style="background:rgba(239,68,68,0.15); border:none; color:#ef4444; padding:6px 12px; border-radius:6px; cursor:pointer; font-size:11px; font-weight:bold;">🗑️</button>
        </div>`;
    }
    container.innerHTML = html;
    const totalEl = document.getElementById('rubricTotalDisplay');
    if (totalEl) {
        const color = total === 70 ? '#10b981' : total > 70 ? '#ef4444' : 'var(--accent)';
        totalEl.style.color = color;
        totalEl.innerText = `${total} / 70`;
    }
}

window.addRubricItem = function() {
    const nameEl = document.getElementById('rubricNewName');
    const maxEl = document.getElementById('rubricNewMax');
    const name = nameEl.value.trim();
    const max = parseInt(maxEl.value) || 0;
    if (!name) return showToast('❌ أدخل اسم البند', 'error');
    if (max <= 0 || max > 70) return showToast('❌ الدرجة يجب أن تكون بين 1 و 70', 'error');
    const items = getTaskRubric();
    const currentTotal = items.reduce((s, i) => s + i.max, 0);
    if (currentTotal + max > 70) return showToast(`❌ المجموع سيتجاوز 70 (الحد الأقصى: ${70 - currentTotal})`, 'error');
    items.push({ name, max });
    saveTaskRubric(items);
    nameEl.value = '';
    maxEl.value = '10';
    showToast('✅ تم إضافة البند بنجاح', 'success');
};

window.deleteRubricItem = function(index) {
    let items = getTaskRubric();
    items.splice(index, 1);
    saveTaskRubric(items);
    showToast('✅ تم حذف البند', 'success');
};

function renderRubricInGrading() {
    const items = getTaskRubric();
    const taskContainer = document.getElementById('valTask');
    const existingRubric = document.getElementById('rubricChecklist');
    if (existingRubric) existingRubric.remove();

    if (items.length === 0 || !taskContainer) return;

    const rubricDiv = document.createElement('div');
    rubricDiv.id = 'rubricChecklist';
    rubricDiv.style.cssText = 'margin-top:10px; background:rgba(0,210,255,0.03); border-radius:10px; padding:12px; border:1px solid rgba(128,128,128,0.1);';

    let html = '<div style="font-size:11px; font-weight:bold; color:var(--text-muted); margin-bottom:8px;">📋 بنود التاسك المفصلة:</div>';
    for (let i = 0; i < items.length; i++) {
        html += `<label style="display:flex; align-items:center; gap:8px; padding:4px 0; cursor:pointer; font-size:12px; color:var(--text-main);">
            <input type="checkbox" class="rubric-check" data-index="${i}" onchange="updateTaskFromRubric()" style="width:16px; height:16px; cursor:pointer; accent-color:var(--electric-blue);">
            <span style="flex:1;">${items[i].name}</span>
            <span style="font-weight:bold; color:var(--electric-blue); font-size:11px;">(${items[i].max})</span>
        </label>`;
    }
    rubricDiv.innerHTML = html;
    taskContainer.parentNode.appendChild(rubricDiv);
}

window.updateTaskFromRubric = function() {
    const items = getTaskRubric();
    const checks = document.querySelectorAll('.rubric-check');
    let total = 0;
    checks.forEach(c => {
        if (c.checked) {
            total += items[parseInt(c.dataset.index)].max;
        }
    });
    document.getElementById('valTask').value = total;
};

window.autoSaveQuizField = async function(studentId) {
    const quizEl = document.getElementById(`excel-quiz-${studentId}`);
    if (!quizEl) return;
    const quizVal = convertNumerals(quizEl.value.trim());
    if (quizVal === "" || quizVal === "0") return;
    const lec = document.getElementById('dbLecFrom').value || "1";
    const code = studentId;
    const auth = getAuthParams();
    const centralApi = getEffectiveApi(GRADES_API);
    const taskName = "TASK " + lec;
    try {
        await fetch(`${centralApi}?action=saveQuiz&qrCode=${code}&quizNum=${lec}&val=${quizVal}${auth}`).then(r => r.json());
        let personalApi = getPersonalApi(code);
        if (personalApi) {
            await fetch(`${personalApi}?action=update&qrCode=${code}&taskName=${encodeURIComponent(taskName)}&category=${encodeURIComponent('online quize 25')}&val=${quizVal}`).then(r => r.json());
        }
    } catch (e) {}
};


