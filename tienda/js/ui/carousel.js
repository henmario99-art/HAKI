// Carruseles horizontales: barra de avance y botones Anterior / Siguiente.
const reducido = matchMedia("(prefers-reduced-motion: reduce)");

export function montarCarruseles(raiz) {
  raiz.querySelectorAll("[data-carrusel]").forEach((c) => {
    const pista = c.querySelector(".carr__pista");
    const prev = c.querySelector("[data-accion=carr-prev]");
    const sig = c.querySelector("[data-accion=carr-sig]");
    const barra = c.querySelector(".carr__barra");
    const pos = c.querySelector(".carr__pos");
    const porItem = c.dataset.barra === "item";
    let anchoPos = 0;
    let raf = 0;

    const medir = () => {
      c.classList.toggle("is-completo", pista.scrollWidth - pista.clientWidth <= 2);
      const total = barra.clientWidth;
      const n = pista.children.length || 1;
      anchoPos = porItem ? total / n : (total * pista.clientWidth) / Math.max(1, pista.scrollWidth);
      pos.style.width = `${anchoPos}px`;
      actualizar();
    };
    const actualizar = () => {
      raf = 0;
      const max = pista.scrollWidth - pista.clientWidth;
      const x = pista.scrollLeft;
      const t = max > 0 ? x / max : 0;
      pos.style.transform = `translate3d(${t * (barra.clientWidth - anchoPos)}px,0,0)`;
      prev.disabled = x <= 2;
      sig.disabled = x >= max - 2;
    };
    pista.addEventListener("scroll", () => (raf ||= requestAnimationFrame(actualizar)), { passive: true });
    new ResizeObserver(medir).observe(pista);

    c.paso = () => {
      const card = pista.children[0];
      const gap = parseFloat(getComputedStyle(pista).columnGap) || 0;
      const uno = card ? card.offsetWidth + gap : pista.clientWidth;
      return porItem ? uno : Math.max(1, Math.floor((pista.clientWidth + gap) / uno)) * uno;
    };
  });
}

export function moverCarrusel(boton, dir) {
  const c = boton.closest("[data-carrusel]");
  c.querySelector(".carr__pista").scrollBy({ left: dir * c.paso(), behavior: reducido.matches ? "auto" : "smooth" });
}

/** Fotos ya en caché al insertarlas: se muestran sin esperar el evento load. */
export const marcarCargadas = (raiz) =>
  raiz.querySelectorAll("img.img").forEach((img) => img.complete && img.naturalWidth && img.classList.add("is-cargada"));
