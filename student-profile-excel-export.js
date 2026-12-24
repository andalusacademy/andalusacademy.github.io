/* Andalus Student System Excel Backup
 * Read-only export using the existing admin-only andalus-backup Edge Function.
 * Builds a workbook with a clickable student directory, one detailed sheet per
 * student, and separate raw-data sheets for every table in the backup manifest.
 */
(function () {
  'use strict';

  const ENDPOINT = () => (window.sb && window.sb.supabaseUrl ? window.sb.supabaseUrl : '') + '/functions/v1/andalus-backup';
  const TABLE_LABELS = {
    students: 'الطلاب', payments: 'المصروفات والمدفوعات', attendance: 'الحضور والغياب',
    grades: 'الدرجات', procedures: 'الإجراءات', contact_log: 'سجل التواصل',
    student_files: 'ملفات الطلاب', student_evaluations: 'تقييمات الطلاب',
    student_disciplinary_actions: 'الجزاءات', student_requests: 'الطلبات والشكاوى',
    exam_attempts: 'محاولات الامتحانات', exam_grade_attempts: 'محاولات رصد الدرجات',
    exam_student_targets: 'طلاب الامتحانات', student_achievements: 'إنجازات الطلاب',
    certificate_records: 'الشهادات', alumni_placements: 'التوظيف بعد التخرج',
    study_summary_orders: 'طلبات الملخصات', study_summary_entitlements: 'صلاحيات الملخصات',
    study_summary_activity: 'نشاط الملخصات', student_ai_orders: 'طلبات الذكاء الاصطناعي',
    student_ai_access: 'صلاحيات الذكاء الاصطناعي', student_ai_sessions: 'جلسات الذكاء الاصطناعي',
    student_ai_usage_daily: 'استخدام الذكاء الاصطناعي', student_device_bindings: 'أجهزة الطلاب',
    student_portal_access_logs: 'سجلات بوابة الطالب', notifications: 'الإشعارات',
    programs: 'البرامج', subjects: 'المواد الدراسية', exams: 'الامتحانات',
    exam_questions: 'أسئلة الامتحانات', schedule_sessions: 'جدول المحاضرات',
    lecture_attendance: 'حضور المحاضرات', student_achievements: 'إنجازات الطلاب',
    student_disciplinary_actions: 'الجزاءات'
  };
  const SECRET_KEY = /(password|passwd|token|secret|api.?key|private.?key|credential.?id|public.?key|challenge)/i;
  let busy = false;

  function adminAllowed() {
    try { return typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'admin'; }
    catch (_) { return false; }
  }

  function progress(message, percent) {
    const box = document.getElementById('and-excel-progress');
    const label = document.getElementById('and-excel-progress-text');
    const bar = document.getElementById('and-excel-progress-bar');
    if (box) box.style.display = 'block';
    if (label) label.textContent = message;
    if (bar) bar.style.width = Math.max(0, Math.min(100, Number(percent) || 0)) + '%';
  }

  function safeValue(value, key) {
    if (key && SECRET_KEY.test(key)) return '[محجوب لأمان الحساب]';
    if (value === null || value === undefined) return '';
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return JSON.stringify(value.map(v => safeValue(v)));
    if (typeof value === 'object') {
      const out = {};
      Object.keys(value).forEach(k => { out[k] = safeValue(value[k], k); });
      return JSON.stringify(out);
    }
    return value;
  }

  function safeRow(row) {
    const out = {};
    Object.keys(row || {}).forEach(key => { out[key] = safeValue(row[key], key); });
    return out;
  }

  function uniqueSheetName(raw, used) {
    let name = String(raw || 'بيانات').replace(/[\\\/?*\[\]:]/g, ' ').trim().slice(0, 31) || 'بيانات';
    let candidate = name, n = 2;
    while (used.has(candidate)) {
      const suffix = '_' + n++;
      candidate = name.slice(0, 31 - suffix.length) + suffix;
    }
    used.add(candidate);
    return candidate;
  }

  function addJsonRows(wb, used, rawName, rows) {
    const base = String(rawName || 'بيانات').slice(0, 26);
    const safeRows = (rows || []).map(safeRow);
    const maxRows = 1048575;
    if (!safeRows.length) {
      const sheet = XLSX.utils.aoa_to_sheet([['لا توجد سجلات']]);
      XLSX.utils.book_append_sheet(wb, sheet, uniqueSheetName(base, used));
      return 1;
    }
    let count = 0;
    for (let start = 0; start < safeRows.length; start += maxRows) {
      const part = safeRows.slice(start, start + maxRows);
      const sheet = XLSX.utils.json_to_sheet(part);
      sheet['!cols'] = Object.keys(part[0] || {}).map(k => ({ wch: Math.min(36, Math.max(14, k.length + 4)) }));
      sheet['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: part.length, c: Math.max(0, Object.keys(part[0] || {}).length - 1) } }) };
      XLSX.utils.book_append_sheet(wb, sheet, uniqueSheetName(count ? base + '_' + (count + 1) : base, used));
      count++;
    }
    return count;
  }

  async function backupRequest(payload) {
    const client = window.sb;
    if (!client) throw new Error('اتصال قاعدة البيانات غير متاح.');
    const { data: sessionData, error: sessionError } = await client.auth.getSession();
    const token = sessionData && sessionData.session && sessionData.session.access_token;
    if (sessionError || !token) throw new Error('انتهت جلسة الدخول؛ سجّل الدخول مرة أخرى.');
    const response = await fetch(ENDPOINT(), {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'apikey': client.supabaseKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload),
      cache: 'no-store'
    });
    if (!response.ok) {
      let message = 'تعذر قراءة بيانات النسخة الاحتياطية.';
      try { const body = await response.json(); message = body.error || message; } catch (_) {}
      throw new Error(message);
    }
    return response.json();
  }

  async function fetchTable(table) {
    let offset = 0, rows = [], done = false;
    while (!done) {
      const part = await backupRequest({ action: 'table', table, offset, limit: 500 });
      if (!Array.isArray(part.rows)) throw new Error('استجابة غير مكتملة للجدول: ' + table);
      rows = rows.concat(part.rows);
      done = !!part.done;
      offset += 500;
      if (offset > 10000000) throw new Error('تجاوز الجدول الحد الآمن للتصدير: ' + table);
    }
    return rows;
  }

  function studentSheetName(index) {
    return 'ملف_' + String(index + 1).padStart(3, '0');
  }

  function makeStudentProfile(wb, used, student, index, tableRows, studentTables) {
    const sheetName = studentSheetName(index);
    const rows = [
      ['ملف الطالب التفصيلي', student.name || 'بدون اسم'],
      ['رقم القيد', student.enrollment_number || student.id || ''],
      ['الحالة', student.deleted_at ? 'محذوف إلى سلة المحذوفات' : (student.dismissed_at ? 'مفصول' : (student.student_status || 'غير محدد'))],
      ['الفرع', student.branch || ''],
      ['البرنامج', student.program || ''],
      [],
      ['البيانات الأساسية', 'القيمة']
    ];
    Object.keys(student || {}).forEach(key => {
      rows.push([key, safeValue(student[key], key)]);
    });
    let relationCount = 0;
    studentTables.forEach(table => {
      const linked = (tableRows[table] || []).filter(row => String(row.student_id || '') === String(student.id));
      if (!linked.length) return;
      relationCount += linked.length;
      rows.push([], [TABLE_LABELS[table] || table, linked.length + ' سجل']);
      const headers = Array.from(new Set(linked.flatMap(row => Object.keys(safeRow(row)))));
      rows.push(headers);
      linked.forEach(row => rows.push(headers.map(key => safeValue(row[key], key))));
    });
    rows.push([], ['إجمالي السجلات المرتبطة في الجداول المصدّرة', relationCount]);
    const sheet = XLSX.utils.aoa_to_sheet(rows);
    sheet['!cols'] = [{ wch: 30 }, { wch: 48 }];
    XLSX.utils.book_append_sheet(wb, sheet, uniqueSheetName(sheetName, used));
    return sheetName;
  }

  async function createStudentSystemExcelBackup() {
    if (busy) return;
    if (!adminAllowed()) {
      if (typeof showToast === 'function') showToast('تصدير النسخة للمدير فقط.', 'error');
      return;
    }
    if (typeof XLSX === 'undefined' || !XLSX.utils) {
      if (typeof showToast === 'function') showToast('مكتبة Excel غير متاحة؛ حدّث الصفحة وحاول مرة أخرى.', 'error');
      return;
    }
    if (!confirm('سيتم تنزيل ملف Excel يحتوي على بيانات الطلاب وسجلات النظام. الملف يتضمن بيانات شخصية ومالية؛ احفظه في مكان آمن. لن يتم تعديل أي بيانات في السيستم. هل تريد المتابعة؟')) return;

    busy = true;
    const button = document.getElementById('and-excel-create');
    const result = document.getElementById('and-excel-result');
    if (button) button.disabled = true;
    if (result) result.textContent = '';
    try {
      progress('جاري التحقق من صلاحية المدير وقراءة فهرس البيانات...', 2);
      const manifest = await backupRequest({ action: 'manifest' });
      if (!manifest || !Array.isArray(manifest.tables) || !manifest.tables.includes('students')) {
        throw new Error('فهرس الجداول غير مكتمل؛ تم إيقاف التصدير لتجنب إنشاء نسخة ناقصة.');
      }

      const tableRows = {};
      for (let i = 0; i < manifest.tables.length; i++) {
        const table = manifest.tables[i];
        progress('جاري تصدير جدول ' + (TABLE_LABELS[table] || table) + ' (' + (i + 1) + '/' + manifest.tables.length + ')...', 5 + Math.round((i / manifest.tables.length) * 52));
        tableRows[table] = await fetchTable(table);
      }

      const students = tableRows.students || [];
      const wb = XLSX.utils.book_new();
      wb.Props = {
        Title: 'النسخة الاحتياطية التفاعلية - نظام الأندلس',
        Subject: 'بيانات الطلاب وسجلات النظام',
        Author: 'مركز الأندلس',
        CreatedDate: new Date()
      };
      const used = new Set();
      const summaryRows = [
        ['النسخة الاحتياطية التفاعلية - نظام الأندلس'],
        ['تاريخ ووقت التصدير', new Date().toLocaleString('ar-EG')],
        ['عدد الطلاب شامل السجلات المحذوفة والمفصولة', students.length],
        ['عدد جداول قاعدة البيانات المصدّرة', manifest.tables.length],
        ['ملاحظة', 'ملف مستقل للقراءة والرجوع فقط؛ لم يتم تعديل قاعدة البيانات.'],
        ['ملاحظة المرفقات', 'الملف يحتوي على بيانات ومسارات المرفقات، أما الملفات الثنائية نفسها فتظل ضمن نسخة .andbackup المشفرة.'],
        ['ملاحظة الأمان', 'تم حجب كلمات المرور ومفاتيح الدخول والرموز السرية من ملف Excel.']
      ];
      const totals = manifest.tables.map(table => [TABLE_LABELS[table] || table, (tableRows[table] || []).length]);
      summaryRows.push([], ['الجدول', 'عدد السجلات'], ...totals);
      const summarySheet = XLSX.utils.aoa_to_sheet(summaryRows);
      summarySheet['!cols'] = [{ wch: 48 }, { wch: 24 }];
      XLSX.utils.book_append_sheet(wb, summarySheet, uniqueSheetName('ملخص النسخة', used));

      progress('جاري إنشاء دليل الطلاب والروابط الداخلية...', 60);
      const directoryRows = [['رقم القيد', 'اسم الطالب', 'الفرع', 'البرنامج', 'الحالة', 'فتح الملف التفصيلي']];
      const studentTables = manifest.tables.filter(table => table !== 'students' && (tableRows[table] || []).some(row => Object.prototype.hasOwnProperty.call(row, 'student_id')));
      const studentSheets = [];
      students.forEach((student, index) => {
        const sheetName = makeStudentProfile(wb, used, student, index, tableRows, studentTables);
        studentSheets.push(sheetName);
        directoryRows.push([
          student.enrollment_number || student.id || '',
          student.name || '',
          student.branch || '',
          student.program || '',
          student.deleted_at ? 'محذوف' : (student.dismissed_at ? 'مفصول' : (student.student_status || 'نشط')),
          'فتح ملف الطالب'
        ]);
      });
      const directorySheet = XLSX.utils.aoa_to_sheet(directoryRows);
      directorySheet['!cols'] = [{ wch: 20 }, { wch: 30 }, { wch: 20 }, { wch: 24 }, { wch: 18 }, { wch: 24 }];
      students.forEach((student, index) => {
        const cell = XLSX.utils.encode_cell({ r: index + 1, c: 5 });
        if (!directorySheet[cell]) return;
        directorySheet[cell].l = { Target: "#'" + studentSheets[index] + "'!A1", Tooltip: 'فتح ملف الطالب' };
        directorySheet[cell].s = { font: { color: { rgb: '0563C1' }, underline: true } };
      });
      XLSX.utils.book_append_sheet(wb, directorySheet, uniqueSheetName('دليل الطلاب', used));

      progress('جاري تجهيز أوراق البيانات التفصيلية لكل جدول...', 72);
      let sheetsAdded = 2 + students.length;
      for (let i = 0; i < manifest.tables.length; i++) {
        const table = manifest.tables[i];
        const rows = tableRows[table] || [];
        const label = TABLE_LABELS[table] || table;
        const safeName = 'بيانات_' + table.replace(/[^a-zA-Z0-9_]/g, '_');
        sheetsAdded += addJsonRows(wb, used, safeName, rows);
        progress('تم تجهيز ' + label + ' — ' + rows.length + ' سجل', 72 + Math.round(((i + 1) / manifest.tables.length) * 20));
      }

      progress('جاري إنشاء ملف Excel النهائي...', 95);
      const output = XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true });
      const blob = new Blob([output], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'Andalus-Interactive-Backup-' + new Date().toISOString().replace(/[:.]/g, '-') + '.xlsx';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      progress('اكتمل تصدير ملف Excel.', 100);
      if (result) result.innerHTML = '<b style="color:#15803d">تم إنشاء نسخة Excel بنجاح.</b><br>الطلاب: ' + students.length + ' — الجداول: ' + manifest.tables.length + ' — أوراق المصنف: ' + sheetsAdded + '<br>افتح ورقة «دليل الطلاب» واضغط «فتح ملف الطالب» للانتقال إلى ملفه التفصيلي.';
      if (typeof showToast === 'function') showToast('تم تنزيل النسخة الاحتياطية التفاعلية بصيغة Excel.', 'success');
    } catch (error) {
      console.error('Student system Excel backup error:', error);
      if (result) result.textContent = 'تعذر إكمال التصدير: ' + (error && error.message ? error.message : error) + ' — لم يتم تنزيل ملف ناقص.';
      progress('توقف التصدير؛ لم يتم إنشاء ملف ناقص.', 0);
      if (typeof showToast === 'function') showToast('فشل تصدير Excel: ' + (error && error.message ? error.message : error), 'error');
    } finally {
      busy = false;
      if (button) button.disabled = false;
    }
  }

  window.createStudentSystemExcelBackup = createStudentSystemExcelBackup;
})();