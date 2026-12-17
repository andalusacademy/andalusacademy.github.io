/* Andalus centralized exam results dashboard — presentation layer over the existing grade register */
(function () {
  'use strict';
  if (window.__andalusExamResultsCenterV1) return;
  window.__andalusExamResultsCenterV1 = true;

  const $ = (s, r=document) => r.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let mounted = false;

  function style() {
    if ($('#erc-style')) return;
    const css = document.createElement('style');
    css.id = 'erc-style';
    css.textContent = `
      #erc-dashboard{direction:rtl;margin:0 0 18px;font-family:inherit}
      #erc-dashboard .erc-hero{background:linear-gradient(115deg,#09234a,#123d78 68%,#0c2b57);color:#fff;border-radius:17px;padding:20px 22px;display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;border-bottom:4px solid #e7bd61;box-shadow:0 8px 22px #0b2b5520}
      #erc-dashboard .erc-kicker{font-size:11px;color:#f5d98f;font-weight:800;letter-spacing:.04em}
      #erc-dashboard .erc-hero h2{font-size:22px;font-weight:900;margin:4px 0}
      #erc-dashboard .erc-hero p{font-size:12px;color:#dbeafe}
      #erc-dashboard .erc-stats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;margin:12px 0}
      #erc-dashboard .erc-stat{border-radius:13px;padding:13px 14px;color:#fff;min-height:88px;box-shadow:0 5px 14px #102b4b1a}
      #erc-dashboard .erc-stat b{display:block;font-size:25px;line-height:1.3}
      #erc-dashboard .erc-stat span{font-size:12px;font-weight:800}
      #erc-dashboard .erc-stat small{font-size:10px;opacity:.85}
      #erc-dashboard .erc-stat.total{background:linear-gradient(135deg,#3730a3,#1e3a8a)}
      #erc-dashboard .erc-stat.pass{background:linear-gradient(135deg,#059669,#047857)}
      #erc-dashboard .erc-stat.fail{background:linear-gradient(135deg,#e11d48,#9f1239)}
      #erc-dashboard .erc-stat.second{background:linear-gradient(135deg,#d97706,#92400e)}
      #erc-dashboard .erc-stat.absent{background:linear-gradient(135deg,#2563eb,#1e40af)}
      #erc-dashboard .erc-modes{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin:12px 0}
      #erc-dashboard .erc-mode{border:1px solid #cbd5e1;border-radius:12px;padding:13px;background:#fff;color:#12305c;font:inherit;font-weight:900;cursor:pointer;text-align:center}
      #erc-dashboard .erc-mode.active{background:linear-gradient(110deg,#0c2e60,#1c4d83);color:#fff;border-color:#d8b65e}
      #erc-dashboard .erc-tools{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin:12px 0}
      #erc-dashboard .erc-tool{border:1px solid #dbe3ef;background:#fff;border-radius:13px;padding:13px;text-align:right;display:flex;gap:10px;align-items:center;cursor:pointer;color:#122d53;font:inherit;min-height:86px}
      #erc-dashboard .erc-tool:hover{border-color:#c69d43;box-shadow:0 5px 15px #122d5314}
      #erc-dashboard .erc-tool .ico{width:42px;height:42px;border-radius:11px;display:grid;place-items:center;font-size:22px;flex:0 0 auto;background:#edf3ff}
      #erc-dashboard .erc-tool.excel .ico{background:#e6f6ec}
      #erc-dashboard .erc-tool.ai .ico{background:#f2eafe}
      #erc-dashboard .erc-tool strong{display:block;font-size:13px}
      #erc-dashboard .erc-tool small{display:block;font-size:10px;color:#64748b;margin-top:3px;line-height:1.5}
      #erc-dashboard .erc-note{background:#eff6ff;border:1px solid #c7dcfa;border-radius:11px;padding:10px 13px;font-size:11px;color:#173c70;line-height:1.8}
      #erc-dashboard .erc-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}
      #erc-dashboard .erc-actions button{font-family:inherit}
      #erc-dashboard .erc-modal{position:fixed;inset:0;background:#06152bb8;z-index:3000;display:none;align-items:center;justify-content:center;padding:16px}
      #erc-dashboard .erc-modal.open{display:flex}
      #erc-dashboard .erc-modal-card{background:#fff;border-radius:16px;padding:20px;max-width:540px;width:100%;box-shadow:0 20px 60px #0004}
      #erc-dashboard .erc-modal-card h3{color:#12305c;margin-bottom:8px;font-size:17px}
      #erc-dashboard .erc-modal-card p,#erc-dashboard .erc-modal-card li{font-size:13px;line-height:1.9;color:#475569}
      #erc-dashboard .erc-modal-card ul{padding-right:20px;margin:8px 0}
      #page-exam-grades #andalus-unified-grades{margin-top:16px!important}
      #page-exam-grades #andalus-unified-grades>div:first-child{border-bottom:1px solid #e2e8f0;padding-bottom:12px}
      @media(max-width:850px){#erc-dashboard .erc-stats{grid-template-columns:repeat(2,minmax(0,1fr))}#erc-dashboard .erc-tools{grid-template-columns:1fr}#erc-dashboard .erc-hero h2{font-size:18px}}
    `;
    document.head.appendChild(css);
  }

  function activeStudents() {
    const list = typeof allStudents !== 'undefined' && Array.isArray(allStudents) ? allStudents : (Array.isArray(window.allStudents) ? window.allStudents : []);
    return list.filter(s => !['dismissed','final_dismissed','expelled','withdrawn','deleted','inactive','suspended'].includes(String(s.student_status || 'active').toLowerCase()) && !s.deleted_at && !s.dismissed_at);
  }

  function statValue(id, fallback='0') { return $(id)?.textContent?.trim() || fallback; }

  function refreshStats() {
    const stats = $('#erc-stats');
    if (!stats) return;
    const mode = typeof getExamGradesMode === 'function' ? getExamGradesMode() : 'electronic';
    const paper = mode === 'paper';
    const total = paper ? statValue('#eg-paper-total', String(activeStudents().length)) : statValue('#eg-stat-total', String(activeStudents().length));
    const grid = $('#exam-grades-overview-grid');
    const pass = paper ? statValue('#eg-paper-pass') : String(grid?.querySelectorAll('.badge-success').length ?? 0);
    const fail = paper ? statValue('#eg-paper-fail') : String(grid?.querySelectorAll('.badge-danger').length ?? 0);
    const absent = paper ? statValue('#eg-paper-absent') : '—';
    const pending = paper ? '—' : statValue('#eg-stat-pending');
    stats.innerHTML = [
      ['total',total,'إجمالي الطلاب','حسب الفلاتر الحالية'],
      ['pass',pass,'ناجحون',paper?'من كشف الامتحان الورقي':'تظهر بعد اختيار المادة'],
      ['fail',fail,'راسبون','وفق النتيجة المعروضة'],
      ['second',pending,'لم تُرصد درجاتهم','مراجعة واستكمال'],
      ['absent',absent,'غياب','حسب كشف الورقي']
    ].map(x=>'<div class="erc-stat '+x[0]+'"><b>'+esc(x[1])+'</b><span>'+x[2]+'</span><br><small>'+x[3]+'</small></div>').join('');
  }

  function syncModes() {
    const mode = typeof getExamGradesMode === 'function' ? getExamGradesMode() : 'electronic';
    $('#erc-paper')?.classList.toggle('active',mode==='paper');
    $('#erc-electronic')?.classList.toggle('active',mode==='electronic');
  }

  function openAiInfo() {
    $('#erc-ai-modal')?.classList.add('open');
  }

  function mount() {
    const page = $('#page-exam-grades');
    if (!page || $('#erc-dashboard')) return;
    style();
    const shell = document.createElement('section');
    shell.id = 'erc-dashboard';
    shell.innerHTML = `
      <div class="erc-hero">
        <div><div class="erc-kicker">أكاديمية الأندلس • نظام مركزي موحد</div><h2>إدارة نتائج الامتحانات</h2><p>إدارة الدرجات الورقية والإلكترونية لجميع المواد والأدوار من مكان واحد</p></div>
        <div style="font-size:42px" aria-hidden="true">🎓</div>
      </div>
      <div class="erc-stats" id="erc-stats"></div>
      <div class="erc-modes">
        <button type="button" class="erc-mode" id="erc-electronic">💻 الامتحانات الإلكترونية</button>
        <button type="button" class="erc-mode" id="erc-paper">📝 الامتحانات الورقية</button>
      </div>
      <div class="erc-tools">
        <button type="button" class="erc-tool" id="erc-manual"><span class="ico">⌨️</span><span><strong>الرصد اليدوي</strong><small>إدخال الدرجات مباشرة في كشف الطلاب ثم حفظها.</small></span></button>
        <button type="button" class="erc-tool excel" id="erc-excel"><span class="ico">📊</span><span><strong>استيراد من Excel</strong><small>مطابقة رقم القيد ومراجعة الصفوف قبل اعتماد الدرجات.</small></span></button>
        <button type="button" class="erc-tool ai" id="erc-ai"><span class="ico">🤖</span><span><strong>الرصد بمساعدة ChatGPT</strong><small>مراجعة الكشف مع ChatGPT ثم استيراد النسخة المعتمدة.</small></span></button>
      </div>
      <div class="erc-note">تنبيه حماية: فتح اللوحة أو تغيير الفلاتر لا يغيّر أي درجة. الحفظ أو الاستيراد لا يتم إلا من خلال إجراءات الرصد الحالية وبعد مراجعة الكشف.</div>
      <div class="erc-actions">
        <button type="button" class="btn btn-outline btn-sm" id="erc-print">🖨️ طباعة الكشف / حفظ PDF</button>
        <button type="button" class="btn btn-outline btn-sm" id="erc-export">📥 تصدير Excel</button>
        <button type="button" class="btn btn-outline btn-sm" id="erc-refresh">↻ تحديث النتائج</button>
      </div>
      <div class="erc-modal" id="erc-ai-modal" role="dialog" aria-modal="true" aria-labelledby="erc-ai-title">
        <div class="erc-modal-card">
          <h3 id="erc-ai-title">الرصد بمساعدة ChatGPT</h3>
          <p>مسار العمل الآمن في المرحلة الحالية:</p>
          <ul><li>ارفع كشف الدرجات هنا في محادثة ChatGPT.</li><li>سأقرأه وأطابق الأسماء وأرقام القيد وأجهز لك ملف Excel للمراجعة.</li><li>بعد موافقتك، استورد الملف من زر Excel في هذه اللوحة.</li></ul>
          <p><b>الربط المباشر داخل النظام</b> يحتاج إعداد خدمة ذكاء اصطناعي آمنة على الخادم وحفظ مفتاح الخدمة بعيدًا عن المتصفح. لم يتم وضع أي مفتاح سري داخل ملفات الموقع.</p>
          <div class="erc-actions"><button type="button" class="btn btn-primary btn-sm" id="erc-ai-close">إغلاق</button></div>
        </div>
      </div>
    `;
    page.insertBefore(shell,page.firstChild);
    $('#erc-electronic').addEventListener('click',()=>{if(typeof setExamGradesMode==='function')setExamGradesMode('electronic');setTimeout(()=>{syncModes();refreshStats();},100);});
    $('#erc-paper').addEventListener('click',()=>{if(typeof setExamGradesMode==='function')setExamGradesMode('paper');setTimeout(()=>{syncModes();refreshStats();},150);});
    $('#erc-manual').addEventListener('click',()=>{if(typeof setExamGradesMode==='function')setExamGradesMode('paper');setTimeout(()=>{$('#exam-grades-overview-grid')?.scrollIntoView({behavior:'smooth',block:'center'});syncModes();refreshStats();},180);});
    $('#erc-excel').addEventListener('click',()=>{
      const subject=$('#eg-filter-subject')?.value;
      if(!subject){alert('اختر المادة والدور أولاً قبل استيراد ملف Excel.');$('#eg-filter-subject')?.focus();return;}
      const input=document.createElement('input');input.type='file';input.accept='.xlsx,.xls,.csv';
      input.onchange=()=>{if(input.files?.length&&typeof previewSubjectGradesImport==='function')previewSubjectGradesImport(input);};
      input.click();
    });
    $('#erc-ai').addEventListener('click',openAiInfo);
    $('#erc-ai-close').addEventListener('click',()=>$('#erc-ai-modal')?.classList.remove('open'));
    $('#erc-ai-modal').addEventListener('click',e=>{if(e.target.id==='erc-ai-modal')e.currentTarget.classList.remove('open');});
    $('#erc-print').addEventListener('click',()=>window.print());
    $('#erc-export').addEventListener('click',()=>{if(typeof exportSelectedSubjectGrades==='function')exportSelectedSubjectGrades();else alert('تصدير النتائج غير متاح حاليًا.');});
    $('#erc-refresh').addEventListener('click',()=>{if(typeof loadExamGradesOverview==='function')loadExamGradesOverview();setTimeout(refreshStats,500);});
    const observer=new MutationObserver(()=>{if(page.firstElementChild!==shell)page.insertBefore(shell,page.firstChild);syncModes();refreshStats();});
    observer.observe(page,{subtree:true,childList:true,characterData:true});
    syncModes();refreshStats();
    mounted=true;
  }

  function install() {
    mount();
    const original=window.showPage;
    if(typeof original==='function'&&!original.__ercWrapped){
      const wrapped=function(p){const result=original.apply(this,arguments);if(String(p)==='exam-grades')setTimeout(mount,80);return result;};
      wrapped.__ercWrapped=true;window.showPage=wrapped;
    }
    document.addEventListener('DOMContentLoaded',()=>setTimeout(mount,500),{once:true});
    setTimeout(mount,1800);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
  window.AndalusExamResultsCenter={refresh:refreshStats};
})();