(() => {
  'use strict';

  // Currency config (base prices stored directly in INR)
  const CURRENCIES = {
    INR: { symbol: '₹', rate: 1, decimals: 0 },
    USD: { symbol: '$', rate: 1 / 84, decimals: 2 },
    EUR: { symbol: '€', rate: 1 / 91, decimals: 2 }
  };

  const SHIPPING_RATES_INR = {
    TN: 70,
    OTHER: 200
  };

  // Supabase Cloud Backend (PostgreSQL + Auth + Storage)
  const SUPABASE_URL = 'https://udkzilqszxwxwfcmkjxw.supabase.co';
  const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_DIY2ql7VcaFltgKXLFglHA_fytL-CBD';
  const sb =
    window.supabase && typeof window.supabase.createClient === 'function'
      ? window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY)
      : null;

  function mapDbProduct(r) {
    return {
      id: r.id,
      title: r.title,
      category: r.category,
      categoryLabel: r.category_label,
      gsm: r.gsm,
      gsmLabel: r.gsm_label,
      gsmBand: r.gsm_band,
      plainInr: r.plain_inr,
      customInr: r.custom_inr,
      plainOnly: Boolean(r.plain_only),
      badge: r.badge,
      badgeTone: r.badge_tone,
      fit: r.fit,
      description: r.description,
      sizes: Array.isArray(r.sizes) ? r.sizes : [],
      colors: Array.isArray(r.colors) ? r.colors : []
    };
  }

  function mapDbReview(r) {
    return {
      name: r.reviewer_name,
      rating: r.rating,
      product: r.product_title,
      comment: r.comment,
      date: r.display_date
    };
  }

  async function fetchSbProfile(user) {
    if (!sb || !user) return null;
    const { data } = await sb
      .from('profiles')
      .select('username, full_name, email, address, city, state')
      .eq('id', user.id)
      .maybeSingle();
    const meta = user.user_metadata || {};
    return {
      name: (data && data.full_name) || meta.full_name || user.email,
      username: (data && data.username) || meta.username || (user.email ? user.email.split('@')[0] : 'member'),
      email: (data && data.email) || user.email || '',
      address: (data && data.address) || meta.address || '',
      city: (data && data.city) || meta.city || '',
      state: (data && data.state) || meta.state || 'TN'
    };
  }

  async function uploadArtworkToSupabase(dataUrl, label) {
    if (!sb || !dataUrl) return null;
    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
    if (!match) return null;
    const contentType = match[1];
    const b64 = match[2];
    const extMap = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/svg+xml': 'svg' };
    const ext = extMap[contentType] || 'png';
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: contentType });
    const filePath = `orders/${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${label}.${ext}`;
    const { error } = await sb.storage.from('custom-artwork').upload(filePath, blob, { contentType });
    if (error) throw new Error(error.message);
    const { data } = sb.storage.from('custom-artwork').getPublicUrl(filePath);
    return data ? data.publicUrl : null;
  }

  // Local fallback API client (used when Supabase SDK is unavailable)
  const CAN_USE_API = window.location.protocol === 'http:' || window.location.protocol === 'https:';

  async function apiRequest(path, options = {}) {
    if (!CAN_USE_API) {
      const err = new Error('Offline file mode');
      err.isNetwork = true;
      throw err;
    }
    const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
    if (state.authToken) {
      headers.Authorization = `Bearer ${state.authToken}`;
    }
    let res;
    try {
      res = await fetch(path, { ...options, headers });
    } catch (networkErr) {
      networkErr.isNetwork = true;
      throw networkErr;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(data.error || `Request failed (${res.status})`);
      err.status = res.status;
      throw err;
    }
    state.backendOnline = true;
    return data;
  }

  // KSG Menswear Catalog: 6 Tee/Top Categories + 1 Shirt Category (with GSM in every heading)
  let PRODUCTS = [
    // 1. Oversized T-Shirt
    {
      id: 'ksg-oversized-premium',
      title: 'Oversized T-Shirt (Premium 250 GSM)',
      category: 'oversized',
      categoryLabel: 'Oversized T-Shirt',
      gsm: 250,
      gsmLabel: '250 GSM',
      gsmBand: 'mid',
      plainInr: 550,
      customInr: 650,
      badge: '250 GSM',
      badgeTone: 'accent',
      fit: 'Drop-shoulder oversized cut · 250 GSM combed cotton',
      description:
        'KSG Menswear flagship 250 GSM heavyweight oversized tee with thick ribbed neck. Available plain (₹550) or DTF customized (₹650).',
      sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Washed Charcoal', hex: '#262729', img: 'assets/tee-charcoal.jpg' },
        { name: 'Vintage Cream', hex: '#ebe4d5', img: 'assets/tee-cream.jpg' },
        { name: 'Muted Sage', hex: '#7c8b76', img: 'assets/tee-sage.jpg' },
        { name: 'Burnished Terracotta', hex: '#c84b31', img: 'assets/tee-terracotta.jpg' }
      ]
    },
    {
      id: 'ksg-oversized-normal',
      title: 'Oversized T-Shirt (Normal 240 GSM)',
      category: 'oversized',
      categoryLabel: 'Oversized T-Shirt',
      gsm: 240,
      gsmLabel: '240 GSM',
      gsmBand: 'mid',
      plainInr: 350,
      customInr: 500,
      badge: '240 GSM',
      badgeTone: 'dark',
      fit: 'Relaxed oversized fit · 240 GSM cotton jersey',
      description:
        'Everyday 240 GSM oversized t-shirt built for value and daily rotation. ₹350 without customization, ₹500 with DTF custom print.',
      sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Vintage Cream', hex: '#ebe4d5', img: 'assets/tee-cream.jpg' },
        { name: 'Washed Charcoal', hex: '#262729', img: 'assets/tee-charcoal.jpg' },
        { name: 'Muted Sage', hex: '#7c8b76', img: 'assets/tee-sage.jpg' }
      ]
    },
    {
      id: 'ksg-oversized-plain',
      title: 'Plain Oversized T-Shirt (240 GSM)',
      category: 'oversized',
      categoryLabel: 'Oversized T-Shirt',
      gsm: 240,
      gsmLabel: '240 GSM',
      gsmBand: 'mid',
      plainInr: 450,
      customInr: 500,
      plainOnly: true,
      badge: '240 GSM',
      badgeTone: 'dark',
      fit: 'Clean solid-color oversized cut · 240 GSM',
      description:
        'Solid-dyed Plain Oversized T-Shirt (240 GSM) finished cleanly with zero prints at ₹450.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Muted Sage', hex: '#7c8b76', img: 'assets/tee-sage.jpg' },
        { name: 'Burnished Terracotta', hex: '#c84b31', img: 'assets/tee-terracotta.jpg' },
        { name: 'Washed Charcoal', hex: '#262729', img: 'assets/tee-charcoal.jpg' }
      ]
    },

    // 2. Polo T-Shirt (GSM headings aligned across all 3 variants)
    {
      id: 'ksg-polo-cotton',
      title: 'Polo T-Shirt (Cotton 240 GSM)',
      category: 'polo',
      categoryLabel: 'Polo T-Shirt',
      gsm: 240,
      gsmLabel: '240 GSM',
      gsmBand: 'mid',
      plainInr: 400,
      customInr: 500,
      badge: '240 GSM',
      badgeTone: 'accent',
      fit: 'Structured collar & 2-button placket · 240 GSM cotton',
      description:
        'Breathable 240 GSM cotton piqué polo tee ideal for smart-casual wear and DTF branding. ₹400 plain, ₹500 customized.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Forest Charcoal', hex: '#24382f', img: 'assets/polo-tee.jpg' },
        { name: 'Vintage Cream', hex: '#ebe4d5', img: 'assets/tee-cream.jpg' }
      ]
    },
    {
      id: 'ksg-polo-poly-premium',
      title: 'Polo T-Shirt (Polyester Premium 180 GSM)',
      category: 'polo',
      categoryLabel: 'Polo T-Shirt',
      gsm: 180,
      gsmLabel: '180 GSM',
      gsmBand: 'light',
      plainInr: 400,
      customInr: 500,
      badge: '180 GSM',
      badgeTone: 'dark',
      fit: 'Moisture-wicking athletic collar · 180 GSM polyester',
      description:
        'Premium 180 GSM quick-dry polyester polo built for active teams and corporate uniforms. ₹400 plain, ₹500 DTF customized.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Slate Navy', hex: '#293545', img: 'assets/polo-tee.jpg' },
        { name: 'Washed Charcoal', hex: '#262729', img: 'assets/tee-charcoal.jpg' }
      ]
    },
    {
      id: 'ksg-polo-poly-normal',
      title: 'Polo T-Shirt (Polyester Normal 180 GSM)',
      category: 'polo',
      categoryLabel: 'Polo T-Shirt',
      gsm: 180,
      gsmLabel: '180 GSM',
      gsmBand: 'light',
      plainInr: 380,
      customInr: 450,
      badge: '180 GSM',
      badgeTone: 'dark',
      fit: 'Lightweight daily polo cut · 180 GSM polyester',
      description:
        'Lightweight 180 GSM polyester polo for bulk events and daily uniforms. ₹380 without customization, ₹450 customized.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Washed Charcoal', hex: '#262729', img: 'assets/polo-tee.jpg' }
      ]
    },

    // 3. Sweatshirt
    {
      id: 'ksg-sweatshirt-premium',
      title: 'Sweatshirt (Premium 300 GSM)',
      category: 'sweatshirt',
      categoryLabel: 'Sweatshirt',
      gsm: 300,
      gsmLabel: '300 GSM',
      gsmBand: 'heavy',
      plainInr: 500,
      customInr: 600,
      badge: '300 GSM',
      badgeTone: 'accent',
      fit: 'Heavyweight fleece crewneck · 300 GSM',
      description:
        'Plush 300 GSM winter fleece crewneck sweatshirt with ribbed cuffs and hem. ₹500 plain, ₹600 with DTF front/back artwork.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Heather Charcoal', hex: '#3b3d40', img: 'assets/sweatshirt.jpg' },
        { name: 'Jet Black', hex: '#1a1a19', img: 'assets/tee-charcoal.jpg' }
      ]
    },
    {
      id: 'ksg-sweatshirt-normal',
      title: 'Sweatshirt (Normal 220 GSM)',
      category: 'sweatshirt',
      categoryLabel: 'Sweatshirt',
      gsm: 220,
      gsmLabel: '220 GSM',
      gsmBand: 'mid',
      plainInr: 480,
      customInr: 550,
      badge: '220 GSM',
      badgeTone: 'dark',
      fit: 'All-season French terry crewneck · 220 GSM',
      description:
        'Versatile 220 GSM midweight sweatshirt great for mild evenings and layering. ₹480 plain, ₹550 customized.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Heather Charcoal', hex: '#3b3d40', img: 'assets/sweatshirt.jpg' }
      ]
    },

    // 4. Hoodie
    {
      id: 'ksg-hoodie-premium',
      title: 'Hoodie (Premium 320 GSM)',
      category: 'hoodie',
      categoryLabel: 'Hoodie',
      gsm: 320,
      gsmLabel: '320 GSM',
      gsmBand: 'heavy',
      plainInr: 750,
      customInr: 850,
      badge: '320 GSM',
      badgeTone: 'accent',
      fit: 'Double-lined hood & kangaroo pocket · 320 GSM',
      description:
        'Ultra-heavy 320 GSM winter fleece hoodie with structured boxy fit. ₹750 without customization, ₹850 DTF customized.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Jet Black', hex: '#141413', img: 'assets/hoodie.jpg' },
        { name: 'Heather Charcoal', hex: '#3b3d40', img: 'assets/sweatshirt.jpg' }
      ]
    },
    {
      id: 'ksg-hoodie-normal',
      title: 'Hoodie (Normal 300 GSM)',
      category: 'hoodie',
      categoryLabel: 'Hoodie',
      gsm: 300,
      gsmLabel: '300 GSM',
      gsmBand: 'heavy',
      plainInr: 650,
      customInr: 750,
      badge: '300 GSM',
      badgeTone: 'dark',
      fit: 'Classic fleece pullover hoodie · 300 GSM',
      description:
        'Warm 300 GSM fleece pullover hoodie for daily wear and campus/team drops. ₹650 plain, ₹750 customized.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Jet Black', hex: '#141413', img: 'assets/hoodie.jpg' }
      ]
    },

    // 5. Oversized Acid Wash
    {
      id: 'ksg-acid-wash',
      title: 'Oversized Acid Wash (240–250 GSM)',
      category: 'acid-wash',
      categoryLabel: 'Oversized Acid Wash',
      gsm: 245,
      gsmLabel: '240–250 GSM',
      gsmBand: 'mid',
      plainInr: 450,
      customInr: 550,
      badge: '240–250 GSM',
      badgeTone: 'accent',
      fit: 'Vintage enzyme acid wash · Drop-shoulder boxy fit',
      description:
        'Streetwear 240–250 GSM oversized tee treated with a weathered acid-wash finish. ₹450 plain, ₹550 DTF customized.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Slate Acid Charcoal', hex: '#293545', img: 'assets/tee-graphic.jpg' },
        { name: 'Washed Charcoal', hex: '#262729', img: 'assets/tee-charcoal.jpg' }
      ]
    },

    // 6. Round Neck Regular Fit
    {
      id: 'ksg-round-neck',
      title: 'Round Neck Regular Fit (180 GSM)',
      category: 'round-neck',
      categoryLabel: 'Round Neck Regular Fit',
      gsm: 180,
      gsmLabel: '180 GSM',
      gsmBand: 'light',
      plainInr: 300,
      customInr: 350,
      badge: '180 GSM',
      badgeTone: 'dark',
      fit: 'Classic regular crew neck · 180 GSM cotton',
      description:
        'Breathable 180 GSM regular-fit round neck tee—our sharpest value essential. ₹300 without customization, ₹350 customized.',
      sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Burnished Terracotta', hex: '#c84b31', img: 'assets/tee-terracotta.jpg' },
        { name: 'Vintage Cream', hex: '#ebe4d5', img: 'assets/tee-cream.jpg' },
        { name: 'Muted Sage', hex: '#7c8b76', img: 'assets/tee-sage.jpg' }
      ]
    },

    // 7. Shirts (VIP Pure Cotton & Polyester)
    {
      id: 'ksg-shirt-vip-cotton',
      title: 'VIP Pure Cotton Shirt (160 GSM)',
      category: 'shirt',
      categoryLabel: 'Shirts',
      gsm: 160,
      gsmLabel: '160 GSM',
      gsmBand: 'light',
      plainInr: 550,
      customInr: 750,
      badge: '160 GSM',
      badgeTone: 'accent',
      fit: 'Tailored button-down collar · 100% VIP pure cotton',
      description:
        'Crisp 160 GSM VIP pure cotton formal & smart-casual shirt. ₹550 without customization, ₹750 with custom DTF branding.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Ivory Poplin', hex: '#f2efe7', img: 'assets/cotton-shirt.jpg' }
      ]
    },
    {
      id: 'ksg-shirt-polyester',
      title: 'Polyester Shirt (180 GSM)',
      category: 'shirt',
      categoryLabel: 'Shirts',
      gsm: 180,
      gsmLabel: '180 GSM',
      gsmBand: 'light',
      plainInr: 550,
      customInr: 650,
      badge: '180 GSM',
      badgeTone: 'dark',
      fit: 'Wrinkle-resistant tailored shirt · 180 GSM polyester',
      description:
        'Easy-care 180 GSM wrinkle-resistant polyester shirt designed for corporate teams and daily wear. ₹550 plain, ₹650 customized.',
      sizes: ['S', 'M', 'L', 'XL', 'XXL'],
      colors: [
        { name: 'Crisp Studio White', hex: '#f2efe7', img: 'assets/cotton-shirt.jpg' }
      ]
    }
  ];

  // State
  const state = {
    currency: localStorage.getItem('ts_currency_v2') || 'INR',
    shippingRegion: localStorage.getItem('ksg_ship_region') || 'TN',
    category: 'all',
    gsmBandFilter: null,
    searchQuery: '',
    sortBy: 'featured',
    cart: JSON.parse(localStorage.getItem('ksg_cart') || '[]'),
    reviews: JSON.parse(localStorage.getItem('ksg_reviews_v2') || '[]'),
    accounts: JSON.parse(localStorage.getItem('ksg_accounts_v2') || '[]'),
    currentUser: localStorage.getItem('ksg_current_user') || null,
    authToken: localStorage.getItem('ksg_auth_token') || null,
    authUser: null,
    sbUserId: null,
    isAdmin: false,
    adminOrders: [],
    adminQuotes: [],
    adminTab: 'orders',
    backendOnline: false,
    forgotEmail: '',
    pendingOtp: null,
    cardSelections: {},
    fitStyle: 'boxy',
    customStudio: {
      colorHex: '#262729',
      colorName: 'Washed Charcoal',
      front: { dataUrl: null, name: '', pos: 'center' },
      back: { dataUrl: null, name: '', pos: 'center' }
    }
  };

  function syncCardSelections() {
    PRODUCTS.forEach((p) => {
      if (!state.cardSelections[p.id]) {
        state.cardSelections[p.id] = {
          colorIdx: 0,
          size: p.sizes.includes('M') ? 'M' : p.sizes[0],
          mode: 'plain'
        };
      }
    });
  }
  syncCardSelections();

  // DOM helpers
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  function formatMoney(inrAmount) {
    const cfg = CURRENCIES[state.currency] || CURRENCIES.INR;
    const val = inrAmount * cfg.rate;
    const locale = state.currency === 'INR' ? 'en-IN' : 'en-US';
    const formatted =
      cfg.decimals === 0
        ? Math.round(val).toLocaleString(locale)
        : val.toFixed(cfg.decimals);
    return `${cfg.symbol}${formatted}`;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(msg) {
    const toast = $('#toast');
    toast.textContent = msg;
    toast.hidden = false;
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => {
      toast.hidden = true;
    }, 2800);
  }

  function saveCart() {
    try {
      localStorage.setItem('ksg_cart', JSON.stringify(state.cart));
    } catch (_) {
      showToast('Cart updated for this session');
    }
  }

  function saveAccounts() {
    localStorage.setItem('ksg_accounts_v2', JSON.stringify(state.accounts));
  }

  function getCurrentAccount() {
    if (state.authUser) return state.authUser;
    if (!state.currentUser) return null;
    return state.accounts.find((a) => a.username === state.currentUser) || null;
  }

  function getActiveCardPriceInr(product) {
    const sel = state.cardSelections[product.id];
    if (product.plainOnly) return product.plainInr;
    return sel.mode === 'custom' ? product.customInr : product.plainInr;
  }

  function syncStaticPrices() {
    $$('[data-base-inr]').forEach((el) => {
      const base = parseFloat(el.dataset.baseInr);
      if (!Number.isNaN(base)) el.textContent = formatMoney(base);
    });
  }

  // Filtering & Sorting
  function getFilteredProducts() {
    let list = PRODUCTS.slice();

    if (state.category !== 'all') {
      list = list.filter((p) => p.category === state.category);
    }
    if (state.gsmBandFilter) {
      list = list.filter((p) => p.gsmBand === state.gsmBandFilter);
    }
    if (state.searchQuery.trim()) {
      const q = state.searchQuery.trim().toLowerCase();
      list = list.filter((p) => {
        const colorsText = p.colors.map((c) => c.name.toLowerCase()).join(' ');
        return (
          p.title.toLowerCase().includes(q) ||
          p.categoryLabel.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q) ||
          p.gsmLabel.toLowerCase().includes(q) ||
          colorsText.includes(q)
        );
      });
    }

    if (state.sortBy === 'price-asc') {
      list.sort((a, b) => getActiveCardPriceInr(a) - getActiveCardPriceInr(b));
    } else if (state.sortBy === 'price-desc') {
      list.sort((a, b) => getActiveCardPriceInr(b) - getActiveCardPriceInr(a));
    } else if (state.sortBy === 'gsm-desc') {
      list.sort((a, b) => b.gsm - a.gsm);
    }

    return list;
  }

  function renderFilterBar() {
    const bar = $('#active-filter-bar');
    const text = $('#active-filter-text');
    const bandNames = {
      light: '160–180 GSM',
      mid: '220–250 GSM',
      heavy: '300–320 GSM'
    };
    const parts = [];
    if (state.category !== 'all') parts.push(`Category: ${state.category}`);
    if (state.gsmBandFilter) parts.push(`Weight: ${bandNames[state.gsmBandFilter]}`);
    if (state.searchQuery.trim()) parts.push(`Search: "${state.searchQuery.trim()}"`);

    if (parts.length > 0) {
      text.textContent = `Active filters — ${parts.join(' · ')}`;
      bar.hidden = false;
    } else {
      bar.hidden = true;
    }

    $$('.fabric-card').forEach((card) => {
      card.classList.toggle('active', state.gsmBandFilter === card.dataset.filterGsm);
    });
  }

  function renderCatalog() {
    const grid = $('#product-grid');
    const items = getFilteredProducts();
    renderFilterBar();

    if (items.length === 0) {
      grid.innerHTML = `
        <div style="grid-column: 1 / -1; text-align: center; padding: 48px 16px; background: var(--surface); border: 1px solid var(--border); border-radius: var(--radius-md);">
          <p style="margin: 0 0 12px; color: var(--ink-muted);">No KSG Menswear products matched your filters.</p>
          <button class="btn btn-secondary btn-sm" id="empty-reset-btn">Clear Filters</button>
        </div>
      `;
      const btn = $('#empty-reset-btn');
      if (btn) btn.addEventListener('click', resetFilters);
      return;
    }

    grid.innerHTML = items
      .map((product) => {
        const sel = state.cardSelections[product.id];
        const activeColor = product.colors[sel.colorIdx] || product.colors[0];
        const activePrice = getActiveCardPriceInr(product);

        const modeToggleHtml = product.plainOnly
          ? `<div class="mode-toggle-row" style="grid-template-columns: 1fr;">
               <span class="mode-pill-btn active">Plain Oversized (${formatMoney(product.plainInr)})</span>
             </div>`
          : `<div class="mode-toggle-row" aria-label="Customization option">
               <button type="button" class="mode-pill-btn ${sel.mode === 'plain' ? 'active' : ''}" data-action="select-mode" data-id="${product.id}" data-mode="plain">
                 Plain ${formatMoney(product.plainInr)}
               </button>
               <button type="button" class="mode-pill-btn ${sel.mode === 'custom' ? 'active' : ''}" data-action="select-mode" data-id="${product.id}" data-mode="custom">
                 Custom ${formatMoney(product.customInr)}
               </button>
             </div>`;

        return `
          <article class="product-card" data-id="${product.id}">
            <div class="product-media" data-action="quick-view" data-id="${product.id}">
              <img src="${activeColor.img}" alt="${product.title} in ${activeColor.name}" loading="lazy" />
              <span class="product-badge ${product.badgeTone === 'accent' ? 'accent' : ''}">${product.badge}</span>
              <span class="product-quick-view-hint">Quick View</span>
            </div>
            <div class="product-body">
              <div class="product-title-row">
                <h3 class="product-title" data-action="quick-view" data-id="${product.id}">${product.title}</h3>
                <span class="product-price">${formatMoney(activePrice)}</span>
              </div>
              <p class="product-spec">${product.gsmLabel} · ${activeColor.name}</p>

              ${modeToggleHtml}

              <div class="swatch-row" aria-label="Color options">
                ${product.colors
                  .map(
                    (c, idx) => `
                  <button
                    type="button"
                    class="swatch-btn ${idx === sel.colorIdx ? 'active' : ''}"
                    style="background-color: ${c.hex};"
                    title="${c.name}"
                    aria-label="Select color ${c.name}"
                    data-action="select-color"
                    data-id="${product.id}"
                    data-color-idx="${idx}"
                  ></button>
                `
                  )
                  .join('')}
              </div>

              <div class="size-mini-row" aria-label="Size options">
                ${product.sizes
                  .map(
                    (sz) => `
                  <button
                    type="button"
                    class="size-mini-btn ${sz === sel.size ? 'active' : ''}"
                    data-action="select-size"
                    data-id="${product.id}"
                    data-size="${sz}"
                  >${sz}</button>
                `
                  )
                  .join('')}
              </div>

              <div class="product-actions">
                <button
                  type="button"
                  class="btn btn-primary btn-sm btn-full"
                  data-action="add-to-cart"
                  data-id="${product.id}"
                >
                  ${sel.mode === 'custom' && !product.plainOnly ? 'Customize &amp; Add' : 'Add to Bag'} — ${sel.size}
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function resetFilters() {
    state.category = 'all';
    state.gsmBandFilter = null;
    state.searchQuery = '';
    $('#search-input').value = '';
    $$('#category-tabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.category === 'all');
      b.setAttribute('aria-selected', b.dataset.category === 'all' ? 'true' : 'false');
    });
    renderCatalog();
  }

  // Cart & Shipping Operations (TN = ₹70, Outside TN = ₹200; NO free shipping over 1499)
  function addToCart(productId, colorIdx, size, mode = 'plain', qty = 1) {
    const product = PRODUCTS.find((p) => p.id === productId);
    if (!product) return;
    const color = product.colors[colorIdx] || product.colors[0];
    const effectiveMode = product.plainOnly ? 'plain' : mode;
    const unitInr = effectiveMode === 'custom' ? product.customInr : product.plainInr;
    const modeLabel = effectiveMode === 'custom' ? 'DTF Customized' : 'Without Customized';
    const key = `${product.id}__${color.name}__${size}__${effectiveMode}`;

    const existing = state.cart.find((item) => item.key === key);
    if (existing) {
      existing.qty += qty;
    } else {
      state.cart.push({
        key,
        id: product.id,
        title: product.title,
        gsmLabel: product.gsmLabel,
        priceInr: unitInr,
        colorName: color.name,
        img: color.img,
        size,
        qty,
        customMeta: modeLabel
      });
    }

    saveCart();
    renderCart();
    showToast(`Added ${product.title} (${size}, ${modeLabel}) to bag`);
  }

  function updateCartQty(key, delta) {
    const idx = state.cart.findIndex((i) => i.key === key);
    if (idx === -1) return;
    state.cart[idx].qty += delta;
    if (state.cart[idx].qty <= 0) {
      state.cart.splice(idx, 1);
    }
    saveCart();
    renderCart();
  }

  function removeCartItem(key) {
    state.cart = state.cart.filter((i) => i.key !== key);
    saveCart();
    renderCart();
  }

  function getCartTotals() {
    const subtotalInr = state.cart.reduce((sum, item) => sum + item.priceInr * item.qty, 0);
    const shippingInr =
      subtotalInr === 0 ? 0 : SHIPPING_RATES_INR[state.shippingRegion] || SHIPPING_RATES_INR.TN;
    const shippingLabel = state.shippingRegion === 'TN' ? 'Tamil Nadu' : 'Outside Tamil Nadu';
    const totalInr = subtotalInr + shippingInr;

    return {
      subtotalInr,
      shippingInr,
      shippingLabel,
      totalInr
    };
  }

  function renderCart() {
    const count = state.cart.reduce((sum, i) => sum + i.qty, 0);
    $('#cart-count').textContent = count;
    $('#drawer-count').textContent = count;

    const regionSel = $('#bag-shipping-region');
    if (regionSel) regionSel.value = state.shippingRegion;
    const chkStateSel = $('#chk-state');
    if (chkStateSel) chkStateSel.value = state.shippingRegion;

    const listEl = $('#cart-items-list');
    const footerEl = $('#cart-drawer-footer');
    const totals = getCartTotals();

    if (state.cart.length === 0) {
      listEl.innerHTML = `
        <div class="cart-empty">
          <p>Your KSG Menswear bag is empty.</p>
          <p style="font-size:0.84rem;">Browse our 6 tee categories or VIP pure cotton &amp; polyester shirts.</p>
        </div>
      `;
      footerEl.style.display = 'none';
      $('#checkout-ship-label').textContent = totals.shippingLabel;
      $('#checkout-ship-display').textContent = formatMoney(0);
      $('#checkout-total-display').textContent = formatMoney(0);
      return;
    }

    footerEl.style.display = 'block';
    listEl.innerHTML = state.cart
      .map(
        (item) => `
      <div class="cart-item">
        <img src="${item.img}" alt="${escapeHtml(item.title)}" />
        <div>
          <div class="cart-item-top">
            <span class="cart-item-title">${escapeHtml(item.title)}</span>
            <button type="button" class="btn-text" style="padding:0; font-size:0.76rem;" data-cart-remove="${escapeHtml(item.key)}">Remove</button>
          </div>
          <div class="cart-item-meta">${escapeHtml(item.colorName)} · Size ${escapeHtml(item.size)} · ${escapeHtml(item.gsmLabel || '')}${item.customMeta ? `<br/><span>${escapeHtml(item.customMeta)}</span>` : ''}</div>
          <div class="cart-item-controls">
            <div class="qty-stepper">
              <button type="button" aria-label="Decrease quantity" data-cart-dec="${escapeHtml(item.key)}">−</button>
              <span>${item.qty}</span>
              <button type="button" aria-label="Increase quantity" data-cart-inc="${escapeHtml(item.key)}">+</button>
            </div>
            <strong>${formatMoney(item.priceInr * item.qty)}</strong>
          </div>
        </div>
      </div>
    `
      )
      .join('');

    $('#cart-subtotal').textContent = formatMoney(totals.subtotalInr);
    $('#cart-shipping').textContent = `${formatMoney(totals.shippingInr)} (${totals.shippingLabel})`;
    $('#cart-total').textContent = formatMoney(totals.totalInr);
    $('#checkout-ship-label').textContent = totals.shippingLabel;
    $('#checkout-ship-display').textContent = formatMoney(totals.shippingInr);
    $('#checkout-total-display').textContent = formatMoney(totals.totalInr);
  }

  // Quick View Modal
  function openQuickView(productId) {
    const product = PRODUCTS.find((p) => p.id === productId);
    if (!product) return;
    const sel = { ...state.cardSelections[product.id] };

    function renderModalBody() {
      const color = product.colors[sel.colorIdx] || product.colors[0];
      const activePrice = product.plainOnly
        ? product.plainInr
        : sel.mode === 'custom'
        ? product.customInr
        : product.plainInr;

      $('#modal-body-content').innerHTML = `
        <div class="modal-img-wrap">
          <img src="${color.img}" alt="${product.title} in ${color.name}" />
        </div>
        <div>
          <span class="mono-tag">${product.categoryLabel} · ${product.gsmLabel}</span>
          <h2 id="modal-product-title" style="margin: 6px 0 8px;">${product.title}</h2>
          <div style="font-family: var(--font-mono); font-size: 1.2rem; font-weight: 600; margin-bottom: 12px;">
            ${formatMoney(activePrice)}
          </div>
          <p style="margin: 0 0 14px; color: var(--ink-muted); font-size: 0.92rem;">${product.description}</p>

          <div class="modal-specs-list">
            <div><strong>Fit &amp; Weight:</strong> ${product.fit}</div>
            <div><strong>Without Customized:</strong> ${formatMoney(product.plainInr)}</div>
            ${product.plainOnly ? '' : `<div><strong>DTF Customized:</strong> ${formatMoney(product.customInr)}</div>`}
          </div>

          ${
            product.plainOnly
              ? ''
              : `<div style="margin-bottom: 14px;">
                  <div style="font-size: 0.82rem; font-weight: 600; margin-bottom: 6px;">Order Option</div>
                  <div class="mode-toggle-row">
                    <button type="button" class="mode-pill-btn ${sel.mode === 'plain' ? 'active' : ''}" data-modal-mode="plain">Without Customized (${formatMoney(product.plainInr)})</button>
                    <button type="button" class="mode-pill-btn ${sel.mode === 'custom' ? 'active' : ''}" data-modal-mode="custom">DTF Customized (${formatMoney(product.customInr)})</button>
                  </div>
                </div>`
          }

          <div style="margin-bottom: 14px;">
            <div style="font-size: 0.82rem; font-weight: 600; margin-bottom: 6px;">Color: ${color.name}</div>
            <div class="swatch-row">
              ${product.colors
                .map(
                  (c, idx) => `
                <button type="button" class="swatch-btn ${idx === sel.colorIdx ? 'active' : ''}" style="background:${c.hex}" data-modal-color="${idx}" title="${c.name}"></button>
              `
                )
                .join('')}
            </div>
          </div>

          <div style="margin-bottom: 18px;">
            <div style="font-size: 0.82rem; font-weight: 600; margin-bottom: 6px;">Select Size</div>
            <div class="size-mini-row">
              ${product.sizes
                .map(
                  (sz) => `
                <button type="button" class="size-mini-btn ${sz === sel.size ? 'active' : ''}" data-modal-size="${sz}">${sz}</button>
              `
                )
                .join('')}
            </div>
          </div>

          <button type="button" class="btn btn-primary btn-full" id="modal-add-btn">
            Add to Bag — ${formatMoney(activePrice)}
          </button>
        </div>
      `;

      $$('[data-modal-mode]', $('#modal-body-content')).forEach((b) => {
        b.addEventListener('click', () => {
          sel.mode = b.dataset.modalMode;
          renderModalBody();
        });
      });

      $$('[data-modal-color]', $('#modal-body-content')).forEach((b) => {
        b.addEventListener('click', () => {
          sel.colorIdx = Number(b.dataset.modalColor);
          renderModalBody();
        });
      });

      $$('[data-modal-size]', $('#modal-body-content')).forEach((b) => {
        b.addEventListener('click', () => {
          sel.size = b.dataset.modalSize;
          renderModalBody();
        });
      });

      $('#modal-add-btn').addEventListener('click', () => {
        state.cardSelections[product.id] = { ...sel };
        addToCart(product.id, sel.colorIdx, sel.size, sel.mode, 1);
        closeProductModal();
        openCartDrawer();
      });
    }

    renderModalBody();
    const modal = $('#product-modal');
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeProductModal() {
    const modal = $('#product-modal');
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
  }

  function openCartDrawer() {
    const backdrop = $('#cart-backdrop');
    backdrop.hidden = false;
    backdrop.setAttribute('aria-hidden', 'false');
  }

  function closeCartDrawer() {
    const backdrop = $('#cart-backdrop');
    backdrop.hidden = true;
    backdrop.setAttribute('aria-hidden', 'true');
  }

  function syncCheckoutFromAccount() {
    const acc = getCurrentAccount();
    if (!acc) return;
    if (!$('#chk-name').value) $('#chk-name').value = acc.name || '';
    if (!$('#chk-email').value) $('#chk-email').value = acc.email || '';
    if (!$('#chk-address').value) $('#chk-address').value = acc.address || '';
    if (!$('#chk-city').value) $('#chk-city').value = acc.city || '';
    if (acc.state === 'TN' || acc.state === 'OTHER') {
      state.shippingRegion = acc.state;
      localStorage.setItem('ksg_ship_region', state.shippingRegion);
    }
  }

  function openCheckoutModal() {
    if (state.cart.length === 0) return;
    closeCartDrawer();
    syncCheckoutFromAccount();
    renderCart();
    const modal = $('#checkout-modal');
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeCheckoutModal() {
    const modal = $('#checkout-modal');
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
  }

  // KSG Custom Studio (DTF Printing Only, Front: Center/Left, Back: Center, No image size controls)
  const COLOR_ASSET_MAP = {
    'Washed Charcoal': 'assets/tee-charcoal.jpg',
    'Vintage Cream': 'assets/tee-cream.jpg',
    'Muted Sage': 'assets/tee-sage.jpg',
    'Burnished Terracotta': 'assets/tee-terracotta.jpg'
  };

  function populateCustomBlankOptions() {
    const sel = $('#bulk-blank');
    sel.innerHTML = PRODUCTS.map((p) => {
      const label = `${p.title} — Custom ${formatMoney(p.customInr)} / Plain ${formatMoney(p.plainInr)}`;
      return `<option value="${p.id}">${label}</option>`;
    }).join('');
  }

  function getCustomPricing() {
    const productId = $('#bulk-blank').value;
    const product = PRODUCTS.find((p) => p.id === productId) || PRODUCTS[0];
    const mode = $('#custom-order-mode').value;
    const qty = Number($('#bulk-qty').value);

    const hasFront = Boolean(state.customStudio.front.dataUrl);
    const hasBack = Boolean(state.customStudio.back.dataUrl);

    let sidesLabel = 'Without Customized';
    if (mode === 'customized') {
      if (hasFront && hasBack) sidesLabel = 'DTF Front + Back';
      else if (hasFront) sidesLabel = 'DTF Front';
      else if (hasBack) sidesLabel = 'DTF Back';
      else sidesLabel = 'DTF Customized';
    }

    const baseUnitInr = mode === 'customized' && !product.plainOnly ? product.customInr : product.plainInr;

    let discountRate = 0;
    let tierLabel = qty === 1 ? 'Single Piece Rate' : 'Standard Rate';
    if (qty >= 250) {
      discountRate = 0.15;
      tierLabel = '15% Bulk Tier (250+ pcs)';
    } else if (qty >= 100) {
      discountRate = 0.1;
      tierLabel = '10% Bulk Tier (100+ pcs)';
    } else if (qty >= 25) {
      discountRate = 0.05;
      tierLabel = '5% Bulk Tier (25+ pcs)';
    }

    const unitInr = Math.round(baseUnitInr * (1 - discountRate));
    const totalInr = unitInr * qty;

    return {
      product,
      mode,
      qty,
      hasFront,
      hasBack,
      sidesLabel,
      tierLabel,
      unitInr,
      totalInr
    };
  }

  function updateBulkQuote() {
    const p = getCustomPricing();
    const isPlain = p.mode === 'plain' || p.product.plainOnly;
    $('#custom-upload-section').style.opacity = isPlain ? '0.55' : '1';
    $('#bulk-method').disabled = isPlain;

    $('#bulk-qty-display').textContent = p.qty === 1 ? '1 pc' : `${p.qty} pcs`;
    $('#print-sides-label').textContent = p.sidesLabel;
    $('#quote-unit-price').textContent = formatMoney(p.unitInr);
    $('#quote-total-price').textContent = formatMoney(p.totalInr);
    $('#quote-discount-badge').textContent = p.tierLabel;
  }

  function syncCustomMockup(side) {
    const art = state.customStudio[side];
    const imgEl = $(`#${side}-artwork-img`);
    const placeholderEl = $(`#${side}-placeholder`);
    const zoneEl = $(`#${side}-print-zone`);
    const statusEl = $(`#${side}-status-pill`);
    const labelEl = $(`#${side}-upload-label`);
    const clearBtn = $(`#clear-${side}-btn`);
    const controlsEl = $(`#${side}-art-controls`);
    const dropzoneEl = $(`#${side}-upload-box .upload-dropzone`);

    if (side === 'front') {
      zoneEl.className = `print-zone print-zone-front ${art.pos === 'left-chest' ? 'pos-left-chest' : 'pos-center'}`;
    } else {
      // Back side placement is always Center
      zoneEl.className = 'print-zone print-zone-back pos-full';
    }

    if (art.dataUrl) {
      imgEl.src = art.dataUrl;
      imgEl.hidden = false;
      placeholderEl.hidden = true;
      zoneEl.classList.add('has-art');
      statusEl.textContent = 'Ready';
      statusEl.classList.add('ready');
      labelEl.textContent = art.name;
      clearBtn.hidden = false;
      controlsEl.hidden = false;
      dropzoneEl.classList.add('has-file');
    } else {
      imgEl.removeAttribute('src');
      imgEl.hidden = true;
      placeholderEl.hidden = false;
      zoneEl.classList.remove('has-art');
      statusEl.textContent = 'No artwork';
      statusEl.classList.remove('ready');
      labelEl.textContent = `Click or drop ${side} image`;
      clearBtn.hidden = true;
      controlsEl.hidden = true;
      dropzoneEl.classList.remove('has-file');
    }

    updateBulkQuote();
  }

  function processUploadedArt(side, file) {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      showToast('Please upload a PNG, JPG, WebP, or SVG image.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = reader.result;
      if (file.type === 'image/svg+xml') {
        state.customStudio[side].dataUrl = rawDataUrl;
        state.customStudio[side].name = file.name;
        syncCustomMockup(side);
        showToast(`${side === 'front' ? 'Front' : 'Back'} image uploaded`);
        return;
      }

      const img = new Image();
      img.onload = () => {
        const maxDim = 680;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        if (scale < 1) {
          const canvas = document.createElement('canvas');
          canvas.width = Math.round(img.width * scale);
          canvas.height = Math.round(img.height * scale);
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          state.customStudio[side].dataUrl = canvas.toDataURL('image/png');
        } else {
          state.customStudio[side].dataUrl = rawDataUrl;
        }
        state.customStudio[side].name = file.name;
        syncCustomMockup(side);
        showToast(`${side === 'front' ? 'Front' : 'Back'} image uploaded`);
      };
      img.onerror = () => showToast('Could not read that image file.');
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  }

  function clearCustomArt(side) {
    state.customStudio[side].dataUrl = null;
    state.customStudio[side].name = '';
    $(`#upload-${side}-input`).value = '';
    syncCustomMockup(side);
  }

  function addCustomTeeToBag() {
    const p = getCustomPricing();
    if (p.mode === 'customized' && !p.product.plainOnly && !p.hasFront && !p.hasBack) {
      showToast('Upload a front or back image first (or switch to Without Customized).');
      return;
    }

    const size = $('#custom-size-select').value;
    const colorName = state.customStudio.colorName;
    const artParts = [];
    if (p.mode === 'customized') {
      const frontPos = state.customStudio.front.pos === 'left-chest' ? 'Left' : 'Center';
      if (p.hasFront) artParts.push(`Front (${frontPos}): ${state.customStudio.front.name}`);
      if (p.hasBack) artParts.push(`Back (Center): ${state.customStudio.back.name}`);
    }
    const customMeta = artParts.length ? `DTF Printing · ${artParts.join(' · ')}` : 'Without Customized';

    const previewImg =
      (p.mode === 'customized' && (state.customStudio.front.dataUrl || state.customStudio.back.dataUrl)) ||
      COLOR_ASSET_MAP[colorName] ||
      p.product.colors[0].img;

    const key = `custom__${p.product.id}__${colorName}__${size}__${p.mode}__${Date.now()}`;
    state.cart.push({
      key,
      id: p.product.id,
      title: `${p.product.title} (${p.sidesLabel})`,
      gsmLabel: p.product.gsmLabel,
      priceInr: p.unitInr,
      colorName,
      img: previewImg,
      size,
      qty: p.qty,
      customMeta,
      customStudio: {
        mode: p.mode,
        qty: p.qty,
        frontArtDataUrl: p.mode === 'customized' ? state.customStudio.front.dataUrl : null,
        frontArtName: p.mode === 'customized' ? state.customStudio.front.name : '',
        frontPos: state.customStudio.front.pos,
        backArtDataUrl: p.mode === 'customized' ? state.customStudio.back.dataUrl : null,
        backArtName: p.mode === 'customized' ? state.customStudio.back.name : ''
      }
    });

    saveCart();
    renderCart();
    openCartDrawer();
    showToast(`Added ${p.qty} × ${p.product.title} to bag`);
  }

  // Fit Finder
  const SIZE_SPECS = {
    XS: { chest: '20.5"', length: '25.5"', shoulder: '19.5"' },
    S: { chest: '21.5"', length: '26.5"', shoulder: '20.2"' },
    M: { chest: '22.5"', length: '27.5"', shoulder: '21.0"' },
    L: { chest: '23.8"', length: '28.5"', shoulder: '22.0"' },
    XL: { chest: '25.0"', length: '29.5"', shoulder: '23.0"' },
    XXL: { chest: '26.5"', length: '30.5"', shoulder: '24.0"' }
  };

  function updateFitFinder() {
    const heightCm = Number($('#fit-height').value);
    const weightKg = Number($('#fit-weight').value);

    const feet = Math.floor(heightCm / 30.48);
    const inches = Math.round((heightCm % 30.48) / 2.54);
    const lbs = Math.round(weightKg * 2.20462);

    $('#fit-height-val').textContent = `${heightCm} cm (${feet}'${inches}")`;
    $('#fit-weight-val').textContent = `${weightKg} kg (${lbs} lbs)`;

    const sizesOrder = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
    let score = 0;
    if (weightKg >= 96 || heightCm >= 190) score = 4;
    else if (weightKg >= 82 || heightCm >= 182) score = 3;
    else if (weightKg >= 68 || heightCm >= 173) score = 2;
    else if (weightKg >= 56 || heightCm >= 164) score = 1;
    else score = 0;

    if (state.fitStyle === 'tailored') score = Math.max(0, score - 1);
    if (state.fitStyle === 'oversized') score = Math.min(5, score + 1);

    const rec = sizesOrder[score];
    const spec = SIZE_SPECS[rec];

    $('#recommended-size').textContent = rec;
    $('#rec-size-btn-label').textContent = rec;
    $('#rec-chest').textContent = spec.chest;
    $('#rec-length').textContent = spec.length;
    $('#rec-shoulder').textContent = spec.shoulder;

    const notes = {
      tailored: `Clean regular fit in size ${rec} for Round Neck tees, Polos, and VIP Cotton / Polyester Shirts.`,
      boxy: `Balanced oversized boxy drape in size ${rec} (${spec.chest} chest, ${spec.length} length).`,
      oversized: `Relaxed street fit in size ${rec} ideal for 300–320 GSM Hoodies & Sweatshirts.`
    };
    $('#recommended-note').textContent = notes[state.fitStyle];
  }

  // Reviews (Starts at 0; users can submit reviews)
  function populateReviewProducts() {
    const sel = $('#rev-product');
    if (!sel) return;
    sel.innerHTML = PRODUCTS.map((p) => `<option value="${escapeHtml(p.title)}">${escapeHtml(p.title)}</option>`).join('');
  }

  function renderReviews() {
    const count = state.reviews.length;
    const avg =
      count === 0
        ? '0.0'
        : (state.reviews.reduce((sum, r) => sum + Number(r.rating), 0) / count).toFixed(1);

    $('#avg-rating-display').textContent = `${avg} / 5.0`;
    $('#review-count-display').textContent = `from ${count} ${count === 1 ? 'review' : 'reviews'}`;

    const grid = $('#reviews-grid');
    if (count === 0) {
      grid.innerHTML = `
        <div class="reviews-empty-card">
          <strong>0 Reviews Yet</strong>
          <p style="margin:6px 0 0; font-size:0.88rem;">Be the first KSG Menswear customer to review our tees, polos, hoodies, or shirts.</p>
        </div>
      `;
      return;
    }

    grid.innerHTML = state.reviews
      .map((r) => {
        const stars = '★'.repeat(r.rating) + '☆'.repeat(5 - r.rating);
        return `
          <article class="review-card">
            <div class="review-stars" aria-label="${r.rating} out of 5 stars">${stars}</div>
            <p>“${escapeHtml(r.comment)}”</p>
            <div class="review-author">
              <strong>${escapeHtml(r.name)}</strong>
              <span>${escapeHtml(r.product)} · ${escapeHtml(r.date)}</span>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // Account & Forgot Password OTP Modal
  function renderAccountHeader() {
    const acc = getCurrentAccount();
    const trigger = $('#account-trigger-btn');
    const label = $('#header-account-label');
    if (acc) {
      label.textContent = `@${acc.username}`;
      trigger.classList.add('signed-in');
    } else {
      label.textContent = 'Account';
      trigger.classList.remove('signed-in');
    }
  }

  function openAccountModal() {
    const modal = $('#account-modal');
    const acc = getCurrentAccount();

    if (acc) {
      $('#auth-guest-view').hidden = true;
      $('#auth-profile-view').hidden = false;
      $('#profile-username-badge').textContent = `@${acc.username}`;
      $('#profile-name-heading').textContent = acc.name;
      $('#prof-email').value = acc.email;
      $('#prof-address').value = acc.address;
      $('#prof-city').value = acc.city;
      $('#prof-state').value = acc.state || 'TN';
      $('#profile-feedback').textContent = '';
    } else {
      $('#auth-guest-view').hidden = false;
      $('#auth-profile-view').hidden = true;
      showAuthSubView('login');
    }

    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeAccountModal() {
    const modal = $('#account-modal');
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
  }

  function showAuthSubView(view) {
    $('#auth-tabs').hidden = view === 'forgot';
    $('#auth-login-form').hidden = view !== 'login';
    $('#auth-register-form').hidden = view !== 'register';
    $('#auth-forgot-flow').hidden = view !== 'forgot';

    $$('#auth-tabs .tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.authTab === view);
    });

    $('#login-feedback').textContent = '';
    $('#register-feedback').textContent = '';
    $('#forgot-feedback').textContent = '';
  }

  // Event Wiring
  function initEvents() {
    const currSel = $('#currency-select');
    currSel.value = state.currency;
    currSel.addEventListener('change', () => {
      state.currency = currSel.value;
      localStorage.setItem('ts_currency_v2', state.currency);
      syncStaticPrices();
      populateCustomBlankOptions();
      renderCatalog();
      renderCart();
      updateBulkQuote();
    });

    // Shipping region sync (Bag + Checkout)
    function setShippingRegion(region) {
      state.shippingRegion = region === 'OTHER' ? 'OTHER' : 'TN';
      localStorage.setItem('ksg_ship_region', state.shippingRegion);
      renderCart();
    }

    $('#bag-shipping-region').addEventListener('change', (e) => setShippingRegion(e.target.value));
    $('#chk-state').addEventListener('change', (e) => setShippingRegion(e.target.value));

    // Mobile nav
    const menuBtn = $('#mobile-menu-btn');
    const nav = $('#main-nav');
    menuBtn.addEventListener('click', () => {
      const open = nav.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', String(open));
    });
    $$('#main-nav a').forEach((a) =>
      a.addEventListener('click', () => {
        nav.classList.remove('open');
        menuBtn.setAttribute('aria-expanded', 'false');
      })
    );

    // Search drawer
    $('#search-toggle-btn').addEventListener('click', () => {
      const drawer = $('#search-drawer');
      drawer.hidden = !drawer.hidden;
      if (!drawer.hidden) $('#search-input').focus();
    });

    $('#search-input').addEventListener('input', (e) => {
      state.searchQuery = e.target.value;
      renderCatalog();
    });

    $('#search-clear-btn').addEventListener('click', () => {
      state.searchQuery = '';
      $('#search-input').value = '';
      renderCatalog();
    });

    // Account modal & auth events
    $('#account-trigger-btn').addEventListener('click', openAccountModal);
    $('#account-close-btn').addEventListener('click', closeAccountModal);
    $('#account-modal').addEventListener('click', (e) => {
      if (e.target === $('#account-modal')) closeAccountModal();
    });

    $$('#auth-tabs .tab-btn').forEach((tab) => {
      tab.addEventListener('click', () => showAuthSubView(tab.dataset.authTab));
    });

    $('#open-forgot-btn').addEventListener('click', () => {
      state.forgotEmail = '';
      state.pendingOtp = null;
      showAuthSubView('forgot');
      $('#otp-simulated-inbox').hidden = true;
      $('#otp-verify-form').hidden = true;
    });

    $('#back-to-login-btn').addEventListener('click', () => {
      state.forgotEmail = '';
      state.pendingOtp = null;
      showAuthSubView('login');
    });

    $('#auth-register-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#reg-name').value.trim();
      const username = $('#reg-username').value.trim().toLowerCase();
      const email = $('#reg-email').value.trim().toLowerCase();
      const address = $('#reg-address').value.trim();
      const city = $('#reg-city').value.trim();
      const accState = $('#reg-state').value;
      const password = $('#reg-password').value;

      if (sb) {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: {
            data: { username, full_name: name, address, city, state: accState }
          }
        });
        if (error) {
          $('#register-feedback').textContent = error.message;
          $('#register-feedback').style.color = 'var(--accent)';
          return;
        }
        if (data.session && data.user) {
          state.sbUserId = data.user.id;
          state.authUser = await fetchSbProfile(data.user);
          state.currentUser = state.authUser.username;
          setShippingRegion(state.authUser.state || accState);
          e.target.reset();
          renderAccountHeader();
          openAccountModal();
          showToast(`Welcome to KSG Menswear, @${state.authUser.username}!`);
        } else {
          e.target.reset();
          $('#register-feedback').textContent = `Account created! Please check ${email} to confirm your email, then sign in.`;
          $('#register-feedback').style.color = 'var(--forest)';
        }
        return;
      }

      try {
        const data = await apiRequest('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, username, email, address, city, state: accState, password })
        });
        state.authToken = data.token;
        state.authUser = data.user;
        state.currentUser = data.user.username;
        localStorage.setItem('ksg_auth_token', data.token);
        localStorage.setItem('ksg_current_user', data.user.username);
        setShippingRegion(data.user.state || accState);
        e.target.reset();
        renderAccountHeader();
        openAccountModal();
        showToast(`Welcome to KSG Menswear, @${data.user.username}!`);
        return;
      } catch (err) {
        if (!err.isNetwork) {
          $('#register-feedback').textContent = err.message;
          $('#register-feedback').style.color = 'var(--accent)';
          return;
        }
      }

      if (state.accounts.some((a) => a.username === username)) {
        $('#register-feedback').textContent = 'Username already exists. Please choose another.';
        $('#register-feedback').style.color = 'var(--accent)';
        return;
      }
      if (state.accounts.some((a) => a.email === email)) {
        $('#register-feedback').textContent = 'An account with this email already exists.';
        $('#register-feedback').style.color = 'var(--accent)';
        return;
      }

      state.accounts.push({ name, username, email, address, city, state: accState, password });
      state.currentUser = username;
      localStorage.setItem('ksg_current_user', username);
      saveAccounts();

      setShippingRegion(accState);
      renderAccountHeader();
      openAccountModal();
      showToast(`Welcome to KSG Menswear, @${username}!`);
    });

    $('#auth-login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const idVal = $('#login-identifier').value.trim().toLowerCase();
      const pw = $('#login-password').value;

      if (sb) {
        if (!idVal.includes('@')) {
          $('#login-feedback').textContent = 'Please enter your registered email address to sign in.';
          $('#login-feedback').style.color = 'var(--accent)';
          return;
        }
        const { data, error } = await sb.auth.signInWithPassword({ email: idVal, password: pw });
        if (error) {
          $('#login-feedback').textContent = error.message;
          $('#login-feedback').style.color = 'var(--accent)';
          return;
        }
        state.sbUserId = data.user.id;
        state.authUser = await fetchSbProfile(data.user);
        state.currentUser = state.authUser.username;
        setShippingRegion(state.authUser.state || 'TN');
        e.target.reset();
        renderAccountHeader();
        openAccountModal();
        showToast(`Signed in as @${state.authUser.username}`);
        return;
      }

      try {
        const data = await apiRequest('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ identifier: idVal, password: pw })
        });
        state.authToken = data.token;
        state.authUser = data.user;
        state.currentUser = data.user.username;
        localStorage.setItem('ksg_auth_token', data.token);
        localStorage.setItem('ksg_current_user', data.user.username);
        setShippingRegion(data.user.state || 'TN');
        e.target.reset();
        renderAccountHeader();
        openAccountModal();
        showToast(`Signed in as @${data.user.username}`);
        return;
      } catch (err) {
        if (!err.isNetwork) {
          $('#login-feedback').textContent = err.message;
          $('#login-feedback').style.color = 'var(--accent)';
          return;
        }
      }

      const acc = state.accounts.find(
        (a) => (a.username === idVal || a.email === idVal) && a.password === pw
      );
      if (!acc) {
        $('#login-feedback').textContent = 'Invalid username/email or password.';
        $('#login-feedback').style.color = 'var(--accent)';
        return;
      }

      state.currentUser = acc.username;
      localStorage.setItem('ksg_current_user', acc.username);
      setShippingRegion(acc.state || 'TN');
      renderAccountHeader();
      openAccountModal();
      showToast(`Signed in as @${acc.username}`);
    });

    $('#otp-request-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = $('#forgot-email').value.trim().toLowerCase();
      const fb = $('#forgot-feedback');

      if (sb) {
        const { data: emailExists, error: checkErr } = await sb.rpc('check_customer_email_exists', {
          p_email: email
        });
        if (checkErr) {
          fb.textContent = checkErr.message;
          fb.style.color = 'var(--accent)';
          return;
        }
        if (!emailExists) {
          state.forgotEmail = '';
          $('#otp-simulated-inbox').hidden = true;
          $('#otp-verify-form').hidden = true;
          fb.textContent = 'No account found with that email address. Please create an account first.';
          fb.style.color = 'var(--accent)';
          return;
        }
        const { error } = await sb.auth.resetPasswordForEmail(email);
        if (error) {
          fb.textContent = error.message;
          fb.style.color = 'var(--accent)';
          return;
        }
        state.forgotEmail = email;
        const inbox = $('#otp-simulated-inbox');
        inbox.innerHTML = `<strong>Password Reset Sent to ${escapeHtml(email)}:</strong> Check your email for the 6-digit recovery code (or reset link) and enter it below.`;
        inbox.hidden = false;
        $('#otp-verify-form').hidden = false;
        fb.textContent = '';
        return;
      }

      try {
        const data = await apiRequest('/api/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email })
        });
        state.forgotEmail = email;
        const inbox = $('#otp-simulated-inbox');
        inbox.innerHTML = `<strong>Email OTP Sent to ${escapeHtml(email)}:</strong> Your KSG Menswear password reset OTP is <strong>${escapeHtml(data.simulatedOtp)}</strong> (valid 10 mins).`;
        inbox.hidden = false;
        $('#otp-verify-form').hidden = false;
        fb.textContent = '';
        return;
      } catch (err) {
        if (!err.isNetwork) {
          fb.textContent = err.message;
          fb.style.color = 'var(--accent)';
          return;
        }
      }

      const acc = state.accounts.find((a) => a.email === email);
      if (!acc) {
        fb.textContent = 'No account found with that email address. Please create an account first.';
        fb.style.color = 'var(--accent)';
        return;
      }

      const code = String(Math.floor(100000 + Math.random() * 900000));
      state.pendingOtp = {
        email,
        code,
        expiresAt: Date.now() + 10 * 60 * 1000
      };

      const inbox = $('#otp-simulated-inbox');
      inbox.innerHTML = `<strong>Email OTP Sent to ${escapeHtml(email)}:</strong> Your KSG Menswear password reset OTP is <strong>${code}</strong> (valid 10 mins).`;
      inbox.hidden = false;
      $('#otp-verify-form').hidden = false;
      fb.textContent = '';
    });

    $('#otp-verify-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const codeInput = $('#otp-code-input').value.trim();
      const newPw = $('#otp-new-password').value;
      const confirmPw = $('#otp-confirm-password').value;
      const fb = $('#forgot-feedback');

      if (newPw !== confirmPw) {
        fb.textContent = 'Passwords do not match.';
        fb.style.color = 'var(--accent)';
        return;
      }

      if (sb && state.forgotEmail) {
        const { error: verifyErr } = await sb.auth.verifyOtp({
          email: state.forgotEmail,
          token: codeInput,
          type: 'recovery'
        });
        if (verifyErr) {
          fb.textContent = verifyErr.message;
          fb.style.color = 'var(--accent)';
          return;
        }
        const { error: updateErr } = await sb.auth.updateUser({ password: newPw });
        if (updateErr) {
          fb.textContent = updateErr.message;
          fb.style.color = 'var(--accent)';
          return;
        }
        state.forgotEmail = '';
        $('#otp-request-form').reset();
        $('#otp-verify-form').reset();
        showAuthSubView('login');
        $('#login-feedback').textContent = 'Password updated via Email OTP. Please sign in with your new password.';
        $('#login-feedback').style.color = 'var(--forest)';
        return;
      }

      if (state.forgotEmail) {
        try {
          await apiRequest('/api/auth/reset-password', {
            method: 'POST',
            body: JSON.stringify({ email: state.forgotEmail, code: codeInput, newPassword: newPw })
          });
          state.forgotEmail = '';
          $('#otp-request-form').reset();
          $('#otp-verify-form').reset();
          showAuthSubView('login');
          $('#login-feedback').textContent = 'Password updated via Email OTP. Please sign in with your new password.';
          $('#login-feedback').style.color = 'var(--forest)';
          return;
        } catch (err) {
          if (!err.isNetwork) {
            fb.textContent = err.message;
            fb.style.color = 'var(--accent)';
            return;
          }
        }
      }

      if (!state.pendingOtp || Date.now() > state.pendingOtp.expiresAt) {
        fb.textContent = 'OTP expired. Please request a new OTP.';
        fb.style.color = 'var(--accent)';
        return;
      }
      if (codeInput !== state.pendingOtp.code) {
        fb.textContent = 'Incorrect OTP. Please check your email OTP and try again.';
        fb.style.color = 'var(--accent)';
        return;
      }

      const acc = state.accounts.find((a) => a.email === state.pendingOtp.email);
      if (acc) {
        acc.password = newPw;
        saveAccounts();
      }
      state.pendingOtp = null;
      $('#otp-request-form').reset();
      $('#otp-verify-form').reset();
      showAuthSubView('login');
      $('#login-feedback').textContent = 'Password updated via Email OTP. Please sign in with your new password.';
      $('#login-feedback').style.color = 'var(--forest)';
    });

    $('#profile-update-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const acc = getCurrentAccount();
      if (!acc) return;
      const email = $('#prof-email').value.trim().toLowerCase();
      const address = $('#prof-address').value.trim();
      const city = $('#prof-city').value.trim();
      const accState = $('#prof-state').value;

      if (sb && state.sbUserId) {
        const { error } = await sb
          .from('profiles')
          .update({
            email,
            address,
            city,
            state: accState,
            updated_at: new Date().toISOString()
          })
          .eq('id', state.sbUserId);
        if (error) {
          $('#profile-feedback').textContent = error.message;
          $('#profile-feedback').style.color = 'var(--accent)';
          return;
        }
        state.authUser = { ...acc, email, address, city, state: accState };
        setShippingRegion(accState);
        $('#profile-feedback').textContent = 'Saved address & email updated.';
        $('#profile-feedback').style.color = 'var(--forest)';
        return;
      }

      if (state.authToken) {
        try {
          const data = await apiRequest('/api/auth/profile', {
            method: 'PUT',
            body: JSON.stringify({ email, address, city, state: accState })
          });
          state.authUser = data.user;
          setShippingRegion(data.user.state || accState);
          $('#profile-feedback').textContent = 'Saved address & email updated.';
          $('#profile-feedback').style.color = 'var(--forest)';
          return;
        } catch (err) {
          if (!err.isNetwork) {
            $('#profile-feedback').textContent = err.message;
            $('#profile-feedback').style.color = 'var(--accent)';
            return;
          }
        }
      }

      acc.email = email;
      acc.address = address;
      acc.city = city;
      acc.state = accState;
      saveAccounts();
      setShippingRegion(acc.state);
      $('#profile-feedback').textContent = 'Saved address & email updated.';
      $('#profile-feedback').style.color = 'var(--forest)';
    });

    $('#logout-btn').addEventListener('click', async () => {
      if (sb && state.sbUserId) {
        try {
          await sb.auth.signOut();
        } catch (_) {}
      }
      if (state.authToken) {
        try {
          await apiRequest('/api/auth/logout', { method: 'POST' });
        } catch (_) {}
      }
      state.sbUserId = null;
      state.isAdmin = false;
      state.adminOrders = [];
      state.adminQuotes = [];
      state.authToken = null;
      state.authUser = null;
      state.currentUser = null;
      localStorage.removeItem('ksg_auth_token');
      localStorage.removeItem('ksg_current_user');
      renderAccountHeader();
      renderAdminHeader();
      closeAccountModal();
      showToast('Signed out');
    });

    // Hero Quick Add
    $$('.quick-add-hero').forEach((btn) => {
      btn.addEventListener('click', () => {
        addToCart(btn.dataset.productId, 0, 'M', 'plain', 1);
        openCartDrawer();
      });
    });

    // Fabric GSM band filter cards
    $$('.fabric-card').forEach((card) => {
      card.addEventListener('click', () => {
        const band = card.dataset.filterGsm;
        state.gsmBandFilter = state.gsmBandFilter === band ? null : band;
        renderCatalog();
        $('#shop').scrollIntoView({ behavior: 'smooth' });
      });
    });

    // Category tabs
    $$('#category-tabs .tab-btn').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.category = tab.dataset.category;
        $$('#category-tabs .tab-btn').forEach((b) => {
          const active = b === tab;
          b.classList.toggle('active', active);
          b.setAttribute('aria-selected', String(active));
        });
        renderCatalog();
      });
    });

    // Sort & Reset
    $('#sort-select').addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      renderCatalog();
    });
    $('#reset-filters-btn').addEventListener('click', resetFilters);

    // Product grid delegation
    $('#product-grid').addEventListener('click', (e) => {
      const target = e.target.closest('[data-action]');
      if (!target) return;
      const action = target.dataset.action;
      const id = target.dataset.id;

      if (action === 'select-color') {
        state.cardSelections[id].colorIdx = Number(target.dataset.colorIdx);
        renderCatalog();
      } else if (action === 'select-size') {
        state.cardSelections[id].size = target.dataset.size;
        renderCatalog();
      } else if (action === 'select-mode') {
        state.cardSelections[id].mode = target.dataset.mode;
        renderCatalog();
      } else if (action === 'add-to-cart') {
        const sel = state.cardSelections[id];
        if (sel.mode === 'custom') {
          $('#bulk-blank').value = id;
          $('#custom-order-mode').value = 'customized';
          $('#custom-size-select').value = sel.size;
          updateBulkQuote();
          $('#custom-studio').scrollIntoView({ behavior: 'smooth' });
          showToast('Upload your Front & Back images below for DTF customization');
        } else {
          addToCart(id, sel.colorIdx, sel.size, 'plain', 1);
          openCartDrawer();
        }
      } else if (action === 'quick-view') {
        openQuickView(id);
      }
    });

    // Modal & Cart Drawer open/close
    $('#modal-close-btn').addEventListener('click', closeProductModal);
    $('#product-modal').addEventListener('click', (e) => {
      if (e.target === $('#product-modal')) closeProductModal();
    });

    $('#cart-trigger-btn').addEventListener('click', openCartDrawer);
    $('#cart-close-btn').addEventListener('click', closeCartDrawer);
    $('#cart-backdrop').addEventListener('click', (e) => {
      if (e.target === $('#cart-backdrop')) closeCartDrawer();
    });

    // Cart item actions
    $('#cart-items-list').addEventListener('click', (e) => {
      const dec = e.target.closest('[data-cart-dec]');
      const inc = e.target.closest('[data-cart-inc]');
      const rem = e.target.closest('[data-cart-remove]');
      if (dec) updateCartQty(dec.dataset.cartDec, -1);
      else if (inc) updateCartQty(inc.dataset.cartInc, 1);
      else if (rem) removeCartItem(rem.dataset.cartRemove);
    });

    // Checkout
    $('#checkout-btn').addEventListener('click', openCheckoutModal);
    $('#checkout-close-btn').addEventListener('click', closeCheckoutModal);
    $('#checkout-modal').addEventListener('click', (e) => {
      if (e.target === $('#checkout-modal')) closeCheckoutModal();
    });

    $('#checkout-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#chk-name').value.trim();
      const email = $('#chk-email').value.trim();
      const address = $('#chk-address').value.trim();
      const city = $('#chk-city').value.trim();
      const shipRegion = $('#chk-state').value;
      setShippingRegion(shipRegion);

      const totals = getCartTotals();
      let orderNum = `KSG-${Math.floor(100000 + Math.random() * 900000)}`;
      let totalPaid = formatMoney(totals.totalInr);
      let shipLabel = totals.shippingLabel;
      let shipFee = formatMoney(totals.shippingInr);

      if (sb) {
        try {
          const orderItemsPayload = [];
          for (const item of state.cart) {
            let frontArtworkUrl = null;
            let backArtworkUrl = null;
            if (item.customStudio) {
              if (item.customStudio.frontArtDataUrl) {
                frontArtworkUrl = await uploadArtworkToSupabase(item.customStudio.frontArtDataUrl, 'front');
              }
              if (item.customStudio.backArtDataUrl) {
                backArtworkUrl = await uploadArtworkToSupabase(item.customStudio.backArtDataUrl, 'back');
              }
            }
            orderItemsPayload.push({
              id: item.id,
              title: item.title,
              colorName: item.colorName,
              size: item.size,
              qty: item.qty,
              mode: item.customMeta && item.customMeta.includes('DTF') ? 'custom' : 'plain',
              isCustomStudio: Boolean(item.customStudio),
              customMeta: item.customMeta || '',
              frontArtworkUrl,
              backArtworkUrl
            });
          }
          const { data: orderData, error: orderErr } = await sb.rpc('create_ksg_order', {
            p_name: name,
            p_email: email,
            p_address: address,
            p_city: city,
            p_ship_region: shipRegion,
            p_promo_code: '',
            p_items: orderItemsPayload
          });
          if (orderErr) {
            showToast(orderErr.message);
            return;
          }
          if (orderData) {
            orderNum = orderData.order_number;
            totalPaid = formatMoney(orderData.total_inr);
            shipLabel = orderData.shipping_label;
            shipFee = formatMoney(orderData.shipping_inr);
          }
        } catch (err) {
          showToast(err.message || 'Could not place order.');
          return;
        }
      } else {
        try {
          const data = await apiRequest('/api/orders', {
            method: 'POST',
            body: JSON.stringify({
              name,
              email,
              address,
              city,
              shipRegion,
              items: state.cart.map((item) => ({
                id: item.id,
                title: item.title,
                colorName: item.colorName,
                size: item.size,
                qty: item.qty,
                mode: item.customMeta && item.customMeta.includes('DTF') ? 'custom' : 'plain',
                customMeta: item.customMeta,
                customStudio: item.customStudio || null
              }))
            })
          });
          if (data.order) {
            orderNum = data.order.orderNumber;
            totalPaid = formatMoney(data.order.totalInr);
            shipLabel = data.order.shippingLabel;
            shipFee = formatMoney(data.order.shippingInr);
          }
        } catch (err) {
          if (!err.isNetwork) {
            showToast(err.message);
            return;
          }
        }
      }

      state.cart = [];
      localStorage.removeItem('ksg_promo');
      saveCart();
      renderCart();

      $('#checkout-content').innerHTML = `
        <div style="text-align:center; padding: 18px 8px;">
          <span class="mono-tag" style="color:var(--forest);">ORDER CONFIRMED</span>
          <h2 style="margin: 8px 0;">Thank you, ${escapeHtml(name)}!</h2>
          <p style="color: var(--ink-muted); font-size: 0.94rem;">
            Order <strong>${escapeHtml(orderNum)}</strong> (${escapeHtml(totalPaid)}, incl. ${escapeHtml(shipLabel)} shipping ${escapeHtml(shipFee)}) has been logged for delivery to <strong>${escapeHtml(address)}, ${escapeHtml(city)}</strong>. Confirmation sent to <strong>${escapeHtml(email)}</strong>.
          </p>
          <button type="button" class="btn btn-primary" id="done-order-btn" style="margin-top:14px;">Continue Shopping</button>
        </div>
      `;
      $('#done-order-btn').addEventListener('click', () => {
        closeCheckoutModal();
        location.reload();
      });
    });

    // Custom Studio (DTF Printing Only)
    $$('#custom-color-swatches .swatch-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.customStudio.colorHex = btn.dataset.customColor;
        state.customStudio.colorName = btn.dataset.colorName;
        $$('#custom-color-swatches .swatch-btn').forEach((b) => b.classList.toggle('active', b === btn));
        $('#custom-color-label').textContent = btn.dataset.colorName;
        $('#tee-preview-front').style.setProperty('--tee-color', btn.dataset.customColor);
        $('#tee-preview-back').style.setProperty('--tee-color', btn.dataset.customColor);
      });
    });

    ['front', 'back'].forEach((side) => {
      const input = $(`#upload-${side}-input`);
      const dropzone = $(`#${side}-upload-box .upload-dropzone`);
      const posSel = $(`#${side}-pos-select`);

      input.addEventListener('change', (e) => {
        if (e.target.files && e.target.files[0]) processUploadedArt(side, e.target.files[0]);
      });

      dropzone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropzone.classList.add('drag-over');
      });
      dropzone.addEventListener('dragleave', () => {
        dropzone.classList.remove('drag-over');
      });
      dropzone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropzone.classList.remove('drag-over');
        if (e.dataTransfer.files && e.dataTransfer.files[0]) {
          processUploadedArt(side, e.dataTransfer.files[0]);
        }
      });

      $(`#clear-${side}-btn`).addEventListener('click', () => clearCustomArt(side));

      posSel.addEventListener('change', () => {
        state.customStudio[side].pos = posSel.value;
        syncCustomMockup(side);
      });
    });

    $('#add-custom-to-bag-btn').addEventListener('click', addCustomTeeToBag);

    ['#bulk-blank', '#custom-order-mode', '#bulk-method', '#bulk-qty'].forEach((id) => {
      $(id).addEventListener('input', updateBulkQuote);
      $(id).addEventListener('change', updateBulkQuote);
    });

    $('#bulk-quote-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = $('#bulk-email').value.trim();
      const p = getCustomPricing();
      let quoteText = `KSG Menswear quote for ${p.qty} × ${p.product.title} (${p.sidesLabel}) at ${formatMoney(p.totalInr)} sent to ${email}.`;
      if (sb) {
        const { data: qData, error: qErr } = await sb.rpc('create_ksg_quote', {
          p_email: email,
          p_product_id: p.product.id,
          p_mode: p.mode,
          p_sides_label: p.sidesLabel,
          p_qty: p.qty
        });
        if (qErr) {
          $('#bulk-feedback').textContent = qErr.message;
          return;
        }
        if (qData) {
          quoteText = `Saved Quote ${qData.quote_number}: ${qData.qty} × ${qData.product_title} (${qData.sides_label}) at ${formatMoney(qData.total_inr)} for ${qData.email}.`;
        }
        $('#bulk-feedback').textContent = quoteText;
        $('#bulk-email').value = '';
        return;
      }
      try {
        const data = await apiRequest('/api/quotes', {
          method: 'POST',
          body: JSON.stringify({
            email,
            productId: p.product.id,
            mode: p.mode,
            qty: p.qty,
            sidesLabel: p.sidesLabel
          })
        });
        if (data.quote) {
          quoteText = `Saved Quote ${data.quote.quoteId}: ${data.quote.qty} × ${data.quote.productTitle} (${data.quote.sidesLabel}) at ${formatMoney(data.quote.totalInr)} for ${data.quote.email}.`;
        }
      } catch (err) {
        if (!err.isNetwork) {
          $('#bulk-feedback').textContent = err.message;
          return;
        }
      }
      $('#bulk-feedback').textContent = quoteText;
      $('#bulk-email').value = '';
    });

    // Fit Finder
    ['#fit-height', '#fit-weight'].forEach((id) => {
      $(id).addEventListener('input', updateFitFinder);
    });
    $$('#fit-style-pills .pill-choice').forEach((pill) => {
      pill.addEventListener('click', () => {
        state.fitStyle = pill.dataset.fit;
        $$('#fit-style-pills .pill-choice').forEach((p) => p.classList.toggle('active', p === pill));
        updateFitFinder();
      });
    });
    $('#shop-rec-size-btn').addEventListener('click', () => {
      const rec = $('#recommended-size').textContent.trim();
      PRODUCTS.forEach((p) => {
        if (p.sizes.includes(rec)) state.cardSelections[p.id].size = rec;
      });
      renderCatalog();
      showToast(`Selected size ${rec} across KSG Menswear items`);
    });

    localStorage.removeItem('ksg_promo');

    // User Review Submission
    $('#review-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = $('#rev-name').value.trim();
      const rating = Number($('#rev-rating').value);
      const product = $('#rev-product').value;
      const comment = $('#rev-comment').value.trim();
      if (!name || !comment) return;

      if (sb) {
        const displayDate = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
        const { error: revErr } = await sb.from('reviews').insert({
          user_id: state.sbUserId || null,
          reviewer_name: name,
          rating,
          product_title: product,
          comment,
          display_date: displayDate
        });
        if (revErr) {
          showToast(revErr.message);
          return;
        }
        const { data: revRows } = await sb
          .from('reviews')
          .select('reviewer_name, rating, product_title, comment, display_date')
          .order('created_at', { ascending: false })
          .limit(50);
        if (Array.isArray(revRows)) {
          state.reviews = revRows.map(mapDbReview);
          localStorage.setItem('ksg_reviews_v2', JSON.stringify(state.reviews));
          renderReviews();
        }
        e.target.reset();
        showToast('Thank you! Your review has been saved to Supabase.');
        return;
      }

      try {
        const data = await apiRequest('/api/reviews', {
          method: 'POST',
          body: JSON.stringify({ name, rating, product, comment })
        });
        state.reviews = Array.isArray(data.reviews) ? data.reviews : [data.review, ...state.reviews];
        localStorage.setItem('ksg_reviews_v2', JSON.stringify(state.reviews));
        renderReviews();
        e.target.reset();
        showToast('Thank you! Your review has been saved.');
        return;
      } catch (err) {
        if (!err.isNetwork) {
          showToast(err.message);
          return;
        }
      }

      const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      state.reviews.unshift({ name, rating, product, comment, date });
      localStorage.setItem('ksg_reviews_v2', JSON.stringify(state.reviews));
      renderReviews();
      e.target.reset();
      showToast('Thank you! Your review has been posted.');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeProductModal();
        closeCartDrawer();
        closeCheckoutModal();
        closeAccountModal();
        closeAdminModal();
      }
    });

    // Admin Modal & Orders Dashboard
    $('#admin-trigger-btn').addEventListener('click', openAdminModal);
    $('#footer-admin-link').addEventListener('click', openAdminModal);
    $('#admin-close-btn').addEventListener('click', closeAdminModal);
    $('#admin-modal').addEventListener('click', (e) => {
      if (e.target === $('#admin-modal')) closeAdminModal();
    });

    $('#admin-login-form').addEventListener('submit', handleAdminLogin);
    $('#admin-logout-btn').addEventListener('click', handleAdminLogout);
    $('#admin-refresh-btn').addEventListener('click', async () => {
      await loadAdminData();
      showToast('Orders refreshed');
    });

    $$('#admin-view-tabs .tab-btn').forEach((tab) => {
      tab.addEventListener('click', () => {
        state.adminTab = tab.dataset.adminTab;
        $$('#admin-view-tabs .tab-btn').forEach((b) => b.classList.toggle('active', b === tab));
        renderAdminDashboard();
      });
    });

    $('#admin-search-input').addEventListener('input', renderAdminDashboard);
    $('#admin-status-filter').addEventListener('change', renderAdminDashboard);

    $('#admin-orders-list').addEventListener('change', async (e) => {
      const sel = e.target.closest('[data-admin-status-order]');
      if (!sel || !state.isAdmin) return;
      const orderId = sel.dataset.adminStatusId || '';
      const orderNumber = sel.dataset.adminStatusOrder;
      await updateAdminOrderStatus(orderId, orderNumber, sel.value);
    });
  }

  function renderAdminHeader() {
    const btn = $('#admin-trigger-btn');
    const lbl = $('#header-admin-label');
    if (!btn || !lbl) return;
    if (state.isAdmin) {
      btn.classList.add('signed-in');
      lbl.textContent = 'Admin: @kannan';
    } else {
      btn.classList.remove('signed-in');
      lbl.textContent = 'Admin';
    }
  }

  function openAdminModal() {
    const modal = $('#admin-modal');
    if (state.isAdmin) {
      $('#admin-login-view').hidden = true;
      $('#admin-dashboard-view').hidden = false;
      loadAdminData();
    } else {
      $('#admin-login-view').hidden = false;
      $('#admin-dashboard-view').hidden = true;
      $('#admin-login-feedback').textContent = '';
    }
    modal.hidden = false;
    modal.setAttribute('aria-hidden', 'false');
  }

  function closeAdminModal() {
    const modal = $('#admin-modal');
    if (!modal) return;
    modal.hidden = true;
    modal.setAttribute('aria-hidden', 'true');
  }

  function normalizeAdminOrder(o) {
    const items = Array.isArray(o.order_items) ? o.order_items : Array.isArray(o.items) ? o.items : [];
    const cust = o.customer || {};
    return {
      id: o.id || '',
      orderNumber: o.order_number || o.orderNumber || '',
      customerName: o.customer_name || cust.name || '',
      customerEmail: o.customer_email || cust.email || '',
      address: o.address || cust.address || '',
      city: o.city || cust.city || '',
      shippingLabel: o.shipping_label || o.shippingLabel || '',
      promoCode: o.promo_code || o.promoCode || '',
      subtotalInr: Number(o.subtotal_inr ?? o.subtotalInr ?? 0),
      discountInr: Number(o.discount_inr ?? o.discountInr ?? 0),
      shippingInr: Number(o.shipping_inr ?? o.shippingInr ?? 0),
      totalInr: Number(o.total_inr ?? o.totalInr ?? 0),
      status: o.status || 'confirmed',
      createdAt: o.created_at || o.createdAt || '',
      items: items.map((it) => ({
        title: it.title || '',
        colorName: it.color_name || it.colorName || '',
        size: it.size || '',
        qty: Number(it.qty || 1),
        unitInr: Number(it.unit_inr ?? it.unitInr ?? 0),
        lineTotalInr: Number(it.line_total_inr ?? it.lineTotalInr ?? 0),
        customMeta: it.custom_meta || it.customMeta || '',
        frontArtworkUrl: it.front_artwork_url || it.frontArtworkUrl || '',
        backArtworkUrl: it.back_artwork_url || it.backArtworkUrl || ''
      }))
    };
  }

  function normalizeAdminQuote(q) {
    return {
      quoteNumber: q.quote_number || q.quoteId || '',
      email: q.email || '',
      productTitle: (q.products && q.products.title) || q.productTitle || q.product_id || '',
      sidesLabel: q.sides_label || q.sidesLabel || '',
      qty: Number(q.qty || 1),
      unitInr: Number(q.unit_inr ?? q.unitInr ?? 0),
      totalInr: Number(q.total_inr ?? q.totalInr ?? 0),
      tierLabel: q.tier_label || q.tierLabel || '',
      createdAt: q.created_at || q.createdAt || ''
    };
  }

  const ADMIN_EMAIL = 'kannan@ksgmenswear.com';

  function isStrictAdminUser(user) {
    if (!user) return false;
    const email = (user.email || '').trim().toLowerCase();
    const role = (user.app_metadata && user.app_metadata.role) || user.role;
    return email === ADMIN_EMAIL && role === 'admin';
  }

  async function handleAdminLogin(e) {
    e.preventDefault();
    const rawUser = $('#admin-username-input').value.trim().toLowerCase();
    const password = $('#admin-password-input').value;
    const fb = $('#admin-login-feedback');
    fb.textContent = '';

    const loginEmail = rawUser === 'kannan' ? ADMIN_EMAIL : rawUser;
    if (loginEmail !== ADMIN_EMAIL) {
      fb.textContent = `Access denied: Only ${ADMIN_EMAIL} can access the admin panel.`;
      fb.style.color = 'var(--accent)';
      return;
    }

    if (sb) {
      const { data, error } = await sb.auth.signInWithPassword({ email: loginEmail, password });
      if (error || !data.user) {
        fb.textContent = (error && error.message) || 'Invalid admin credentials.';
        fb.style.color = 'var(--accent)';
        return;
      }
      if (!isStrictAdminUser(data.user)) {
        await sb.auth.signOut();
        state.isAdmin = false;
        state.sbUserId = null;
        state.authUser = null;
        state.currentUser = null;
        renderAccountHeader();
        renderAdminHeader();
        fb.textContent = `Access denied: Only ${ADMIN_EMAIL} can access the admin panel.`;
        fb.style.color = 'var(--accent)';
        return;
      }
      state.isAdmin = true;
      state.sbUserId = data.user.id;
      state.authUser = await fetchSbProfile(data.user);
      state.currentUser = state.authUser.username;
      e.target.reset();
      renderAccountHeader();
      renderAdminHeader();
      openAdminModal();
      showToast('Signed in to Admin Dashboard');
      return;
    }

    try {
      const data = await apiRequest('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: loginEmail, password })
      });
      if (!isStrictAdminUser(data.user)) {
        fb.textContent = `Access denied: Only ${ADMIN_EMAIL} can access the admin panel.`;
        fb.style.color = 'var(--accent)';
        return;
      }
      state.isAdmin = true;
      state.authToken = data.token;
      state.authUser = data.user;
      state.currentUser = data.user.username;
      localStorage.setItem('ksg_auth_token', data.token);
      localStorage.setItem('ksg_current_user', data.user.username);
      e.target.reset();
      renderAccountHeader();
      renderAdminHeader();
      openAdminModal();
      showToast('Signed in to Admin Dashboard');
    } catch (err) {
      fb.textContent = err.isNetwork
        ? 'Admin login requires an active Supabase or local backend connection.'
        : err.message;
      fb.style.color = 'var(--accent)';
    }
  }

  async function handleAdminLogout() {
    if (sb) {
      try {
        await sb.auth.signOut();
      } catch (_) {}
    }
    if (state.authToken) {
      try {
        await apiRequest('/api/auth/logout', { method: 'POST' });
      } catch (_) {}
    }
    state.isAdmin = false;
    state.adminOrders = [];
    state.adminQuotes = [];
    state.sbUserId = null;
    state.authToken = null;
    state.authUser = null;
    state.currentUser = null;
    localStorage.removeItem('ksg_auth_token');
    localStorage.removeItem('ksg_current_user');
    renderAccountHeader();
    renderAdminHeader();
    openAdminModal();
    showToast('Signed out of Admin');
  }

  async function loadAdminData() {
    if (!state.isAdmin) return;
    if (sb) {
      const [{ data: ordersData, error: ordersErr }, { data: quotesData, error: quotesErr }] = await Promise.all([
        sb.from('orders').select('*, order_items(*)').order('created_at', { ascending: false }),
        sb.from('bulk_quotes').select('*, products(title)').order('created_at', { ascending: false })
      ]);
      if (ordersErr || quotesErr) {
        showToast((ordersErr && ordersErr.message) || (quotesErr && quotesErr.message) || 'Could not load admin orders.');
        return;
      }
      state.adminOrders = Array.isArray(ordersData) ? ordersData.map(normalizeAdminOrder) : [];
      state.adminQuotes = Array.isArray(quotesData) ? quotesData.map(normalizeAdminQuote) : [];
      renderAdminDashboard();
      return;
    }

    try {
      const data = await apiRequest('/api/admin/orders');
      state.adminOrders = Array.isArray(data.orders) ? data.orders.map(normalizeAdminOrder) : [];
      state.adminQuotes = Array.isArray(data.quotes) ? data.quotes.map(normalizeAdminQuote) : [];
      renderAdminDashboard();
    } catch (err) {
      showToast(err.message || 'Could not load admin orders.');
    }
  }

  async function updateAdminOrderStatus(orderId, orderNumber, newStatus) {
    if (!state.isAdmin) return;
    if (sb && orderId) {
      const { error } = await sb.from('orders').update({ status: newStatus }).eq('id', orderId);
      if (error) {
        showToast(error.message);
        return;
      }
    } else {
      try {
        await apiRequest('/api/admin/orders/status', {
          method: 'PUT',
          body: JSON.stringify({ orderNumber, status: newStatus })
        });
      } catch (err) {
        showToast(err.message);
        return;
      }
    }
    const target = state.adminOrders.find((o) => o.orderNumber === orderNumber);
    if (target) target.status = newStatus;
    showToast(`${orderNumber} marked ${newStatus}`);
  }

  function renderAdminDashboard() {
    if (!state.isAdmin) return;
    const totalRevenue = state.adminOrders.reduce((s, o) => s + o.totalInr, 0);
    const customItemsCount = state.adminOrders.reduce(
      (s, o) => s + o.items.filter((it) => (it.customMeta || '').toLowerCase().includes('dtf') || it.frontArtworkUrl || it.backArtworkUrl).length,
      0
    );

    $('#admin-kpi-orders').textContent = state.adminOrders.length;
    $('#admin-kpi-revenue').textContent = formatMoney(totalRevenue);
    $('#admin-kpi-custom').textContent = customItemsCount;
    $('#admin-kpi-quotes').textContent = state.adminQuotes.length;

    const ordersList = $('#admin-orders-list');
    const quotesList = $('#admin-quotes-list');
    const showQuotes = state.adminTab === 'quotes';
    ordersList.hidden = showQuotes;
    quotesList.hidden = !showQuotes;
    $('#admin-status-filter').hidden = showQuotes;

    const query = ($('#admin-search-input').value || '').trim().toLowerCase();
    const statusFilter = $('#admin-status-filter').value;

    if (showQuotes) {
      const filteredQuotes = state.adminQuotes.filter((q) => {
        if (!query) return true;
        return (
          q.quoteNumber.toLowerCase().includes(query) ||
          q.email.toLowerCase().includes(query) ||
          q.productTitle.toLowerCase().includes(query)
        );
      });
      if (filteredQuotes.length === 0) {
        quotesList.innerHTML = '<div class="admin-empty-box">No bulk quotes recorded yet.</div>';
        return;
      }
      quotesList.innerHTML = filteredQuotes
        .map((q) => {
          const dt = q.createdAt ? new Date(q.createdAt).toLocaleString('en-IN') : '';
          return `
            <article class="admin-order-card">
              <div class="admin-order-top">
                <div>
                  <span class="mono-tag">${escapeHtml(q.quoteNumber)} · ${escapeHtml(dt)}</span>
                  <h3 style="margin:4px 0 0;">${escapeHtml(q.productTitle)}</h3>
                  <div class="admin-order-customer">Customer Email: <strong>${escapeHtml(q.email)}</strong></div>
                </div>
                <div style="text-align:right;">
                  <strong>${formatMoney(q.totalInr)}</strong>
                  <div class="admin-order-customer">${q.qty} pcs · ${escapeHtml(q.sidesLabel)} (${escapeHtml(q.tierLabel)})</div>
                </div>
              </div>
            </article>
          `;
        })
        .join('');
      return;
    }

    const filteredOrders = state.adminOrders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!query) return true;
      const hay = [
        o.orderNumber,
        o.customerName,
        o.customerEmail,
        o.address,
        o.city,
        ...o.items.map((it) => `${it.title} ${it.colorName} ${it.size} ${it.customMeta}`)
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(query);
    });

    if (filteredOrders.length === 0) {
      ordersList.innerHTML = '<div class="admin-empty-box">No orders match your filter yet.</div>';
      return;
    }

    ordersList.innerHTML = filteredOrders
      .map((o) => {
        const dt = o.createdAt ? new Date(o.createdAt).toLocaleString('en-IN') : '';
        const itemsHtml = o.items
          .map((it) => {
            const isCustom =
              (it.customMeta || '').toLowerCase().includes('dtf') || Boolean(it.frontArtworkUrl) || Boolean(it.backArtworkUrl);
            const artHtml =
              it.frontArtworkUrl || it.backArtworkUrl
                ? `<div class="admin-art-links">
                    ${
                      it.frontArtworkUrl
                        ? `<a class="admin-art-thumb" href="${escapeHtml(it.frontArtworkUrl)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(it.frontArtworkUrl)}" alt="Front Artwork" />Front Artwork</a>`
                        : ''
                    }
                    ${
                      it.backArtworkUrl
                        ? `<a class="admin-art-thumb" href="${escapeHtml(it.backArtworkUrl)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(it.backArtworkUrl)}" alt="Back Artwork" />Back Artwork</a>`
                        : ''
                    }
                  </div>`
                : '';

            return `
              <div class="admin-order-item-row">
                <div>
                  <strong>${escapeHtml(it.title)}</strong>
                  <div class="admin-order-customer">
                    Color: ${escapeHtml(it.colorName || 'Default')} · Size: <strong>${escapeHtml(it.size)}</strong> · Qty: <strong>${it.qty}</strong>
                  </div>
                  <span class="admin-custom-pill ${isCustom ? 'is-custom' : 'is-plain'}">
                    ${escapeHtml(it.customMeta || (isCustom ? 'DTF Customized' : 'Without Customized'))}
                  </span>
                  ${artHtml}
                </div>
                <div style="text-align:right; font-size:0.88rem;">
                  <strong>${formatMoney(it.lineTotalInr)}</strong>
                  <div class="admin-order-customer">${formatMoney(it.unitInr)} / pc</div>
                </div>
              </div>
            `;
          })
          .join('');

        return `
          <article class="admin-order-card">
            <div class="admin-order-top">
              <div>
                <span class="mono-tag">${escapeHtml(o.orderNumber)} · ${escapeHtml(dt)}</span>
                <h3 style="margin:4px 0 0;">${escapeHtml(o.customerName)}</h3>
                <div class="admin-order-customer">
                  ${escapeHtml(o.customerEmail)} · ${escapeHtml(o.address)}, ${escapeHtml(o.city)} (${escapeHtml(o.shippingLabel)})
                </div>
              </div>
              <div class="admin-order-status-wrap">
                <div style="text-align:right;">
                  <strong>${formatMoney(o.totalInr)}</strong>
                  <div class="admin-order-customer">
                    ${o.promoCode ? `Promo ${escapeHtml(o.promoCode)} (-${formatMoney(o.discountInr)}) · ` : ''}Ship ${formatMoney(o.shippingInr)}
                  </div>
                </div>
                <select class="admin-status-select" data-admin-status-id="${escapeHtml(o.id)}" data-admin-status-order="${escapeHtml(o.orderNumber)}" aria-label="Order status for ${escapeHtml(o.orderNumber)}">
                  <option value="confirmed" ${o.status === 'confirmed' ? 'selected' : ''}>Confirmed</option>
                  <option value="processing" ${o.status === 'processing' ? 'selected' : ''}>Processing</option>
                  <option value="shipped" ${o.status === 'shipped' ? 'selected' : ''}>Shipped</option>
                  <option value="delivered" ${o.status === 'delivered' ? 'selected' : ''}>Delivered</option>
                </select>
              </div>
            </div>
            <div class="admin-order-items">${itemsHtml}</div>
          </article>
        `;
      })
      .join('');
  }

  async function hydrateFromBackend() {
    if (sb) {
      try {
        const [{ data: prodRows }, { data: revRows }, { data: sessionData }] = await Promise.all([
          sb.from('products').select('*').order('sort_order', { ascending: true }),
          sb.from('reviews').select('reviewer_name, rating, product_title, comment, display_date').order('created_at', { ascending: false }).limit(50),
          sb.auth.getSession()
        ]);
        if (Array.isArray(prodRows) && prodRows.length > 0) {
          PRODUCTS = prodRows.map(mapDbProduct);
          syncCardSelections();
          populateCustomBlankOptions();
          populateReviewProducts();
          renderCatalog();
          updateBulkQuote();
        }
        if (Array.isArray(revRows)) {
          state.reviews = revRows.map(mapDbReview);
          renderReviews();
        }
        if (sessionData && sessionData.session && sessionData.session.user) {
          state.sbUserId = sessionData.session.user.id;
          state.isAdmin = isStrictAdminUser(sessionData.session.user);
          state.authUser = await fetchSbProfile(sessionData.session.user);
          state.currentUser = state.authUser.username;
          renderAccountHeader();
          renderAdminHeader();
        }
        state.backendOnline = true;
        return;
      } catch (_) {
        // Fall back to local backend / static data
      }
    }

    try {
      const [products, reviews] = await Promise.all([
        apiRequest('/api/products'),
        apiRequest('/api/reviews')
      ]);
      if (Array.isArray(products) && products.length > 0) {
        PRODUCTS = products;
        syncCardSelections();
        populateCustomBlankOptions();
        populateReviewProducts();
        renderCatalog();
        updateBulkQuote();
      }
      if (Array.isArray(reviews)) {
        state.reviews = reviews;
        renderReviews();
      }
      if (state.authToken) {
        try {
          const me = await apiRequest('/api/auth/me');
          if (me.user) {
            state.authUser = me.user;
            state.currentUser = me.user.username;
            state.isAdmin = isStrictAdminUser(me.user);
            renderAccountHeader();
            renderAdminHeader();
          }
        } catch (_) {
          state.authToken = null;
          state.authUser = null;
          localStorage.removeItem('ksg_auth_token');
        }
      }
    } catch (_) {
      // Offline / static-host fallback already rendered
    }
  }

  // Boot
  syncStaticPrices();
  populateCustomBlankOptions();
  populateReviewProducts();
  renderAccountHeader();
  renderAdminHeader();
  renderCatalog();
  renderCart();
  renderReviews();
  updateBulkQuote();
  updateFitFinder();
  initEvents();
  hydrateFromBackend();
})();
