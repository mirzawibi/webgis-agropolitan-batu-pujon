"""build_data.py â€” olah data pipeline Skenario A menjadi data web (webgis/data/).
Jalankan dari folder webgis:  python build_data.py
Sumber: Output_PolaRuang_2036/03_output (Skenario A, BUKAN SKENARIO_B_revisi) dan Struktur Ruang Perwil.
"""
import json, re, zipfile
from pathlib import Path
import numpy as np
import pandas as pd
import geopandas as gpd
import shapely
from shapely.geometry import LineString, mapping

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
OUT3 = ROOT / "Output_PolaRuang_2036" / "03_output"
STR = ROOT / "Struktur Ruang Perwil"
DATA = HERE / "data"; DATA.mkdir(exist_ok=True)
TMP = HERE / "_tmp"; TMP.mkdir(exist_ok=True)
EPSG = 32749
TOTAL_HA = 35223.5
cek = []

PALET = {
    "HL": (50, 95, 40), "THR": (185, 165, 255), "HP": (125, 180, 55), "PS": (5, 215, 215),
    "BA": (151, 219, 242), "RTH-2": (65, 105, 0), "RTH-7": (90, 255, 0), "PK": (245, 155, 30),
    "HK": (155, 0, 255), "P-1": (200, 245, 70), "P-2": (230, 255, 75), "P-3": (175, 175, 55),
    "P-4": (185, 235, 185), "IK-2": (130, 185, 210), "KPI": (105, 0, 0), "W": (255, 165, 255),
    "PD": (235, 155, 60), "R": (255, 160, 0), "K": (255, 70, 70), "KT": (155, 155, 155),
    "FUS": (95, 0, 95), "IR": (235, 180, 85), "RTNH": (0, 95, 95), "EB": (255, 5, 75),
    "TR": (215, 55, 0),
}
INDUK = {"RTH*": "RTH-2", "K*": "K", "IR*": "IR"}  # kode sementara -> warna kelas induk
NAMA = {
    "BA": "Badan Air", "HL": "Kawasan Hutan Lindung", "PS": "Kawasan Perlindungan Setempat",
    "THR": "Taman Hutan Raya", "HP": "Kawasan Hutan Produksi Tetap", "P-1": "Kawasan Tanaman Pangan",
    "P-2": "Kawasan Hortikultura", "P-3": "Kawasan Perkebunan", "P-4": "Kawasan Peternakan",
    "IK-2": "Kawasan Perikanan Budi Daya", "KPI": "Kawasan Peruntukan Industri", "W": "Kawasan Pariwisata",
    "PK": "Kawasan Permukiman Perkotaan", "PD": "Kawasan Permukiman Perdesaan", "TR": "Kawasan Transportasi",
    "HK": "Kawasan Pertahanan dan Keamanan", "R": "Kawasan Perumahan",
    "FUS": "Kawasan Fasilitas Umum dan Fasilitas Sosial", "RTNH": "Kawasan Ruang Terbuka Non Hijau",
    "EB": "Tempat Evakuasi Bencana", "IR": "Kawasan Infrastruktur Perkotaan",
    "K": "Kawasan Perdagangan dan Jasa", "KT": "Kawasan Perkantoran", "RTH-2": "Taman Kota",
    "RTH-7": "Pemakaman", "RTH*": "Ruang Terbuka Hijau (sementara)",
    "K*": "Kawasan Perdagangan dan Jasa (sementara)", "IR*": "Kawasan Infrastruktur Perkotaan (sementara)",
}
JALAN = {"Arteri Primer": (255, 81, 0), "Kolektor Primer": (255, 140, 0), "Kolektor Sekunder": (255, 200, 0),
         "Lokal Primer": (178, 178, 255), "Lokal Sekunder": (178, 178, 255),
         "Lingkungan Primer": (130, 130, 130), "Lingkungan Sekunder": (156, 156, 156)}


def hx(rgb):
    return "#%02x%02x%02x" % tuple(rgb)


def warna_kode(k):
    k = INDUK.get(k, k)
    return hx(PALET[k]) if k in PALET else "#cccccc"


def round_geom(g, nd=6):
    return shapely.set_precision(g, 10 ** -nd) if False else shapely.transform(g, lambda c: np.round(c, nd))


def tulis(gdf, nama, props):
    g = gdf.to_crs(4326).copy()
    g["geometry"] = [round_geom(x) for x in g.geometry]
    feats = []
    for i, r in enumerate(g.itertuples(index=False)):
        p = {}
        for c in props:
            v = getattr(r, c)
            if v is None or (isinstance(v, float) and np.isnan(v)):
                continue
            if isinstance(v, (np.integer,)): v = int(v)
            if isinstance(v, (np.floating,)): v = float(v)
            p[c] = v
        feats.append({"type": "Feature", "id": int(r.ID) if "ID" in g.columns else i,
                      "properties": p, "geometry": mapping(r.geometry)})
    fc = {"type": "FeatureCollection", "features": feats}
    path = DATA / nama
    path.write_text(json.dumps(fc, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    mb = path.stat().st_size / 1e6
    cek.append(f"{nama}: {len(feats)} fitur, {mb:.2f} MB {'OK' if mb <= 6 else 'MELEBIHI 6 MB'}")
    return fc


def node_coverage(gdf):
    """Noding ulang: semua batas digabung, dipolygonize, tiap muka dikembalikan ke poligon asalnya."""
    g = np.asarray(shapely.set_precision(gdf.geometry.values, 0.01))
    lines = shapely.union_all(shapely.boundary(g))
    faces = gpd.GeoDataFrame(geometry=list(shapely.get_parts(shapely.polygonize(shapely.get_parts(lines)))), crs=gdf.crs)
    rp = gpd.GeoDataFrame(geometry=faces.representative_point(), crs=gdf.crs)
    src = gpd.GeoDataFrame({"_i": np.arange(len(gdf))}, geometry=list(g), crs=gdf.crs)
    j = gpd.sjoin(rp, src, predicate="within", how="inner")
    j = j[~j.index.duplicated()]
    faces = faces.loc[j.index].assign(_i=j._i.values)
    d = faces.dissolve("_i")
    out = gdf.copy()
    out["geometry"] = [shapely.make_valid(d.geometry.get(i)) if i in d.index else gdf.geometry.iloc[i]
                       for i in range(len(gdf))]
    out["geometry"] = [shapely.unary_union([p for p in shapely.get_parts(x) if p.geom_type == "Polygon"])
                       for x in out.geometry]
    return out


def simplify_coverage(gdf, tol=5.0):
    gdf = node_coverage(gdf)
    geoms = gdf.geometry.values
    simp = shapely.coverage_simplify(np.asarray(geoms), tol)
    out = gdf.copy(); out["geometry"] = simp
    return out


def cek_coverage(asli, simp, nama):
    u0 = shapely.union_all(asli.geometry.values)
    u1 = shapely.union_all(simp.geometry.values)
    s1 = simp.area.sum()
    overlap = (s1 - u1.area) / 1e4
    holes = lambda u: sum(len(p.interiors) for p in getattr(u, "geoms", [u]))
    valid = shapely.coverage_is_valid(np.asarray(simp.geometry.values))
    cek.append(f"{nama}: coverage_is_valid={valid}; tumpang tindih={overlap:.4f} ha; "
               f"lubang dalam asli={holes(u0)} -> setelah={holes(u1)}; luas union asli={u0.area/1e4:.2f} ha, "
               f"setelah={u1.area/1e4:.2f} ha")


# ---------------------------------------------------------------- pola ruang
eks = gpd.read_file(OUT3 / "output1_pola_ruang_eksisting.gpkg", fid_as_index=True)
r36 = gpd.read_file(OUT3 / "output2_pola_ruang_rencana.gpkg", layer="pola_ruang_2036", fid_as_index=True)
kerja = pd.read_csv(OUT3 / "tabel_kerja_perubahan_12_4b.csv")
eks["ID"] = eks.index.astype(int); r36["ID"] = r36.index.astype(int)
eks["BERUBAH"] = eks.ID.isin(kerja.ID_POLIGON_OUTPUT1).astype(int)

luas_e = eks.area.sum() / 1e4; luas_r = r36.area.sum() / 1e4
cek.append(f"Total luas eksisting={luas_e:.2f} ha, 2036={luas_r:.2f} ha, acuan {TOTAL_HA} -> "
           f"{'OK' if abs(luas_e-TOTAL_HA)<=0.1 and abs(luas_r-TOTAL_HA)<=0.1 else 'GAGAL'}")

r36["KELAS_TAMPIL"] = r36.KODKWS.str.split("/").str[-1]
r36["HOLDING"] = r36.KODKWS.str.contains("/").astype(int)
r36["BERUBAH"] = r36.ID.isin(kerja.ID_POLIGON).astype(int)
kcols = ["PAKET", "TAHAP", "KODKWS_SEMULA", "KODKWS_USULAN", "KRITERIA_REGULASI", "BUKTI_ANALISIS",
         "FAKTA_PENDUKUNG", "SWP", "STATUS_LANDASAN", "AKL_MODUS", "C3_RERATA"]
r36 = r36.join(kerja.set_index("ID_POLIGON")[kcols], on="ID")
nb = int(r36.BERUBAH.sum())
cek.append(f"Poligon BERUBAH=1: {nb}; baris tabel kerja: {len(kerja)} -> {'OK' if nb == len(kerja) else 'GAGAL'}")
r36["LUAS_GEOM"] = r36.area / 1e4  # untuk statistik (dari geometri asli)

eks_s = simplify_coverage(eks); cek_coverage(eks, eks_s, "eksisting")
r36_s = simplify_coverage(r36); cek_coverage(r36, r36_s, "rencana2036")
base = ["NAMOBJ", "KODKWS", "WADMKC", "LUASHA", "KP2B_2", "KRB_03"]
tulis(eks_s, "eksisting.geojson", ["ID"] + base + ["BERUBAH"])
tulis(r36_s, "rencana2036.geojson", ["ID"] + base + ["KELAS_TAMPIL", "HOLDING", "BERUBAH"] + kcols)

# ---------------------------------------------------------------- batas & outline
bat = eks.dissolve("WADMKC").reset_index()[["WADMKC", "geometry"]]
bat["geometry"] = bat.buffer(0.01).buffer(-0.01)
bat_s = simplify_coverage(bat, 10)
bat_s["ID"] = range(len(bat_s))
tulis(bat_s, "batas.geojson", ["WADMKC"])
wil = gpd.GeoDataFrame({"ID": [0], "NAMA": ["Wilayah studi"]},
                       geometry=[shapely.union_all(bat_s.geometry.values).buffer(0)], crs=EPSG)
tulis(wil, "wilayah.geojson", ["NAMA"])

bat_ll = bat.to_crs(4326)
minx, miny, maxx, maxy = bat_ll.total_bounds
W = 1000.0
kx = W / (maxx - minx); ky = kx / np.cos(np.radians((miny + maxy) / 2))
H = (maxy - miny) * ky
paths = []
for g in simplify_coverage(bat, 40).to_crs(4326).geometry:
    for poly in getattr(g, "geoms", [g]):
        c = np.asarray(poly.exterior.coords)
        pts = [f"{(x-minx)*kx:.1f},{(maxy-y)*ky:.1f}" for x, y in c]
        paths.append("M" + "L".join(pts) + "Z")
(DATA / "outline.svgpath").write_text("".join(paths), encoding="utf-8")
svg_box = [0, 0, round(W), round(H)]

# ---------------------------------------------------------------- stats
ch = r36[r36.BERUBAH == 1].copy()
swp_g = gpd.read_file(OUT3 / "output3_swp_agropolitan.gpkg", layer="swp_agropolitan")


def grp(df, col):
    a = df.groupby(col).agg(ha=("LUAS_GEOM", "sum"), n=("ID", "count")).reset_index()
    return [{"k": str(r[col]), "ha": round(float(r.ha), 2), "n": int(r.n)} for _, r in a.iterrows()]


ch["SWP_ID"] = ch.SWP.str.extract(r"^(SWP [IV]+) ")[0]
ch["USUL"] = ch.KODKWS_USULAN.str.split("/").str[-1]
sk = ch.groupby(["PAKET", "KODKWS_SEMULA", "USUL"]).LUAS_GEOM.sum().reset_index()
codes_e = eks.assign(A=eks.area / 1e4).groupby("KODKWS").A.sum()
codes_r = r36.groupby("KODKWS").LUAS_GEOM.sum()
allc = sorted(set(codes_e.index) | set(codes_r.index), key=lambda k: (("/" in k), k))
neraca = [{"k": k, "nama": NAMA.get(k, NAMA.get(k.split("/")[-1], "")) if "/" not in k else
           f"Holding zone {k.split('/')[0]} â†’ {k.split('/')[1]}",
           "eks": round(float(codes_e.get(k, 0)), 2), "r36": round(float(codes_r.get(k, 0)), 2)} for k in allc]
leg = {}
for kk, sub in eks.groupby("WADMKK"):
    leg[kk] = sorted(set(sub.KODKWS) | set(r36[r36.WADMKK == kk].KELAS_TAMPIL))
paket_label = {"P1": "Peternakan terpadu Pujon (→ P-4)", "P2": "Peternakan Bumiaji (→ P-4)",
               "P3": "Industri pengolahan susu (→ KPI)", "P4": "Agrowisata susu (→ W)",
               "P6a": "Simpul perdagangan & jasa susu (→ K)"}
stats = {
    "total_ha": TOTAL_HA, "luas_geom": round(luas_r, 2),
    "ha_berubah": round(float(ch.LUAS_GEOM.sum()), 2),
    "pct_berubah": round(float(ch.LUAS_GEOM.sum()) / TOTAL_HA * 100, 3),
    "n_berubah": int(len(ch)), "n_swp": int(len(swp_g)),
    "per_paket": grp(ch, "PAKET"), "per_kecamatan": grp(ch, "WADMKC"), "per_swp": grp(ch, "SWP_ID"),
    "per_paket_tahap": grp(ch.assign(PT=ch.PAKET + " " + ch.TAHAP.astype(int).astype(str)), "PT"),
    "per_swp_paket": [{"p": p, "swp": k, "ha": round(float(v), 2), "n": int(n)} for ((p, k), v), n in
                      zip(ch.groupby(["PAKET", "SWP_ID"]).LUAS_GEOM.sum().items(), ch.groupby(["PAKET", "SWP_ID"]).size().values)],
    "per_paket_kec": [{"p": p, "kec": k, "ha": round(float(v), 2)} for (p, k), v in
                      ch.groupby(["PAKET", "WADMKC"]).LUAS_GEOM.sum().items()],
    "sankey": [{"p": r.PAKET, "s": r.KODKWS_SEMULA, "t": r.USUL, "ha": round(float(r.LUAS_GEOM), 2)} for r in sk.itertuples()],
    "neraca": neraca, "legend": leg, "paket_label": paket_label,
    "terkunci": {"ha": round(float(swp_g.L_TERKUNCI.sum()), 2),
                 "dikendalikan": round(float(swp_g.L_DIKENDALIKAN.sum()), 2),
                 "didorong": round(float(swp_g.L_DIDORONG.sum()), 2)},
    "svg_box": svg_box, "bounds": [round(float(v), 5) for v in bat_ll.total_bounds],
}
stats["terkunci"]["pct"] = round(stats["terkunci"]["ha"] / TOTAL_HA * 100, 1)
# rincian terkunci dari geometri (untuk keterangan)
lind = eks[eks.KODKWS.isin(["HL", "PS", "THR", "BA", "RTH-2", "RTH-7", "RTH*"])].area.sum() / 1e4
hut = eks[eks.KODKWS.isin(["HP"])].area.sum() / 1e4
kp2b = eks[(eks.KP2B_2 != "Tidak Ada") & ~eks.KODKWS.isin(["HL", "PS", "THR", "BA", "HP"])].area.sum() / 1e4
stats["terkunci"].update({"lindung": round(float(lind), 1), "hutan_produksi": round(float(hut), 1),
                          "kp2b": round(float(kp2b), 1)})
cek.append(f"Statistik: {stats['ha_berubah']} ha berubah ({stats['pct_berubah']}%), {stats['n_berubah']} poligon; "
           f"selisih dengan SUM(LUASHA) tabel kerja = {stats['ha_berubah'] - kerja.LUASHA.sum():.4f} ha")

# ---------------------------------------------------------------- SWP
swp = swp_g.copy()
pus = gpd.read_file(OUT3 / "output3_swp_agropolitan.gpkg", layer="swp_pusat")
simp = gpd.read_file(OUT3 / "output3_swp_agropolitan.gpkg", layer="swp_simpul_susu")
swp_cols = ["SWP_ID", "NAMA_SWP", "KEC", "PUSAT", "HIER_PUSAT", "FUNGSI_UTAMA", "FUNGSI_PENDUKUNG", "TUJUAN",
            "LUAS_HA", "L_TERKUNCI", "L_DIKENDALIKAN", "L_DIDORONG", "ARAHAN_KHUSUS", "SAPI_2025", "SAPI_2036",
            "PDDK_2024", "PDDK_2036", "PAKET_PERUBAHAN", "SIMPUL_SUSU", "STATUS"]
swp["JENIS"] = "wilayah"; swp["ID"] = range(len(swp))
swp_s = simplify_coverage(swp, 10)
pus = pus.merge(swp[["SWP_ID", "NAMA_SWP"]], on="SWP_ID"); pus["JENIS"] = "pusat"
simp = simp.merge(swp[["SWP_ID", "NAMA_SWP"]], on="SWP_ID"); simp["JENIS"] = "simpul"
simp = simp.rename(columns={"SIMPUL": "PUSAT"})
allswp = pd.concat([swp_s[swp_cols + ["JENIS", "geometry"]],
                    pus[["SWP_ID", "NAMA_SWP", "PUSAT", "HIER_PUSAT", "LOKASI", "JENIS", "geometry"]],
                    simp[["SWP_ID", "NAMA_SWP", "PUSAT", "JENIS", "geometry"]]], ignore_index=True)
allswp = gpd.GeoDataFrame(allswp, crs=EPSG); allswp["ID"] = range(len(allswp))
tulis(allswp, "swp.geojson", swp_cols + ["JENIS", "LOKASI"])
cek.append(f"SWP: {len(swp)} poligon; titik pusat dari layer swp_pusat ({len(pus)}); simpul susu {len(simp)}")

# ---------------------------------------------------------------- jaringan
def garis(fn, cols, nama, dissolve=False):
    g = gpd.read_file(STR / fn).to_crs(EPSG)
    g = g[cols + ["geometry"]].copy()
    if dissolve:
        g = g.fillna("-").dissolve(cols).reset_index()
        g["geometry"] = shapely.line_merge(g.geometry.values)
    g["geometry"] = g.simplify(3)
    g["ID"] = range(len(g))
    return tulis(g, nama, cols)


garis("Jaringan Jalan.shp", ["fungsi_jln", "nama", "hierarki"], "jalan.geojson")
garis("Jaringan Sanitasi dan Limbah Ternak.shp", ["klas_sanit", "jenis", "hierarki"], "limbah.geojson", True)
garis("Jaringan Pipa Air Bersih.shp", ["klas_air", "jenis", "hierarki"], "airbersih.geojson", True)
garis("Jaringan Listrik.shp", ["jenis_jar", "kls_tegang", "hierarki"], "listrik.geojson", True)
garis("Jaringan Drainase.shp", ["klas_drain", "jenis", "hierarki"], "drainase.geojson", True)

# ---------------------------------------------------------------- sarana
zd = TMP / "sarana"
if not (zd / "Sarana Perwil" / "Perjas.shp").exists():
    with zipfile.ZipFile(STR / "Sarana Perwil.zip") as z:
        z.extractall(zd)
sd = zd / "Sarana Perwil"
parts = []
def rd(n):
    g = gpd.read_file(sd / f"{n}.shp")
    if g.crs is None: g = g.set_crs(4326)
    return g.to_crs(EPSG)
pp = rd("Pos_Penampungan"); pp = pp[pp.Name.str.contains("susu", case=False, na=False)]
pp["KELAS"] = "Pos Penampungan Susu (MCU)"; parts.append(pp)
sp = rd("Sarana_Pendukung")
sp = sp[sp.Kelas.isin(["Peternakan", "Koperasi", "Rumah Susu", "Pengolahan Susu", "Wisata Susu", "UMKM/Produk Olahan"])]
sp["KELAS"] = sp.Kelas; parts.append(sp)
pj = rd("Perjas"); pj["KELAS"] = "Perdagangan & Jasa"; parts.append(pj)
kr = rd("Kebudayaan_Rekreasi"); kr["KELAS"] = "Wisata & Rekreasi"; parts.append(kr)
ks = rd("Kesehatan"); ks = ks[ks.Name.str.contains("Pasar Hewan Pujon Lor", case=False, na=False)]
ks["KELAS"] = "Pasar Hewan"; parts.append(ks)
sar = gpd.GeoDataFrame(pd.concat([p[["Name", "KELAS", "geometry"]] for p in parts], ignore_index=True), crs=EPSG)
sar = sar.rename(columns={"Name": "NAMA"})
sar["NAMA"] = sar.NAMA.str.strip()
keep = []
for i, r in sar.iterrows():
    dup = any(sar.loc[j, "NAMA"].lower() == r.NAMA.lower() and sar.loc[j, "geometry"].distance(r.geometry) < 50
              for j in keep)
    if not dup: keep.append(i)
n0 = len(sar); sar = sar.loc[keep].reset_index(drop=True); sar["ID"] = range(len(sar))
tulis(sar, "sarana.geojson", ["NAMA", "KELAS"])
cek.append(f"Sarana: {n0} titik -> {len(sar)} setelah buang duplikat (<50 m, nama sama); kelas: "
           + ", ".join(f"{k}={v}" for k, v in sar.KELAS.value_counts().items()))
cek.append(f"Pos_Penampungan non-susu (titik evakuasi) dibuang: {len(rd('Pos_Penampungan')) - len(pp)}")

# ---------------------------------------------------------------- aliran
olah = sar[sar.KELAS.isin(["Koperasi", "Pengolahan Susu"])]
al = []
for r in pus.itertuples():
    d = olah.distance(r.geometry); j = d.idxmin()
    al.append({"SWP_ID": r.SWP_ID, "DARI": r.PUSAT, "KE": olah.loc[j, "NAMA"], "JARAK_M": round(float(d[j])),
               "geometry": LineString([r.geometry.centroid.coords[0][:2], olah.loc[j, "geometry"].centroid.coords[0][:2]])})
al = gpd.GeoDataFrame(al, crs=EPSG); al["ID"] = range(len(al))
tulis(al, "aliran.geojson", ["SWP_ID", "DARI", "KE", "JARAK_M"])

# ---------------------------------------------------------------- program
prog = pd.read_csv(OUT3 / "tabel_indikasi_program_bab14.csv")
usul_paket = kerja.groupby("KODKWS_USULAN").PAKET.agg(lambda s: sorted(set(s))).to_dict()
yrs = [str(y) for y in range(2027, 2037)]
progs = []
for r in prog.to_dict("records"):
    teks = " ".join(str(r.get(c, "")) for c in prog.columns)
    pk = set(re.findall(r"\bP(?:6a|[1-6])\b", teks))
    for kode in re.split(r"[,;]\s*", str(r["Kode_pola_ruang"])):
        kode = kode.strip()
        if kode.startswith("*/"):
            for u, ps in usul_paket.items():
                if u.endswith(kode[1:]): pk.update(ps)
        elif kode in usul_paket:
            pk.update(usul_paket[kode])
    pk.discard("P5"); pk.discard("P6")
    kecs = ["Kecamatan " + k.strip() for k in str(r["Kecamatan_dilayani"]).split(",")]
    pk = {p for p in pk if ((kerja.PAKET == p) & kerja.WADMKC.isin(kecs)).any()}
    aktif = [int(y) for y in yrs if str(r.get(y, "")).strip().lower() in ("v", "x", "1", "âœ“", "true")]
    progs.append({
        "No": int(r["No"]), "Bagian": r["Bagian"], "Sub_bagian": r.get("Sub_bagian"), "Kelompok": r["Kelompok"],
        "Program_utama": r["Program_utama"], "Lokasi": r["Lokasi"], "Besaran": r["Besaran"],
        "Kode_pola_ruang": r["Kode_pola_ruang"], "Instansi_pelaksana": r["Instansi_pelaksana"],
        "Sumber_pembiayaan": r.get("Sumber_pembiayaan"), "Tahun": aktif,
        "Kecamatan_dilayani": [k.strip() for k in str(r["Kecamatan_dilayani"]).split(",")],
        "Dasar": r["Dasar"], "PAKET": sorted(pk),
    })
progs = [{k: (None if isinstance(v, float) and np.isnan(v) else v) for k, v in p.items()} for p in progs]
(DATA / "program.json").write_text(json.dumps(progs, ensure_ascii=False, indent=0), encoding="utf-8")
cek.append(f"Program: {len(progs)} baris CSV -> {len(progs)} kartu; dengan PAKET: {sum(1 for p in progs if p['PAKET'])}")

# ---------------------------------------------------------------- palette & stats
pal = {"pola": {k: hx(v) for k, v in PALET.items()}, "induk": INDUK, "nama": NAMA,
       "holding": {"arsir": "#ff0000", "garis": hx((104, 104, 104))},
       "jalan": {k: hx(v) for k, v in JALAN.items()}}
(DATA / "palette.json").write_text(json.dumps(pal, ensure_ascii=False, indent=1), encoding="utf-8")
(DATA / "stats.json").write_text(json.dumps(stats, ensure_ascii=False, indent=1), encoding="utf-8")

tot = sum(f.stat().st_size for f in DATA.iterdir()) / 1e6
cek.append(f"Ukuran total data: {tot:.2f} MB")
(DATA / "cek_data.txt").write_text("\n".join(cek) + "\n", encoding="utf-8")
print("\n".join(cek))


