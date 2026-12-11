#!/usr/bin/env python3
"""Descarga el catálogo público de gilsa.com y genera public/data/catalog.json.

Uso:  python3 scripts/build_catalog.py
Lee las páginas de categoría (tienda Magento) y extrae nombre, precio, SKU,
liga e imagen de cada producto. Los precios son de referencia.
"""
import concurrent.futures, datetime, html, json, os, re, urllib.request

BASE = "https://www.gilsa.com/"
# clave, etiqueta, tipo (piso | muro | objeto), ruta en gilsa.com, espacios donde aplica
CATEGORIES = [
    ("piso-porcelanico", "Piso porcelánico", "piso", "recubrimientos/piso/porcelanico", ["bano", "cocina", "sala", "recamara", "exterior"]),
    ("piso-ceramico", "Piso cerámico", "piso", "recubrimientos/piso/ceramico", ["bano", "cocina", "sala", "recamara"]),
    ("vinilico-spc", "Piso vinílico SPC", "piso", "innovacion/vinilicos/spc", ["sala", "recamara", "cocina"]),
    ("laminados", "Piso laminado (madera)", "piso", "innovacion/madera/laminados", ["sala", "recamara"]),
    ("muro-ceramico", "Muro cerámico", "muro", "recubrimientos/muro/ceramico", ["bano", "cocina", "sala"]),
    ("muro-porcelanico", "Muro porcelánico", "muro", "recubrimientos/muro/porcelanico", ["bano", "cocina", "sala", "recamara"]),
    ("brick", "Decorado tipo brick", "muro", "recubrimientos/decorado/brick", ["bano", "cocina", "sala", "exterior"]),
    ("piedra-natural", "Piedra natural", "muro", "recubrimientos/decorado/piedra-natural", ["sala", "exterior", "bano"]),
    ("paneles-acusticos", "Paneles acústicos", "objeto", "innovacion/paneles-acusticos/panel-acustico", ["sala", "recamara"]),
    ("lavabos", "Lavabos", "objeto", "productos-de-agua/lavabos/lavabo", ["bano"]),
    ("sanitarios", "Sanitarios", "objeto", "productos-de-agua/sanitarios/sanitarios", ["bano"]),
    ("muebles-bano", "Muebles para baño", "objeto", "productos-de-agua/muebles-para-bano/mueble", ["bano"]),
    ("espejos", "Espejos", "objeto", "productos-de-agua/accesorios/espejo", ["bano", "recamara", "sala"]),
    ("griferia-lavabo", "Grifería para lavabo", "objeto", "productos-de-agua/griferia/lavabo", ["bano"]),
    ("griferia-regadera", "Regaderas", "objeto", "productos-de-agua/griferia/regadera", ["bano"]),
    ("accesorios-bano", "Accesorios de baño", "objeto", "productos-de-agua/accesorios/accesorios", ["bano"]),
    ("tarjas", "Tarjas", "objeto", "productos-de-agua/cocina/tarja", ["cocina"]),
    ("griferia-cocina", "Grifería para cocina", "objeto", "productos-de-agua/griferia/cocina", ["cocina"]),
]

ITEM_RE = re.compile(r"<input type='hidden' id='hidden-(\d+)' value='(.*?)' class='enhance-data")


ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")


def fetch_bytes(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (catalog builder)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def fetch(url):
    return fetch_bytes(url).decode("utf-8", "replace")


def save_image(p):
    """Guarda la foto del producto en public/img para que la app funcione como sitio estático
    (gilsa.com no permite CORS, y el navegador necesita leer los píxeles para recortar y exportar)."""
    rel = "img/%s.jpg" % p["id"]
    dest = os.path.join(ROOT, rel)
    if not os.path.exists(dest):
        data = fetch_bytes(p["imgSrc"])
        with open(dest, "wb") as f:
            f.write(data)
    p["img"] = rel


def tile_format(text):
    m = re.search(r"(\d{1,3}(?:[.,]\d)?)\s*x\s*(\d{1,3}(?:[.,]\d)?)", text, re.I)
    if not m:
        return None
    a, b = (float(v.replace(",", ".")) for v in m.groups())
    return [a, b] if 5 <= a <= 200 and 5 <= b <= 200 else None


def m2_per_box(name):
    m = re.search(r"(\d+(?:[.,]\d+)?)\s*M2\b", name, re.I)
    return float(m.group(1).replace(",", ".")) if m else None


KIND = {c[0]: c[2] for c in CATEGORIES}


def text_of(fragment):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", " ", fragment))).strip()


def enrich(p):
    """Lee la página del producto: precio final con IVA, m² por caja y formato/medidas."""
    try:
        page = fetch(p["url"])
    except Exception as e:  # sin conexión o página caída: se queda con lo del listado
        print("  sin detalle:", p["url"], e)
        return
    m = re.search(r'id="product-price-%s"[^>]*data-price-amount="([\d.]+)"' % p["id"], page) or \
        re.search(r'data-price-amount="([\d.]+)"[^>]*data-price-type="finalPrice"', page)
    if m:
        p["price"] = round(float(m.group(1)), 2)  # precio de venta con IVA (por caja o por pieza)
    m = re.search(r"PDP_box_yield\s*=\s*([\d.]+)", page)
    if m and float(m.group(1)) > 0:
        p["m2PerBox"] = round(float(m.group(1)), 4)
    m = re.search(r'class="format-attribute-wrapper">\s*<div class="format-attribute-wrapper">(.*?)</div>', page, re.S)
    fmt = text_of(m.group(1)) if m else ""
    fmt = re.sub(r"^Formato:\s*", "", fmt)
    if not fmt:
        d = re.search(r'"@type":"Product".*?"description":"((?:[^"\\]|\\.)*)"', page, re.S)
        try:
            desc = json.loads('"%s"' % d.group(1)) if d else ""
        except ValueError:
            desc = ""
        mm = re.search(r"(?:Medidas?|Dimensiones|Formato)[:\s]+([\d.,]+\s*(?:x\s*[\d.,]+\s*){1,2}(?:cm|mm|m)?)", desc, re.I)
        fmt = mm.group(1).strip() if mm else ""
    if fmt:
        p["formato"] = fmt
        if p.get("tile") is None and KIND[p["cat"]] != "objeto":
            t = tile_format(fmt)
            if t:
                p["tile"] = t


def main():
    products, cats = [], []
    for key, label, kind, path, spaces in CATEGORIES:
        page = fetch(BASE + path + ".html")
        count = 0
        for m in ITEM_RE.finditer(page):
            pid = m.group(1)
            d = json.loads(html.unescape(m.group(2)))
            im = re.search(r'product-image-container-%s.*?<img class="product-image-photo".*?src="([^"]+)"' % pid, page, re.S)
            img = html.unescape(im.group(1)) if im else ""
            price = float(d.get("price") or 0)
            if "placeholder" in img or not img or price <= 0:
                continue
            name = html.unescape(d["name"]).strip()
            url = d["url"].replace("\\/", "/")
            p = {"id": pid, "cat": key, "name": name, "sku": d.get("sku", ""),
                 "price": round(price, 2), "url": url, "imgSrc": img}
            if kind != "objeto":
                p["tile"] = tile_format(name) or tile_format(re.sub(r"(\d)-(\d)", r"\1.\2", url))
                box = m2_per_box(name)
                if box:
                    p["m2PerBox"] = box
            products.append(p)
            count += 1
        if kind != "objeto" and "otros" not in spaces:
            spaces = spaces + ["otros"]  # "Otros espacios" muestra todos los pisos y muros
        cats.append({"key": key, "label": label, "kind": kind, "spaces": spaces, "source": BASE + path + ".html"})
        print(f"{label}: {count}")
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        list(ex.map(enrich, products))
    for p in products:
        if not p.get("formato") and p.get("tile"):
            p["formato"] = "x".join(("%g" % v) for v in p["tile"])
    os.makedirs(os.path.join(ROOT, "img"), exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        list(ex.map(save_image, products))
    out = {"source": BASE, "updated": datetime.date.today().isoformat(), "categories": cats, "products": products}
    dest = os.path.join(ROOT, "data", "catalog.json")
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"{len(products)} productos -> {os.path.normpath(dest)}")


if __name__ == "__main__":
    main()
