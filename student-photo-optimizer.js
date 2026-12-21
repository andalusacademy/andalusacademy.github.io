/* Compress student photos before upload + one-time compression of old photos */
(() => {
  const YEAR = '31536000';

  async function shrink(file, max = 480) {
    const img = await createImageBitmap(file);
    const s = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * s);
    c.height = Math.round(img.height * s);
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.fillRect(0, 0, c.width, c.height);
    g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.75));
    if (!blob) throw new Error('compression failed');
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' });
  }

  async function save(id, file, name) {
    const path = `${id}/${name}`;
    const bucket = sb.storage.from('student-photos');
    const up = await bucket.upload(path, file, { upsert: true, contentType: 'image/jpeg', cacheControl: YEAR });
    if (up.error) throw up.error;
    const url = `${bucket.getPublicUrl(path).data.publicUrl}?v=${Date.now()}`;
    const db = await sb.from('students').update({ photo_url: url }).eq('id', id).select('id');
    if (db.error) throw db.error;
    if (!db.data.length) throw new Error('not saved');
    return url;
  }

  window.uploadStudentPhoto = async function (input) {
    const file = input.files[0];
    if (!file) return;
    const id = currentProfileId;
    try {
      showToast('جاري رفع الصورة...', 'info');
      const url = await save(id, await shrink(file), 'photo.jpg');
      const cached = allStudents.find(x => x.id === id);
      if (cached) cached.photo_url = url;
      document.getElementById('prof-avatar-wrap').innerHTML = `<img src="${escapeHtml(url)}" alt="">`;
      loadStudents();
      showToast('✅ تم رفع الصورة');
    } catch (e) {
      showToast('خطأ في رفع الصورة: ' + e.message, 'error');
    }
    input.value = '';
  };

  const preview = window.previewStudentPhotoInModal;
  window.previewStudentPhotoInModal = function (input) {
    const file = input.files[0];
    preview(input);
    if (file) shrink(file).then(small => {
      if (pendingStudentPhotoFile === file) pendingStudentPhotoFile = small;
    }).catch(() => {});
  };

  async function compressAll(btn) {
    if (currentUser?.role !== 'admin') return showToast('هذه العملية متاحة للمدير فقط.', 'error');
    const { data, error } = await sb.from('students').select('id, photo_url').like('photo_url', '%/student-photos/%');
    if (error) return showToast(error.message, 'error');
    const list = data.filter(x => !x.photo_url.includes('/photo_sm.jpg'));
    let done = 0, failed = 0;
    btn.disabled = true;
    for (const st of list) {
      try {
        const res = await fetch(st.photo_url);
        if (!res.ok) throw new Error(res.status);
        // Saved under a new name: the original file stays as a backup
        await save(st.id, await shrink(await res.blob()), 'photo_sm.jpg');
        done++;
      } catch (e) { failed++; console.warn(st.id, e); }
      btn.textContent = `جاري الضغط ${done + failed}/${list.length}`;
    }
    btn.disabled = false;
    btn.textContent = `✅ تم ${done} · فشل ${failed}`;
    loadStudents();
  }

  const anchor = document.querySelector('[onclick="openStudentDeviceResetPanel()"]');
  if (anchor) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-outline';
    btn.textContent = '🗜️ ضغط صور الطلبة';
    btn.onclick = () => compressAll(btn);
    anchor.parentNode.appendChild(btn);
  }
})();
