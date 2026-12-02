(() => {
  const CONFIG = window.HAKI_CONFIG || {};
  const ALL_PRODUCTS = (window.HAKI_PRODUCTOS || []).filter(p => p.borrador !== true);
  const hasStock = p => ['S','M','L','XL'].some(size => !!p?.tallas?.[size]);
  const COLLECTIONS = window.hakiCollections(CONFIG);

  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];

  const freshImage = (url, size=800) => window.hakiImage(url,size);
  let detailCode = null;
  let lastListingHash = '#top';
  const listingPositions = new Map();
  const renderedLists = new WeakMap();
  const listingNodes = new Map();
  const isIOS = window.hakiIOSWebKit === true;
  const listingSections = ['homeHero', 'novedades', 'collectionsSection', 'latestSection', 'hakiInstagramSection', 'catalogo'];
  let iosListing = null;
  let iosCategory = null;
  let iosHome = null;
  const iosCategoryViews = new Map();
  let routedHash = null;
  let routedEntry = null;
  let entrySequence = 0;
  const navigationSession = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const isCategoryHash = hash => /^#(?:coleccion|categoria)\//.test(hash || '');
  const isCatalogHash = hash => /^#(?:stock$|nuevo-drop$|producto\/|coleccion\/|categoria\/|top$|catalogo$|novedades$|collectionsSection$)/.test(hash || '');

  function navigationEntry() {
    const hash = location.hash || '#top';
    let entry = history.state?.hakiNavigation;
    if (!entry || entry.hash !== hash) {
      entry = { key: `${navigationSession}-${++entrySequence}`, hash };
      history.replaceState({ ...history.state, hakiNavigation: entry }, '', location.href);
    }
    return entry;
  }

  function rememberListing() {
    if (detailCode || !routedEntry) return;
    listingPositions.set(routedEntry, {
      y: iosCategory ? iosCategory.scrollTop : window.scrollY, query: state.query,
      category: state.category, collection: state.collection, newDrop: state.newDrop
    });
  }

  // One owner on every device: native restoration must not race the router.
  history.scrollRestoration = 'manual';

  const state = {
    query: '',
    newDrop: false,
    category: 'Todos',
    collection: null,
    allStock: false,
    offFilter: 0,
    homeOff: 0,
    selected: {},
    cart: loadCart()
  };

  const els = {
    products: $('#products'),
    count: $('#productCount'),
    search: $('#searchInput'),
    notice: $('#resultNotice'),
    openCart: $('#openCart'),
    closeCart: $('#closeCart'),
    drawer: $('#cartDrawer'),
    overlay: $('#overlay'),
    cartCount: $('#cartCount'),
    cartItems: $('#cartItems'),
    cartEmpty: $('#cartEmpty'),
    total: $('#cartTotal'),
    form: $('#quoteForm'),
    igQuote: $('#instagramQuote'),
    toast: $('#toast')
  };

  function esc(value = '') {
    return String(value).replace(
      /[&<>'"]/g,
      c =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          "'": '&#39;',
          '"': '&quot;'
        })[c]
    );
  }

  function money(n) {
    const symbol = String(CONFIG.moneda || '').trim();
    return `${/^[\p{Sc}\p{L}.]{1,5}$/u.test(symbol) ? symbol : '$'}${Number(n).toFixed(2)}`;
  }

  // Price with the store discount: the new price, then the old one struck
  // through in red.
  function priceHtml(p) {
    return p?.precioOriginal > p?.precio
      ? `<span class="haki-new-price">${money(p.precio)}</span> <s class="haki-old-price">${money(p.precioOriginal)}</s>`
      : money(p?.precio || 0);
  }
  // "30% OFF" on the photo of a discounted garment.
  function offBadge(p) {
    const percent = Number(p?.descuentoAplicado);
    return p?.precioOriginal > p?.precio && percent > 0 ? `<span class="haki-off-badge">${percent}% OFF</span>` : '';
  }

  // "Código de descuento" (optional): checked by the server; a valid code
  // makes the encomienda shipping ($1 per garment) free.
  const DISCOUNT_KEY = 'haki_discount_code';
  const discount = { code: '', valid: false, checking: '', typed: '' };
  function unitPrice(p) {
    return Number(p?.precio) || 0;
  }
  function totalsNow() {
    const t = window.hakiTotals(cartTotal(), itemCount(), CONFIG);
    return discount.valid && state.cart.length
      ? { ...t, shipping: 0, total: t.subtotal, free: true, remaining: 0, progress: 100 }
      : t;
  }

  function normalize(s = '') {
    return s
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();
  }

  function fallbackFor(p) {
    return p.imagenRespaldo || 'images/producto.svg';
  }

  function saveCart() {
    try { localStorage.setItem('haki_cart_v1', JSON.stringify(state.cart)); } catch {}
  }

  function loadCart() {
    try {
      const cart = JSON.parse(localStorage.getItem('haki_cart_v1')); return Array.isArray(cart) ? cart.filter(i=>i&&Number.isInteger(i.cantidad)&&i.cantidad>0) : [];
    } catch {
      return [];
    }
  }

  function productByCode(code) {
    return ALL_PRODUCTS.find(p => p.codigo === code);
  }

  const ANALYTICS_CURRENCY = 'USD';
  let checkoutStartedSignature = '';

  function analyticsItem(p, quantity = 1, size = '') {
    if (!p) return null;
    const item = {
      item_id: String(p.codigo || ''),
      item_name: String(p.nombre || p.codigo || 'Prenda'),
      item_category: String(p.categoria || ''),
      price: Number(p.precio) || 0,
      quantity: Number(quantity) || 1
    };
    if (size) item.item_variant = String(size);
    return item;
  }

  function analyticsCartItems() {
    return state.cart
      .map(i => analyticsItem(productByCode(i.codigo), i.cantidad, i.talla))
      .filter(Boolean);
  }

  function analyticsCartSignature() {
    return state.cart
      .map(i => `${i.codigo}:${i.talla}:${i.cantidad}`)
      .sort()
      .join('|');
  }

  function trackAnalytics(eventName, params = {}) {
    if (window.HAKI_ANALYTICS_CONSENT !== true || typeof window.gtag !== 'function') return;
    try { window.gtag('event', eventName, params); } catch {}
  }

  function analyticsCartValue() {
    try {
      const totals = totalsNow();
      return Number(totals?.total) || Number(cartTotal()) || 0;
    } catch {
      return Number(cartTotal()) || 0;
    }
  }

  function trackQuote(channel) {
    const params = {
      currency: ANALYTICS_CURRENCY,
      value: analyticsCartValue(),
      method: channel,
      item_count: itemCount(),
      items: analyticsCartItems()
    };
    trackAnalytics('generate_lead', params);
    trackAnalytics(channel === 'instagram' ? 'quote_instagram' : 'quote_whatsapp', params);
  }

  const coverViewport = matchMedia('(max-width:800px)');
  function applyCoverImage() {
    const hero = $('#heroImage');
    if (!hero) return;
    if (window.HAKI_COVER_WAITING_LIVE) {
      hero.removeAttribute('src');
      hero.removeAttribute('srcset');
      hero.style.visibility = 'hidden';
      return;
    }
    if (window.HAKI_COVER) {
      window.HAKI_COVER.paint(hero, CONFIG);
      return;
    }
    const desktop = CONFIG.portadaOriginal || CONFIG.portadaDesktop || CONFIG.portada || CONFIG.portadaRespaldo || 'images/hero-fallback.svg';
    const mobile = coverViewport.matches && String(CONFIG.portadaMovil || '').trim();
    const versioned = (source, revision) => {
      const url = new URL(source, new URL('/', location.href));
      if (revision && !/^(data:|blob:)/i.test(url.protocol)) url.searchParams.set('v', revision);
      return window.HAKI_MEDIA?.original(url.href) || url.href;
    };
    const source = versioned(mobile || desktop, mobile ? CONFIG.portadaMovilRevision : CONFIG.portadaRevision);
    hero.removeAttribute('srcset');
    hero.removeAttribute('sizes');
    if (hero.getAttribute('src') !== source) hero.src = source;
    hero.fetchPriority = 'high';
    hero.decoding = 'async';
    hero.style.visibility = '';
    hero.onerror = () => {
      hero.onerror = null;
      hero.src = versioned(mobile ? desktop : CONFIG.portadaRespaldo || 'images/hero-fallback.svg', CONFIG.portadaRevision);
    };
  }
  coverViewport.addEventListener('change', applyCoverImage);

  function applyConfig() {
    applyExperience();
    $('#announcementText').textContent =
      CONFIG.anuncio || 'HECHO PARA TU SIGUIENTE NIVEL';

    $('#countryText').textContent =
      CONFIG.pais || 'HAKI · EL SALVADOR';

    const coverTitle = $('#heroTitle');
    if (coverTitle) {
      coverTitle.replaceChildren();
      coverTitle.hidden = true;
      coverTitle.setAttribute('aria-hidden', 'true');
    }
    const coverDescription = $('#heroDescription');
    if (coverDescription) {
      coverDescription.textContent = '';
      coverDescription.hidden = true;
      coverDescription.setAttribute('aria-hidden', 'true');
    }

    applyCoverImage();

    const ig = window.hakiInstagramProfileUrl(CONFIG);

    $('#instagramHeader').href = ig;
    $('#instagramFooter').href = ig;
    $('#whatsappFooter').href = `https://wa.me/${String(CONFIG.whatsapp || '').replace(/\D/g, '')}`;
    [['facebookFooter', CONFIG.facebook], ['tiktokFooter', CONFIG.tiktok]].forEach(([id, url]) => {
      const link = document.getElementById(id);
      try { const parsed = new URL(url); if (!['https:', 'http:'].includes(parsed.protocol)) return; link.href = parsed.href; link.hidden = false; } catch {}
    });

    $('#year').textContent = new Date().getFullYear();
    $('#collectionsTitle').textContent = '¿Qué buscas?';

    // The editable mark belongs to the cover, not the header or footer.
    const customBrandIcon = String(CONFIG.iconoHaki || '').trim();
    const heroTitle = $('#heroTitle');
    if (customBrandIcon && heroTitle) {
      const frame = document.createElement('span');
      frame.className = 'hero-brand-icon';
      frame.style.cssText = 'display:block;position:relative;overflow:hidden;height:clamp(112px,15svh,142px);width:97px;max-width:100%';
      const mark = document.createElement('img');
      mark.alt = CONFIG.marca || 'HAKI';
      mark.crossOrigin = 'anonymous';
      mark.style.cssText = 'display:block;width:100%;height:100%;object-fit:contain;object-position:left center;max-width:none';
      // Measure alpha only to frame the visible symbol; keep the original file.
      mark.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const scale = Math.min(1, 512 / Math.max(mark.naturalWidth, mark.naturalHeight));
          canvas.width = Math.max(1, Math.round(mark.naturalWidth * scale));
          canvas.height = Math.max(1, Math.round(mark.naturalHeight * scale));
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(mark, 0, 0, canvas.width, canvas.height);
          const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
          let left = canvas.width, top = canvas.height, right = -1, bottom = -1;
          for (let y = 0; y < canvas.height; y++) {
            for (let x = 0; x < canvas.width; x++) {
              if (pixels[(y * canvas.width + x) * 4 + 3] < 16) continue;
              left = Math.min(left, x); right = Math.max(right, x);
              top = Math.min(top, y); bottom = Math.max(bottom, y);
            }
          }
          if (right < left || bottom < top) return;
          const width = right - left + 1, height = bottom - top + 1;
          frame.style.width = `calc(clamp(112px,15svh,142px) * ${width / height})`;
          mark.style.cssText = `position:absolute;display:block;max-width:none;width:${canvas.width / width * 100}%;height:${canvas.height / height * 100}%;left:${-left / width * 100}%;top:${-top / height * 100}%`;
        } catch {
          // Cross-origin providers without CORS still display within the larger frame.
        }
      };
      mark.onerror = () => { heroTitle.textContent = CONFIG.frase || 'HAKI'; };
      mark.src = freshImage(customBrandIcon, 640);
      frame.append(mark);
      heroTitle.replaceChildren(frame);
    }

    const video = $('#heroVideo');
    const isVideo = CONFIG.tipoPortada === 'video' && CONFIG.videoPortada;
    if (isVideo) {
      video.src = freshImage(CONFIG.videoPortada);
      video.muted = true;
      video.hidden = false;
      $('#toggleHeroVideo').hidden = false;
      const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) { video.autoplay = false; video.pause(); }
      else video.play().catch(() => {});
      const syncVideoButton = () => {
        $('#toggleHeroVideo').textContent = video.paused ? '▶' : 'Ⅱ';
        $('#toggleHeroVideo').setAttribute('aria-label', video.paused ? 'Reproducir video de portada' : 'Pausar video de portada');
      };
      video.addEventListener('play', syncVideoButton);
      video.addEventListener('pause', syncVideoButton);
      video.addEventListener('error', () => { video.hidden = true; $('#toggleHeroVideo').hidden = true; });
      $('#toggleHeroVideo').addEventListener('click', () => { if (video.paused) video.play().catch(() => {}); else video.pause(); });
      syncVideoButton();
    }
  }

  function dropCodes() {
    return window.hakiDropProducts(CONFIG, ALL_PRODUCTS).map(p => String(p.codigo));
  }
  function visibleProducts() {
    const q = normalize(state.query.trim());

    const source = state.newDrop ? window.hakiDropProducts(CONFIG, ALL_PRODUCTS) : ALL_PRODUCTS;
    return source.filter(
      p =>
        hasStock(p) &&
        (state.category === 'Todos' ||
          normalize(p.categoria || '') === normalize(state.category)) &&
        (!state.collection || inCollection(p, state.collection)) &&
        (!state.allStock || !state.offFilter || Number(p.descuentoAplicado) === state.offFilter) &&
        (!q ||
          normalize(
            `${p.codigo} ${p.nombre} ${p.categoria}`
          ).includes(q))
    );
  }

  function inCollection(p, collection) {
    if (Array.isArray(p.colecciones)) return p.colecciones.includes(collection.id);
    return normalize(p.categoria || '') === normalize(collection.categoria || collection.nombre);
  }

  const SIZE_GUIDES = {
    compression: {
      label: 'COMPRESIÓN',
      description: 'Medidas para camisetas de compresión y centros.',
      headers: ['Talla USA', 'Pecho (cm)', 'Hombro (cm)', 'Largo (cm)'],
      rows: [
        ['S', '84–88', '39', '60'],
        ['M', '88–92', '40', '61'],
        ['L', '89–105', '41', '62'],
        ['XL', '93–112', '43', '64']
      ]
    },
    oversized: {
      label: 'OVERSIZED',
      description: 'Medidas de camisas oversized según la tabla proporcionada.',
      headers: ['Talla', 'Hombro (cm)', 'Pecho (cm)', 'Largo (cm)', 'Manga (cm)'],
      rows: [
        ['M', '49', '51', '70', '20'],
        ['L', '51', '53', '72', '20'],
        ['XL', '53', '55', '74', '22'],
        ['XXL', '55', '57', '76', '22'],
        ['XXXL', '57', '59', '78', '24']
      ]
    },
    pants: {
      label: 'PANTS',
      description: 'Medidas de pants según la tabla proporcionada.',
      headers: ['Talla', 'Cintura (in)', 'Entrepierna (in)', 'Largo (in)'],
      rows: [
        ['S', '30', '27.9', '40'],
        ['M', '32', '28.5', '41'],
        ['L', '34', '29.1', '42'],
        ['XL', '36', '29.8', '43'],
        ['XXL', '38', '30.4', '44']
      ]
    },
    shorts: {
      label: 'SHORTS',
      description: 'Referencia genérica para shorts de hombre.',
      headers: ['Talla', 'Cintura (cm)', 'Cadera (cm)'],
      rows: [
        ['S', '73–81', '88–96'],
        ['M', '81–89', '96–104'],
        ['L', '89–97', '104–112'],
        ['XL', '97–109', '112–120']
      ],
      note: 'Las medidas de shorts son una referencia genérica; el ajuste puede variar según el modelo.'
    }
  };

  function productSizeGuideType(p) {
    if (Object.hasOwn(SIZE_GUIDES, p?.tipoGuiaTallas)) return p.tipoGuiaTallas;
    const ownCategory = normalize(p?.categoria || '');
    const linkedCollections = (p?.colecciones || [])
      .map(id => COLLECTIONS.find(collection => collection.id === id))
      .filter(Boolean);
    const collectionNames = normalize(linkedCollections.map(collection => collection.nombre || '').join(' '));
    const collectionCategories = normalize(linkedCollections.map(collection => collection.categoria || '').join(' '));

    // La categoría visual manda para Oversized; Pants y Shorts se separan por
    // la categoría propia de cada producto cuando comparten la misma colección.
    if (/oversized|oversize/.test(collectionNames)) return 'oversized';
    if (/oversized|oversize/.test(ownCategory)) return 'oversized';
    if (/short|calzoneta|bermuda/.test(ownCategory)) return 'shorts';
    if (/pants|pant|jogger|pantalon/.test(ownCategory)) return 'pants';

    const hasShorts = /short|calzoneta|bermuda/.test(collectionNames);
    const hasPants = /pants|pant|jogger|pantalon/.test(collectionNames);
    if (hasShorts && !hasPants) return 'shorts';
    if (hasPants && !hasShorts) return 'pants';

    if (/compresion|camiseta|centro|camisa/.test(collectionNames)) return 'compression';
    if (/compresion|camiseta|centro|camisa|top/.test(ownCategory)) return 'compression';

    if (/short|calzoneta|bermuda/.test(collectionCategories)) return 'shorts';
    if (/pants|pant|jogger|pantalon/.test(collectionCategories)) return 'pants';
    if (/compresion|camiseta|centro|camisa|top/.test(collectionCategories)) return 'compression';
    return null;
  }

  function renderSizeGuide(type = 'compression') {
    const guide = SIZE_GUIDES[type] || SIZE_GUIDES.compression;
    const title = $('#sizeGuideTitle');
    const description = $('#sizeGuideDescription');
    const content = $('#sizeGuideContent');
    const tabs = $('#sizeGuideTabs');
    if (!content) return;

    if (title) title.textContent = `Guía de tallas · ${guide.label}`;
    if (description) {
      description.textContent = '';
      description.hidden = true;
      description.style.display = 'none';
    }

    if (tabs) {
      $$('[data-size-guide]', tabs).forEach(button => {
        const active = button.dataset.sizeGuide === type;
        button.classList.toggle('is-active', active);
        button.setAttribute('aria-selected', String(active));
        button.onclick = () => renderSizeGuide(button.dataset.sizeGuide);
      });
    }

    content.innerHTML = `
      <div class="menu-size-guide-scroll">
        <table class="menu-size-guide-table">
          <thead><tr>${guide.headers.map(header => `<th scope="col">${esc(header)}</th>`).join('')}</tr></thead>
          <tbody>${guide.rows.map(row => `<tr>${row.map((cell, index) => index === 0 ? `<th scope="row">${esc(cell)}</th>` : `<td>${esc(cell)}</td>`).join('')}</tr>`).join('')}</tbody>
        </table>
      </div>
      ${guide.note ? `<p class="size-guide-note">${esc(guide.note)}</p>` : ''}
    `;
  }

  function openSizeGuide(type = 'compression', allowCategories = true) {
    const tabs = $('#sizeGuideTabs');
    if (tabs) {
      tabs.hidden = !allowCategories;
      tabs.style.display = allowCategories ? '' : 'none';
    }
    renderSizeGuide(type);
    const dialog = $('#sizeGuideDialog');
    if (dialog && !dialog.open) dialog.showModal();
  }

  window.HAKI_OPEN_SIZE_GUIDE = openSizeGuide;

  // "Todas las prendas": one chip per discount in use, highest first (50% OFF, 30% OFF…).
  function offPercents(always = false) {
    if (!always && !state.allStock) return [];
    return [...new Set(ALL_PRODUCTS.filter(p => hasStock(p) && p.precioOriginal > p.precio)
      .map(p => Number(p.descuentoAplicado)).filter(n => n > 0))].sort((a, b) => b - a);
  }
  function renderOffFilters() {
    const notice = els.notice;
    if (!notice?.parentElement) return;
    let bar = notice.parentElement.querySelector('.haki-off-filters');
    const percents = offPercents();
    if (!percents.includes(state.offFilter)) state.offFilter = 0;
    if (!percents.length) { bar?.remove(); return; }
    if (!bar) {
      bar = document.createElement('div');
      bar.className = 'haki-off-filters';
      bar.setAttribute('role', 'group');
      bar.setAttribute('aria-label', 'Filtrar por descuento');
      notice.before(bar);
    }
    bar.innerHTML = [0, ...percents].map(n => `<button type="button" data-off-filter="${n}" aria-pressed="${state.offFilter === n}">${n ? `${n}% OFF` : 'Todas'}</button>`).join('');
  }
  document.addEventListener('click', event => {
    const home = event.target.closest?.('[data-home-off]');
    if (home) {
      state.homeOff = Number(home.dataset.homeOff) || 0;
      renderLatest();
      return;
    }
    const chip = event.target.closest?.('[data-off-filter]');
    if (!chip) return;
    state.offFilter = Number(chip.dataset.offFilter) || 0;
    renderProducts();
  });
  // Home "Todas las prendas" rail: the same chips, filtering that list.
  let homeLatest = [];
  function renderLatest() {
    const rail = $('#latestProducts');
    if (!rail) return;
    const percents = offPercents(true);
    if (!percents.includes(state.homeOff)) state.homeOff = 0;
    let bar = rail.parentElement.querySelector('.haki-off-filters.is-home');
    if (!percents.length) bar?.remove();
    else {
      if (!bar) {
        bar = document.createElement('div');
        bar.className = 'haki-off-filters is-home';
        bar.setAttribute('role', 'group');
        bar.setAttribute('aria-label', 'Filtrar por descuento');
        rail.before(bar);
      }
      bar.innerHTML = [0, ...percents].map(n => `<button type="button" data-home-off="${n}" aria-pressed="${state.homeOff === n}">${n ? `${n}% OFF` : 'Todas'}</button>`).join('');
    }
    const list = state.homeOff ? homeLatest.filter(p => Number(p.descuentoAplicado) === state.homeOff) : homeLatest;
    renderProductList(rail, list);
    rail.scrollLeft = 0;
    $('#latestEmpty').hidden = list.length > 0;
  }

  function renderProducts() {
    renderOffFilters();
    const list = visibleProducts();

    els.count.textContent = `${list.length} productos`;

    els.notice.textContent =
      list.length === ALL_PRODUCTS.length
        ? ''
        : `${list.length} producto${
            list.length === 1 ? '' : 's'
          } encontrado${list.length === 1 ? '' : 's'}.`;

    renderProductList(els.products, list);
    if (!list.length) els.notice.textContent = 'No hay prendas disponibles en esta selección.';
  }

  window.addEventListener('haki:drop-updated',()=>{if(state.newDrop)renderProducts();});

  function renderProductList(container, list) {
    const signature = JSON.stringify({ list, guideTypes: list.map(productSizeGuideType) });
    if (renderedLists.get(container) === signature) {
      syncCardSelections(container);
      return;
    }
    // Keep a few visited listings' real image nodes and event handlers. Returning
    // from a category should not replace/redecode the entire product grid.
    if (container === els.products) {
      const previous = renderedLists.get(container);
      if (previous) {
        const fragment = document.createDocumentFragment();
        while (container.firstChild) fragment.append(container.firstChild);
        listingNodes.set(previous, fragment);
      }
      const cached = listingNodes.get(signature);
      if (cached) {
        listingNodes.delete(signature);
        container.replaceChildren(cached);
        renderedLists.set(container, signature);
        syncCardSelections(container);
        return;
      }
      while (listingNodes.size > 5) listingNodes.delete(listingNodes.keys().next().value);
    }
    renderedLists.set(container, signature);
    container.innerHTML = list
      .map(p => {
        const selected = state.selected[p.codigo] || '';

        const sizes = ['S', 'M', 'L', 'XL']
          .map(size => {
            const available = !!p.tallas?.[size];

            return `
              <button
                class="size-option ${
                  !available ? 'unavailable' : ''
                } ${
                  selected === size ? 'selected' : ''
                }"
                type="button"
                data-code="${esc(p.codigo)}"
                data-size="${size}"
                ${!available ? 'disabled' : ''}
                aria-pressed="${selected === size}"
              >
                ${size}
              </button>
            `;
          })
          .join('');

        return `
          <article
            class="product"
            data-code="${esc(p.codigo)}"
            data-size-guide="${esc(productSizeGuideType(p) || '')}"
          >

            <div class="haki-product-media">
            <a class="product-image product-detail-link" href="#producto/${encodeURIComponent(p.codigo)}" aria-label="Ver ${esc(p.nombre)}">

              <img
                src="${esc(freshImage(p.imagen))}"
                data-fallback="${esc(
                  freshImage(fallbackFor(p))
                )}"
                alt="${esc(p.nombre)}"
                loading="lazy" decoding="async" width="400" height="500" srcset="${esc(window.hakiSrcset(p.imagen))}" sizes="(max-width:800px) 50vw, 25vw"${window.hakiFrame(p)}
              >


              ${offBadge(p)}
              ${p.masVendido === true ? `<span class="best-seller-badge">${esc(String(p.etiquetaMasVendido || '').trim() || 'MÁS VENDIDO')}</span>` : ''}

            </a>
            <button class="haki-mobile-product-open" type="button" data-quick-add="${esc(p.codigo)}" aria-haspopup="dialog" aria-label="Añadir ${esc(p.nombre)} a la bolsa">+</button>
            </div>

            <a class="product-info product-detail-link" href="#producto/${encodeURIComponent(p.codigo)}">

              <div>
                <p class="product-code">
                  ${esc(p.codigo)}
                </p>

                <h3>
                  ${esc(p.nombre)}
                </h3>
              </div>

              <strong>
                ${priceHtml(p)}
              </strong>

            </a>

            <div class="product-actions">

              <div
                class="sizes"
                aria-label="Tallas de ${esc(p.nombre)}"
              >
                ${sizes}
              </div>

              <button
                class="add${hasStock(p) && !p.tallas?.[selected] ? ' is-idle' : ''}"
                type="button"
                data-add="${esc(p.codigo)}"
                ${hasStock(p) ? '' : 'disabled'}
                aria-label="Comprar ${esc(p.nombre)}"
              >${hasStock(p) ? 'Comprar' : 'Agotado'}</button>

            </div>

          </article>
        `;
      })
      .join('');

    $$('img[data-fallback]', container).forEach(img =>
      img.addEventListener(
        'error',
        () => {
          const fb = img.dataset.fallback;

          if (img.src === fb) return;

          img.src = fb;
        },
        { once: true }
      )
    );

    $$('.size-option:not(:disabled)', container).forEach(
      btn =>
        btn.addEventListener('click', () => {
          state.selected[btn.dataset.code] =
            btn.dataset.size;

          // Update matching cards without replacing nodes or losing carousel/focus position.
          $$('article[data-code]').filter(card => card.dataset.code === btn.dataset.code).forEach(card => {
            $$('.size-option', card).forEach(option => {
              const active = option.dataset.size === btn.dataset.size;
              option.classList.toggle('selected', active);
              option.setAttribute('aria-pressed', String(active));
            });
            $('[data-add]', card)?.classList.remove('is-idle');
          });
        })
    );

    // Comprar: with a size chosen it goes straight to the bag; without one a
    // short notice asks for it.
    $$('[data-add]', container).forEach(btn =>
      btn.addEventListener('click', () => {
        const code = btn.dataset.add;
        if (productByCode(code)?.tallas?.[state.selected[code]]) addToCart(code);
        else showToast('Selecciona una talla');
      })
    );
  }

  function syncCardSelections(container) {
    $$('article.product[data-code]', container).forEach(card => {
      const selected = state.selected[card.dataset.code];
      $$('.size-option', card).forEach(option => {
        const active = !option.disabled && option.dataset.size === selected;
        option.classList.toggle('selected', active);
        option.setAttribute('aria-pressed', String(active));
      });
      const add = $('[data-add]', card);
      const product = productByCode(card.dataset.code) || {};
      if (add) {
        add.disabled = !hasStock(product);
        add.classList.toggle('is-idle', hasStock(product) && !product.tallas?.[selected]);
      }
    });
  }

  // Capture before menu handlers or a fragment change can alter the layout.
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href]');
    if (!link || detailCode || event.defaultPrevented || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const destination = new URL(link.href, location.href);
    if (destination.origin !== location.origin || destination.pathname !== location.pathname ||
        destination.search !== location.search || !isCatalogHash(destination.hash)) return;
    rememberListing();
    if (destination.hash.startsWith('#producto/')) lastListingHash = location.hash || '#top';
  }, true);

  // A category uses the same fixed scroll surface as a product. The home
  // document stays connected, decoded and at its original window.scrollY.
  // Only the active catalog owns the public IDs used by the shared controls.
  function catalogIds(catalog, active) {
    [catalog, ...catalog.querySelectorAll('[id], [data-catalog-id]')].forEach(el => {
      const id = el.dataset.catalogId || el.id;
      if (!id) return;
      el.dataset.catalogId = id;
      if (active) el.id = id;
      else el.removeAttribute('id');
    });
  }

  function bindCatalog(catalog) {
    els.products = catalog.querySelector('#products');
    els.count = catalog.querySelector('#productCount');
    els.notice = catalog.querySelector('#resultNotice');
    window.dispatchEvent(new Event('haki:listing-surface'));
  }

  function enterIOSCategory(key) {
    if (!isIOS || iosCategory?.dataset.entryKey === key) return;
    if (!iosHome) {
      const catalog = $('#catalogo');
      // Direct category links also need a populated home behind the sheet.
      if (!els.products.childNodes.length) renderProducts();
      iosHome = {
        catalog,
        sections: [...listingSections.map(id => document.getElementById(id)), $('.footer')]
          .map(el => ({ el, inert: el?.inert || false }))
      };
      iosHome.sections.forEach(({el}) => { if (el) el.inert = true; });
      catalogIds(catalog, false);
    }
    if (iosCategory) {
      catalogIds(iosCategory, false);
      iosCategory.hidden = true;
    }
    let catalog = iosCategoryViews.get(key);
    if (!catalog) {
      catalog = document.createElement('section');
      catalog.className = 'catalog haki-ios-category-sheet';
      catalog.id = 'catalogo';
      catalog.dataset.entryKey = key;
      catalog.innerHTML = `<div class="catalog-heading"><div>
        <a class="back-home haki-chevron-back" href="#top" aria-label="Volver atrás">Volver al inicio</a>
        <h2 id="catalogTitle"></h2></div><span class="product-count" id="productCount"></span></div>
        <p class="notice" id="resultNotice" role="status"></p><div class="products" id="products"></div>`;
      iosCategoryViews.set(key, catalog);
      $('#productDetail').before(catalog);
    }
    iosCategory = catalog;
    catalogIds(catalog, true);
    catalog.hidden = false;
    bindCatalog(catalog);
    document.documentElement.style.setProperty('--haki-detail-top', `${$('.header').getBoundingClientRect().bottom}px`);
    document.body.classList.add('haki-ios-category-open');
  }

  function leaveIOSCategory() {
    if (!iosCategory) return;
    iosCategory.hidden = true;
    catalogIds(iosCategory, false);
    iosCategory = null;
    catalogIds(iosHome.catalog, true);
    iosHome.sections.forEach(({el, inert}) => { if (el) el.inert = inert; });
    bindCatalog(iosHome.catalog);
    iosHome = null;
    document.body.classList.remove('haki-ios-category-open');
  }

  function enterIOSDetail() {
    if (!isIOS || iosListing) return;
    iosListing = [...listingSections.map(id => document.getElementById(id)), $('.footer')].map(el => {
      const saved = { el, inert: el?.inert || false };
      if (el) el.inert = true;
      return saved;
    });
    // Measure the sticky header: the announcement has already scrolled away
    // when a customer opens a product from further down the catalog.
    document.documentElement.style.setProperty('--haki-detail-top', `${$('.header').getBoundingClientRect().bottom}px`);
    document.body.classList.add('haki-ios-product-open');
  }

  function leaveIOSDetail() {
    if (!iosListing) return;
    const detail = $('#productDetail');
    // Retire the scroll layer before removing its fixed positioning. Keep the
    // listing nodes and their decoded images intact for the return transition.
    detail.hidden = true;
    detail.replaceChildren();
    iosListing.forEach(({ el, inert }) => { if (el) el.inert = inert; });
    iosListing = null;
    document.body.classList.remove('haki-ios-product-open');
  }

  let quickAddDialog = null;
  let quickAddCode = null;
  let quickAddTrigger = null;
  let quickAddSize = '';
  let quickAddBusy = false;
  let quickAddClosing = false;
  let quickAddCloseAnimation = null;
  let quickAddCloseVersion = 0;
  let quickAddNotice = null;
  let quickAddNoticeTimer = null;

  const quickAddMotionAllowed = () => !matchMedia('(prefers-reduced-motion: reduce)').matches;

  function dismissQuickAddNotice() {
    clearTimeout(quickAddNoticeTimer);
    quickAddNotice?.remove();
    quickAddNotice = null;
  }

  function showQuickAddNotice(product, size) {
    dismissQuickAddNotice();
    const notice = document.createElement('div');
    notice.className = 'haki-quick-add-notice';
    notice.setAttribute('role','status');
    notice.setAttribute('aria-live','polite');
    notice.setAttribute('aria-atomic','true');
    notice.innerHTML = `<img src="${esc(freshImage(product.imagen || fallbackFor(product),160))}" alt="" width="52" height="72"${window.hakiFrame(product)}>
      <div><p class="haki-quick-add-notice-title"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12l5 5L19 7"/></svg>Añadida a tu bolsa</p>
      <p>${esc(product.nombre)}</p><p>Talla ${esc(size)} · ${money(product.precio)}</p></div>`;
    $('img',notice).addEventListener('error',event => {event.target.src=freshImage('images/producto.svg');},{once:true});
    document.body.append(notice);
    quickAddNotice = notice;
    quickAddNoticeTimer = setTimeout(() => {
      if (quickAddNotice !== notice) return;
      if (!quickAddMotionAllowed()) {dismissQuickAddNotice();return;}
      notice.animate([{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(12px)'}],{duration:180,easing:'ease-in'}).finished.then(() => {
        if (quickAddNotice === notice) dismissQuickAddNotice();
      }).catch(() => {});
    },2200);
  }

  function closeQuickAdd(restoreFocus = true, animate = true, afterClose) {
    if (!quickAddDialog?.open || (quickAddClosing && animate)) return;
    const version = ++quickAddCloseVersion;
    quickAddCloseAnimation?.cancel();
    quickAddCloseAnimation = null;
    quickAddClosing = true;
    const finish = () => {
      if (version !== quickAddCloseVersion) return;
      quickAddDialog.close();
      quickAddDialog.classList.remove('is-closing');
      quickAddCloseAnimation?.cancel();
      quickAddCloseAnimation = null;
      document.body.classList.remove('quick-add-open');
      unlockMenuBackground();
      if (restoreFocus && quickAddTrigger?.isConnected) quickAddTrigger.focus({preventScroll:true});
      quickAddCode = null;quickAddSize = '';quickAddBusy = false;quickAddClosing = false;
      afterClose?.();
    };
    if (!animate || !quickAddMotionAllowed()) {finish();return;}
    quickAddDialog.classList.add('is-closing');
    const transform = getComputedStyle(quickAddDialog).transform;
    quickAddCloseAnimation = quickAddDialog.animate([{transform:transform === 'none' ? 'translateY(0)' : transform},{transform:'translateY(110%)'}],{duration:220,easing:'cubic-bezier(.4,0,1,1)',fill:'forwards'});
    quickAddCloseAnimation.finished.then(finish).catch(() => {});
  }

  function syncQuickAddChoice() {
    $$('[data-quick-size]',quickAddDialog).forEach(button => {
      const selected = button.dataset.quickSize === quickAddSize;
      button.classList.toggle('is-selected',selected);
      button.setAttribute('aria-pressed',String(selected));
    });
    const add = $('[data-confirm-quick-add]',quickAddDialog);
    add.disabled = !quickAddSize || quickAddBusy;
    add.textContent = quickAddBusy ? 'Añadiendo…' : quickAddSize ? 'Añadir a la bolsa' : 'Selecciona una talla';
  }

  function renderQuickAdd() {
    const product = productByCode(quickAddCode);
    if (!product) {closeQuickAdd(true,false);return false;}
    if (!product.tallas?.[quickAddSize]) quickAddSize = '';
    const type = productSizeGuideType(product);
    const signature = JSON.stringify({product,type});
    if (quickAddDialog.dataset.signature === signature) {syncQuickAddChoice();return true;}
    quickAddDialog.dataset.signature = signature;
    const available = ['S','M','L','XL'].filter(size => product.tallas?.[size]);
    const rows = ['S','M','L','XL'].map(size => `<button class="haki-quick-add-size" type="button" data-quick-size="${size}"
      ${product.tallas?.[size] ? '' : 'disabled'} aria-pressed="false" aria-label="${product.tallas?.[size] ? `Elegir talla ${size}` : `Talla ${size}, agotada`}">${size}</button>`).join('');
    quickAddDialog.innerHTML = `<h2 class="haki-quick-add-sr" id="hakiQuickAddTitle">Elegir talla de ${esc(product.nombre)}</h2>
      <span class="haki-quick-add-handle" aria-hidden="true"></span>
      <button class="haki-quick-add-close" type="button" data-close-quick-add aria-label="Cerrar selección de talla">×</button>
      <div class="haki-quick-add-summary"><img src="${esc(freshImage(product.imagen || fallbackFor(product),400))}" alt="${esc(product.nombre)}" width="88" height="118"${window.hakiFrame(product)}>
      <div><h3>${esc(product.nombre)}</h3><strong>${priceHtml(product)}</strong></div></div>
      <div class="haki-quick-add-label"><h3>Elige tu talla</h3><p>${available.length === 1 ? 'Disponible: '+available[0] : available.length ? available.length+' tallas disponibles' : 'Sin tallas disponibles'}</p></div>
      <div class="haki-quick-add-sizes" role="group" aria-label="Seleccionar talla">${rows}</div>
      <button class="haki-quick-add-confirm" type="button" data-confirm-quick-add disabled>Selecciona una talla</button>`;
    $('img',quickAddDialog).addEventListener('error',event => {event.target.src=freshImage('images/producto.svg');},{once:true});
    syncQuickAddChoice();
    return true;
  }

  function openQuickAdd(code, trigger) {
    if (!productByCode(code)) return;
    if (quickAddDialog?.open) closeQuickAdd(false,false);
    dismissQuickAddNotice();closeCart();closeMenu();closeSearch();
    if (!quickAddDialog) {
      quickAddDialog = document.createElement('dialog');
      quickAddDialog.className = 'haki-quick-add';
      quickAddDialog.dataset.hakiPress = 'none';
      quickAddDialog.setAttribute('aria-labelledby','hakiQuickAddTitle');
      document.body.append(quickAddDialog);
      quickAddDialog.addEventListener('cancel',event => {event.preventDefault();closeQuickAdd();});
      quickAddDialog.addEventListener('close',() => {
        if (!quickAddDialog.open && document.body.classList.contains('quick-add-open')) {
          document.body.classList.remove('quick-add-open');unlockMenuBackground();
        }
      });
      quickAddDialog.addEventListener('click',event => {
        if (quickAddBusy || quickAddClosing) return;
        if (event.target.closest('[data-close-quick-add]')) {closeQuickAdd();return;}
        if (event.target === quickAddDialog) {
          const r=quickAddDialog.getBoundingClientRect();
          if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)closeQuickAdd();
          return;
        }
        const product = productByCode(quickAddCode);
        const row = event.target.closest('[data-quick-size]');
        if (row && !row.disabled) {
          if (!product?.tallas?.[row.dataset.quickSize]) {quickAddDialog.dataset.signature='';renderQuickAdd();return;}
          quickAddSize = row.dataset.quickSize;syncQuickAddChoice();return;
        }
        if (!event.target.closest('[data-confirm-quick-add]')) return;
        if (!quickAddSize || !product?.tallas?.[quickAddSize]) {
          quickAddSize='';quickAddDialog.dataset.signature='';renderQuickAdd();showToast('Esa talla ya no está disponible.');return;
        }
        const size=quickAddSize, selectedCode=quickAddCode;
        quickAddBusy = true;syncQuickAddChoice();
        state.selected[selectedCode] = size;
        [els.products,$('#newProducts'),$('#latestProducts')].filter(Boolean).forEach(syncCardSelections);
        if (!addToCart(selectedCode,{openDrawer:false,notify:false})) {quickAddBusy=false;renderQuickAdd();return;}
        closeQuickAdd(true,true,() => showQuickAddNotice(product,size));
      });
      window.addEventListener('haki:catalog-updated',() => {if(quickAddDialog.open && !quickAddClosing)renderQuickAdd();});
    }
    quickAddCode=code;quickAddTrigger=trigger;quickAddSize='';quickAddBusy=false;
    if (!renderQuickAdd()) return;
    lockMenuBackground();document.body.classList.add('quick-add-open');
    quickAddDialog.showModal();
    $('[data-close-quick-add]',quickAddDialog).focus({preventScroll:true});
  }


  function addToCart(code, {openDrawer = true, notify = true} = {}) {
    const p = productByCode(code);
    const size = state.selected[code];

    if (
      !p ||
      !size ||
      !p.tallas[size]
    )
      return false;

    const existing = state.cart.find(
      i =>
        i.codigo === code &&
        i.talla === size
    );

    if (existing) {
      existing.cantidad += 1;
    } else {
      state.cart.push({
        codigo: code,
        talla: size,
        cantidad: 1
      });
    }

    saveCart();
    checkoutStartedSignature = '';
    trackAnalytics('add_to_cart', {
      currency: ANALYTICS_CURRENCY,
      value: Number(p.precio) || 0,
      items: [analyticsItem(p, 1, size)]
    });
    renderCart();
    if (openDrawer) openCart();

    if (notify) showToast(
      `${p.nombre} · ${size} añadida`
    );
    return true;
  }

  function changeQty(code, size, delta) {
    const item = state.cart.find(
      i =>
        i.codigo === code &&
        i.talla === size
    );

    if (!item) return;

    item.cantidad += delta;

    if (item.cantidad <= 0) {
      state.cart = state.cart.filter(
        i => i !== item
      );
    }

    saveCart();
    renderCart();
  }

  function removeItem(code, size) {
    state.cart = state.cart.filter(
      i =>
        !(
          i.codigo === code &&
          i.talla === size
        )
    );

    saveCart();
    renderCart();
  }

  function cartTotal() {
    return state.cart.reduce(
      (sum, i) =>
        sum +
        unitPrice(productByCode(i.codigo)) *
          i.cantidad,
      0
    );
  }

  function itemCount() {
    return state.cart.reduce(
      (sum, i) => sum + i.cantidad,
      0
    );
  }

  function renderCart() {
    els.cartCount.textContent = itemCount();

    els.cartEmpty.hidden =
      state.cart.length > 0;

    renderShipping();

    els.cartItems.innerHTML = state.cart
      .map(i => {
        const p = productByCode(i.codigo);

        if (!p) return '';

        return `
          <div class="cart-row">

            <img
              class="cart-thumb"${window.hakiFrame(p)}
              src="${esc(freshImage(p.imagen))}"
              data-fallback="${esc(
                freshImage(fallbackFor(p))
              )}"
              alt=""
            >

            <div>

              <p>
                ${esc(p.codigo)}
                · TALLA
                ${esc(i.talla)}
              </p>

              <h4>
                ${esc(p.nombre)}
              </h4>

              <div class="qty">

                <button
                  type="button"
                  data-qty="-1"
                  data-code="${esc(i.codigo)}"
                  data-size="${esc(i.talla)}"
                >
                  −
                </button>

                <span>
                  ${i.cantidad}
                </span>

                <button
                  type="button"
                  data-qty="1"
                  data-code="${esc(i.codigo)}"
                  data-size="${esc(i.talla)}"
                >
                  +
                </button>

              </div>

              <button
                class="remove"
                type="button"
                data-remove="1"
                data-code="${esc(i.codigo)}"
                data-size="${esc(i.talla)}"
              >
                ${esc(settings().eliminarTexto)}
              </button>

            </div>

            <div class="price">
              ${(p.precioOriginal || p.precio) > unitPrice(p)
                ? `<s class="haki-old-price">${money((p.precioOriginal || p.precio) * i.cantidad)}</s><br>`
                : ''}${money(
                unitPrice(p) * i.cantidad
              )}
            </div>

          </div>
        `;
      })
      .join('');

    $$('[data-qty]', els.cartItems).forEach(
      b =>
        b.addEventListener('click', () =>
          changeQty(
            b.dataset.code,
            b.dataset.size,
            Number(b.dataset.qty)
          )
        )
    );

    $$('[data-remove]', els.cartItems).forEach(
      b =>
        b.addEventListener('click', () =>
          removeItem(
            b.dataset.code,
            b.dataset.size
          )
        )
    );

    $$(
      'img[data-fallback]',
      els.cartItems
    ).forEach(img =>
      img.addEventListener(
        'error',
        () => {
          img.src = img.dataset.fallback;
        },
        { once: true }
      )
    );
  }

  function openCart() {
    dismissQuickAddNotice();
    closeMenu();
    closeSearch();
    if (state.cart.length) {
      trackAnalytics('view_cart', {
        currency: ANALYTICS_CURRENCY,
        value: analyticsCartValue(),
        items: analyticsCartItems()
      });
    }
    els.drawer.inert = false;
    els.closeCart.focus();
    els.overlay.hidden = false;

    requestAnimationFrame(() =>
      els.drawer.classList.add('open')
    );

    els.drawer.setAttribute(
      'aria-hidden',
      'false'
    );

    document.body.classList.add(
      'cart-open'
    );
  }

  function closeCart() {
    if (els.drawer.getAttribute('aria-hidden') === 'true') return;
    document.activeElement?.blur?.();
    els.drawer.dispatchEvent(new Event('haki:close'));
    els.drawer.inert = true;
    els.openCart.focus({ preventScroll: true });
    els.drawer.classList.remove('open');

    els.drawer.setAttribute(
      'aria-hidden',
      'true'
    );

    document.body.classList.remove(
      'cart-open'
    );

    els.overlay.hidden = true;
  }

  function quoteText() {
    const name =
      $('#customerName').value.trim();

    const dept =
      $('#customerDepartment').value.trim();

    const muni =
      $('#customerMunicipality').value.trim();

    const lines = state.cart.map(i => {
      const p = productByCode(i.codigo);

      return `• ${p.nombre} (${p.codigo}) — Talla ${i.talla} x${i.cantidad} — ${money(
        unitPrice(p) * i.cantidad
      )}`;
    });
    const codeLine = discount.valid
      ? `\nCódigo de descuento: ${discount.code} (envío gratis)\n`
      : '';

    const totals = totalsNow();
    return `${settings().saludoCotizacion}

Nombre: ${name}
Departamento: ${dept}
Municipio: ${muni}

Productos:
${lines.join('\n')}
${codeLine}
${settings().subtotalTexto}: ${money(totals.subtotal)}
${settings().envioTexto}: ${totals.free ? settings().gratisTexto : money(totals.shipping)}
${settings().totalTexto}: ${money(totals.total)}${window.HAKI_QUOTE_PRIVACY?.proof() || ''}`;
  }

  function validateQuote() {
    if (discount.checking) {
      showToast('Revisando el código de descuento…');
      return false;
    }
    if (!state.cart.length) {
      showToast(
        'Añade al menos una prenda.'
      );

      return false;
    }

    return els.form.reportValidity();
  }

  function submitWhatsApp(e) {
    e.preventDefault();

    if (!validateQuote()) return;

    trackQuote('whatsapp');

    window.open(
      `https://wa.me/${
        String(CONFIG.whatsapp || '').replace(/\D/g, '')
      }?text=${encodeURIComponent(
        quoteText()
      )}`,
      '_blank',
      'noopener'
    );
  }

  function legacyCopyQuoteText(text) {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.setAttribute('aria-hidden', 'true');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.focus({ preventScroll: true });
    area.select();
    area.setSelectionRange(0, area.value.length);
    let copied = false;
    try { copied = document.execCommand('copy'); } catch {}
    area.remove();
    return copied;
  }

  function openInstagramOutsideBrowser(url) {
    const ua = navigator.userAgent || '';
    const inInstagram = /Instagram/i.test(ua);
    const isiOS = /iPad|iPhone|iPod/i.test(ua) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isAndroid = /Android/i.test(ua);

    if (inInstagram && isAndroid) {
      const target = url.replace(/^https?:\/\//, '');
      location.href = `intent://${target}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(url)};end`;
      return 'Chrome';
    }

    if (inInstagram && isiOS) {
      location.href = `x-safari-${url}`;
      return 'Safari';
    }

    window.open(url, '_blank', 'noopener');
    return '';
  }

  const instagramUA = navigator.userAgent || '';
  const isInstagramInAppBrowser = /Instagram/i.test(instagramUA);
  const isAndroidInstagramBrowser = isInstagramInAppBrowser && /Android/i.test(instagramUA);
  const isIOSInstagramBrowser = isInstagramInAppBrowser && (
    /iPad|iPhone|iPod/i.test(instagramUA) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );

  function instagramReturnOverlay() {
    let overlay = document.getElementById('instagramReturnOverlay');
    if (overlay) return overlay;

    overlay = document.createElement('div');
    overlay.id = 'instagramReturnOverlay';
    overlay.className = 'instagram-return-overlay';
    overlay.hidden = true;
    overlay.innerHTML = `
      <div class="instagram-return-card" role="dialog" aria-modal="true" aria-labelledby="instagramReturnTitle">
        <svg class="instagram-native-arrow" viewBox="0 0 220 130" aria-hidden="true" focusable="false">
          <path d="M194 113 L34 22 M34 22 L51 61 M34 22 L77 18"></path>
        </svg>
        <h2 id="instagramReturnTitle">TOCA LA X DE INSTAGRAM</h2>
        <p class="instagram-return-copy">Tu cotización quedó copiada. Cierra el catálogo y pégala en el chat.</p>
        <button type="button" class="instagram-return-back" id="instagramReturnBack">← VOLVER AL CATÁLOGO</button>
      </div>
    `;

    document.body.appendChild(overlay);
    overlay.querySelector('#instagramReturnBack')?.addEventListener('click', resetInstagramReturnOverlay);
    return overlay;
  }

  function resetInstagramReturnOverlay() {
    const overlay = document.getElementById('instagramReturnOverlay');
    if (overlay) overlay.hidden = true;
    document.body.classList.remove('instagram-return-open');
  }

  // Instagram can keep the same WebView alive after the native X is pressed.
  // Clear the quote screen as soon as the view is left/restored so opening the
  // catalog link again always starts on the catalog.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) resetInstagramReturnOverlay();
  });
  window.addEventListener('pagehide', resetInstagramReturnOverlay);
  window.addEventListener('pageshow', resetInstagramReturnOverlay);

  function showInstagramReturnOverlay() {
    if (!isInstagramInAppBrowser) return;

    // Quita el teclado y devuelve el WebView al inicio antes de bloquear la página.
    try { document.activeElement?.blur?.(); } catch {}

    const drawer = els.drawer;
    if (drawer) {
      drawer.classList.remove(
        'keyboard-active',
        'keyboard-android',
        'keyboard-ios',
        'instagram-android-keyboard',
        'instagram-ios-keyboard'
      );
      drawer.style.removeProperty('--haki-vvh');
      drawer.style.removeProperty('--haki-vv-top');
      drawer.scrollTop = 0;
    }

    const revealNativeChrome = () => {
      try { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); }
      catch { window.scrollTo(0, 0); }

      if (document.scrollingElement) {
        document.scrollingElement.scrollTop = 0;
        document.scrollingElement.scrollLeft = 0;
      }
      document.documentElement.scrollTop = 0;
      document.documentElement.scrollLeft = 0;
      document.body.scrollTop = 0;
      document.body.scrollLeft = 0;
    };

    // Importante: primero libera cualquier bloqueo anterior para que Instagram
    // pueda volver a mostrar su barra nativa (donde vive la X).
    document.body.classList.remove('instagram-return-open');
    revealNativeChrome();

    const overlay = instagramReturnOverlay();
    overlay.hidden = false;
    overlay.scrollTop = 0;

    // Instagram termina de cerrar el teclado / recolocar su barra en varios
    // frames. Repetimos el regreso al inicio para mantener visible la X.
    requestAnimationFrame(() => {
      revealNativeChrome();
      requestAnimationFrame(revealNativeChrome);
    });
    [60, 140, 260, 420, 700].forEach(delay => {
      window.setTimeout(revealNativeChrome, delay);
    });

    // Bloquea el catálogo solo después de darle tiempo a la barra nativa
    // de Instagram para reaparecer.
    window.setTimeout(() => {
      revealNativeChrome();
      document.body.classList.add('instagram-return-open');
    }, 320);
  }

  function submitInstagram() {
    if (!validateQuote()) return;

    trackQuote('instagram');

    const text = quoteText();
    const handle = window.hakiInstagramHandle(CONFIG).toLowerCase();
    const target = `https://ig.me/m/${encodeURIComponent(handle)}`;
    const legacyCopied = legacyCopyQuoteText(text);
    const modernCopy = (navigator.clipboard?.writeText && window.isSecureContext)
      ? navigator.clipboard.writeText(text).then(() => true).catch(() => legacyCopied)
      : Promise.resolve(legacyCopied);

    // Si el catálogo se abrió dentro de Instagram, no intentamos sacar al
    // usuario a Safari/Chrome ni abrir otro enlace. Mostramos la pantalla
    // "TOCA LA X DE INSTAGRAM" y mantenemos la barra superior visible.
    if (isInstagramInAppBrowser) {
      closeCart();
      showInstagramReturnOverlay();

      modernCopy.then(copied => {
        if (!copied) {
          const copy = document.querySelector('#instagramReturnOverlay .instagram-return-copy');
          if (copy) copy.textContent = 'No se pudo copiar automáticamente. Vuelve al catálogo e inténtalo de nuevo.';
        }
      });
      return;
    }

    // Fuera del navegador interno de Instagram conservamos el flujo anterior.
    const externalBrowser = openInstagramOutsideBrowser(target);
    modernCopy.then(copied => {
      if (externalBrowser) {
        showToast(copied
          ? `Cotización copiada. Abriendo ${externalBrowser}…`
          : `Abriendo ${externalBrowser}… Copia la cotización manualmente.`);
      } else {
        showToast(copied
          ? 'Cotización copiada. Pégala en Instagram.'
          : 'Instagram abierto. Copia la cotización manualmente.');
      }
    });
  }

  function installQuoteKeyboardGuard() {
    const drawer = els.drawer;
    const form = els.form;
    const viewport = window.visualViewport;
    const mobileQuery = window.matchMedia('(max-width: 800px)');
    if (!drawer || !form || !mobileQuery.matches) return;

    let settleTimer = 0;
    let cleanupTimer = 0;
    let viewportFrame = 0;

    const activeQuoteInput = () => {
      const active = document.activeElement;
      return active?.matches?.('#quoteForm input') ? active : null;
    };

    const clearViewportVars = () => {
      drawer.style.removeProperty('--haki-vvh');
      drawer.style.removeProperty('--haki-vv-top');
    };

    const resetKeyboardState = () => {
      clearTimeout(settleTimer);
      clearTimeout(cleanupTimer);
      cancelAnimationFrame(viewportFrame);
      drawer.classList.remove(
        'keyboard-active',
        'keyboard-android',
        'keyboard-ios',
        'instagram-android-keyboard',
        'instagram-ios-keyboard'
      );
      clearViewportVars();
    };

    const isInstagramKeyboardSurface = () =>
      drawer.classList.contains('instagram-android-keyboard') ||
      drawer.classList.contains('instagram-ios-keyboard');

    const syncInstagramViewport = () => {
      if (!isInstagramKeyboardSurface()) return;
      cancelAnimationFrame(viewportFrame);
      viewportFrame = requestAnimationFrame(() => {
        if (!isInstagramKeyboardSurface() || !drawer.classList.contains('open')) return;
        const height = Math.max(120, Math.round(viewport?.height || window.innerHeight));
        const top = Math.max(0, Math.round(viewport?.offsetTop || 0));
        drawer.style.setProperty('--haki-vvh', `${height}px`);
        drawer.style.setProperty('--haki-vv-top', `${top}px`);
      });
    };

    const scrollInsideQuoteForm = input => {
      if (!input || !isInstagramKeyboardSurface()) return;
      const formRect = form.getBoundingClientRect();
      const inputRect = input.getBoundingClientRect();
      const target = Math.max(0, form.scrollTop + inputRect.top - formRect.top - 62);
      form.scrollTo({ top: target, behavior: 'auto' });
    };

    const stabilizeInstagramIOS = () => {
      if (!isIOSInstagramBrowser) return;
      try { window.scrollTo({ top: 0, left: 0, behavior: 'auto' }); } catch { window.scrollTo(0, 0); }
      if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;
    };

    const activateInstagramKeyboard = (input, platformClass) => {
      clearTimeout(cleanupTimer);
      clearTimeout(settleTimer);

      drawer.classList.add('keyboard-active', platformClass);
      drawer.classList.remove(
        'keyboard-android',
        'keyboard-ios',
        platformClass === 'instagram-ios-keyboard'
          ? 'instagram-android-keyboard'
          : 'instagram-ios-keyboard'
      );

      syncInstagramViewport();
      stabilizeInstagramIOS();

      const settle = () => {
        if (document.activeElement !== input) return;
        syncInstagramViewport();
        stabilizeInstagramIOS();
        scrollInsideQuoteForm(input);
      };

      settleTimer = window.setTimeout(settle, 100);
      window.setTimeout(settle, 280);
      window.setTimeout(settle, 520);
    };

    const settleStandardField = input => {
      clearTimeout(cleanupTimer);
      drawer.classList.add('keyboard-active', 'keyboard-ios');
      drawer.classList.remove('keyboard-android', 'instagram-android-keyboard', 'instagram-ios-keyboard');

      clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        if (document.activeElement !== input) return;

        const top = Math.max(0, viewport?.offsetTop || 0);
        const height = Math.max(260, viewport?.height || window.innerHeight);
        const rect = input.getBoundingClientRect();
        const safeTop = top + 12;
        const safeBottom = top + height - 18;

        if (rect.top < safeTop || rect.bottom > safeBottom) {
          input.scrollIntoView({
            block: 'nearest',
            inline: 'nearest',
            behavior: 'auto'
          });
        }
      }, 180);
    };

    document.addEventListener('focusin', event => {
      if (!event.target.matches?.('#quoteForm input')) return;
      if (isAndroidInstagramBrowser) {
        activateInstagramKeyboard(event.target, 'instagram-android-keyboard');
      } else if (isIOSInstagramBrowser) {
        activateInstagramKeyboard(event.target, 'instagram-ios-keyboard');
      } else {
        settleStandardField(event.target);
      }
    });

    document.addEventListener('focusout', () => {
      clearTimeout(cleanupTimer);
      cleanupTimer = window.setTimeout(() => {
        if (!activeQuoteInput()) resetKeyboardState();
      }, 260);
    });

    drawer.addEventListener('haki:close', resetKeyboardState);
    viewport?.addEventListener('resize', syncInstagramViewport);
    viewport?.addEventListener('scroll', syncInstagramViewport);

    window.addEventListener('orientationchange', () => {
      window.setTimeout(() => {
        const input = activeQuoteInput();
        if (!input) return;
        if (isAndroidInstagramBrowser) {
          activateInstagramKeyboard(input, 'instagram-android-keyboard');
        } else if (isIOSInstagramBrowser) {
          activateInstagramKeyboard(input, 'instagram-ios-keyboard');
        } else {
          settleStandardField(input);
        }
      }, 220);
    }, { passive: true });
  }

  installQuoteKeyboardGuard();

  let toastTimer;

  function showToast(msg) {
    els.toast.textContent = msg;

    els.toast.classList.add('show');

    clearTimeout(toastTimer);

    toastTimer = setTimeout(
      () =>
        els.toast.classList.remove(
          'show'
        ),
      2200
    );
  }

  $('#desktopSearch').addEventListener('input', e=>{els.search.value=e.target.value;els.search.dispatchEvent(new Event('input'));});
  els.search.addEventListener(
    'input',
    e => {
      if (detailCode) {
        leaveIOSDetail();
        detailCode = null;
        $('#productDetail').hidden = true; $('#catalogo').hidden = false;
        document.body.classList.remove('detail-view');
        history.replaceState(null, '', '#catalogo');
        routedHash = '#catalogo';
        routedEntry = navigationEntry().key;
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
      leaveIOSCategory();
      state.newDrop=false; document.body.classList.remove('new-drop-view');
      state.query = e.target.value; $('#desktopSearch').value=state.query;
      state.category = 'Todos'; state.collection = null;
      setHomeVisible(!state.query);
      if (state.query) window.scrollTo({ top: 0, behavior: 'instant' });
      $('#catalogTitle').textContent = state.query ? 'RESULTADOS' : 'TODAS LAS PRENDAS';
      renderProducts();
    }
  );

  els.openCart.addEventListener(
    'click',
    openCart
  );

  els.closeCart.addEventListener(
    'click',
    closeCart
  );

  els.overlay.addEventListener(
    'click',
    closeCart
  );

  document.addEventListener(
    'keydown',
    e => {
      if (e.key === 'Escape') {
        if (quickAddDialog?.open) {e.preventDefault();closeQuickAdd();return;}
        closeCart();
        closeMenu();
        closeSearch();
      }
    }
  );

  els.form.addEventListener('focusin', () => {
    if (!state.cart.length) return;
    const signature = analyticsCartSignature();
    if (!signature || signature === checkoutStartedSignature) return;
    checkoutStartedSignature = signature;
    trackAnalytics('begin_checkout', {
      currency: ANALYTICS_CURRENCY,
      value: analyticsCartValue(),
      items: analyticsCartItems()
    });
  });

  els.form.addEventListener(
    'submit',
    submitWhatsApp
  );

  els.igQuote.addEventListener(
    'click',
    submitInstagram
  );

  function setHomeVisible(show) {
    if (iosCategory) return;
    ['homeHero', 'novedades', 'collectionsSection', 'latestSection', 'hakiInstagramSection'].forEach(id => { const section=document.getElementById(id);if(section)section.hidden = !show; });
    document.body.classList.toggle('collection-view', !show);
  }

  function renderCollections() {
    $('#collectionsGrid').innerHTML = COLLECTIONS.map(c => {
      const first = ALL_PRODUCTS.find(p => inCollection(p, c));
      const picture = c.imagen || first?.imagen || 'images/producto.svg';
      return `<a class="collection-tile" href="#coleccion/${encodeURIComponent(c.id)}"><div class="collection-image"><img src="${esc(freshImage(picture))}" alt="${esc(c.nombre)}" loading="lazy"${window.hakiFrame(c)}></div><h3>${esc(c.nombre)}</h3></a>`;
    }).join('');
    $$('#collectionsGrid img').forEach(img => img.addEventListener('error', () => { img.src = freshImage('images/producto.svg'); }, { once: true }));
    const bestSellers = ALL_PRODUCTS.filter(p => p.masVendido === true && hasStock(p));
    renderProductList($('#newProducts'), bestSellers);
    // Todas las prendas: every garment on sale (hidden ones never reach the
    // store; sold-out ones are left out), Oversized first, then newest first.
    const onSale = ALL_PRODUCTS.filter(hasStock).reverse();
    const oversized = COLLECTIONS.find(c => /oversized/i.test(String(c.nombre || '')));
    const isOversized = p => !!oversized && inCollection(p, oversized);
    const latest = [...onSale.filter(isOversized), ...onSale.filter(p => !isOversized(p))];
    homeLatest = latest;
    renderLatest();
    $('#newEmpty').hidden = bestSellers.length > 0;
    $('.rail-actions').hidden = !bestSellers.length;
  }

  let motionHash = null;
  function route(event) {
    const target = location.hash || '#top';
    const previous = motionHash;
    routeCore(event);
    motionHash = target;
    if (previous === null || previous === target) return;
    window.dispatchEvent(new CustomEvent('haki:local-route', {detail:{fromDetail:previous.startsWith('#producto/'),toDetail:target.startsWith('#producto/')}}));
    // Preserve the fixed sheet and sticky CTA: animate inner content only.
    const selector = target.startsWith('#producto/') ? '#productDetail .detail-summary' : '#catalogo .catalog-heading';
    window.HAKI_UI?.reveal(document.querySelector(selector));
  }

  function routeCore(event) {
    const currentHash = location.hash || '#top';
    const entry = navigationEntry();
    const changingColor = !!detailCode && currentHash.startsWith('#producto/');
    const oldDetailScroll = $('#productDetail').scrollTop;
    // A traversal emits both events on mobile browsers. Restore before paint,
    // once per history entry, including separate visits to the same category.
    if (event && currentHash === routedHash && entry.key === routedEntry) return;
    if (event) rememberListing();
    routedHash = currentHash;
    routedEntry = entry.key;
    const restored = listingPositions.get(entry.key);
    let hash;
    try { hash = decodeURIComponent(location.hash.slice(1)); } catch { hash = ''; }
    closeQuickAdd(false,false); closeMenu(); closeSearch(); $('#sizeGuideDialog').close();
    detailCode = hash.startsWith('producto/') ? hash.slice(9) : null;
    $('#productDetail').hidden = !detailCode;
    document.body.classList.toggle('detail-view', !!detailCode && !isIOS);
    if (isIOS && detailCode) {
      // Keep the listing in layout at its original scroll position, with the
      // same image elements. Only the product sheet has its own scroll offset.
      if (!els.products.childNodes.length) renderProducts();
      enterIOSDetail();
      renderProductDetail(productByCode(detailCode));
      $('#productDetail').scrollTop = changingColor ? oldDetailScroll : 0;
      return;
    }
    leaveIOSDetail();
    if (isIOS) {
      leaveIOSCategory();
    }
    $('#catalogo').hidden = !!detailCode;
    if (detailCode) {
      setHomeVisible(false);
      renderProductDetail(productByCode(detailCode));
      $('#productDetail').scrollTop = changingColor ? oldDetailScroll : 0;
      if (!changingColor) window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    document.title = 'HAKI — Ropa deportiva';
    state.query = ''; els.search.value = ''; $('#desktopSearch').value='';
    state.category = 'Todos'; state.collection = null;
    state.newDrop = hash === 'nuevo-drop';
    if (hash.startsWith('categoria/')) state.category = hash.slice(10);
    if (hash.startsWith('coleccion/')) state.collection = COLLECTIONS.find(c => c.id === hash.slice(10)) || null;
    if (restored) {
      state.query = restored.query; els.search.value = restored.query;
      $('#desktopSearch').value = restored.query;
      state.category = restored.category; state.collection = restored.collection; state.newDrop=!!restored.newDrop;
    }
    document.body.classList.toggle('new-drop-view',state.newDrop);
    document.body.classList.toggle('all-stock-view',hash === 'stock');
    state.allStock = hash === 'stock' && !state.query && !state.newDrop && state.category === 'Todos' && !state.collection;
    if (!state.allStock) state.offFilter = 0;
    const filtered = hash === 'stock' || state.newDrop || state.category !== 'Todos' || !!state.collection || !!state.query;
    setHomeVisible(!filtered);
    $('#catalogTitle').textContent = state.query ? 'RESULTADOS' : state.newDrop ? 'NUEVO DROP' : state.collection?.nombre || (filtered && hash !== 'stock' ? state.category : 'TODAS LAS PRENDAS');
    renderProducts();
    syncCardSelections($('#newProducts'));
    syncCardSelections($('#latestProducts'));
    if (iosCategory) {
      iosCategory.scrollTop = restored?.y || 0;
      return;
    }
    if (restored) {
      if (Math.abs(window.scrollY - restored.y) > 1) window.scrollTo({ top: restored.y, behavior: 'instant' });
    }
    else if (filtered || hash === 'top' || !hash) window.scrollTo({ top: 0, behavior: 'instant' });
    else document.getElementById(hash)?.scrollIntoView({ behavior: 'instant', block: 'start' });
  }

  function detailImages(p) {
    const candidates = [p.imagen || fallbackFor(p), p.imagen2, p.imagen3, ...(Array.isArray(p.imagenesExtra) ? p.imagenesExtra : [])];
    return [...new Set(candidates.map(value => String(value || '').trim()).filter(Boolean))];
  }

  function colorVariantRoot(product) {
    let current = product;
    const seen = new Set();
    for (let step = 0; step < 12; step += 1) {
      const parentCode = String(current?.colorDe || '').trim().toUpperCase();
      if (!parentCode || seen.has(parentCode)) break;
      seen.add(parentCode);
      const parent = productByCode(parentCode);
      if (!parent || parent === current) break;
      current = parent;
    }
    return String(current?.codigo || product?.codigo || '').trim().toUpperCase();
  }

  function colorVariantLabel(product) {
    const colors = Array.isArray(product?.colores) ? product.colores.map(value => String(value || '').trim()).filter(Boolean) : [];
    return colors.length ? colors.join(' / ') : String(product?.nombre || 'Color');
  }

  function colorVariantsFor(product) {
    const rootCode = colorVariantRoot(product);
    if (!rootCode) return [];
    const variants = ALL_PRODUCTS.filter(item => item && colorVariantRoot(item) === rootCode);
    return variants.length > 1 ? variants : [];
  }

  function renderProductDetail(p) {
    const detail = $('#productDetail');
    if (!p) {
      if (window.HAKI_CATALOG_READY === false) {
        if(window.HAKI_COVER_WAITING_LIVE){if(!detail.hasAttribute('aria-busy'))window.HAKI_UI?.begin(detail,'detail',1);}
        else window.HAKI_UI?.end(detail,false);
        return;
      }
      detail.innerHTML = '<div class="detail-missing"><h1>Prenda no encontrada</h1><a href="#catalogo">Volver al catálogo</a></div>';
      return;
    }
    window.HAKI_UI?.end(detail);
    trackAnalytics('view_item', {
      currency: ANALYTICS_CURRENCY,
      value: Number(p.precio) || 0,
      items: [analyticsItem(p, 1, state.selected[p.codigo] || '')]
    });
    document.title = `${p.nombre} — HAKI`;
    const images = detailImages(p);
    const variants = colorVariantsFor(p);
    const activeColor = colorVariantLabel(p);
    const stockTotal = Number.isFinite(p.stockTotal) ? p.stockTotal : null;
    const selected = state.selected[p.codigo] || '';
    const sizeGuideType = productSizeGuideType(p);
    const showSizeGuide = !!sizeGuideType;
    detail.innerHTML = `
      <div class="local-detail-bar"><a class="detail-back" href="${esc(lastListingHash)}" aria-label="Volver a las prendas"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5-7 7 7 7"/></svg></a><span>${esc(p.nombre)}</span><button class="local-detail-cart" type="button" aria-label="Abrir carrito"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l-1 13H6L5 8Z M9 8V5a3 3 0 0 1 6 0v3"/></svg></button></div>
      <div class="detail-layout">
        <div class="detail-media show-gallery-dots">
          <div id="detailGallery" class="detail-gallery" data-photo-count="${images.length}" tabindex="0" aria-label="Fotos de ${esc(p.nombre)}">
            ${images.map((url, i) => `<img src="${esc(freshImage(url,1400))}" data-fallback="${esc(freshImage(fallbackFor(p)))}" alt="${esc(p.nombre)} · Foto ${i + 1}" width="400" height="500" decoding="async" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}${i ? '' : window.hakiFrame(p)}>`).join('')}
          </div>
          <div class="gallery-controls" ${images.length < 2 ? 'hidden' : ''}>
            <button class="header-icon" type="button" id="galleryPrev" aria-label="Foto anterior">←</button>
            <div class="gallery-dots">${images.map((_, i) => `<button type="button" data-photo="${i}" aria-label="Ver foto ${i + 1}" aria-pressed="${i === 0}"><span></span></button>`).join('')}</div>
            <button class="header-icon" type="button" id="galleryNext" aria-label="Foto siguiente">→</button>
          </div>
          ${p.masVendido === true ? `<span class="best-seller-badge detail-best-seller">${esc(String(p.etiquetaMasVendido || '').trim() || 'MÁS VENDIDO')}</span>` : ''}
        </div>
        <div class="detail-content">
          <div class="detail-summary">
            <h1>${esc(p.nombre)}</h1>
            <p class="detail-code">${esc(p.codigo)}</p>
            <button class="solid detail-add" type="button">AÑADIR AL CARRITO</button>
          </div>
          <div class="detail-options">
            <strong class="detail-price">${priceHtml(p)}</strong>
            ${variants.length > 1 ? `
              <section class="detail-color-variants" aria-label="Colores disponibles">
                <div class="detail-color-heading"><span>COLOR</span><strong>${esc(activeColor)}</strong></div>
                <div class="detail-color-rail">
                  ${variants.map(variant => `<a class="detail-color-option ${String(variant.codigo) === String(p.codigo) ? 'is-active' : ''}" href="#producto/${encodeURIComponent(variant.codigo)}" aria-label="Ver ${esc(variant.nombre)} · ${esc(colorVariantLabel(variant))}" ${String(variant.codigo) === String(p.codigo) ? 'aria-current="true"' : ''}><img src="${esc(freshImage(variant.imagen || fallbackFor(variant),360))}" data-fallback="${esc(freshImage(fallbackFor(variant),360))}" alt="${esc(colorVariantLabel(variant))}" loading="lazy" decoding="async"><span>${esc(colorVariantLabel(variant))}</span></a>`).join('')}
                </div>
              </section>
            ` : ''}
            ${stockTotal === 1 ? '<p class="detail-low-stock" role="status">Rápido, Solo queda 1</p>' : ''}
            ${showSizeGuide ? '<div class="detail-size-heading"><button id="openSizeGuide" type="button" class="size-guide-link">Guía de tallas</button></div>' : ''}
            <div id="detailSizes" class="detail-sizes" role="group" aria-label="Seleccionar talla">
              ${['S','M','L','XL'].map(size => `<button type="button" class="detail-size ${selected === size ? 'selected' : ''}" data-detail-size="${size}" aria-pressed="${selected === size}" ${p.tallas?.[size] ? '' : 'disabled'}>${size}</button>`).join('')}
            </div>
            <p id="detailSizeStatus" class="detail-size-status" role="status">${selected && p.tallas?.[selected] ? `Talla ${selected} seleccionada` : ''}</p>
            <button class="solid detail-add" type="button">AÑADIR AL CARRITO</button>
            ${p.descripcion ? `<p class="detail-description">${esc(p.descripcion)}</p>` : ''}
          </div>
        </div>
      </div>`;
    $('.local-detail-cart', detail)?.addEventListener('click', openCart);
    $$('img[data-fallback]', detail).forEach(img => img.addEventListener('error', () => { img.src = img.dataset.fallback; }, { once: true }));
    let photo = 0;
    const gallery = $('#detailGallery');
    setupZoom(gallery);
    function updateDots() { $$('[data-photo]', detail).forEach(btn => btn.setAttribute('aria-pressed', String(Number(btn.dataset.photo) === photo))); }
    function goPhoto(index) { photo = Math.max(0, Math.min(images.length - 1, index)); gallery.scrollTo({ left: photo * gallery.clientWidth, behavior: 'smooth' }); updateDots(); }
    $('#galleryPrev').addEventListener('click', () => goPhoto(photo - 1));
    $('#galleryNext').addEventListener('click', () => goPhoto(photo + 1));
    $$('[data-photo]', detail).forEach(btn => btn.addEventListener('click', () => goPhoto(Number(btn.dataset.photo))));
    gallery.addEventListener('scroll', () => { if (gallery.clientWidth) { photo = Math.round(gallery.scrollLeft / gallery.clientWidth); updateDots(); } }, { passive: true });
    gallery.addEventListener('keydown', e => { if (['ArrowLeft','ArrowRight'].includes(e.key)) { e.preventDefault(); goPhoto(photo + (e.key === 'ArrowRight' ? 1 : -1)); } });
    $$('[data-detail-size]', detail).forEach(btn => btn.addEventListener('click', () => {
      state.selected[p.codigo] = btn.dataset.detailSize;
      $$('[data-detail-size]', detail).forEach(option => {
        const active = option === btn; option.classList.toggle('selected', active); option.setAttribute('aria-pressed', String(active));
      });
      $('#detailSizeStatus').textContent = `Talla ${btn.dataset.detailSize} seleccionada`;
    }));
    $$('.detail-add', detail).forEach(btn => btn.addEventListener('click', () => {
      const size = state.selected[p.codigo];
      if (!size || !p.tallas?.[size]) {
        const available = $('[data-detail-size]:not(:disabled)', detail);
        $('#detailSizeStatus').textContent = available ? 'Seleccioná una talla para añadir la prenda.' : 'Esta prenda está agotada en todas las tallas.';
        $('#detailSizes').scrollIntoView({ behavior: 'smooth', block: 'center' });
        if (available) available.focus({ preventScroll: true });
        return;
      }
      addToCart(p.codigo);
    }));
    if (showSizeGuide) $('#openSizeGuide').addEventListener('click', () => openSizeGuide(sizeGuideType, false));
  }

  $('#closeSizeGuide').addEventListener('click', () => $('#sizeGuideDialog').close());
  $('#sizeGuideDialog').addEventListener('click', e => { if (e.target === $('#sizeGuideDialog')) $('#sizeGuideDialog').close(); });
  $('#openGlobalSizeGuide').addEventListener('click', () => {
    closeMenu();
    openSizeGuide('compression', true);
  });

  let menuBackground = null;
  function lockMenuBackground(){
    if(menuBackground)return;
    const body=document.body,root=document.documentElement;
    menuBackground={y:window.scrollY,x:window.scrollX,body:{},rootOverflow:root.style.overflow};
    ['position','top','left','right','width','overflow'].forEach(key=>{menuBackground.body[key]=body.style[key];});
    body.style.position='fixed';body.style.top=-menuBackground.y+'px';body.style.left='0';body.style.right='0';body.style.width='100%';body.style.overflow='hidden';
    root.style.overflow='hidden';
  }
  function unlockMenuBackground(){
    if(!menuBackground)return;
    const saved=menuBackground;menuBackground=null;
    Object.entries(saved.body).forEach(([key,value])=>{document.body.style[key]=value;});
    document.documentElement.style.overflow=saved.rootOverflow;
    window.scrollTo({left:saved.x,top:saved.y,behavior:'instant'});
  }

  function closeMenu() {
    unlockMenuBackground();
    $('#categoryMenu').close();
    $('#openMenu').setAttribute('aria-expanded', 'false');
    document.body.classList.remove('menu-open');
  }
  function closeSearch() {
    $('#searchPanel').hidden = true;
    $('#openSearch').setAttribute('aria-expanded', 'false');
  }
  $('#openMenu').addEventListener('click', () => {
    closeCart(); closeSearch(); lockMenuBackground(); $('#categoryMenu').showModal(); $('#closeMenu').focus({preventScroll:true});
    $('#openMenu').setAttribute('aria-expanded', 'true'); document.body.classList.add('menu-open');
  });
  $('#closeMenu').addEventListener('click', closeMenu);
  $('#categoryMenu').addEventListener('close', () => { unlockMenuBackground(); $('#openMenu').setAttribute('aria-expanded', 'false'); document.body.classList.remove('menu-open'); });
  $('#categoryMenu').addEventListener('click', e => { if (e.target === $('#categoryMenu')) closeMenu(); });
  $$('#categoryMenu a').forEach(a => a.addEventListener('click', () => { if (a.hash === location.hash) route(); else closeMenu(); }));
  $('#openSearch').addEventListener('click', () => {
    const opening = $('#searchPanel').hidden;
    closeMenu(); $('#searchPanel').hidden = !opening;
    $('#openSearch').setAttribute('aria-expanded', String(opening));
    if (opening) els.search.focus();
  });
  $('#closeSearch').addEventListener('click', () => { closeSearch(); $('#openSearch').focus(); });
  $('.rail-prev').addEventListener('click', () => $('#newProducts').scrollBy({ left: -$('#newProducts').clientWidth * .8, behavior: 'smooth' }));
  $('.rail-next').addEventListener('click', () => $('#newProducts').scrollBy({ left: $('#newProducts').clientWidth * .8, behavior: 'smooth' }));
  document.addEventListener('keydown', e => {
    if (e.key !== 'Tab' || els.drawer.getAttribute('aria-hidden') !== 'false') return;
    const items = $$('button:not(:disabled), input, select, summary, a[href]', els.drawer);
    const focusable=items.filter(el=>el.getClientRects().length);
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });
  function navigateCatalogLink(event) {
    if (event.defaultPrevented || event.button > 0 ||
        event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const quickTrigger=event.target.closest?.('button[data-quick-add]');
    if(quickTrigger&&!quickTrigger.disabled){event.preventDefault();openQuickAdd(quickTrigger.dataset.quickAdd,quickTrigger);return;}
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') ||
        (link.target && link.target !== '_self')) return;
    const destination = new URL(link.href, location.href);
    if (destination.origin !== location.origin ||
        destination.pathname !== location.pathname ||
        destination.search !== location.search || !destination.hash) return;
    // Leave the quiz, external destinations and custom controls alone.
    if (!isCatalogHash(destination.hash)) return;
    event.preventDefault();
    const source = navigationEntry();
    const isBack = (link.matches('.back-home') && (isCategoryHash(location.hash) || /^#(?:stock|nuevo-drop)$/.test(location.hash))) ||
      (link.matches('.detail-back') && !!detailCode);
    if (isBack && source.parent && listingPositions.has(source.parent)) {
      history.back();
      return;
    }
    if (destination.hash === location.hash) return;
    if (link.matches('.detail-color-option') && detailCode) {
      history.replaceState({hakiNavigation:{...source,hash:destination.hash}},'',destination.href);
      route();
      return;
    }
    // pushState avoids native fragment scrolling between click and hashchange.
    // Back/Forward still use the normal history stack and the popstate router.
    history.pushState({ hakiNavigation: {
      key: `${navigationSession}-${++entrySequence}`, hash: destination.hash,
      parent: source.key
    } }, '', destination.href);
    route();
  }
  document.addEventListener('click', navigateCatalogLink);

  window.addEventListener('hashchange', route);
  window.addEventListener('popstate', route);
  const settings=()=>window.hakiSettings(CONFIG);
  let announcementTimer;
  let announcementPaused=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let announcementIndex=0;
  function applyExperience(){
    const c=settings();
    document.documentElement.dataset.theme=c.tema==='oscuro'?'oscuro':'claro';
    document.documentElement.style.setProperty('--font-title',c.fuenteTitulos==='Horizon'?'Horizon, Poppins, sans-serif':'Poppins, sans-serif');
    document.documentElement.style.setProperty('--font-body',c.fuenteTexto==='Horizon'?'Horizon, Poppins, sans-serif':'Poppins, sans-serif');
    if(c.horizonUrl&&applyExperience.font!==c.horizonUrl){
      applyExperience.font=c.horizonUrl;
      const font=new FontFace('Horizon',`url(${JSON.stringify(window.hakiSafeLink(c.horizonUrl,''))})`,{display:'swap'});
      font.load().then(f=>document.fonts.add(f)).catch(()=>{});
    }
    const texts={'#cartDrawer .eyebrow':c.carritoAntetitulo,'#cartDrawer .drawer-head h2':c.carritoTitulo,'#cartEmpty strong':c.carritoVacio,'#cartEmpty span':c.carritoAyudaVacio,'#cartNotice':c.carritoAviso,'#shippingInfo':c.envioInformacion,'#recommendationsTitle':c.sugerenciasTitulo,'#recommendationsText':c.sugerenciasTexto,'#orderSummaryTitle':c.resumenTitulo,'#subtotalLabel':c.subtotalTexto,'#shippingLabel':c.envioTexto,'#totalLabel':c.totalTexto,'#quoteForm .form-title':c.datosTitulo,'#nameLabel':c.nombreTexto,'#departmentLabel':c.departamentoTexto,'#municipalityLabel':c.municipioTexto,'#quoteForm .whatsapp':c.whatsappTexto,'#instagramQuote':c.instagramTexto,'#formHelp':c.carritoAyuda};
    Object.entries(texts).forEach(([selector,value])=>{$(selector).textContent=value;});
    $('#cartDrawer').setAttribute('aria-label',c.carritoTitulo);
    [['#customerName',c.nombrePlaceholder],['#customerDepartment',c.departamentoPlaceholder],['#customerMunicipality',c.municipioPlaceholder],['#desktopSearch',c.buscarTexto],['#searchInput',c.buscarTexto]].forEach(([selector,value])=>$(selector).placeholder=value);
    [1,2].forEach(i=>{const b=$('#heroButton'+i),style=String(c[i===1?'estiloBotonPortada':'estiloBotonPortada2']||'').toLowerCase()==='transparente'?'transparente':'blanco';b.textContent=c[i===1?'botonPortada':'botonPortada2'];b.href=window.hakiSafeLink(c[i===1?'enlacePortada':'enlacePortada2']);b.hidden=!b.textContent.trim();b.classList.toggle('solid',style==='blanco');b.classList.toggle('outline',style==='transparente');b.dataset.heroStyle=style;});
    clearInterval(announcementTimer);
    const announcements=[c.anuncio||'Envíos desde $1',c.anuncio2,c.anuncio3].filter(v=>String(v||'').trim());
    announcementIndex=0;$('#announcementText').textContent=announcements[0];
    $('#pauseAnnouncement').textContent=announcementPaused?'▶':'Ⅱ';
    $('#pauseAnnouncement').setAttribute('aria-label',announcementPaused?'Reanudar anuncios':'Pausar anuncios');
    announcementTimer=setInterval(()=>{if(!announcementPaused&&!document.hidden){announcementIndex=(announcementIndex+1)%announcements.length;$('#announcementText').textContent=announcements[announcementIndex];}},5000);
  }
  $('#pauseAnnouncement').addEventListener('click',()=>{announcementPaused=!announcementPaused;applyExperience();});
  function renderShipping(){
    const c=settings(),t=totalsNow();
    $('#shippingMessage').textContent=t.free?c.envioListo:String(c.envioFalta).replaceAll('{monto}',money(t.remaining));
    $('#shippingProgress').value=t.progress;$('#shippingThreshold').textContent=money(t.threshold);
    renderDiscount();
    $('#cartSubtotal').textContent=money(t.subtotal);$('#shippingAmount').textContent=t.free?c.gratisTexto:money(t.shipping);els.total.textContent=money(t.total);
    $('#cartRecommendations').hidden=true;
    $('#recommendationItems').replaceChildren();
  }
  function setupZoom(gallery){
    if (!gallery) return;
    const media=gallery.parentElement;
    // El control global anterior no debe existir: en PC cada foto es independiente.
    $$('.gallery-zoom', media).forEach(btn=>btn.remove());

    const images=$$('img',gallery);
    const frames=images.map((img,index)=>{
      let frame=img.parentElement?.classList?.contains('detail-photo-frame') ? img.parentElement : null;
      if(!frame){
        frame=document.createElement('div');
        frame.className='detail-photo-frame';
        frame.dataset.photoFrame=String(index);
        img.before(frame);
        frame.append(img);
      }
      let button=$('.detail-photo-zoom',frame);
      if(!button){
        button=document.createElement('button');
        button.type='button';
        button.className='detail-photo-zoom';
        button.textContent='+';
        button.setAttribute('aria-label',`Ampliar foto ${index+1}`);
        button.setAttribute('aria-pressed','false');
        frame.append(button);
      }
      return frame;
    });

    const isDesktop=()=>window.matchMedia('(min-width:801px)').matches;
    const resetFrame=(frame)=>{
      const img=$('img',frame),button=$('.detail-photo-zoom',frame);
      frame.classList.remove('is-zoomed');
      if(img){img.style.transform='';img.style.transformOrigin='50% 50%';}
      if(button){button.textContent='+';button.setAttribute('aria-pressed','false');button.setAttribute('aria-label',`Ampliar foto ${Number(frame.dataset.photoFrame||0)+1}`);}
    };
    const toggleFrame=(frame)=>{
      if(!isDesktop()) return;
      const img=$('img',frame),button=$('.detail-photo-zoom',frame);
      if(!img||!button) return;
      const zoom=!frame.classList.contains('is-zoomed');
      if(zoom){
        frame.classList.add('is-zoomed');
        img.style.transform='scale(2)';
        button.textContent='−';
        button.setAttribute('aria-pressed','true');
        button.setAttribute('aria-label',`Reducir foto ${Number(frame.dataset.photoFrame||0)+1}`);
      }else resetFrame(frame);
    };

    frames.forEach(frame=>{
      const button=$('.detail-photo-zoom',frame);
      button?.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();toggleFrame(frame);});
      frame.addEventListener('dblclick',e=>{if(!isDesktop()) return;e.preventDefault();toggleFrame(frame);});
      frame.addEventListener('pointermove',e=>{
        if(!isDesktop()||!frame.classList.contains('is-zoomed')) return;
        const rect=frame.getBoundingClientRect();
        const img=$('img',frame);
        if(!img||!rect.width||!rect.height) return;
        const x=Math.max(0,Math.min(100,(e.clientX-rect.left)/rect.width*100));
        const y=Math.max(0,Math.min(100,(e.clientY-rect.top)/rect.height*100));
        img.style.transformOrigin=`${x}% ${y}%`;
      });
    });

    const resetAll=()=>frames.forEach(resetFrame);
    gallery.addEventListener('scroll',()=>{if(!isDesktop()) resetAll();},{passive:true});
    gallery.addEventListener('keydown',e=>{if(e.key==='Escape') resetAll();});
    window.addEventListener('resize',()=>{if(!isDesktop()) resetAll();},{passive:true});
  }
  // ---- Código de descuento ----
  function renderDiscount(){
    const row=$('#discountRow');
    if(!row)return;
    row.hidden=!(discount.valid&&state.cart.length);
    $('#discountLabel').textContent=`Código ${discount.code}`;
    $('#discountAmount').textContent='Envío gratis';
  }
  function discountStatus(text,ok){
    const status=$('#discountStatus');
    if(!status)return;
    status.hidden=!text;status.textContent=text||'';status.classList.toggle('is-ok',!!ok);
  }
  async function checkDiscount(raw){
    const code=String(raw||'').normalize('NFKC').replace(/\s+/g,'').toUpperCase().slice(0,30);
    discount.typed=code;
    if(!code){discount.code='';discount.valid=false;discount.checking='';discountStatus('');try{localStorage.removeItem(DISCOUNT_KEY);}catch{}renderCart();return;}
    if(code===discount.code&&discount.valid){discount.checking='';return;}
    discount.checking=code;discountStatus('Revisando…');
    let result=null;
    try{
      const response=await fetch('/.netlify/functions/discount-code',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({code}),signal:AbortSignal.timeout(10000)});
      result=response.ok?await response.json():null;
    }catch{}
    if(discount.typed!==code)return; // the customer kept typing
    discount.checking='';
    if(result?.valid===true){
      discount.code=result.code||code;discount.valid=true;
      discountStatus('Código aplicado: envío gratis',true);
      try{localStorage.setItem(DISCOUNT_KEY,discount.code);}catch{}
    }else{
      discount.code='';discount.valid=false;
      discountStatus(result?'Código no válido':'No se pudo revisar el código. Puedes cotizar sin él.');
      try{localStorage.removeItem(DISCOUNT_KEY);}catch{}
    }
    renderCart();
  }
  (()=>{
    const input=$('#discountCode');
    if(!input)return;
    let timer=0;
    input.addEventListener('input',()=>{
      clearTimeout(timer);
      const value=input.value;
      discount.checking=value.trim()?'pending':'';
      timer=setTimeout(()=>checkDiscount(value),650);
    });
    input.addEventListener('change',()=>{clearTimeout(timer);checkDiscount(input.value);});
    input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();clearTimeout(timer);checkDiscount(input.value);}});
    let saved='';try{saved=localStorage.getItem(DISCOUNT_KEY)||'';}catch{}
    if(saved){input.value=saved;checkDiscount(saved);}
  })();
  function reconcileCart(){state.cart=state.cart.filter(i=>{const p=productByCode(i.codigo);return p&&p.tallas?.[i.talla]&&Number.isInteger(i.cantidad)&&i.cantidad>0;});saveCart();}
  window.addEventListener('haki:catalog-updated',()=>{
    Object.keys(CONFIG).forEach(k=>delete CONFIG[k]);Object.assign(CONFIG,window.HAKI_CONFIG);
    ALL_PRODUCTS.splice(0,ALL_PRODUCTS.length,...window.HAKI_PRODUCTOS.filter(p => p.borrador !== true));COLLECTIONS.splice(0,COLLECTIONS.length,...window.hakiCollections(CONFIG));
    const d=$('#productDetail'), oldY=d.scrollTop, photo=$('#detailGallery')?.scrollLeft||0;
    reconcileCart();applyConfig();renderCollections();renderProducts();if(detailCode){renderProductDetail(productByCode(detailCode));d.scrollTop=oldY;const g=$('#detailGallery');if(g)g.scrollLeft=photo;}renderCart();
  });
  reconcileCart();
  applyConfig();
  renderCollections();
  route();
  renderCart();
})();
