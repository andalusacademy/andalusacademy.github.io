/* Andalus Admin Voice Assistant — safe navigation and form preparation only. */
(() => {
  'use strict';
  if (window.__andalusAdminVoiceAssistantV1) return;
  window.__andalusAdminVoiceAssistantV1 = true;

  const STYLE_ID = 'andalus-admin-voice-style';
  const PANEL_ID = 'andalus-admin-voice-panel';
  const LAUNCH_ID = 'andalus-admin-voice-launch';
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  let recognition = null;
  let conversationActive = false;
  let speaking = false;
  let restartHandle = null;

  const canUse = () => {
    try { return !!(typeof currentUser !== 'undefined' && currentUser && currentUser.role === 'admin'); }
    catch (_) { return false; }
  };
  const say = (message) => {
    const out = document.getElementById('andalus-admin-voice-output');
    if (out) out.textContent = message;
    if ('speechSynthesis' in window) {
      try {
        if (conversationActive && recognition) { try { recognition.stop(); } catch (_) {} }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(message);
        utterance.lang = 'ar-EG';
        utterance.rate = 0.96;
        if (conversationActive) speaking = true;
        utterance.onend = () => { speaking = false; if (conversationActive) scheduleRecognition(500); };
        utterance.onerror = () => { speaking = false; if (conversationActive) scheduleRecognition(700); };
        window.speechSynthesis.speak(utterance);
      } catch (_) { speaking = false; if (conversationActive) scheduleRecognition(700); }
    } else if (conversationActive) {
      scheduleRecognition(500);
    }
  };
  const normalize = (value) => String(value || '').toLowerCase()
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .replace(/[ًٌٍَُِّْـ]/g, '').replace(/[،؛,.!?؟]/g, ' ')
    .replace(/\s+/g, ' ').trim();

  function install() {
    if (document.getElementById(LAUNCH_ID)) return;
    if (!document.getElementById(STYLE_ID)) {
      const style = document.createElement('style');
      style.id = STYLE_ID;
      style.textContent = `
        #${LAUNCH_ID}{position:fixed;left:18px;bottom:92px;z-index:2147482500;border:0;border-radius:999px;padding:13px 18px;background:#172b4d;color:#fff;font:800 14px Cairo,Arial,sans-serif;box-shadow:0 8px 28px #0f172a35;cursor:pointer}
        #${PANEL_ID}{position:fixed;left:18px;bottom:152px;z-index:2147482501;width:min(390px,calc(100vw - 36px));background:#fff;color:#172b4d;border:1px solid #dbe3ef;border-radius:18px;box-shadow:0 18px 55px #0f172a35;padding:16px;direction:rtl;font-family:Cairo,Arial,sans-serif;display:none}
        #${PANEL_ID} .av-head{display:flex;align-items:center;justify-content:space-between;gap:10px;font-weight:900;font-size:16px;margin-bottom:12px}
        #${PANEL_ID} textarea{width:100%;min-height:76px;resize:vertical;border:1px solid #cbd5e1;border-radius:10px;padding:10px;font:13px Cairo,Arial,sans-serif;box-sizing:border-box}
        #${PANEL_ID} button{border:0;border-radius:9px;padding:9px 12px;font:800 12px Cairo,Arial,sans-serif;cursor:pointer}
        #${PANEL_ID} .av-primary{background:#172b4d;color:#fff}
        #${PANEL_ID} .av-secondary{background:#eef2f7;color:#172b4d}
        #${PANEL_ID} .av-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:9px}
        #${PANEL_ID} #andalus-admin-voice-output{font-size:12px;line-height:1.8;background:#f8fafc;border-radius:10px;padding:10px;margin-top:10px;min-height:40px;white-space:pre-wrap}
        #${PANEL_ID} .av-hint{font-size:11px;color:#64748b;line-height:1.7;margin:8px 0}
        #${PANEL_ID} .av-match{display:block;width:100%;text-align:right;margin-top:6px;background:#f1f5f9;color:#172b4d}
        @media(max-width:600px){#${LAUNCH_ID}{left:12px;bottom:88px}#${PANEL_ID}{left:12px;bottom:148px}}
      `;
      document.head.appendChild(style);
    }
    const launch = document.createElement('button');
    launch.id = LAUNCH_ID;
    launch.type = 'button';
    launch.textContent = '🎙️ مساعد الأندلس';
    launch.addEventListener('click', () => {
      const panel = document.getElementById(PANEL_ID);
      panel.style.display = panel.style.display === 'block' ? 'none' : 'block';
      if (panel.style.display === 'block') document.getElementById('andalus-admin-voice-command').focus();
    });
    document.body.appendChild(launch);

    const panel = document.createElement('section');
    panel.id = PANEL_ID;
    panel.setAttribute('aria-label', 'مساعد الأندلس الصوتي للإدارة');
    panel.innerHTML = `
      <div class="av-head"><span>🎙️ مساعد الأندلس</span><button type="button" class="av-secondary" id="andalus-admin-voice-close">إغلاق</button></div>
      <div class="av-hint">قل الأمر بالمصري أو اكتبه. المساعد يفتح الصفحات ويجهز النماذج فقط؛ لا يحفظ طالبًا ولا يسجل إيصالًا من نفسه.</div>
      <textarea id="andalus-admin-voice-command" placeholder="مثال: افتح صفحة المصروفات&#10;أو: افتح ملف الطالب أحمد محمد"></textarea>
      <div class="av-actions">
        <button type="button" class="av-primary" id="andalus-admin-voice-listen">${SpeechRecognition ? '🎤 ابدأ التحدث' : '🎤 الصوت غير مدعوم هنا'}</button>
        <button type="button" class="av-secondary" id="andalus-admin-voice-run">تنفيذ الأمر</button>
      </div>
      <div id="andalus-admin-voice-output" role="status">أنا جاهز. ابدأ بأمر مثل: افتح الطلاب.</div>
      <div id="andalus-admin-voice-matches"></div>
    `;
    document.body.appendChild(panel);
    document.getElementById('andalus-admin-voice-close').addEventListener('click', () => { panel.style.display = 'none'; stopListening(); });
    document.getElementById('andalus-admin-voice-run').addEventListener('click', runTypedCommand);
    document.getElementById('andalus-admin-voice-listen').addEventListener('click', toggleConversation);
    document.getElementById('andalus-admin-voice-command').addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); runTypedCommand(); }
    });
  }

  function updateConversationButton() {
    const button = document.getElementById('andalus-admin-voice-listen');
    if (button) button.textContent = conversationActive ? '⏹ إيقاف المحادثة' : '🎤 ابدأ المحادثة';
  }
  function stopListening() {
    conversationActive = false;
    speaking = false;
    if (restartHandle) { clearTimeout(restartHandle); restartHandle = null; }
    if (recognition) { try { recognition.stop(); } catch (_) {} }
    recognition = null;
    updateConversationButton();
  }
  function toggleConversation() {
    if (conversationActive) {
      stopListening();
      const out = document.getElementById('andalus-admin-voice-output');
      if (out) out.textContent = 'تم إيقاف المحادثة. اضغط ابدأ المحادثة عند رغبتك في التحدث من جديد.';
      return;
    }
    startListening();
  }
  function scheduleRecognition(delay) {
    if (!conversationActive || speaking || !SpeechRecognition || restartHandle) return;
    restartHandle = window.setTimeout(() => {
      restartHandle = null;
      startRecognitionSession();
    }, delay);
  }
  function startListening() {
    if (!canUse()) return say('الميزة متاحة لحساب المدير فقط.');
    if (!SpeechRecognition) return say('التعرف على الصوت غير مدعوم في هذا المتصفح. اكتب الأمر في المربع وسأنفذه.');
    conversationActive = true;
    updateConversationButton();
    const out = document.getElementById('andalus-admin-voice-output');
    if (out) out.textContent = 'المحادثة مفتوحة. اتكلم بشكل طبيعي، وهرد عليك بعد كل أمر. لإيقاف الاستماع اضغط إيقاف المحادثة.';
    startRecognitionSession();
  }
  function startRecognitionSession() {
    if (!conversationActive || !SpeechRecognition || recognition) return;
    const rec = new SpeechRecognition();
    recognition = rec;
    rec.lang = 'ar-EG';
    rec.continuous = false;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = event => {
      const transcript = event.results?.[0]?.[0]?.transcript || '';
      const input = document.getElementById('andalus-admin-voice-command');
      if (input) input.value = transcript;
      if (transcript) runCommand(transcript);
      else say('ما سمعتش الأمر بوضوح. قول الأمر تاني.');
    };
    rec.onerror = event => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        conversationActive = false;
        updateConversationButton();
        say('الميكروفون مش مسموح له. فعّل إذن الميكروفون للموقع ثم ابدأ المحادثة من جديد.');
      } else if (conversationActive && event.error !== 'aborted') {
        say('الصوت مش واضح عندي. هفضل جاهز واسمعك تاني.');
      }
    };
    rec.onend = () => {
      if (recognition === rec) recognition = null;
      if (conversationActive && !speaking) scheduleRecognition(450);
    };
    try { rec.start(); }
    catch (_) {
      if (recognition === rec) recognition = null;
      if (conversationActive) scheduleRecognition(1000);
    }
  }
  function runTypedCommand() {
    const value = document.getElementById('andalus-admin-voice-command')?.value || '';
    runCommand(value);
  }
  function runCommand(raw) {
    if (!canUse()) return say('الميزة متاحة لحساب المدير فقط.');
    const q = normalize(raw);
    if (!q) return say('قولّي عايز أفتح إيه أو أبحث عن مين.');
    document.getElementById('andalus-admin-voice-matches').replaceChildren();

    const routes = [
      {id:'dashboard', words:['لوحه التحكم','الرئيسيه','الرئيسية']},
      {id:'students', words:['الطلاب','الطالب','سجل الطلاب','اداره الطلاب','ادارة الطلاب']},
      {id:'programs', words:['البرامج','الكورسات','البرامج والكورسات']},
      {id:'attendance', words:['الحضور','الغياب','الحضور والغياب']},
      {id:'payments', words:['المدفوعات','التحصيلات','الاقساط','الأقساط']},
      {id:'expenses', words:['المصروفات','مصروفات']},
      {id:'finance', words:['الشؤون الماليه','الشؤون المالية','الماليه','المالية']},
      {id:'reports', words:['التقارير','التقرير']},
      {id:'exams', words:['الامتحانات','الامتحان الالكتروني','الامتحانات الالكترونيه']},
      {id:'exam-grades', words:['الدرجات','درجات الامتحانات','نتائج الامتحانات']},
      {id:'study-summaries', words:['الملخصات','ملخصات الامتحانات','مكتبه الملخصات','مكتبة الملخصات']},
      {id:'schedule', words:['الجدول','جدول الكورسات']},
      {id:'employees', words:['الموظفين','اداره الموظفين','إدارة الموظفين']}
    ];
    const route = routes.find(item => item.words.some(word => q.includes(normalize(word))));
    const asksAdd = /^(سجل|اضف|ضيف|ادخل|إدخل|تسجيل) طالب/.test(q) || q.includes('سجل طالب') || q.includes('ادخل سجل') || q.includes('اضافه طالب جديد');
    const asksStudent = /(افتح|هات|وريني|اعرض|دور|ابحث).*(طالب|الطالب|ملف)/.test(q) || q.includes('مصروفات الطالب') || q.includes('صفحه مصروفات');
    if (asksAdd) return prepareStudent(raw, q);
    if (asksStudent) return findStudent(raw, q);
    if (route) {
      if (typeof showPage !== 'function') return say('دالة التنقل في النظام غير جاهزة.');
      showPage(route.id);
      return say('فتحت لك صفحة ' + (route.words[0]) + '.');
    }
    say('فهمت إنك عايز تنفذ أمر، لكن محتاج صياغة أوضح. جرّب: افتح الطلاب، افتح المصروفات، افتح الملخصات، أو افتح ملف الطالب متبوعًا بالاسم أو رقم القيد.');
  }

  async function findStudent(raw, q) {
    if (typeof loadStudents === 'function' && (!Array.isArray(allStudents) || !allStudents.length)) {
      say('ثواني بتحميل قائمة الطلاب…');
      try { await loadStudents(); } catch (_) {}
    }
    const markers = ['مصروفات الطالب','صفحه مصروفات الطالب','صفحة مصروفات الطالب','صفحة','صفحه','افتحلي','افتح','ملف الطالب','الطالب','طالب','هات','وريني','اعرض','دور على','ابحث عن','لي'];
    let query = normalize(raw);
    markers.sort((a,b)=>b.length-a.length).forEach(m => { query = query.replace(normalize(m), ' '); });
    query = query.replace(/^(لي|عن|باسم|اسمه|رقم قيده)\s+/,'').trim();
    if (!query) return say('قول اسم الطالب أو رقم القيد بعد كلمة الطالب.');
    const rows = Array.isArray(allStudents) ? allStudents.filter(s => !s.deleted_at) : [];
    const exact = rows.filter(s => normalize(s.id) === query || normalize(s.name) === query);
    const matches = exact.length ? exact : rows.filter(s => normalize(s.name).includes(query) || normalize(s.id).includes(query)).slice(0,8);
    if (!matches.length) return say('ملقتش طالب بالبيانات دي. اتأكد من الاسم أو رقم القيد.');
    if (matches.length === 1) return openStudent(matches[0], q.includes('مصروف') || q.includes('مدفوع') || q.includes('حساب'));
    const host = document.getElementById('andalus-admin-voice-matches');
    say('لقيت أكتر من طالب. اختار الطالب المقصود.');
    matches.forEach(student => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'av-match';
      button.textContent = student.name + ' — ' + student.id + ' — ' + (student.branch || 'بدون فرع');
      button.addEventListener('click', () => openStudent(student, q.includes('مصروف') || q.includes('مدفوع') || q.includes('حساب')));
      host.appendChild(button);
    });
  }
  function openStudent(student, finance) {
    if (!student || typeof openProfile !== 'function') return say('تعذر فتح ملف الطالب.');
    if (finance && typeof openProfileAndFinance === 'function') openProfileAndFinance(student.id);
    else openProfile(student.id);
    say(finance ? 'فتحت ملف الطالب على تبويب الحسابات والمصروفات.' : 'فتحت ملف الطالب.');
  }

  function extractField(text, labels) {
    const normalized = normalize(text);
    const all = ['رقم القيد','القيد','الاسم','هاتف ولي الامر','تليفون ولي الامر','رقم ولي الامر','هاتف الطالب','رقم الهاتف','التليفون','الفرع','البرنامج','الكورس','النظام','الاجمالي','المستحق','السن','العنوان','المؤهل','اسم ولي الامر'];
    const wanted = labels.map(normalize).sort((a,b)=>b.length-a.length);
    for (const label of wanted) {
      const idx = normalized.indexOf(label);
      if (idx < 0) continue;
      const tail = normalized.slice(idx + label.length).replace(/^\s*(هو|:|=)\s*/, '');
      const next = all.map(normalize).map(x => tail.indexOf(x)).filter(x => x > 0).sort((a,b)=>a-b)[0];
      return (next > 0 ? tail.slice(0,next) : tail).replace(/\s+و\s*$/,'').trim();
    }
    return '';
  }
  function prepareStudent(raw, q) {
    if (typeof openAddStudent !== 'function') return say('نموذج تسجيل الطالب غير جاهز.');
    openAddStudent();
    const set = (id, value) => { const el=document.getElementById(id); if(el && value) el.value=value; };
    const id = extractField(raw,['رقم القيد','القيد']);
    const name = extractField(raw,['الاسم']);
    const phone = extractField(raw,['هاتف الطالب','رقم الهاتف','التليفون']);
    const guardian = extractField(raw,['هاتف ولي الامر','تليفون ولي الامر','رقم ولي الامر']);
    const guardianName = extractField(raw,['اسم ولي الامر']);
    const branch = extractField(raw,['الفرع']);
    const program = extractField(raw,['البرنامج','الكورس']);
    const system = extractField(raw,['النظام']);
    const due = extractField(raw,['اجمالي المستحق','المستحق']);
    const age = extractField(raw,['السن']);
    const address = extractField(raw,['العنوان']);
    const edu = extractField(raw,['المؤهل']);
    set('s-id', id); set('s-name', name); set('s-phone', phone); set('s-gphone', guardian);
    set('s-gname', guardianName); set('s-age', age); set('s-address', address); set('s-edu', edu); set('s-total-due', due.replace(/[^0-9.]/g,''));
    if (branch) {
      const b = branch.includes('اسكند') || branch.includes('اسكندر') ? 'فرع اسكندرية' : branch.includes('كفر') ? 'كفر الدوار' : '';
      if (b) set('s-branch', b);
    }
    if (program && typeof allPrograms !== 'undefined' && Array.isArray(allPrograms)) {
      const p = allPrograms.find(x => normalize(x.name).includes(normalize(program)) || normalize(program).includes(normalize(x.name)));
      if (p) {
        const select = document.getElementById('s-program');
        if (select) {
          const option = [...select.options].find(o => o.value.startsWith(p.id + '|') && (!system || normalize(o.textContent).includes(normalize(system))));
          if (option) { select.value=option.value; if(typeof updateSysOpts==='function') updateSysOpts(); }
        }
      }
    }
    if (system) {
      const sel=document.getElementById('s-system');
      if(sel){const opt=[...sel.options].find(o=>normalize(o.textContent).includes(normalize(system)));if(opt)sel.value=opt.value;}
    }
    const missing = [];
    if (!id) missing.push('رقم القيد');
    if (!name) missing.push('الاسم');
    if (!branch) missing.push('الفرع');
    if (!program) missing.push('البرنامج أو الكورس');
    if (!system) missing.push('النظام');
    if (!due) missing.push('إجمالي المستحق');
    say('جهزت نموذج تسجيل الطالب ولم أحفظه. ' + (missing.length ? 'راجع واستكمل: ' + missing.join('، ') + '. ثم راجع البيانات واضغط حفظ بنفسك.' : 'راجع كل البيانات، ثم اضغط حفظ بنفسك.'));
  }

  function gate() {
    const launch = document.getElementById(LAUNCH_ID);
    if (!launch) return;
    launch.style.display = canUse() ? 'block' : 'none';
    if (!canUse()) {
      const panel=document.getElementById(PANEL_ID);
      if(panel) panel.style.display='none';
      stopListening();
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, {once:true});
  else install();
  window.setInterval(gate, 900);
})();