/* Andalus Academy — private paid video library.
   Uses the existing student portal face-verification session and the private R2 gateway. */
(() => {
  'use strict';
  const PAGE = 'academy-videos';
  const $ = (id) => document.getElementById(id);
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const money = (v) => Number(v || 0).toLocaleString('en-US', {maximumFractionDigits:2}) + ' ج.م';
  let gatewayUrl = '';
  let studentVideos = [];
  let studentOrders = [];

  function toast(message, type) {
    if (typeof window.showToast === 'function') window.showToast(message, type || 'info');
    else alert(message);
  }
  function isAdmin() { try { return typeof currentUser !== 'undefined' && currentUser?.role === 'admin'; } catch (_) { return false; } }
  function videoSessionToken() { try { return typeof studentPortalFaceToken !== 'undefined' ? studentPortalFaceToken : null; } catch (_) { return null; } }
  function studentDisplayName() { try { return typeof unifiedPortalStudent !== 'undefined' ? unifiedPortalStudent?.name || '' : ''; } catch (_) { return ''; } }
  function studentEnrollment() { try { return typeof unifiedPortalStudent !== 'undefined' ? unifiedPortalStudent?.enrollment_number || '' : ''; } catch (_) { return ''; } }
  function studentIdDisplay() { try { return typeof unifiedPortalStudent !== 'undefined' ? unifiedPortalStudent?.id || '' : ''; } catch (_) { return ''; } }
  function supa() {
    if (typeof sb !== 'undefined' && sb) return sb;
    if (window.sb) return window.sb;
    throw new Error('اتصال قاعدة البيانات غير جاهز');
  }
  function getContent() {
    return $('student-portal-content');
  }

  function ensureAdminNav() {
    if (!isAdmin() || document.querySelector('[data-academy-video-nav]')) return;
    const nav = document.querySelector(
      '.sidebar-nav, #sidebar-nav, .sidebar-menu, .sidebar .nav, #sidebar .nav, .sidebar'
    ) || (() => {
      const existing = document.querySelector('.sidebar .nav-item, #sidebar .nav-item, .sidebar-menu .nav-item, .sidebar-nav .nav-item');
      return existing?.parentElement || null;
    })();
    if (!nav) return;
    const item = document.createElement('div');
    item.className = 'nav-item';
    item.dataset.academyVideoNav = '1';
    item.innerHTML = '<span class="nav-icon">🎬</span><span>مكتبة الفيديوهات</span>';
    item.addEventListener('click', () => window.showPage && window.showPage(PAGE));
    nav.appendChild(item);
  }

  function hideStudentGatewayOverlay() {
    if (!isAdmin()) return;
    // The standalone gateway stylesheet forces the overlay to display:block!important
    // even after its inline display is set to none. Remove the standalone mode itself.
    document.body.classList.remove('and-alus-gateway-standalone');
    const standaloneStyle = $('andalus-gateway-standalone-style');
    if (standaloneStyle) standaloneStyle.remove();
    const overlay = $('andalus-student-gateway-page');
    if (!overlay) return;
    overlay.style.setProperty('display', 'none', 'important');
    overlay.setAttribute('aria-hidden', 'true');
  }

  function ensureAdminPage() {
    let page = $('page-' + PAGE);
    if (!page || !page.dataset.academyVideoReady) {
      const host = document.querySelector('#app-screen > .layout > .main > .content') || document.querySelector('#app-screen .content') ||
        document.querySelector('#app-screen .main .content') ||
        document.querySelector('#app-screen .main') ||
        document.querySelector('#app-screen') ||
        document.querySelector('.app-screen .content');
      if (host) {
        if (!page) {
          page = document.createElement('div');
          page.id = 'page-' + PAGE;
          page.className = 'page';
          host.appendChild(page);
        }
        page.dataset.academyVideoReady = '1';
        page.innerHTML = `
        <div class="card" style="padding:18px;margin-bottom:16px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap">
            <div><h3 style="margin:0;color:var(--navy)">🎬 مكتبة الفيديوهات التعليمية</h3>
            <div style="color:var(--muted);font-size:12px;margin-top:5px">رفع خاص على Cloudflare R2 — لا يتم تخزين ملفات الفيديو داخل Supabase</div></div>
            <button class="btn btn-outline" onclick="window.academyVideoLibrary.loadAdmin()">تحديث البيانات</button>
          </div>
        </div>
        <div class="card" style="padding:18px;margin-bottom:16px">
          <h3 style="margin:0 0 14px">إضافة فيديو جديد</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:12px">
            <div><label>عنوان الفيديو</label><input id="av-title" class="search-input" maxlength="180" style="width:100%;max-width:none" placeholder="مثال: المصطلحات الطبية"></div>
            <div><label>التصنيف</label><input id="av-category" class="search-input" maxlength="100" style="width:100%;max-width:none" placeholder="مثال: تمريض عملي"></div>
            <div><label>السعر بالجنيه</label><input id="av-price" type="number" min="0" step="0.01" value="0" class="search-input" style="width:100%;max-width:none"></div>
            <div><label>مدة المشاهدة بالأيام</label><input id="av-days" type="number" min="1" max="36500" value="30" class="search-input" style="width:100%;max-width:none"><small style="color:var(--muted)">36500 = بدون انتهاء</small></div>
            <div><label>وسيلة التحويل</label><input id="av-provider" class="search-input" maxlength="80" style="width:100%;max-width:none" placeholder="إنستاباي / محفظة"></div>
            <div><label>رقم المحفظة أو التحويل</label><input id="av-wallet" class="search-input" maxlength="80" style="width:100%;max-width:none"></div>
            <div style="grid-column:1/-1"><label>وصف الفيديو</label><textarea id="av-description" class="search-input" rows="2" maxlength="1000" style="width:100%;max-width:none"></textarea></div>
            <div style="grid-column:1/-1"><label>ملف الفيديو (MP4 / WebM / MOV)</label><input id="av-file" type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov" class="search-input" style="width:100%;max-width:none"><small id="av-upload-status" style="display:block;color:var(--muted);margin-top:6px">يتم الرفع على R2 الخاص على أجزاء؛ لا يُرفع الملف إلى Supabase.</small></div>
          </div>
          <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:14px">
            <button class="btn btn-primary" id="av-upload-btn" onclick="window.academyVideoLibrary.uploadVideo()">رفع وحفظ الفيديو</button>
            <span style="font-size:12px;color:var(--muted)">سيتم حفظ الفيديو كمسودة، ويمكن نشره بعد ذلك.</span>
          </div>
        </div>
        <div class="card" style="padding:18px;margin-bottom:16px">
          <h3 style="margin:0 0 10px">إعداد بوابة R2</h3>
          <label>رابط Worker (Workers URL)</label>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:6px">
            <input id="av-gateway-url" class="search-input" style="flex:1;min-width:240px;max-width:none" placeholder="https://andalus-video-gateway....workers.dev">
            <button class="btn btn-outline" onclick="window.academyVideoLibrary.saveGateway()">حفظ الرابط</button>
          </div>
          <small style="color:var(--muted)">الرابط عام للخدمة فقط؛ مفاتيح R2 وSupabase لا توضع هنا ولا في كود المتصفح.</small>
        </div>
        <div class="card" style="padding:18px;margin-bottom:16px">
          <h3 style="margin:0 0 12px">الفيديوهات المضافة</h3><div id="av-admin-videos">جاري التحميل...</div>
        </div>
        <div class="card" style="padding:18px">
          <h3 style="margin:0 0 12px">طلبات الشراء ومراجعة التحويلات</h3><div id="av-admin-orders">جاري التحميل...</div>
        </div>`;
      }
    }
    ensureAdminNav();
  }

  async function getGateway() {
    const {data, error} = await supa().from('academy_video_settings').select('gateway_url').eq('singleton', true).maybeSingle();
    if (error) throw error;
    gatewayUrl = String(data?.gateway_url || '').replace(/\/$/, '');
    return gatewayUrl;
  }

  async function saveGateway() {
    if (!(typeof currentUser !== 'undefined' && currentUser?.role === 'admin')) return toast('الإدارة فقط', 'error');
    const value = String($('av-gateway-url')?.value || '').trim().replace(/\/$/, '');
    if (value && !/^https:\/\//i.test(value)) return toast('أدخل رابط HTTPS صحيحًا', 'error');
    const {error} = await supa().from('academy_video_settings').upsert({
      singleton: true, gateway_url: value || null, updated_at: new Date().toISOString()
    }, {onConflict:'singleton'});
    if (error) return toast('تعذر حفظ الرابط: ' + error.message, 'error');
    gatewayUrl = value;
    toast('تم حفظ رابط بوابة الفيديو');
  }

  async function uploadVideo() {
    if (!(typeof currentUser !== 'undefined' && currentUser?.role === 'admin')) return toast('الإدارة فقط', 'error');
    const title = String($('av-title')?.value || '').trim();
    const file = $('av-file')?.files?.[0];
    const price = Number($('av-price')?.value);
    const days = Number($('av-days')?.value);
    if (title.length < 2 || !file) return toast('اكتب عنوان الفيديو واختر الملف', 'error');
    if (!Number.isFinite(price) || price < 0 || !Number.isInteger(days) || days < 1 || days > 36500) return toast('راجع السعر ومدة المشاهدة', 'error');
    if (!/^video\/(mp4|webm|quicktime)$/.test(file.type) && !/\.(mp4|webm|mov)$/i.test(file.name)) return toast('نوع الفيديو غير مدعوم', 'error');
    const base = await getGateway();
    if (!base) return toast('احفظ رابط Worker أولًا', 'error');
    const {data:sessionData} = await supa().auth.getSession();
    const jwt = sessionData?.session?.access_token;
    if (!jwt) return toast('جلسة الإدارة غير موجودة؛ سجّل الدخول مرة أخرى', 'error');

    const btn = $('av-upload-btn'), status = $('av-upload-status');
    btn.disabled = true;
    let upload = null;
    try {
      const init = await fetch(base + '/admin/upload/init', {
        method:'POST', headers:{'Authorization':'Bearer '+jwt,'Content-Type':'application/json'},
        body:JSON.stringify({file_name:file.name,content_type:file.type || 'video/mp4'})
      });
      upload = await init.json();
      if (!init.ok || !upload.ok) throw new Error(upload.reason || 'تعذر بدء الرفع');
      const chunkSize = Number(upload.chunk_size || 8*1024*1024);
      const parts = [];
      const total = Math.ceil(file.size/chunkSize);
      for (let n=0;n<total;n++) {
        const chunk = file.slice(n*chunkSize, Math.min(file.size,(n+1)*chunkSize));
        const response = await fetch(base + '/admin/upload/part?object_key='+encodeURIComponent(upload.object_key)+'&upload_id='+encodeURIComponent(upload.upload_id)+'&part_number='+(n+1), {
          method:'POST', headers:{'Authorization':'Bearer '+jwt,'Content-Type':'application/octet-stream'}, body:chunk
        });
        const result = await response.json();
        if (!response.ok || !result.ok) throw new Error(result.reason || 'فشل رفع جزء من الفيديو');
        parts.push({part_number:n+1,etag:result.etag});
        status.textContent = 'تم رفع ' + Math.min(file.size,(n+1)*chunkSize).toLocaleString('en-US') + ' من ' + file.size.toLocaleString('en-US') + ' بايت';
      }
      const completeResponse = await fetch(base + '/admin/upload/complete', {
        method:'POST', headers:{'Authorization':'Bearer '+jwt,'Content-Type':'application/json'},
        body:JSON.stringify({object_key:upload.object_key,upload_id:upload.upload_id,parts})
      });
      const completed = await completeResponse.json();
      if (!completeResponse.ok || !completed.ok) throw new Error(completed.reason || 'تعذر إكمال رفع الفيديو');

      const {error} = await supa().from('academy_videos').insert({
        title, description:$('av-description')?.value || null,
        category:$('av-category')?.value || null, price, validity_days:days,
        payment_provider:$('av-provider')?.value || null,
        payment_wallet_number:$('av-wallet')?.value || null,
        r2_object_key:completed.object_key, content_type:file.type || 'video/mp4',
        size_bytes:completed.size_bytes || file.size, is_published:false
      });
      if (error) throw error;
      ['av-title','av-category','av-description','av-provider','av-wallet'].forEach(id=>{if($(id))$(id).value='';});
      $('av-file').value=''; status.textContent='تم الرفع والحفظ بنجاح. الفيديو محفوظ كمسودة.';
      toast('تم رفع الفيديو وحفظه كمسودة');
      await loadAdmin();
    } catch (e) {
      if (upload?.object_key && upload?.upload_id) {
        try { await fetch(base+'/admin/upload/abort',{method:'POST',headers:{'Authorization':'Bearer '+jwt,'Content-Type':'application/json'},body:JSON.stringify({object_key:upload.object_key,upload_id:upload.upload_id})}); } catch (_) {}
      }
      status.textContent = 'تعذر إكمال الرفع: ' + (e?.message || 'خطأ غير معروف');
      toast(status.textContent,'error');
    } finally { btn.disabled = false; }
  }

  async function togglePublish(id, published) {
    const {data:video,error} = await supa().from('academy_videos')
      .update({is_published:!!published,updated_at:new Date().toISOString()})
      .eq('id',id).select('id,title').single();
    if (error) return toast('تعذر تحديث حالة النشر: '+error.message,'error');
    if (published) {
      try {
        const {data:existing,error:lookupError} = await supa().from('notifications')
          .select('id').eq('metadata->>academy_video_id',id).limit(1);
        if (lookupError) throw lookupError;
        if (!existing?.length) {
          const {error:notificationError} = await supa().from('notifications').insert({
            title:'فيديو جديد متاح: '+video.title,
            body:'تم نشر فيديو جديد في مكتبة الفيديوهات التعليمية. افتح المكتبة من بوابة الطالب للاطلاع عليه.',
            notification_type:'system',
            priority:'normal',
            audience:'all',
            is_published:true,
            published_at:new Date().toISOString(),
            show_on_login:true,
            metadata:{academy_video_id:id,source:'academy_video_library'}
          });
          if (notificationError) throw notificationError;
        }
        toast('تم نشر الفيديو وإرسال إشعار لجميع الطلاب');
      } catch (notificationError) {
        toast('تم نشر الفيديو، لكن تعذر إنشاء الإشعار: '+(notificationError?.message||'خطأ غير معروف'),'error');
      }
    } else {
      toast('تم إلغاء نشر الفيديو');
    }
    await loadAdmin();
  }
  async function saveVideoEdits(id) {
    if (!isAdmin()) return toast('الإدارة فقط','error');
    const val = key => String($('av-edit-'+key+'-'+id)?.value ?? '').trim();
    const title=val('title'), category=val('category'), description=val('description');
    const priceRaw=val('price'), daysRaw=val('days'), provider=val('provider'), wallet=val('wallet');
    const price=Number(priceRaw), days=Number(daysRaw);
    if (title.length<2 || title.length>180) return toast('العنوان يجب أن يكون من حرفين إلى 180 حرفًا','error');
    if (!priceRaw || !Number.isFinite(price) || price<0) return toast('أدخل سعرًا صحيحًا','error');
    if (!Number.isInteger(days) || days<1 || days>36500) return toast('مدة المشاهدة من يوم إلى 36500 يوم','error');
    const {error}=await supa().from('academy_videos').update({title,category:category||null,description:description||null,price,validity_days:days,payment_provider:provider||null,payment_wallet_number:wallet||null,updated_at:new Date().toISOString()}).eq('id',id).is('deleted_at',null);
    if(error) return toast('تعذر حفظ التعديلات: '+error.message,'error');
    toast('تم تحديث بيانات الفيديو بنجاح');
    await loadAdmin();
  }

  async function saveVideoPrice(id) {
    if (!isAdmin()) return toast('الإدارة فقط', 'error');
    const input = $('av-price-' + id);
    const raw = String(input?.value ?? '').trim();
    const price = Number(raw);
    if (!raw || !Number.isFinite(price) || price < 0) return toast('أدخل سعرًا صحيحًا لا يقل عن صفر', 'error');
    const {data,error} = await supa().from('academy_videos')
      .update({price,updated_at:new Date().toISOString()})
      .eq('id',id).select('id,price').single();
    if (error) return toast('تعذر حفظ السعر: ' + error.message, 'error');
    if (input) input.value = Number(data.price || 0);
    toast('تم تحديث سعر الفيديو إلى ' + money(data.price));
    await loadAdmin();
  }

  async function archiveVideo(id) {
    if (!isAdmin()) return toast('الإدارة فقط','error');
    if (!confirm('حذف الفيديو من المكتبة؟ سيختفي عن الطلاب، مع الاحتفاظ بسجل طلبات الشراء والصلاحيات السابقة. لن نحذف ملف R2 تلقائيًا.')) return;
    const {error} = await supa().from('academy_videos').update({is_published:false,deleted_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq('id',id);
    if (error) toast(error.message,'error'); else await loadAdmin();
  }
  async function reviewOrder(id, status) {
    const {error} = await supa().rpc('admin_review_academy_video_order',{p_order_id:id,p_status:status,p_reason:null});
    if (error) toast('تعذرت مراجعة الطلب: '+error.message,'error');
    else { toast(status==='paid'?'تم اعتماد الدفع ومنح صلاحية المشاهدة':'تم تحديث حالة الطلب'); await loadAdmin(); }
  }

  async function loadAdmin() {
    ensureAdminPage();
    if (!isAdmin()) return;
    try {
      const base = await getGateway();
      if ($('av-gateway-url')) $('av-gateway-url').value = base;
      const fetchAllOrders = async () => {
        const pageSize = 1000, rows = [];
        for (let offset = 0; ; offset += pageSize) {
          const page = await supa().from('academy_video_orders')
            .select('id,student_id,video_id,amount,status,payment_reference,order_code,created_at,video:academy_videos(title),student:students(name,enrollment_number)')
            .order('created_at',{ascending:false}).range(offset, offset + pageSize - 1);
          if (page.error) throw page.error;
          rows.push(...(page.data || []));
          if (!page.data || page.data.length < pageSize) break;
        }
        return {data:rows,error:null};
      };
      const [videos, orders] = await Promise.all([
        supa().from('academy_videos').select('*').is('deleted_at',null).order('sort_order').order('created_at',{ascending:false}),
        fetchAllOrders()
      ]);
      if (videos.error) throw videos.error;
      if (orders.error) throw orders.error;
      $('av-admin-videos').innerHTML = videos.data?.length ? videos.data.map(v=>`
        <article style="border:1px solid var(--border);border-radius:16px;padding:16px;margin:12px 0;background:var(--card-bg,#fff);box-shadow:0 4px 16px #0f172a0a">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap">
            <div style="min-width:220px;flex:1"><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b style="font-size:16px">${esc(v.title)}</b><span style="font-size:11px;padding:4px 9px;border-radius:20px;background:${v.is_published?'#dcfce7':'#f1f5f9'};color:${v.is_published?'#166534':'#475569'}">${v.is_published?'منشور للطلاب':'مسودة / غير منشور'}</span></div>
              <div style="font-size:12px;color:var(--muted);margin-top:7px">${esc(v.category||'بدون تصنيف')} · ${money(v.price)} · ${v.validity_days>=36500?'بدون انتهاء':esc(v.validity_days)+' يوم'}</div><div style="font-size:11px;color:var(--muted);margin-top:4px">${Number(v.size_bytes||0).toLocaleString('en-US')} بايت</div></div>
            <div style="display:flex;gap:7px;flex-wrap:wrap">
              <button class="btn btn-sm ${v.is_published?'btn-outline':'btn-primary'}" onclick="academyVideoLibrary.togglePublish('${v.id}',${!v.is_published})">${v.is_published?'إلغاء النشر':'نشر الفيديو'}</button>
              <button class="btn btn-sm btn-outline" onclick="document.getElementById('av-edit-${v.id}').hidden=!document.getElementById('av-edit-${v.id}').hidden">✏️ تعديل</button>
              <button class="btn btn-sm btn-outline" style="color:#b91c1c;border-color:#fecaca" onclick="academyVideoLibrary.archiveVideo('${v.id}')">حذف</button>
            </div>
          </div>
          <div id="av-edit-${v.id}" hidden style="border-top:1px solid var(--border);margin-top:14px;padding-top:14px">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:10px">
              <label>عنوان الفيديو<input id="av-edit-title-${v.id}" class="search-input" maxlength="180" style="width:100%;max-width:none" value="${esc(v.title)}"></label>
              <label>التصنيف<input id="av-edit-category-${v.id}" class="search-input" maxlength="100" style="width:100%;max-width:none" value="${esc(v.category||'')}"></label>
              <label>السعر بالجنيه<input id="av-edit-price-${v.id}" type="number" min="0" step="0.01" class="search-input" style="width:100%;max-width:none" value="${Number(v.price||0)}"></label>
              <label>مدة المشاهدة بالأيام<input id="av-edit-days-${v.id}" type="number" min="1" max="36500" class="search-input" style="width:100%;max-width:none" value="${Number(v.validity_days||30)}"></label>
              <label>وسيلة التحويل<input id="av-edit-provider-${v.id}" class="search-input" maxlength="80" style="width:100%;max-width:none" value="${esc(v.payment_provider||'')}"></label>
              <label>رقم المحفظة / التحويل<input id="av-edit-wallet-${v.id}" class="search-input" maxlength="80" style="width:100%;max-width:none" value="${esc(v.payment_wallet_number||'')}"></label>
              <label style="grid-column:1/-1">الوصف<textarea id="av-edit-description-${v.id}" class="search-input" rows="2" maxlength="1000" style="width:100%;max-width:none">${esc(v.description||'')}</textarea></label>
            </div>
            <div style="display:flex;gap:8px;margin-top:12px"><button class="btn btn-primary" onclick="academyVideoLibrary.saveVideoEdits('${v.id}')">حفظ التعديلات</button><button class="btn btn-outline" onclick="document.getElementById('av-edit-${v.id}').hidden=true">إلغاء</button></div>
          </div>
        </article>`).join('') : '<p style="color:var(--muted)">لا توجد فيديوهات مضافة حتى الآن.</p>';
      const allOrders = orders.data || [];
      const count = status => allOrders.filter(o=>o.status===status).length;
      const statusLabel = s => ({pending_payment:'بانتظار مراجعة الدفع',paid:'تم الاعتماد',rejected:'مرفوض',cancelled:'ملغي',expired:'منتهي'})[s] || s;
      const statusColor = s => ({pending_payment:['#fff7ed','#9a3412'],paid:['#dcfce7','#166534'],rejected:['#fee2e2','#991b1b'],cancelled:['#f1f5f9','#475569'],expired:['#fef3c7','#92400e']})[s] || ['#f1f5f9','#475569'];
      const grouped = new Map();
      allOrders.forEach(o => {
        const key = o.video_id || 'unknown';
        if (!grouped.has(key)) grouped.set(key,{title:o.video?.title || 'ملخص / فيديو غير معروف',orders:[]});
        grouped.get(key).orders.push(o);
      });
      const renderOrder = o => {
        const colors=statusColor(o.status);
        return `<article style="border:1px solid var(--border);border-radius:14px;padding:14px;margin:10px 0;background:var(--card-bg,#fff)">
          <div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap">
            <div style="flex:1;min-width:200px"><div style="font-size:15px;font-weight:800">${esc(o.student?.name||o.student_id)}</div><div style="font-size:12px;color:var(--muted);margin-top:4px">رقم القيد: ${esc(o.student?.enrollment_number||'غير مسجل')}</div></div>
            <div style="text-align:left"><div style="font-size:20px;font-weight:800;color:var(--navy)">${money(o.amount)}</div><span style="display:inline-block;margin-top:5px;padding:5px 10px;border-radius:20px;background:${colors[0]};color:${colors[1]};font-size:11px;font-weight:700">${statusLabel(o.status)}</span></div>
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:8px;background:var(--surface,#f8fafc);border-radius:10px;padding:10px;margin-top:10px;font-size:12px">
            <div><span style="color:var(--muted)">كود الطلب</span><br><b>${esc(o.order_code)}</b></div><div><span style="color:var(--muted)">مرجع التحويل</span><br><b style="overflow-wrap:anywhere">${esc(o.payment_reference||'لم يرسل الطالب رقم العملية')}</b></div><div><span style="color:var(--muted)">تاريخ الطلب</span><br><b>${o.created_at?new Date(o.created_at).toLocaleString('ar-EG'):'—'}</b></div>
          </div>
          ${o.status==='pending_payment'?'<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px"><button class="btn btn-primary" onclick="academyVideoLibrary.reviewOrder(\''+o.id+'\',\'paid\')">✓ اعتماد الدفع ومنح المشاهدة</button><button class="btn btn-outline" style="color:#b91c1c" onclick="academyVideoLibrary.reviewOrder(\''+o.id+'\',\'rejected\')">رفض الطلب</button></div>':''}
        </article>`;
      };
      $('av-admin-orders').innerHTML = `
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(125px,1fr));gap:10px;margin:8px 0 18px">
          <div style="padding:15px;border-radius:14px;background:#eff6ff"><small style="color:#1d4ed8">إجمالي الطلبات</small><div style="font-size:25px;font-weight:800;color:#1e3a8a">${allOrders.length}</div></div>
          <div style="padding:15px;border-radius:14px;background:#fff7ed"><small style="color:#9a3412">بانتظار المراجعة</small><div style="font-size:25px;font-weight:800;color:#9a3412">${count('pending_payment')}</div></div>
          <div style="padding:15px;border-radius:14px;background:#dcfce7"><small style="color:#166534">تم اعتمادها</small><div style="font-size:25px;font-weight:800;color:#166534">${count('paid')}</div></div>
          <div style="padding:15px;border-radius:14px;background:#fef2f2"><small style="color:#991b1b">مرفوضة</small><div style="font-size:25px;font-weight:800;color:#991b1b">${count('rejected')}</div></div>
        </div>
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:12px"><b style="font-size:16px">طلبات الشراء حسب كل ملخص</b><span style="font-size:12px;color:var(--muted)">عدد الملخصات: ${grouped.size} · إجمالي الطلبات: ${allOrders.length}</span></div>
        ${grouped.size ? [...grouped.entries()].map(([id,g])=>{
          const pending=g.orders.filter(o=>o.status==='pending_payment').length;
          const paid=g.orders.filter(o=>o.status==='paid').length;
          const rejected=g.orders.filter(o=>o.status==='rejected').length;
          return `<details style="border:1px solid var(--border);border-radius:18px;padding:0;margin:12px 0;background:var(--card-bg,#fff);box-shadow:0 5px 18px #0f172a0d;overflow:hidden">
            <summary style="cursor:pointer;list-style:none;padding:18px;display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap;background:var(--surface,#f8fafc)">
              <span style="display:flex;align-items:center;gap:10px;font-size:16px;font-weight:800"><span style="width:42px;height:42px;border-radius:12px;background:#e0e7ff;color:#3730a3;display:inline-flex;align-items:center;justify-content:center;font-size:20px">📚</span><span>${esc(g.title)}<small style="display:block;font-size:11px;font-weight:500;color:var(--muted);margin-top:4px">اضغط لعرض عمليات الشراء الخاصة بهذا الملخص</small></span></span>
              <span style="display:flex;gap:6px;flex-wrap:wrap;font-size:11px"><b style="padding:6px 9px;border-radius:20px;background:#eff6ff;color:#1d4ed8">الطلبات: ${g.orders.length}</b><b style="padding:6px 9px;border-radius:20px;background:#fff7ed;color:#9a3412">معلقة: ${pending}</b><b style="padding:6px 9px;border-radius:20px;background:#dcfce7;color:#166534">معتمدة: ${paid}</b><b style="padding:6px 9px;border-radius:20px;background:#fef2f2;color:#991b1b">مرفوضة: ${rejected}</b></span>
            </summary>
            <div style="padding:14px;border-top:1px solid var(--border)">${g.orders.map(renderOrder).join('')}</div>
          </details>`;
        }).join('') : '<div style="padding:25px;text-align:center;border:1px dashed var(--border);border-radius:14px;color:var(--muted)">لا توجد طلبات شراء حتى الآن.</div>'}`;
    } catch (e) {
      if ($('av-admin-videos')) $('av-admin-videos').textContent = 'تعذر تحميل البيانات: ' + (e?.message || '');
      if ($('av-admin-orders')) $('av-admin-orders').textContent = 'تعذر تحميل الطلبات.';
    }
  }

  function openFromStudentPortal() {
    if (isAdmin()) {
      if (typeof window.showPage === 'function') window.showPage(PAGE);
      else toast('تعذر فتح صفحة إدارة مكتبة الفيديوهات. حدّث الصفحة وحاول مرة أخرى.','error');
      return;
    }
    return openStudentLibrary();
  }

  async function openStudentLibrary() {
    const box = getContent();
    if (!box) {
      toast('تعذر فتح المكتبة: لم يتم العثور على مساحة عرض بوابة الطالب.','error');
      return;
    }
    box.innerHTML = '<div style="padding:20px;text-align:center">جاري فتح مكتبة الفيديوهات...</div>';
    const sessionToken = videoSessionToken();
    if (!sessionToken) {
      box.innerHTML = '<div style="padding:18px;color:#b91c1c">لم يتم فتح المكتبة لأن جلسة التحقق من الطالب غير متاحة. سجّل الخروج ثم ادخل إلى بوابة الطالب وتحقق من الهوية مرة أخرى.</div><button class="btn btn-outline" onclick="renderStudentPortalMenu()">رجوع للبوابة</button>';
      return;
    }
    box.innerHTML = '<div style="padding:20px;text-align:center">جاري تحميل مكتبة الفيديوهات...</div>';
    try {
      const {data,error} = await supa().rpc('student_list_academy_videos',{p_session_token:videoSessionToken()});
      if (error) throw error;
      if (!data?.ok) throw new Error(data?.reason==='session_expired'?'انتهت جلسة الطالب. سجّل الدخول مرة أخرى.':'تعذر تحميل المكتبة.');
      gatewayUrl = String(data.gateway_url||'').replace(/\/$/,'');
      studentVideos = data.videos || [];
      studentOrders = data.orders || [];
      renderStudentLibrary();
    } catch(e) {
      box.innerHTML = '<div style="padding:18px;color:#b91c1c">'+esc(e?.message||'تعذر تحميل المكتبة')+'</div><button class="btn btn-outline" onclick="renderStudentPortalMenu()">رجوع</button>';
    }
  }

  function renderStudentLibrary() {
    const box = getContent();
    const cards = studentVideos.map(v=>`
      <article class="card" style="padding:15px;margin-bottom:12px">
        <div style="display:flex;gap:12px;align-items:flex-start">
          <div style="font-size:30px">🎬</div>
          <div style="flex:1;min-width:0"><h3 style="margin:0 0 5px">${esc(v.title)}</h3>
            <div style="font-size:12px;color:var(--muted)">${esc(v.category||'فيديو تعليمي')} · ${v.validity_days>=36500?'صلاحية مفتوحة':esc(v.validity_days)+' يوم'}</div>
            ${v.description?'<p style="margin:8px 0">'+esc(v.description)+'</p>':''}
            <div style="font-weight:800;margin-top:7px">${v.has_access?'<span style="color:#15803d">لديك صلاحية مشاهدة</span>':money(v.price)}</div>
          </div>
        </div>
        <div style="margin-top:12px">${v.has_access
          ? '<button class="btn btn-primary" onclick="academyVideoLibrary.watch(\''+v.id+'\')">▶ مشاهدة الفيديو</button>'
          : '<button class="btn btn-outline" onclick="academyVideoLibrary.buy(\''+v.id+'\')">شراء الفيديو</button>'}</div>
      </article>`).join('');
    const orders = studentOrders.filter(o=>o.status==='pending_payment').map(o=>`
      <div class="card" style="padding:14px;margin:10px 0">
        <b>${esc(o.video_title)}</b> — ${money(o.amount)}
        <div style="font-size:12px;color:var(--muted)">كود الطلب: ${esc(o.order_code)} · الحالة: في انتظار مراجعة الإدارة</div>
        <div style="margin:8px 0">حوّل إلى: <b>${esc(o.payment_provider||'وسيلة التحويل')}</b> — <b>${esc(o.payment_wallet_number||'يرجى مراجعة الإدارة')}</b></div>
        <label>رقم العملية / مرجع التحويل</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:5px">
          <input id="av-ref-${o.id}" class="search-input" placeholder="اكتب رقم العملية" style="flex:1;min-width:180px;max-width:none" value="${esc(o.payment_reference||'')}">
          <button class="btn btn-primary" onclick="academyVideoLibrary.submitReference('${o.id}')">إرسال للإدارة</button>
        </div>
      </div>`).join('');
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:14px">
        <h2 style="margin:0">🎬 مكتبة الفيديوهات التعليمية</h2>
        <button class="btn btn-outline" onclick="renderStudentPortalMenu()">رجوع للبوابة</button>
      </div>
      ${!gatewayUrl?'<div style="padding:12px;background:#fff7ed;color:#9a3412;border-radius:10px;margin-bottom:12px">المكتبة لم تكتمل تهيئتها بعد.</div>':''}
      ${cards || '<p style="color:var(--muted)">لا توجد فيديوهات منشورة حاليًا.</p>'}
      ${orders?'<h3 style="margin-top:18px">طلبات الشراء</h3>'+orders:''}`;
  }

  async function buy(id) {
    const {data,error} = await supa().rpc('student_create_academy_video_order',{p_session_token:videoSessionToken(),p_video_id:id});
    if (error) return toast(error.message,'error');
    if (!data?.ok) return toast(data?.reason==='already_has_access'?'لديك صلاحية مشاهدة بالفعل':'تعذر إنشاء الطلب: '+(data?.reason||''),'error');
    toast('تم إنشاء طلب الشراء. أكمل التحويل ثم أرسل رقم العملية.');
    await openStudentLibrary();
  }
  async function submitReference(id) {
    const reference = String($('av-ref-'+id)?.value||'').trim();
    if (reference.length<3) return toast('اكتب رقم عملية التحويل الصحيح','error');
    const {data,error} = await supa().rpc('student_submit_academy_video_payment_reference',{
      p_session_token:videoSessionToken(),p_order_id:id,p_payment_reference:reference
    });
    if (error) return toast(error.message,'error');
    if (!data?.ok) return toast('تعذر إرسال رقم التحويل: '+(data?.reason||''),'error');
    toast('تم إرسال رقم التحويل للإدارة للمراجعة');
    await openStudentLibrary();
  }

  function watch(id) {
    if (!gatewayUrl || !videoSessionToken()) return toast('المشاهدة غير مهيأة أو انتهت جلسة الطالب','error');
    const video = studentVideos.find(v=>v.id===id);
    if (!video?.has_access) return toast('لا توجد صلاحية مشاهدة فعالة','error');
    const box = getContent();
    const watermark = esc(((typeof unifiedPortalStudent !== 'undefined' ? unifiedPortalStudent?.name : '')||'طالب')+' · قيد '+((typeof unifiedPortalStudent !== 'undefined' ? unifiedPortalStudent?.enrollment_number : '')||(typeof unifiedPortalStudent !== 'undefined' ? unifiedPortalStudent?.id : '')||''));
    box.innerHTML = `
      <div style="display:flex;justify-content:space-between;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
        <h3 style="margin:0">${esc(video.title)}</h3><button class="btn btn-outline" onclick="academyVideoLibrary.openStudentLibrary()">رجوع للمكتبة</button>
      </div>
      <div style="position:relative;background:#0f172a;border-radius:12px;overflow:hidden">
        <video id="academy-video-player" controls playsinline preload="metadata" controlsList="nodownload noplaybackrate" disablePictureInPicture referrerpolicy="no-referrer" style="width:100%;max-height:72vh;display:block;background:#000" oncontextmenu="return false">
          <source src="${gatewayUrl}/watch/${encodeURIComponent(id)}?session_token=${encodeURIComponent(videoSessionToken())}" type="${esc(video.content_type||'video/mp4')}">
          المتصفح لا يدعم تشغيل الفيديو.
        </video>
        <div style="pointer-events:none;position:absolute;right:12px;bottom:42px;color:#fff;background:#0007;padding:5px 9px;border-radius:5px;font-size:11px;opacity:.7">${watermark} · مركز الأندلس</div>
      </div>
      <p style="font-size:12px;color:var(--muted)">المشاهدة متاحة للحساب صاحب الصلاحية فقط. قد لا تمنع هذه الحماية تصوير الشاشة بوسائل خارجية.</p>`;
  }

  function install() {
    if (window.__academyVideoLibraryInstalled) return;
    window.__academyVideoLibraryInstalled = true;
    if (typeof ADMIN_ONLY_PAGES !== 'undefined' && ADMIN_ONLY_PAGES?.add) ADMIN_ONLY_PAGES.add(PAGE);
    ensureAdminPage();
    ensureAdminNav();

    // The administration shell/sidebar may be rendered only after login.
    // Watch for that late render and attach the page/link as soon as it exists.
    if (!window.__academyVideoLibraryObserver && document.body) {
      window.__academyVideoLibraryObserver = new MutationObserver(() => {
        ensureAdminPage();
      });
      window.__academyVideoLibraryObserver.observe(document.body, { childList: true, subtree: true });
    }

    if (typeof window.showPage === 'function') {
      const original = window.showPage;
      window.showPage = function(page) {
        ensureAdminPage();
        if (page === PAGE && !isAdmin()) {
          toast('مكتبة الفيديوهات متاحة للإدارة فقط','error');
          return original('dashboard');
        }
        if (page === PAGE) hideStudentGatewayOverlay();
        const result = original.apply(this, arguments);
        if (page === PAGE) {
          hideStudentGatewayOverlay();
          const title = $('page-title'); if (title) title.textContent = 'مكتبة الفيديوهات التعليمية';
          document.querySelectorAll('.nav-item').forEach(n=>{ if (n.dataset.academyVideoNav) n.classList.add('active'); });
          void loadAdmin();
        }
        return result;
      };
    }

  }

  window.academyVideoLibrary = {
    loadAdmin, saveGateway, uploadVideo, saveVideoPrice, saveVideoEdits, togglePublish, archiveVideo, reviewOrder,
    openStudentLibrary, openFromStudentPortal, buy, submitReference, watch
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',install,{once:true});
  else install();
})();