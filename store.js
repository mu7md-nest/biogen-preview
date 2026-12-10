/* =====================================================================
   Biogen content store
   ---------------------------------------------------------------------
   One file to configure. The site and the dashboard both read from here.

   To go live on Supabase:
     1. create the project, run dashboard/schema.sql in the SQL editor
     2. paste the project URL and the anon key below
     3. create the dashboard login user (email + password) in Supabase Auth
   Nothing else changes: same schema, same code, same dashboard.

   Left empty, the store runs in local mode: the data lives in this
   browser (localStorage), seeded from dashboard/seed/*.json. That is the
   mode used for the offline demo.
   ===================================================================== */
(function (global) {
  'use strict';

  var CONFIG = {
    SUPABASE_URL: 'https://otpfahorqttdejpvjdtd.supabase.co',
    SUPABASE_ANON_KEY: 'sb_publishable_QcnensuAZUH1B871mbi3XQ_UIC_-Zfn',
    LOCAL_PASSCODE: 'biogen2026',
    SEED_PRODUCTS: '/dashboard/seed/products.json',
    SEED_TEXT: '/dashboard/seed/site_text.json',
    BUCKET: 'product-images'
  };

  var MODE = (CONFIG.SUPABASE_URL && CONFIG.SUPABASE_ANON_KEY) ? 'supabase' : 'local';
  var K_PRODUCTS = 'biogen_products';
  var K_TEXT = 'biogen_text';
  var K_SESSION = 'biogen_dashboard_session';

  function read(key, fallback) {
    try { var v = localStorage.getItem(key); return v ? JSON.parse(v) : fallback; }
    catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; }
    catch (e) { return false; }
  }

  /* ---------- seed ---------- */
  var seeding = null;
  function ensureSeed() {
    if (MODE !== 'local') return Promise.resolve();
    if (localStorage.getItem(K_PRODUCTS) && localStorage.getItem(K_TEXT)) return Promise.resolve();
    if (seeding) return seeding;
    seeding = Promise.all([
      fetch(CONFIG.SEED_PRODUCTS).then(function (r) { return r.json(); }),
      fetch(CONFIG.SEED_TEXT).then(function (r) { return r.json(); })
    ]).then(function (out) {
      var products = out[0], rows = out[1], text = {};
      rows.forEach(function (row) { text[row.key] = { ar: row.ar, en: row.en }; });
      if (!localStorage.getItem(K_PRODUCTS)) write(K_PRODUCTS, products);
      if (!localStorage.getItem(K_TEXT)) write(K_TEXT, text);
      seeding = null;
    }).catch(function (e) { seeding = null; throw e; });
    return seeding;
  }

  /* ---------- supabase plumbing ---------- */
  function sbHeaders(extra) {
    var h = { 'apikey': CONFIG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' };
    var s = read(K_SESSION, null);
    if (s && s.access_token) h['Authorization'] = 'Bearer ' + s.access_token;
    if (extra) Object.keys(extra).forEach(function (k) { h[k] = extra[k]; });
    return h;
  }
  function sb(path, opts) {
    opts = opts || {};
    return fetch(CONFIG.SUPABASE_URL.replace(/\/$/, '') + path, {
      method: opts.method || 'GET',
      headers: sbHeaders(opts.headers),
      body: opts.body ? JSON.stringify(opts.body) : undefined
    }).then(function (r) {
      if (!r.ok) return r.text().then(function (t) { throw new Error(t || ('HTTP ' + r.status)); });
      return r.status === 204 ? null : r.json().catch(function () { return null; });
    });
  }

  /* ---------- shape mapping ---------- */
  function toSiteProduct(rec) {
    return {
      id: rec.slug,
      name: { ar: rec.name_ar, en: rec.name_en },
      category: { ar: rec.cat_ar, en: rec.cat_en },
      image: rec.image,
      description: { ar: rec.desc_ar, en: rec.desc_en },
      composition: { ar: rec.comp_ar || [], en: rec.comp_en || [] },
      usp: { ar: rec.usp_ar, en: rec.usp_en },
      comingSoon: !!rec.coming_soon
    };
  }
  function fromSiteProduct(p, sort) {
    return {
      slug: p.id,
      name_ar: p.name.ar, name_en: p.name.en,
      cat_ar: p.category.ar, cat_en: p.category.en,
      image: p.image,
      desc_ar: p.description.ar, desc_en: p.description.en,
      comp_ar: p.composition.ar || [], comp_en: p.composition.en || [],
      usp_ar: p.usp.ar, usp_en: p.usp.en,
      coming_soon: !!p.comingSoon,
      published: p.published !== false,
      sort: sort || p.sort || 0
    };
  }

  /* ---------- public API ---------- */
  var api = {
    CONFIG: CONFIG,
    mode: MODE,

    /* ---- auth ---- */
    isLoggedIn: function () {
      if (MODE === 'local') return !!read(K_SESSION, null);
      var s = read(K_SESSION, null);
      return !!(s && s.access_token && (!s.expires_at || s.expires_at > Date.now()));
    },
    login: function (user, pass) {
      if (MODE === 'local') {
        if (String(pass) !== CONFIG.LOCAL_PASSCODE) return Promise.reject(new Error('كلمة السر غلط'));
        write(K_SESSION, { user: 'local', at: Date.now() });
        return Promise.resolve(true);
      }
      return fetch(CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/auth/v1/token?grant_type=password', {
        method: 'POST',
        headers: { 'apikey': CONFIG.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: user, password: pass })
      }).then(function (r) {
        if (!r.ok) throw new Error('الإيميل أو كلمة السر غلط');
        return r.json();
      }).then(function (s) {
        s.expires_at = Date.now() + (s.expires_in || 3600) * 1000;
        write(K_SESSION, s);
        return true;
      });
    },
    logout: function () { try { localStorage.removeItem(K_SESSION); } catch (e) {} },

    /* ---- products ---- */
    listProducts: function () {
      if (MODE === 'supabase') {
        return sb('/rest/v1/products?select=*&order=sort.asc').then(function (rows) { return rows || []; });
      }
      return ensureSeed().then(function () { return read(K_PRODUCTS, []); });
    },
    saveProduct: function (rec) {
      if (MODE === 'supabase') {
        return sb('/rest/v1/products?on_conflict=slug', {
          method: 'POST',
          headers: { 'Prefer': 'resolution=merge-duplicates,return=representation' },
          body: [rec]
        });
      }
      return ensureSeed().then(function () {
        var rows = read(K_PRODUCTS, []);
        var i = rows.findIndex(function (r) { return r.slug === rec.slug; });
        if (i === -1) { rec.sort = rec.sort || rows.length + 1; rows.push(rec); }
        else rows[i] = Object.assign({}, rows[i], rec);
        write(K_PRODUCTS, rows);
        return rec;
      });
    },
    deleteProduct: function (slug) {
      if (MODE === 'supabase') {
        return sb('/rest/v1/products?slug=eq.' + encodeURIComponent(slug), { method: 'DELETE' });
      }
      return ensureSeed().then(function () {
        write(K_PRODUCTS, read(K_PRODUCTS, []).filter(function (r) { return r.slug !== slug; }));
      });
    },

    /* ---- site text ---- */
    listText: function () {
      if (MODE === 'supabase') {
        return sb('/rest/v1/site_text?select=*&order=key.asc').then(function (rows) {
          var out = {};
          (rows || []).forEach(function (r) { out[r.key] = { ar: r.ar, en: r.en }; });
          return out;
        });
      }
      return ensureSeed().then(function () { return read(K_TEXT, {}); });
    },
    saveText: function (key, ar, en) {
      if (MODE === 'supabase') {
        return sb('/rest/v1/site_text?on_conflict=key', {
          method: 'POST',
          headers: { 'Prefer': 'resolution=merge-duplicates,return=representation' },
          body: [{ key: key, ar: ar, en: en }]
        });
      }
      return ensureSeed().then(function () {
        var all = read(K_TEXT, {});
        all[key] = { ar: ar, en: en };
        write(K_TEXT, all);
      });
    },

    /* ---- images ---- */
    uploadImage: function (file, slug) {
      if (MODE === 'supabase') {
        var name = (slug || 'image') + '-' + Date.now() + '.' + (file.name.split('.').pop() || 'jpg');
        var s = read(K_SESSION, null);
        return fetch(CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/storage/v1/object/' + CONFIG.BUCKET + '/' + name, {
          method: 'POST',
          headers: {
            'apikey': CONFIG.SUPABASE_ANON_KEY,
            'Authorization': 'Bearer ' + (s && s.access_token ? s.access_token : CONFIG.SUPABASE_ANON_KEY),
            'x-upsert': 'true',
            'Content-Type': file.type || 'image/jpeg'
          },
          body: file
        }).then(function (r) {
          if (!r.ok) throw new Error('رفع الصورة فشل');
          return CONFIG.SUPABASE_URL.replace(/\/$/, '') + '/storage/v1/object/public/' + CONFIG.BUCKET + '/' + name;
        });
      }
      return new Promise(function (resolve, reject) {
        var fr = new FileReader();
        fr.onload = function () { resolve(fr.result); };
        fr.onerror = function () { reject(new Error('مش قادر أقرا الصورة')); };
        fr.readAsDataURL(file);
      });
    },

    /* ---- what the public site reads ---- */
    loadContent: function () {
      return Promise.all([api.listProducts(), api.listText()]).then(function (out) {
        var products = out[0].filter(function (p) { return p.published !== false; });
        return { products: products, text: out[1] };
      });
    }
  };

  api.toSiteProduct = toSiteProduct;
  api.fromSiteProduct = fromSiteProduct;
  global.BiogenStore = api;
})(window);
