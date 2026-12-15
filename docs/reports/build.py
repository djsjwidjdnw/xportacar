# build.py <out_en.pdf> <out_de.pdf>: the XportACar testing report for Simon, on the
# Bradshaw Automation letterhead (navy #182742, gold #C8A24B), DejaVu fonts.
# The text is in content.py (EN and DE; build refuses dashes, "@" and links).
#
#   python docs/reports/build.py docs/reports/XportACar_Testing_Report_Dec2026_EN.pdf \
#       docs/reports/XportACar_Testing_Report_Dec2026_DE.pdf
#
# Needs reportlab, the four DejaVu Sans 2.37 TTFs (regular, bold, oblique, bold
# oblique) in docs/reports/fonts/ (kept out of git) or REPORT_FONT_DIR, and the
# Bradshaw logo (REPORT_LOGO, default the hardware-memory repo's copy, used as is).
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from reportlab.lib.pagesizes import A4
from reportlab.lib.units import mm
from reportlab.lib import colors
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.enums import TA_LEFT, TA_CENTER
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, PageTemplate, Frame, Paragraph, Spacer, Table,
                                TableStyle, KeepTogether, Flowable, NextPageTemplate)
from reportlab.pdfgen import canvas as rl_canvas
from content import EN, DE

HERE = os.path.dirname(os.path.abspath(__file__))
FONT_DIR = os.environ.get("REPORT_FONT_DIR") or os.path.join(HERE, "fonts")
LOGO = os.environ.get("REPORT_LOGO") or r"C:\Users\chase\projects\hardware-memory\assets\bradshaw-logo.png"
FONTS = {"DV": "DejaVuSans.ttf", "DVB": "DejaVuSans-Bold.ttf", "DVI": "DejaVuSans-Oblique.ttf", "DVBI": "DejaVuSans-BoldOblique.ttf"}
for _name, _file in FONTS.items():
    if not os.path.exists(os.path.join(FONT_DIR, _file)):
        raise SystemExit(f"font {_file} not found in {FONT_DIR}: put the DejaVu Sans 2.37 TTFs there "
                         "(dejavu-fonts-ttf-2.37/ttf) or set REPORT_FONT_DIR")
    pdfmetrics.registerFont(TTFont(_name, os.path.join(FONT_DIR, _file)))
if not os.path.exists(LOGO):
    raise SystemExit(f"logo not found: {LOGO} (set REPORT_LOGO)")
from reportlab.pdfbase.pdfmetrics import registerFontFamily
registerFontFamily("DV", normal="DV", bold="DVB", italic="DVI", boldItalic="DVBI")

NAVY = colors.HexColor("#182742")
GOLD = colors.HexColor("#C8A24B")
GOLD_DARK = colors.HexColor("#8f6f24")
INK = colors.HexColor("#1d2433")
GREY = colors.HexColor("#5b6475")
TINT = colors.HexColor("#f1f3f7")
GOLD_TINT = colors.HexColor("#faf5e8")
W, H = A4
LM = RM = 20 * mm

DASHES = ["-", "\u2010", "\u2011", "\u2012", "\u2013", "\u2014", "\u2015", "\u2212"]


def all_text(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from all_text(v)
    elif isinstance(obj, (list, tuple)):
        for v in obj:
            yield from all_text(v)


def check(content):
    bad = [s for s in all_text(content) if any(d in s for d in DASHES)]
    if bad:
        raise SystemExit("dash found in: " + repr(bad[:3]))
    leaks = [s for s in all_text(content) if "@" in s or "http" in s or ".com" in s.lower() and "xportacar" not in s.lower()]
    if leaks:
        raise SystemExit("address or link found in: " + repr(leaks[:3]))


S = {
    "title": ParagraphStyle("title", fontName="DVB", fontSize=16.5, leading=20.5, textColor=NAVY, spaceAfter=3),
    "subtitle": ParagraphStyle("subtitle", fontName="DV", fontSize=9.5, leading=13, textColor=GREY, spaceAfter=10),
    "intro": ParagraphStyle("intro", fontName="DV", fontSize=10, leading=14.4, textColor=INK, spaceAfter=4),
    "body": ParagraphStyle("body", fontName="DV", fontSize=9.4, leading=13.3, textColor=INK),
    "group": ParagraphStyle("group", fontName="DVB", fontSize=10, leading=12.8, textColor=NAVY, spaceBefore=5.5, spaceAfter=1.2),
    "groupnote": ParagraphStyle("groupnote", fontName="DVI", fontSize=8.8, leading=12, textColor=GOLD_DARK, spaceAfter=2),
    "bullet": ParagraphStyle("bullet", fontName="DV", fontSize=9.2, leading=12.7, textColor=INK, leftIndent=11,
                             bulletIndent=0, bulletFontName="DVB", bulletFontSize=9, bulletColor=GOLD, spaceAfter=1.2),
    "num": ParagraphStyle("num", fontName="DV", fontSize=9.2, leading=12.7, textColor=INK, leftIndent=15,
                          bulletIndent=0, bulletFontName="DVB", bulletFontSize=9.2, bulletColor=NAVY, spaceAfter=2.6),
    "label": ParagraphStyle("label", fontName="DVB", fontSize=9.8, leading=13, textColor=NAVY, spaceBefore=6, spaceAfter=2),
    "cardnum": ParagraphStyle("cardnum", fontName="DVB", fontSize=22, leading=25, textColor=NAVY, alignment=TA_CENTER),
    "cardlbl": ParagraphStyle("cardlbl", fontName="DV", fontSize=8.8, leading=11, textColor=GREY, alignment=TA_CENTER),
    "cell": ParagraphStyle("cell", fontName="DV", fontSize=9, leading=12, textColor=INK),
    "cellb": ParagraphStyle("cellb", fontName="DVB", fontSize=9, leading=12, textColor=NAVY),
    "boxtitle": ParagraphStyle("boxtitle", fontName="DVB", fontSize=11.5, leading=15, textColor=NAVY, spaceAfter=4),
    "closing": ParagraphStyle("closing", fontName="DV", fontSize=10, leading=14, textColor=INK, spaceBefore=8, spaceAfter=8),
    "sign": ParagraphStyle("sign", fontName="DVB", fontSize=11, leading=14, textColor=NAVY),
    "signco": ParagraphStyle("signco", fontName="DV", fontSize=9.5, leading=13, textColor=GREY),
}


class Heading(Flowable):
    """Section heading: a short gold bar, then the title in navy."""
    def __init__(self, text, width):
        super().__init__()
        self.text, self.width = text, width
        self.p = Paragraph(text, ParagraphStyle("h", fontName="DVB", fontSize=12.5, leading=16, textColor=NAVY))

    def wrap(self, aw, ah):
        w, h = self.p.wrap(aw - 9, ah)
        self.h = h + 13
        return aw, self.h

    def draw(self):
        c = self.canv
        c.setFillColor(GOLD)
        c.rect(0, 4, 3.2, self.h - 12, stroke=0, fill=1)
        self.p.drawOn(c, 9, 4)


class Rule(Flowable):
    """A short horizontal rule."""
    def __init__(self, width, thickness, color):
        super().__init__()
        self.w, self.t, self.c = width, thickness, color

    def wrap(self, aw, ah):
        return self.w, self.t

    def draw(self):
        self.canv.setFillColor(self.c)
        self.canv.rect(0, 0, self.w, self.t, stroke=0, fill=1)


def letterhead(c, doc, t):
    c.saveState()
    band = 33 * mm
    c.setFillColor(NAVY)
    c.rect(0, H - band, W, band, stroke=0, fill=1)
    c.setFillColor(GOLD)
    c.rect(0, H - band - 1.6, W, 1.6, stroke=0, fill=1)
    tile = 22 * mm
    x, y = LM, H - band + (band - tile) / 2
    c.drawImage(LOGO, x, y, tile, tile, mask="auto")
    c.setStrokeColor(GOLD)
    c.setLineWidth(0.8)
    c.rect(x, y, tile, tile, stroke=1, fill=0)
    c.setFillColor(colors.white)
    c.setFont("DVB", 15)
    tx = x + tile + 7 * mm
    c.drawString(tx, H - band / 2 + 1.5 * mm, "BRADSHAW AUTOMATION", charSpace=1.6)
    c.setFillColor(GOLD)
    c.setFont("DV", 8.5)
    c.drawString(tx, H - band / 2 - 4.2 * mm, t["prepared"], charSpace=0.6)
    c.setFillColor(colors.white)
    c.setFont("DVB", 10)
    c.drawRightString(W - RM, H - band / 2 + 1.5 * mm, t["band_right"][0])
    c.setFillColor(GOLD)
    c.setFont("DV", 9)
    c.drawRightString(W - RM, H - band / 2 - 4.2 * mm, t["band_right"][1])
    c.restoreState()


def later_header(c, doc, t):
    c.saveState()
    c.setFillColor(NAVY)
    c.setFont("DVB", 8.5)
    c.drawString(LM, H - 13 * mm, "BRADSHAW AUTOMATION", charSpace=1.2)
    c.setFillColor(GREY)
    c.setFont("DV", 8.5)
    c.drawRightString(W - RM, H - 13 * mm, t["title"].split(":")[0] + "  ·  " + t["band_right"][0])
    c.setStrokeColor(GOLD)
    c.setLineWidth(0.9)
    c.line(LM, H - 15.5 * mm, W - RM, H - 15.5 * mm)
    c.restoreState()


def make_canvas(t):
    class NumberedCanvas(rl_canvas.Canvas):
        def __init__(self, *a, **k):
            k["initialFontName"] = k.get("initialFontName") or "DV"
            k["initialFontSize"] = k.get("initialFontSize") or 10
            super().__init__(*a, **k)
            self._saved = []

        def showPage(self):
            self._saved.append(dict(self.__dict__))
            self._startPage()

        def save(self):
            total = len(self._saved)
            for st in self._saved:
                self.__dict__.update(st)
                self.saveState()
                self.setStrokeColor(GOLD)
                self.setLineWidth(0.6)
                self.line(LM, 14 * mm, W - RM, 14 * mm)
                self.setFillColor(GREY)
                self.setFont("DV", 7.6)
                self.drawString(LM, 9.5 * mm, t["footer"])
                self.drawRightString(W - RM, 9.5 * mm, t["page"].format(n=self._pageNumber, t=total))
                self.restoreState()
                super().showPage()
            super().save()
    return NumberedCanvas


def bullets(items, style="bullet"):
    return [Paragraph(s, S[style], bulletText="\u25aa") for s in items]


def build(t, out):
    check(t)
    doc = BaseDocTemplate(out, pagesize=A4, leftMargin=LM, rightMargin=RM, topMargin=20 * mm, bottomMargin=20 * mm,
                          title=t["title"], author="Chase Bitz, Bradshaw Automation", subject=t["subtitle"],
                          creator="Bradshaw Automation", producer="Bradshaw Automation")
    fw = W - LM - RM
    first = Frame(LM, 19 * mm, fw, H - 33 * mm - 10 * mm - 19 * mm, id="first", showBoundary=0)
    later = Frame(LM, 19 * mm, fw, H - 22 * mm - 19 * mm, id="later", showBoundary=0)
    doc.addPageTemplates([
        PageTemplate(id="First", frames=[first], onPage=lambda c, d: letterhead(c, d, t)),
        PageTemplate(id="Later", frames=[later], onPage=lambda c, d: later_header(c, d, t)),
    ])
    st = [NextPageTemplate("Later")]
    st += [Paragraph(t["title"], S["title"]), Paragraph(t["subtitle"], S["subtitle"]), Paragraph(t["intro"], S["intro"])]

    st += [Spacer(1, 4), Heading(t["h_checked"], fw), Paragraph(t["checked"], S["body"])]

    # The numbers: three cards, then a small table.
    cards = Table([[[Paragraph(n, S["cardnum"]), Paragraph(l, S["cardlbl"])] for n, l in t["num_cards"]]],
                  colWidths=[(fw - 2 * 5 * mm) / 3] * 3, hAlign="LEFT")
    cards.setStyle(TableStyle([("FONTNAME", (0, 0), (-1, -1), "DV"), 
        ("BACKGROUND", (0, 0), (-1, -1), TINT),
        ("LINEABOVE", (0, 0), (-1, 0), 2, GOLD),
        ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
    ]))
    # gaps between the cards: wrap each in its own column with spacing
    cards = Table([[Table([[c]], colWidths=[(fw - 10 * mm) / 3], style=TableStyle([("FONTNAME", (0, 0), (-1, -1), "DV"), 
        ("BACKGROUND", (0, 0), (-1, -1), TINT), ("LINEABOVE", (0, 0), (-1, 0), 2, GOLD),
        ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 8)])) for c in
        [[Paragraph(n, S["cardnum"]), Paragraph(l, S["cardlbl"])] for n, l in t["num_cards"]]]],
        colWidths=[(fw - 10 * mm) / 3 + 5 * mm, (fw - 10 * mm) / 3 + 5 * mm, (fw - 10 * mm) / 3], hAlign="LEFT")
    cards.setStyle(TableStyle([("FONTNAME", (0, 0), (-1, -1), "DV"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0),
                               ("TOPPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    head = [Paragraph(h, S["cellb"]) for h in t["num_table_head"]]
    rows = [[Paragraph(r[0], S["cellb"])] + [Paragraph(x, S["cell"]) for x in r[1:]] for r in t["num_table"]]
    tbl = Table([head] + rows, colWidths=[fw * 0.40, fw * 0.18, fw * 0.18, fw * 0.24], hAlign="LEFT")
    tbl.setStyle(TableStyle([("FONTNAME", (0, 0), (-1, -1), "DV"), 
        ("LINEBELOW", (0, 0), (-1, 0), 0.8, NAVY),
        ("LINEBELOW", (0, 1), (-1, -1), 0.4, colors.HexColor("#d9dde6")),
        ("TOPPADDING", (0, 0), (-1, -1), 4), ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
        ("LEFTPADDING", (0, 0), (-1, -1), 2),
    ]))
    st += [Spacer(1, 4), KeepTogether([Heading(t["h_numbers"], fw), cards, Spacer(1, 7), tbl, Spacer(1, 5),
                                       Paragraph(t["num_note"], S["body"])])]

    st += [Spacer(1, 4), Heading(t["h_fixed"], fw)]
    for name, note, items in t["groups"]:
        block = [Paragraph(name, S["group"])]
        if note:
            block.append(Paragraph(note, S["groupnote"]))
        block += bullets(items)
        st.append(KeepTogether(block))

    box = Table([[[Paragraph(t["h_new"], S["boxtitle"]), Paragraph(t["new"], S["body"])]]], colWidths=[fw], hAlign="LEFT")
    box.setStyle(TableStyle([("FONTNAME", (0, 0), (-1, -1), "DV"), 
        ("BACKGROUND", (0, 0), (-1, -1), GOLD_TINT), ("LINEBEFORE", (0, 0), (0, -1), 3.2, GOLD),
        ("LEFTPADDING", (0, 0), (-1, -1), 12), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
        ("TOPPADDING", (0, 0), (-1, -1), 9), ("BOTTOMPADDING", (0, 0), (-1, -1), 10),
    ]))
    st += [Spacer(1, 10), KeepTogether([box])]

    items = [Paragraph(f"<b>{label}</b> {text} <font name='DVB' color='#182742'>{t['next_label']}</font> {nxt}",
                       S["num"], bulletText=f"{i}.") for i, (label, text, nxt) in enumerate(t["open"], 1)]
    st += [Spacer(1, 8), KeepTogether([Heading(t["h_open"], fw)] + items[:2])] + items[2:]
    st += [Paragraph(t["h_questions"], S["label"])] + bullets(t["questions"])

    ready = [Heading(t["h_ready"], fw), Paragraph(t["live_label"], S["label"])] + bullets(t["live"])
    ready += [Paragraph(t["steps_label"], S["label"])]
    ready += [Paragraph(s, S["num"], bulletText=f"{i}.") for i, s in enumerate(t["steps"], 1)]
    st += [Spacer(1, 6), KeepTogether(ready)]

    sig_line = Rule(30 * mm, 1.2, GOLD)
    st += [KeepTogether([Paragraph(t["closing"], S["closing"]), sig_line, Spacer(1, 5),
                         Paragraph(t["sign_name"], S["sign"]), Paragraph(t["sign_company"], S["signco"])])]
    doc.build(st, canvasmaker=make_canvas(t))


if __name__ == "__main__":
    build(EN, sys.argv[1])
    build(DE, sys.argv[2])
    print("built", sys.argv[1], sys.argv[2])
