(function () {
  'use strict';
  var S = window.BiogenStore;
  var $ = function (id) { return document.getElementById(id); };
  var products = [];
  var editing = null;      // record being edited
  var pendingImage = null; // data URL / storage URL not yet saved
  var textRows = {};

  /* ---------- small helpers ---------- */
  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.add('hidden'); }, 2400);
  }
  var confirmCb = null;
  function askConfirm(text, cb) {
    $('confirmText').textContent = text;
    confirmCb = cb;
    $('confirm').classList.remove('hidden');
  }
  $('confirmNo').addEventListener('click', function () {
    $('confirm').classList.add('hidden'); confirmCb = null;
  });
  $('confirmYes').addEventListener('click', function () {
    var cb = confirmCb; $('confirm').classList.add('hidden'); confirmCb = null;
    if (cb) cb();
  });

  /* ---------- auth ---------- */
  function showLogin() {
    $('app').classList.add('hidden');
    $('login').classList.remove('hidden');
    var supabase = S.mode === 'supabase';
    $('userLabel').classList.toggle('hidden', !supabase);
    $('passLabel').textContent = supabase ? 'كلمة السر' : 'كلمة سر اللوحة';
    $('modeNote').textContent = supabase
      ? 'متوصلة بـ Supabase. أي تعديل هنا بيظهر على الموقع على طول.'
      : 'وضع محلي: التعديلات محفوظة في المتصفح ده بس. أول ما توصّل قاعدة البيانات، هتظهر لكل الناس.';
  }
  function showApp() {
    $('login').classList.add('hidden');
    $('app').classList.remove('hidden');
    loadProducts();
  }

  $('loginForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var btn = e.target.querySelector('button[type=submit]');
    btn.disabled = true;
    S.login($('user').value.trim(), $('pass').value)
      .then(function () { $('loginError').classList.add('hidden'); showApp(); })
      .catch(function (err) {
        var el = $('loginError');
        el.textContent = err.message || 'الدخول فشل';
        el.classList.remove('hidden');
      })
      .then(function () { btn.disabled = false; });
  });
  $('logoutBtn').addEventListener('click', function () { S.logout(); showLogin(); });

  /* ---------- products ---------- */
  function loadProducts() {
    S.listProducts().then(function (rows) {
      products = rows || [];
      renderProducts();
    }).catch(function (e) { toast('مش قادر أجيب المنتجات: ' + e.message); });
  }

  function renderProducts() {
    var ul = $('productList');
    ul.innerHTML = '';
    $('productEmpty').classList.toggle('hidden', products.length > 0);
    products.forEach(function (p) {
      var li = document.createElement('li');
      li.className = 'row';
      var img = document.createElement('img');
      img.src = imgSrc(p.image);
      img.alt = '';
      var meta = document.createElement('div');
      meta.className = 'meta';
      var name = document.createElement('div');
      name.className = 'name';
      name.textContent = p.name_ar || p.slug;
      var sub = document.createElement('div');
      sub.className = 'sub';
      sub.textContent = p.name_en || '';
      meta.appendChild(name); meta.appendChild(sub);
      var chip = document.createElement('span');
      chip.className = 'chip' + (p.published === false ? ' off' : '');
      chip.textContent = p.published === false ? 'مخفي' : 'ظاهر';
      li.appendChild(img); li.appendChild(meta); li.appendChild(chip);
      li.addEventListener('click', function () { openEditor(p.slug); });
      ul.appendChild(li);
    });
  }

  /* images in the seed are relative to the site root; the dashboard lives one
     folder down, so a relative path needs ../ in front of it */
  function imgSrc(src) {
    if (!src) return '';
    return /^(https?:|data:|\/)/.test(src) ? src : '../' + src;
  }

  function blank() {
    return {
      slug: '', name_ar: '', name_en: '', cat_ar: '', cat_en: '',
      image: '', desc_ar: '', desc_en: '', usp_ar: '', usp_en: '',
      comp_ar: [], comp_en: [], published: true, sort: products.length + 1
    };
  }

  function openEditor(slug) {
    editing = slug ? products.filter(function (p) { return p.slug === slug; })[0] : blank();
    if (!editing) editing = blank();
    pendingImage = null;
    $('editorTitle').textContent = slug ? 'تعديل منتج' : 'منتج جديد';
    $('f_name_ar').value = editing.name_ar || '';
    $('f_name_en').value = editing.name_en || '';
    $('f_cat_ar').value = editing.cat_ar || '';
    $('f_cat_en').value = editing.cat_en || '';
    $('f_desc_ar').value = editing.desc_ar || '';
    $('f_desc_en').value = editing.desc_en || '';
    $('f_usp_ar').value = editing.usp_ar || '';
    $('f_usp_en').value = editing.usp_en || '';
    $('f_comp_ar').value = (editing.comp_ar || []).join('\n');
    $('f_comp_en').value = (editing.comp_en || []).join('\n');
    $('f_slug').value = editing.slug || '';
    $('f_published').checked = editing.published !== false;
    $('imgPreview').src = imgSrc(editing.image);
    $('deleteBtn').classList.toggle('hidden', !slug);
    showView('editor');
    window.scrollTo(0, 0);
  }

  $('imgInput').addEventListener('change', function (e) {
    var file = e.target.files && e.target.files[0];
    if (!file) return;
    S.uploadImage(file, $('f_slug').value || 'product').then(function (url) {
      pendingImage = url;
      $('imgPreview').src = imgSrc(url);
      toast('الصورة جاهزة، اضغط حفظ');
    }).catch(function (err) { toast('الصورة مش راضية تترفع: ' + err.message); });
  });

  function slugify(s) {
    return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  $('productForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var rec = {
      slug: ($('f_slug').value.trim() || slugify($('f_name_en').value) || 'product-' + Date.now()),
      name_ar: $('f_name_ar').value.trim(),
      name_en: $('f_name_en').value.trim(),
      cat_ar: $('f_cat_ar').value.trim(),
      cat_en: $('f_cat_en').value.trim(),
      image: pendingImage || (editing && editing.image) || '',
      desc_ar: $('f_desc_ar').value.trim(),
      desc_en: $('f_desc_en').value.trim(),
      usp_ar: $('f_usp_ar').value.trim(),
      usp_en: $('f_usp_en').value.trim(),
      comp_ar: $('f_comp_ar').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean),
      comp_en: $('f_comp_en').value.split('\n').map(function (s) { return s.trim(); }).filter(Boolean),
      published: $('f_published').checked,
      sort: (editing && editing.sort) || products.length + 1
    };
    if (!rec.name_ar) { toast('الاسم بالعربي مطلوب'); return; }
    S.saveProduct(rec).then(function () {
      toast('تم الحفظ');
      return S.listProducts();
    }).then(function (rows) {
      products = rows || [];
      renderProducts();
      showView('products');
    }).catch(function (err) { toast('الحفظ فشل: ' + err.message); });
  });

  $('deleteBtn').addEventListener('click', function () {
    if (!editing || !editing.slug) return;
    var name = editing.name_ar || editing.slug;
    askConfirm('متأكد إنك عايز تحذف «' + name + '» من الموقع؟ مش هينفع ترجع.', function () {
      S.deleteProduct(editing.slug).then(function () {
        toast('تم الحذف');
        return S.listProducts();
      }).then(function (rows) {
        products = rows || [];
        renderProducts();
        showView('products');
      }).catch(function (err) { toast('الحذف فشل: ' + err.message); });
    });
  });

  $('addBtn').addEventListener('click', function () { openEditor(null); });
  $('backBtn').addEventListener('click', function () { showView('products'); });

  /* ---------- site text ---------- */
  function loadText() {
    S.listText().then(function (all) {
      textRows = all || {};
      renderText();
    }).catch(function (e) { toast('مش قادر أجيب النصوص: ' + e.message); });
  }

  function renderText() {
    var wrap = $('textList');
    var filter = ($('textFilter').value || '').trim();
    wrap.innerHTML = '';
    Object.keys(textRows).forEach(function (key) {
      var row = textRows[key];
      if (filter && (row.ar + ' ' + row.en + ' ' + key).indexOf(filter) === -1) return;
      var card = document.createElement('div');
      card.className = 'text-card';
      var k = document.createElement('div');
      k.className = 'key';
      k.textContent = key;
      card.appendChild(k);

      if (String(row.ar).indexOf('<') > -1 || String(row.en).indexOf('<') > -1) {
        var note = document.createElement('div');
        note.className = 'html-note';
        note.textContent = 'النص ده فيه تنسيق HTML. خلي بالك وانت بتعدّل عشان الشكل ما يبوظش.';
        card.appendChild(note);
      }

      var f1 = document.createElement('label');
      f1.className = 'field';
      var s1 = document.createElement('span'); s1.textContent = 'بالعربي';
      var i1 = document.createElement('textarea'); i1.rows = 2; i1.value = row.ar || '';
      f1.appendChild(s1); f1.appendChild(i1);

      var f2 = document.createElement('label');
      f2.className = 'field';
      var s2 = document.createElement('span'); s2.textContent = 'بالإنجليزي';
      var i2 = document.createElement('textarea'); i2.rows = 2; i2.dir = 'ltr'; i2.value = row.en || '';
      f2.appendChild(s2); f2.appendChild(i2);

      var rowWrap = document.createElement('div');
      rowWrap.className = 'save-row';
      var save = document.createElement('button');
      save.className = 'btn primary small';
      save.type = 'button';
      save.textContent = 'حفظ';
      save.addEventListener('click', function () {
        save.disabled = true;
        S.saveText(key, i1.value, i2.value).then(function () {
          textRows[key] = { ar: i1.value, en: i2.value };
          toast('تم الحفظ');
        }).catch(function (err) { toast('الحفظ فشل: ' + err.message); })
          .then(function () { save.disabled = false; });
      });
      rowWrap.appendChild(save);

      card.appendChild(f1); card.appendChild(f2); card.appendChild(rowWrap);
      wrap.appendChild(card);
    });
  }
  $('textFilter').addEventListener('input', renderText);

  /* ---------- views ---------- */
  function showView(which) {
    ['products', 'editor', 'text'].forEach(function (v) {
      $('view-' + v).classList.toggle('hidden', v !== which);
    });
    $('tabProducts').classList.toggle('active', which !== 'text');
    $('tabText').classList.toggle('active', which === 'text');
    if (which === 'text' && !Object.keys(textRows).length) loadText();
  }
  $('tabProducts').addEventListener('click', function () { showView('products'); });
  $('tabText').addEventListener('click', function () { showView('text'); });

  /* ---------- boot ---------- */
  if (S.isLoggedIn()) showApp(); else showLogin();
})();
