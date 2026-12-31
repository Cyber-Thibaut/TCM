/* Arverne — billet PDF généré dans le navigateur (jsPDF + qrcode-generator, servis depuis assets/vendor).
   ARV.BilletPDF.telecharger(commande)  → enregistre « Arverne-<référence>.pdf »
   ARV.BilletPDF.qrSVG(texte, taille)   → QR code en SVG pour l'écran
   Une page de récapitulatif, puis une page par voyageur et par sens (aller, retour), DA « Basalte ».
   Billets fictifs : la mention « sans valeur de transport » figure sur chaque page. */
(function () {
  "use strict";
  const ARV = (window.ARV = window.ARV || {});
  const R = () => ARV.Resa;
  const B = (ARV.BilletPDF = {});

  const C = {
    basalte: [30, 34, 41],
    basalte2: [42, 47, 55],
    lave: [200, 70, 28],
    laveVif: [232, 87, 42],
    pierre: [138, 143, 152],
    calcaire: [233, 230, 225],
    calcaire2: [220, 215, 207],
    blanc: [255, 255, 255],
    doux: [91, 98, 117],
  };
  const GAMME = { express: [200, 70, 28], regio: [30, 34, 41], navette: [138, 143, 152], nuit: [43, 47, 92], autre: [94, 97, 104] };

  /* ---------- chargement des bibliothèques à la demande ---------- */
  const scripts = {};
  const charger = (src) =>
    (scripts[src] =
      scripts[src] ||
      new Promise((ok, ko) => {
        const s = document.createElement("script");
        s.src = src;
        s.onload = ok;
        s.onerror = () => ko(new Error("Impossible de charger " + src));
        document.head.appendChild(s);
      }));
  const qrLib = () => (window.qrcode ? Promise.resolve() : charger("/assets/vendor/qrcode-generator-1.4.4.js"));
  const pdfLib = () => (window.jspdf ? Promise.resolve() : charger("/assets/vendor/jspdf-2.5.1.umd.min.js"));

  const matrice = (texte) => {
    const q = window.qrcode;
    q.stringToBytes = q.stringToBytesFuncs["UTF-8"];
    const qr = q(0, "M");
    qr.addData(texte);
    qr.make();
    return qr;
  };
  /* QR en SVG (écran) : un seul chemin, net à toutes les tailles */
  B.qrSVG = async (texte, taille = 160) => {
    await qrLib();
    const qr = matrice(texte);
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 2} ${y + 2}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 4} ${n + 4}" width="${taille}" height="${taille}" role="img" aria-label="QR code du billet" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#1E2229"/></svg>`;
  };

  /* logo : le SVG du site rastérisé (jsPDF ne lit pas le SVG) */
  let logoP = null;
  const logo = () =>
    (logoP =
      logoP ||
      new Promise((ok) => {
        const img = new Image();
        img.onload = () => {
          try {
            const c = document.createElement("canvas");
            c.width = c.height = 360;
            c.getContext("2d").drawImage(img, 0, 0, 360, 360);
            ok(c.toDataURL("image/png"));
          } catch (e) {
            ok(null);
          }
        };
        img.onerror = () => ok(null);
        img.src = "/img/arverne.svg";
      }));

  /* image de la rame prévue (livrée Arverne) : PNG transparent → { data, w, h } ou null si absente */
  const ramesImg = {};
  const rame = (url) =>
    !url
      ? Promise.resolve(null)
      : (ramesImg[url] =
          ramesImg[url] ||
          new Promise((ok) => {
            const img = new Image();
            img.onload = () => {
              try {
                const c = document.createElement("canvas");
                c.width = img.naturalWidth;
                c.height = img.naturalHeight;
                c.getContext("2d").drawImage(img, 0, 0);
                ok({ data: c.toDataURL("image/png"), w: img.naturalWidth, h: img.naturalHeight });
              } catch (e) {
                ok(null);
              }
            };
            img.onerror = () => ok(null);
            img.src = url;
          }));
  B.rame = rame;
  const ramesPrets = {};

  /* ---------- texte : jsPDF (Helvetica, WinAnsi) ne connaît pas certains signes ---------- */
  const txt = (s) =>
    String(s ?? "")
      .replace(/[   ]/g, " ")
      .replace(/[→⟶]/g, ">")
      .replace(/[−–]/g, "-")
      .replace(/[^\x20-\x7E -ÿ€’‘“”•…—]/g, "");
  const euros = (n) => txt(Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " €");
  const hm = (iso) => {
    const d = new Date(iso);
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  };
  const jourLong = (iso) => {
    const s = new Date(iso).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const duree = (min) => {
    const h = Math.floor(min / 60),
      m = min % 60;
    return h ? h + " h " + String(m).padStart(2, "0") : m + " min";
  };
  const POS = { fenetre: "Fenêtre", couloir: "Couloir" };

  /* ---------- dessin ---------- */
  function outils(doc) {
    const fill = (c) => doc.setFillColor(c[0], c[1], c[2]);
    const draw = (c) => doc.setDrawColor(c[0], c[1], c[2]);
    const color = (c) => doc.setTextColor(c[0], c[1], c[2]);
    const font = (taille, gras = false) => (doc.setFont("helvetica", gras ? "bold" : "normal"), doc.setFontSize(taille));
    const t = (s, x, y, o = {}) => doc.text(Array.isArray(s) ? s.map(txt) : txt(s), x, y, o);
    /* surtitre en capitales espacées, couleur lave par défaut */
    const sur = (s, x, y, c = C.lave, o = {}) => (font(6.8, true), color(c), t(String(s).toUpperCase(), x, y, Object.assign({ charSpace: 0.45 }, o)));
    /* forme « tuile » : coins arrondis haut-gauche et bas-droit */
    const tuile = (x, y, w, h, r, style = "F") => {
      const k = 0.5523 * r;
      doc.lines(
        [
          [w - r, 0],
          [0, h - r],
          [0, k, -r + k, r, -r, r],
          [-(w - r), 0],
          [0, -(h - r)],
          [0, -k, r - k, -r, r, -r],
        ],
        x + r,
        y,
        [1, 1],
        style,
        true
      );
    };
    return { fill, draw, color, font, t, sur, tuile };
  }

  /* bandeau Basalte commun à toutes les pages */
  function bandeau(doc, O, img, titre, droite) {
    const { fill, color, font, t, sur } = O;
    fill(C.basalte);
    doc.rect(0, 0, 210, 44, "F");
    /* diagonale de lave et filets calcaire */
    fill(C.lave);
    doc.lines([[10, 0], [-34, 44], [-10, 0]], 192, 0, [1, 1], "F", true);
    fill([70, 74, 80]);
    doc.lines([[2, 0], [-34, 44], [-2, 0]], 206, 0, [1, 1], "F", true);
    doc.lines([[2, 0], [-34, 44], [-2, 0]], 214, 0, [1, 1], "F", true);
    if (img) doc.addImage(img, "PNG", 14, 11, 22, 22);
    else fill(C.lave), doc.rect(14, 11, 22, 22, "F");
    font(25, true);
    color(C.calcaire);
    t("ARVERNE", 41, 24, { charSpace: 1.4 });
    sur(titre, 41.5, 31.5, C.laveVif);
    if (droite) {
      sur(droite[0], 150, 17, C.pierre, { align: "right" });
      font(19, true);
      color(C.calcaire);
      t(droite[1], 150, 27, { align: "right", charSpace: 1.2 });
      if (droite[2]) font(7.5), color(C.pierre), t(droite[2], 150, 33, { align: "right" });
    }
  }
  function pied(doc, O, cmd, page, total) {
    const { fill, color, font, t } = O;
    fill(C.basalte);
    doc.rect(0, 283, 210, 14, "F");
    fill(C.lave);
    doc.rect(0, 283, 210, 1.2, "F");
    font(7);
    color(C.calcaire2);
    t("Arverne, la compagnie ferroviaire de TCM · siège à Clermont-Ferrand · Billet fictif émis le " + new Date(cmd.emise).toLocaleString("fr-FR", { dateStyle: "long", timeStyle: "short" }) + ", sans valeur de transport.", 14, 291);
    color(C.pierre);
    t(page + " / " + total, 196, 291, { align: "right" });
  }

  /* ---------- page récapitulatif ---------- */
  function recap(doc, O, cmd, img) {
    const { fill, draw, color, font, t, sur } = O;
    bandeau(doc, O, img, "Confirmation de commande", ["Référence dossier", cmd.reference, cmd.etat === "annulee" ? "Commande annulée" : "Commande confirmée"]);
    let y = 60;
    font(20, true);
    color(C.basalte);
    t("Bon voyage !", 14, y);
    font(10);
    color(C.doux);
    y += 7;
    t(doc.splitTextToSize("Vos billets sont aux pages suivantes, un par voyageur et par trajet. Présentez le QR code au contrôle, sur téléphone ou imprimé. Places attribuées dans la voiture et la classe indiquées.", 182), 14, y);
    y += 18;
    cmd.voyages.forEach((v, iv) => {
      for (const sens of ["aller", "retour"]) {
        const s = v[sens];
        if (!s) continue;
        const tr = s.trajet;
        const h = 22 + tr.legs.length * 6;
        if (y + h > 250) return;
        draw(C.calcaire2);
        doc.setLineWidth(0.3);
        O.tuile(14, y, 182, h, 4, "S");
        fill(sens === "aller" ? C.lave : C.basalte);
        doc.rect(14, y + 4, 1.6, h - 8, "F");
        sur((sens === "aller" ? "Aller" : "Retour") + " · " + jourLong(tr.depart), 20, y + 7);
        font(13, true);
        color(C.basalte);
        t(tr.de + "  >  " + tr.a, 20, y + 14);
        font(9, true);
        t(hm(tr.depart) + " - " + hm(tr.arrivee), 190, y + 14, { align: "right" });
        font(8);
        color(C.doux);
        tr.legs.forEach((l, k) => t(`${l.libelle}  ·  ${l.de} ${hm(l.depart)} > ${l.a} ${hm(l.arrivee)}`, 20, y + 20 + k * 6));
        t(v.voyageurs.length + " voyageur" + (v.voyageurs.length > 1 ? "s" : "") + " · " + R().CLASSES[s.classe].nom, 190, y + 20, { align: "right" });
        y += h + 4;
      }
    });
    /* total */
    y = Math.max(y + 4, 200);
    fill(C.calcaire);
    O.tuile(14, y, 182, 34, 5, "F");
    sur("Montant réglé", 20, y + 9, C.doux);
    font(22, true);
    color(C.basalte);
    t(euros(cmd.total), 20, y + 22);
    font(8);
    color(C.doux);
    t("Paiement fictif : aucune carte bancaire n'a été demandée ni débitée.", 20, y + 29);
    sur("Émise le", 190, y + 9, C.doux, { align: "right" });
    font(10, true);
    color(C.basalte);
    t(new Date(cmd.emise).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" }), 190, y + 16, { align: "right" });
    font(8);
    color(C.doux);
    t("Échange et annulation sans frais jusqu'au départ", 190, y + 23, { align: "right" });
    t("depuis « Mes billets » sur le site Arverne.", 190, y + 28, { align: "right" });
  }

  /* répartition des trains d'un trajet sur les pages du billet : [[0,1,2],[3]] ; une carte n'est jamais coupée */
  function groupesLegs(tr) {
    const cout = (l, k) => {
      const r = ramesPrets[l.image];
      return (k > 0 ? 8 : 0) + 30 + (r ? (Math.min(112, (12 * r.w) / r.h) * r.h) / r.w + 7 : 0) + 3;
    };
    const groupes = [];
    let cur = [],
      y = 142;
    tr.legs.forEach((l, k) => {
      const c = cout(l, k);
      if (cur.length && y + c > 276) groupes.push(cur), (cur = []), (y = 72);
      cur.push(k);
      y += c;
    });
    groupes.push(cur);
    /* la dernière page porte aussi le prix et les conditions : il faut y laisser la place */
    const d = groupes.length - 1;
    const fin = groupes[d].reduce((a, k) => a + cout(tr.legs[k], k), d === 0 ? 142 : 72);
    if (groupes[d].length > 1 && fin > 258) groupes.push([groupes[d].pop()]);
    return groupes;
  }

  /* ---------- page billet (un voyageur, un sens) ---------- */
  function billet(doc, O, cmd, iv, sens, ip, img, qrs, partie = 0) {
    const { fill, draw, color, font, t, sur } = O;
    const v = cmd.voyages[iv];
    const s = v[sens];
    const tr = s.trajet;
    const p = v.voyageurs[ip];
    const T = R().TYPES[p.type] || R().TYPES.adulte;
    const num = R().numeroBillet(cmd.reference, iv, sens, ip);
    bandeau(doc, O, img, (partie ? "E-billet · suite · " : "E-billet · ") + R().CLASSES[s.classe].nom, ["Référence dossier", cmd.reference, (sens === "aller" ? "Aller" : "Retour") + " · billet " + num]);
    if (cmd.etat === "annulee") {
      doc.saveGraphicsState && doc.saveGraphicsState();
      font(60, true);
      color([200, 70, 28]);
      t("ANNULÉ", 105, 170, { align: "center", angle: 28 });
      doc.restoreGraphicsState && doc.restoreGraphicsState();
    }
    let y = 58;
    if (partie > 0) {
      /* page de suite : rappel du billet, puis les trains restants */
      sur("Voyageur", 14, y);
      font(11, true);
      color(C.basalte);
      t(((p.prenom || "") + " " + (p.nom || "").toUpperCase()).trim() || "Voyageur " + (ip + 1), 40, y);
      font(9);
      color(C.doux);
      t((sens === "aller" ? "Aller" : "Retour") + " · " + jourLong(tr.depart) + "  ·  " + tr.de + " > " + tr.a + "  ·  " + hm(tr.depart) + " - " + hm(tr.arrivee), 14, y + 7);
      t("Suite de votre trajet", 14, y + 13);
    }
    if (partie === 0) {
    /* voyageur */
    sur("Voyageur", 14, y);
    font(17, true);
    color(C.basalte);
    t(((p.prenom || "") + " " + (p.nom || "").toUpperCase()).trim() || "Voyageur " + (ip + 1), 14, y + 8);
    font(9);
    color(C.doux);
    t(T.nom + (T.coef < 1 && T.coef > 0 ? " · réduction " + Math.round((1 - T.coef) * 100) + " %" : T.coef === 0 ? " · gratuit, sans place attribuée" : "") + "  ·  " + R().CLASSES[s.classe].nom, 14, y + 14);

    /* trajet principal */
    y = 86;
    sur((sens === "aller" ? "Aller" : "Retour") + " · " + jourLong(tr.depart), 14, y);
    font(30, true);
    color(C.basalte);
    t(hm(tr.depart), 14, y + 13);
    t(hm(tr.arrivee), 82, y + 13);
    draw(C.lave);
    doc.setLineWidth(0.8);
    doc.line(50, y + 9, 76, y + 9);
    fill(C.lave);
    doc.triangle(76, y + 7.2, 79.5, y + 9, 76, y + 10.8, "F");
    font(10.5, true);
    const w = 62;
    t(doc.splitTextToSize(tr.de, w - 4)[0], 14, y + 20);
    t(doc.splitTextToSize(tr.a, w)[0], 82, y + 20);
    font(8.5);
    color(C.doux);
    const l0 = tr.legs[0],
      ln = tr.legs[tr.legs.length - 1];
    t(l0.voieDe ? "Voie " + l0.voieDe : "Voie affichée en gare", 14, y + 25);
    t(ln.voieA ? "Voie " + ln.voieA : "", 82, y + 25);
    font(8.5, true);
    color(C.basalte);
    t(duree(tr.duree) + "  ·  " + (tr.correspondances ? tr.correspondances + " correspondance" + (tr.correspondances > 1 ? "s" : "") : "direct"), 14, y + 33);

    /* QR */
    const q = qrs;
    const n = q.getModuleCount();
    const taille = 46,
      x0 = 150,
      y0 = 54;
    fill(C.blanc);
    doc.rect(x0 - 2, y0 - 2, taille + 4, taille + 4, "F");
    draw(C.calcaire2);
    doc.setLineWidth(0.3);
    doc.rect(x0 - 2, y0 - 2, taille + 4, taille + 4, "S");
    fill(C.basalte);
    const m = taille / n;
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) doc.rect(x0 + c * m, y0 + r * m, m + 0.02, m + 0.02, "F");
    font(7);
    color(C.doux);
    t("À présenter au contrôle", x0 + taille / 2, y0 + taille + 7, { align: "center" });
    font(8, true);
    color(C.basalte);
    t(num, x0 + taille / 2, y0 + taille + 11.5, { align: "center", charSpace: 0.3 });

    }
    /* détail des trains : sur plusieurs pages si besoin, une carte n'est jamais coupée */
    const GR = groupesLegs(tr);
    const idx = GR[partie];
    const derniere = partie === GR.length - 1;
    if (partie === 0) {
      y = 132;
      draw(C.calcaire2);
      doc.setLineWidth(0.3);
      doc.setLineDashPattern([1.2, 1.2], 0);
      doc.line(14, y - 6, 196, y - 6);
      doc.setLineDashPattern([], 0);
      sur("Votre trajet", 14, y);
      y += 5;
    } else {
      y = 72;
    }
    idx.forEach((k) => {
      const l = tr.legs[k];
      if (k > 0) {
        const attente = Math.round((new Date(l.depart) - new Date(tr.legs[k - 1].arrivee)) / 60000);
        font(8, true);
        color(C.lave);
        t("Correspondance à " + l.de + " · " + duree(attente), 22, y + 4.5);
        y += 8;
      }
      const ri = ramesPrets[l.image] || null;
      const rw = ri ? Math.min(112, (12 * ri.w) / ri.h) : 0;
      const rh = ri ? (rw * ri.h) / ri.w : 0;
      const h = 30 + (ri ? rh + 7 : 0);
      fill(C.calcaire);
      O.tuile(14, y, 182, h, 4, "F");
      const g = GAMME[l.gamme] || GAMME.autre;
      fill(g);
      doc.rect(14, y + 4, 1.8, h - 8, "F");
      /* étiquette du train */
      font(8, true);
      const lab = l.libelle.toUpperCase();
      const lw = doc.getTextWidth(txt(lab)) + 2 + 6;
      fill(g);
      O.tuile(21, y + 4.5, lw, 6.5, 1.6, "F");
      color(C.blanc);
      t(lab, 24, y + 9, { charSpace: 0.3 });
      font(7.5);
      color(C.doux);
      t("Direction " + l.terminus + (l.materiel ? "  ·  " + l.materiel : ""), 23 + lw, y + 9);
      /* horaires */
      font(13, true);
      color(C.basalte);
      t(hm(l.depart), 21, y + 19);
      t(hm(l.arrivee), 21, y + 26);
      font(9.5, true);
      t(doc.splitTextToSize(l.de, 70)[0], 37, y + 19);
      t(doc.splitTextToSize(l.a, 70)[0], 37, y + 26);
      font(8);
      color(C.doux);
      t(l.voieDe ? "voie " + l.voieDe : "", 108, y + 19);
      t(l.voieA ? "voie " + l.voieA : "", 108, y + 26);
      if (ri) {
        doc.addImage(ri.data, "PNG", 21, y + 29.5, rw, rh);
        font(6.5);
        color(C.doux);
        t("Rame prévue : " + (l.materiel || "matériel Arverne"), 21, y + 29.5 + rh + 3.6);
      }
      /* place */
      const pl = ((s.places || [])[k] || [])[ip];
      draw(C.calcaire2);
      doc.line(128, y + 5, 128, y + 26);
      if (pl) {
        sur("Voiture", 134, y + 10, C.doux);
        sur("Place", 156, y + 10, C.doux);
        font(17, true);
        color(C.basalte);
        t(String(pl.voiture), 134, y + 19);
        t(String(pl.place), 156, y + 19);
        font(8);
        color(C.doux);
        t((POS[pl.pos] || "") + " · " + R().CLASSES[s.classe].court + " classe", 134, y + 25.5);
      } else {
        font(9, true);
        color(C.basalte);
        t(T.place ? "Placement libre" : "Sans place", 134, y + 17);
        font(8);
        color(C.doux);
        t(T.place ? "en " + R().CLASSES[s.classe].nom : "sur les genoux d'un adulte", 134, y + 23);
      }
      y += h + 3;
    });

    /* prix et conditions : sur la dernière page du billet */
    if (!derniere) return;
    const ligne = R()
      .detailPrix(v)
      .lignes.find((x) => x.sens === sens && x.voyageur === ip);
    y = Math.max(y + 6, 236);
    draw(C.calcaire2);
    doc.line(14, y - 3, 196, y - 3);
    sur("Prix de ce billet", 14, y + 4, C.doux);
    font(18, true);
    color(C.basalte);
    t(euros(ligne ? ligne.prix : 0), 14, y + 13);
    font(7.5);
    color(C.doux);
    const cond = [
      "Billet nominatif, valable uniquement dans le ou les trains indiqués, à la date indiquée.",
      "Échangeable et remboursable sans frais jusqu'au départ du premier train. Présentez-vous sur le quai 5 minutes avant le départ.",
      "Les correspondances bus et tram TCM ne sont pas incluses. Horaires " + (tr.theorique ? "théoriques, à confirmer la veille du départ." : "issus de l'exploitation en temps réel."),
    ];
    t(doc.splitTextToSize(cond.join(" "), 128), 68, y + 3.5);
  }

  /** génère le PDF d'une commande et le propose au téléchargement ; renvoie le nombre de pages */
  B.telecharger = async (cmd, { nomFichier } = {}) => {
    await Promise.all([qrLib(), pdfLib()]);
    const img = await logo();
    /* images des rames de toutes les circulations de la commande (repli : pas d'image) */
    const urls = new Set();
    cmd.voyages.forEach((v) => ["aller", "retour"].forEach((s) => v[s] && v[s].trajet.legs.forEach((l) => l.image && urls.add(l.image))));
    await Promise.all([...urls].map(async (u) => (ramesPrets[u] = await rame(u))));
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
    doc.setProperties({ title: "Billets Arverne " + cmd.reference, subject: "Billets de train Arverne (fictifs)", author: "Arverne, par TCM", creator: "tcm-mobilite" });
    const O = outils(doc);
    const pages = [() => recap(doc, O, cmd, img)];
    cmd.voyages.forEach((v, iv) =>
      ["aller", "retour"].forEach((sens) => {
        if (!v[sens]) return;
        v.voyageurs.forEach((_, ip) => {
          const q = matrice(R().contenuQR(cmd, iv, sens, ip));
          groupesLegs(v[sens].trajet).forEach((_, partie) => pages.push(() => billet(doc, O, cmd, iv, sens, ip, img, q, partie)));
        });
      })
    );
    pages.forEach((dessiner, i) => {
      if (i) doc.addPage();
      dessiner();
      pied(doc, O, cmd, i + 1, pages.length);
    });
    doc.save(nomFichier || "Arverne-" + cmd.reference + ".pdf");
    return pages.length;
  };
})();
