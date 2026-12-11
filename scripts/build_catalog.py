#!/usr/bin/env python3
"""Descarga el catálogo público de gilsa.com y genera public/data/catalog.json.

Uso:  python3 scripts/build_catalog.py
Lee las páginas de categoría (tienda Magento) y extrae nombre, precio, SKU,
liga e imagen de cada producto. Los precios son de referencia.
"""
import concurrent.futures, datetime, time, html, json, os, re, sys, urllib.parse, urllib.request

BASE = "https://www.gilsa.com/"
# clave, etiqueta, tipo (piso | muro | objeto), ruta en gilsa.com, espacios donde aplica
B, O = ["bano", "otros"], ["otros"]
CATEGORIES = [
    # Pisos ("Baño" y "Otros espacios")
    ("piso-porcelanico", "Piso porcelánico", "piso", "recubrimientos/piso/porcelanico", B),
    ("piso-ceramico", "Piso cerámico", "piso", "recubrimientos/piso/ceramico", B),
    ("piso-gres", "Piso de gres", "piso", "recubrimientos/piso/gres", B),
    ("vinilico-spc", "Piso vinílico SPC", "piso", "innovacion/vinilicos/spc", B),
    ("vinilico-pvc", "Piso vinílico PVC", "piso", "innovacion/vinilicos/pvc", B),
    ("laminados", "Piso laminado (madera)", "piso", "innovacion/madera/laminados", O),
    ("madera-ingenieria", "Madera de ingeniería", "piso", "innovacion/madera/madera-ingenieria", O),
    ("pavers", "Pavers (exterior)", "piso", "recubrimientos/piso/pavers", O),
    ("deck", "Deck modular (exterior)", "piso", "innovacion/vinilicos/deck", O),
    # Paredes ("Baño" y "Otros espacios")
    ("muro-ceramico", "Muro cerámico", "muro", "recubrimientos/muro/ceramico", B),
    ("muro-porcelanico", "Muro porcelánico", "muro", "recubrimientos/muro/porcelanico", B),
    ("muro-gres", "Muro de gres", "muro", "recubrimientos/muro/gres", B),
    ("malla", "Mosaico en malla", "muro", "recubrimientos/decorado/malla", B),
    ("brick", "Decorado tipo brick", "muro", "recubrimientos/decorado/brick", B),
    ("piedra-natural", "Piedra natural", "muro", "recubrimientos/decorado/piedra-natural", B),
    ("panel-wpc", "Panel de muro WPC", "muro", "innovacion/vinilicos/wpc", B),
    # Productos de baño (solo "Baño")
    ("lavabos", "Lavabos", "objeto", "productos-de-agua/lavabos/lavabo", ["bano"]),
    ("sanitarios", "Sanitarios", "objeto", "productos-de-agua/sanitarios/sanitarios", ["bano"]),
    ("asientos", "Asientos para sanitario", "objeto", "productos-de-agua/sanitarios/asientos", ["bano"]),
    ("muebles-bano", "Muebles para baño", "objeto", "productos-de-agua/muebles-para-bano/mueble", ["bano"]),
    ("botiquines", "Botiquines", "objeto", "productos-de-agua/muebles-para-bano/botiquines", ["bano"]),
    ("espejos", "Espejos", "objeto", "productos-de-agua/accesorios/espejo", ["bano"]),
    ("griferia-lavabo", "Grifería para lavabo", "objeto", "productos-de-agua/griferia/lavabo", ["bano"]),
    ("griferia-regadera", "Regaderas", "objeto", "productos-de-agua/griferia/regadera", ["bano"]),
    ("griferia-tina", "Grifería para tina", "objeto", "productos-de-agua/griferia/tina", ["bano"]),
    ("tinas", "Tinas", "objeto", "productos-de-agua/spa/tinas", ["bano"]),
    ("accesorios-bano", "Accesorios de baño", "objeto", "productos-de-agua/accesorios/accesorios", ["bano"]),
]

ITEM_RE = re.compile(r"<input type='hidden' id='hidden-(\d+)' value='(.*?)' class='enhance-data")


ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "public")


def fetch_bytes(url, tries=4):
    for i in range(tries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (catalog builder)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read()
        except Exception:
            if i == tries - 1:
                raise
            time.sleep(2 * (i + 1))


def fetch(url):
    return fetch_bytes(url).decode("utf-8", "replace")


def save_image(p):
    """Guarda la foto del producto en public/img para que la app funcione como sitio estático
    (gilsa.com no permite CORS, y el navegador necesita leer los píxeles para recortar y exportar)."""
    rel = "img/%s.jpg" % p["pid"]
    dest = os.path.join(ROOT, rel)
    if not os.path.exists(dest):
        try:
            data = fetch_bytes(p["imgSrc"])
        except Exception as e:
            print("  sin imagen:", p["url"], e)
            return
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
    m = re.search(r'id="product-price-%s"[^>]*data-price-amount="([\d.]+)"' % p["pid"], page) or \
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


def list_items(path):
    """Recorre todas las páginas (?p=N) de una categoría y regresa (id, datos, imagen) de cada producto."""
    out, ids, n = [], set(), 1
    while True:
        page = fetch(BASE + path + ".html?p=%d" % n)
        tot = re.search(r'toolbar-number">(\d+)', page)
        total = int(tot.group(1)) if tot else 0
        new = 0
        for m in ITEM_RE.finditer(page):
            pid = m.group(1)
            if pid in ids:
                continue
            ids.add(pid)
            new += 1
            d = json.loads(html.unescape(m.group(2)))
            im = re.search(r'product-image-container-%s.*?<img class="product-image-photo".*?src="([^"]+)"' % pid, page, re.S)
            out.append((pid, d, html.unescape(im.group(1)) if im else ""))
        if not new or len(ids) >= total or n > 60:
            return out
        n += 1


FACETS = {"color": "color", "atr_marca": "marca", "atr_acabado": "acabado", "atr_forma": "forma"}
SKIP_VALUES = {"no aplica", "no aplica "}


def facet_values(page):
    """Lee los filtros (Color, Marca, Acabado, Forma) que Gilsa muestra en la página de categoría."""
    out = {}
    for m in re.finditer(r'"(\w+)Filter":\s*(\{"component".*?\})\}\}\}', page, re.S):
        name = m.group(1)
        if name not in FACETS:
            continue
        try:
            d = json.loads(m.group(2))
        except ValueError:
            continue
        items = d.get("items", [])
        if d.get("hasMoreItems") and d.get("ajaxLoadUrl"):
            try:
                items = json.loads(fetch(d["ajaxLoadUrl"]))
            except Exception:
                pass
        out[name] = [i["label"] for i in items if i.get("label") and i["label"].strip().lower() not in SKIP_VALUES]
    return out


def subcategories(page, path):
    """Subcategorías ("Categoría" en Gilsa) = tipo de producto (p. ej. Monomando lavabo)."""
    i = page.find('filter-options-title">Categoría<')
    if i < 0:
        return []
    block = page[i:i + 6000].split("filter-options-title", 2)[1]
    subs = re.findall(r'<a href="(https://www\.gilsa\.com/%s/[^"?]+)\.html"[^>]*>\s*(.*?)\s*</a>' % re.escape(path), block, re.S)
    return [(u[len(BASE):], text_of(t)) for u, t in subs]


def ids_in(path, query=""):
    ids, n = set(), 1
    while True:
        page = fetch(BASE + path + ".html?" + query + ("&" if query else "") + "p=%d" % n)
        tot = re.search(r'toolbar-number">(\d+)', page)
        total = int(tot.group(1)) if tot else 0
        new = {m.group(1) for m in ITEM_RE.finditer(page)} - ids
        ids |= new
        if not new or len(ids) >= total or n > 60:
            return ids
        n += 1


MATERIALS = [("vidrio", "Vidrio"), ("cristal", "Vidrio"), ("acero inox", "Acero inoxidable"), ("inoxidable", "Acero inoxidable"),
             ("latón", "Latón"), ("laton", "Latón"), ("mármol", "Mármol"), ("marmol", "Mármol"), ("piedra", "Piedra"),
             ("concreto", "Concreto"), ("cemento", "Concreto"), ("madera", "Madera"), ("mdf", "MDF"), ("resina", "Resina"),
             ("solid surface", "Solid surface"), ("aluminio", "Aluminio"), ("cerámic", "Cerámica"), ("ceramic", "Cerámica"),
             ("porcelana", "Porcelana"), ("metal", "Metal"), ("acero", "Acero")]
CAT_MATERIAL = {"piso-porcelanico": "Porcelánico", "muro-porcelanico": "Porcelánico", "piso-ceramico": "Cerámico", "muro-ceramico": "Cerámico",
                "piso-gres": "Gres", "muro-gres": "Gres", "vinilico-spc": "Vinílico SPC", "vinilico-pvc": "Vinílico PVC", "panel-wpc": "WPC",
                "laminados": "Laminado", "madera-ingenieria": "Madera de ingeniería", "piedra-natural": "Piedra natural", "malla": "Mosaico",
                "pavers": "Porcelánico", "deck": "Compuesto (WPC)"}


def add_tags(products):
    """Etiqueta cada producto con los filtros reales de Gilsa: color, marca, acabado, forma y tipo."""
    by_cat = {}
    for p in products:
        by_cat.setdefault(p["cat"], []).append(p)
    jobs = []
    for key, label, kind, path, spaces in CATEGORIES:
        if key not in by_cat:
            continue
        page = fetch(BASE + path + ".html")
        for fname, values in facet_values(page).items():
            for v in values:
                jobs.append((key, FACETS[fname], v, path, "%s=%s" % (fname, urllib.parse.quote(v))))
        for sub, name in subcategories(page, path):
            jobs.append((key, "tipo", name, sub, ""))

    def run(job):
        key, attr, value, path, query = job
        try:
            return job, ids_in(path, query)
        except Exception as e:
            print("  sin filtro:", path, query, e)
            return job, set()

    with concurrent.futures.ThreadPoolExecutor(12) as ex:
        for (key, attr, value, path, query), ids in ex.map(run, jobs):
            for p in by_cat[key]:
                if p["id"].split("-")[0] in ids:
                    a = p.setdefault("attrs", {})
                    if attr not in a:  # el primero gana (Gilsa ordena por número de productos)
                        a[attr] = value.strip().capitalize() if value.isupper() else value.strip()
    for p in products:
        a = p.setdefault("attrs", {})
        mat = CAT_MATERIAL.get(p["cat"])
        if not mat:
            low = p["name"].lower()
            mat = next((m for k, m in MATERIALS if k in low), None)
        if mat:
            a["material"] = mat
        if not a:
            del p["attrs"]


def main():
    products, cats, seen = [], [], set()
    for key, label, kind, path, spaces in CATEGORIES:
        count = 0
        for pid, d, img in list_items(path):
            price = float(d.get("price") or 0)
            if "placeholder" in img or not img or price <= 0:
                continue
            name = html.unescape(d["name"]).strip()
            url = d["url"].replace("\\/", "/")
            # Un mismo producto puede estar en dos categorías (p. ej. gres de piso y de muro).
            uid = pid if pid not in seen else "%s-%s" % (pid, key)
            seen.add(pid)
            p = {"id": uid, "pid": pid, "cat": key, "name": name, "sku": d.get("sku", ""),
                 "price": round(price, 2), "url": url, "imgSrc": img}
            if kind != "objeto":
                p["tile"] = tile_format(name) or tile_format(re.sub(r"(\d)-(\d)", r"\1.\2", url))
                box = m2_per_box(name)
                if box:
                    p["m2PerBox"] = box
            products.append(p)
            count += 1
        cats.append({"key": key, "label": label, "kind": kind, "spaces": spaces, "source": BASE + path + ".html"})
        print(f"{label}: {count}")
    with concurrent.futures.ThreadPoolExecutor(16) as ex:
        list(ex.map(enrich, products))
    for p in products:
        if not p.get("formato") and p.get("tile"):
            p["formato"] = "x".join(("%g" % v) for v in p["tile"])
    os.makedirs(os.path.join(ROOT, "img"), exist_ok=True)
    with concurrent.futures.ThreadPoolExecutor(8) as ex:
        list(ex.map(save_image, products))
    products = [p for p in products if p.get("img")]
    add_tags(products)
    for p in products:
        p.pop("pid", None)
    out = {"source": BASE, "updated": datetime.date.today().isoformat(), "categories": cats, "products": products}
    dest = os.path.join(ROOT, "data", "catalog.json")
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print(f"{len(products)} productos -> {os.path.normpath(dest)}")


def retag():
    """Solo vuelve a leer los filtros de Gilsa sobre el catálogo ya descargado (más rápido)."""
    dest = os.path.join(ROOT, "data", "catalog.json")
    with open(dest, encoding="utf-8") as f:
        out = json.load(f)
    keys = {c[0] for c in CATEGORIES}
    out["categories"] = [c for c in out["categories"] if c["key"] in keys]
    out["products"] = [p for p in out["products"] if p["cat"] in keys]
    for p in out["products"]:
        p.pop("attrs", None)
    add_tags(out["products"])
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=1)
    print("%d productos etiquetados" % len(out["products"]))


if __name__ == "__main__":
    retag() if "--tags" in sys.argv else main()
