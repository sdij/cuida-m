// Componente <brand-logo variant="horizontal" | "principal" | "dark" | "icon" />
// Renderiza las cuatro variantes oficiales de la lámina de marca CuidaM
// usando rutas relativas (compatibles con GitHub Pages) y fallback accesible.
export const BRAND_LOGO_VARIANTS = {
  horizontal: { file: "logo-horizontal.svg", width: 384, height: 96, alt: "CuidaM" },
  principal: { file: "logo-principal.svg", width: 580, height: 192, alt: "CuidaM — Movilidad, Salud, Cuidados y Madrid" },
  dark: { file: "logo-dark.svg", width: 384, height: 96, alt: "CuidaM" },
  icon: { file: "logo-icon.svg", width: 156, height: 96, alt: "CuidaM" },
};

function normalizeBase(raw) {
  if (!raw) return "brand/";
  return raw.endsWith("/") ? raw : `${raw}/`;
}

export class BrandLogo extends HTMLElement {
  static get observedAttributes() {
    return ["variant", "base", "auto-dark", "label"];
  }

  connectedCallback() {
    this.render();
  }

  attributeChangedCallback() {
    if (this.isConnected) this.render();
  }

  render() {
    const requested = (this.getAttribute("variant") ?? "horizontal").toLowerCase();
    const variant = BRAND_LOGO_VARIANTS[requested] ? requested : "horizontal";
    const meta = BRAND_LOGO_VARIANTS[variant];
    const base = normalizeBase(this.getAttribute("base"));
    const autoDark = this.hasAttribute("auto-dark") && variant !== "dark" && variant !== "icon";
    const label = this.getAttribute("label") ?? "CuidaM";

    this.classList.remove("brand--fallback");
    this.dataset.variant = variant;
    const host = this.closest("[data-brand-logo]");
    if (host) host.classList.remove("brand--fallback");

    this.textContent = "";
    const images = [];

    const makeImg = (src, cls, width, height) => {
      const img = document.createElement("img");
      img.className = cls;
      img.src = src;
      img.alt = "";
      img.width = width;
      img.height = height;
      img.decoding = "async";
      return img;
    };

    if (autoDark) {
      const lightImg = makeImg(`${base}${meta.file}`, "brand-img brand-img--light", meta.width, meta.height);
      const darkMeta = BRAND_LOGO_VARIANTS.dark;
      const darkImg = makeImg(`${base}${darkMeta.file}`, "brand-img brand-img--dark", darkMeta.width, darkMeta.height);
      images.push(lightImg, darkImg);
      this.append(lightImg, darkImg);
    } else {
      const img = makeImg(`${base}${meta.file}`, `brand-img brand-img--${variant}`, meta.width, meta.height);
      images.push(img);
      this.append(img);
    }

    const fallback = document.createElement("span");
    fallback.className = "brand-fallback";
    fallback.setAttribute("aria-hidden", "true");
    fallback.textContent = label;
    this.append(fallback);

    let failed = 0;
    const onFail = () => {
      failed += 1;
      if (failed >= images.length) {
        this.classList.add("brand--fallback");
        if (host) host.classList.add("brand--fallback");
      }
    };

    for (const img of images) {
      if (img.complete && img.naturalWidth === 0) onFail();
      else img.addEventListener("error", onFail, { once: true });
    }
  }
}

if (!customElements.get("brand-logo")) {
  customElements.define("brand-logo", BrandLogo);
}
