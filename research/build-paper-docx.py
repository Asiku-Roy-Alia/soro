"""Build the publication-facing DOCX from soro-paper-revised.md.

The Markdown file remains the canonical editable mathematical source.  This
builder creates a deterministic, styled Word manuscript and applies explicit
page, style, list, and table geometry instead of relying on Word defaults.
"""

from __future__ import annotations

import re
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.style import WD_STYLE_TYPE
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT, WD_TABLE_ALIGNMENT
from docx.enum.text import (
    WD_ALIGN_PARAGRAPH,
    WD_BREAK,
    WD_LINE_SPACING,
    WD_TAB_ALIGNMENT,
)
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor


ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "soro-paper-revised.md"
OUTPUT = ROOT / "soro-paper-revised.docx"

PAGE_WIDTH_DXA = 12240
PAGE_HEIGHT_DXA = 15840
CONTENT_WIDTH_DXA = 9360
TABLE_INDENT_DXA = 120
CELL_MARGINS_DXA = {"top": 80, "bottom": 80, "start": 120, "end": 120}

NAVY = "203748"
BLUE = "2E74B5"
DARK_BLUE = "1F4D78"
INK = "202124"
MUTED = "606A73"
LIGHT_FILL = "F4F6F9"
LIGHT_RULE = "D7DDE3"
WHITE = "FFFFFF"


def rgb(hex_value: str) -> RGBColor:
    return RGBColor.from_string(hex_value)


def set_run_font(
    run,
    name: str = "Calibri",
    size: float | None = None,
    color: str | None = None,
    bold: bool | None = None,
    italic: bool | None = None,
):
    run.font.name = name
    if run._element.get_or_add_rPr().rFonts is None:
        run._element.get_or_add_rPr().append(OxmlElement("w:rFonts"))
    rfonts = run._element.get_or_add_rPr().rFonts
    rfonts.set(qn("w:ascii"), name)
    rfonts.set(qn("w:hAnsi"), name)
    rfonts.set(qn("w:eastAsia"), name)
    if size is not None:
        run.font.size = Pt(size)
    if color is not None:
        run.font.color.rgb = rgb(color)
    if bold is not None:
        run.bold = bold
    if italic is not None:
        run.italic = italic


def set_cell_shading(cell, fill: str):
    tc_pr = cell._tc.get_or_add_tcPr()
    shd = tc_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        tc_pr.append(shd)
    shd.set(qn("w:fill"), fill)
    shd.set(qn("w:val"), "clear")


def set_cell_margins(cell):
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = tc_pr.find(qn("w:tcMar"))
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for side, value in CELL_MARGINS_DXA.items():
        node = tc_mar.find(qn(f"w:{side}"))
        if node is None:
            node = OxmlElement(f"w:{side}")
            tc_mar.append(node)
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")


def set_repeat_table_header(row):
    tr_pr = row._tr.get_or_add_trPr()
    header = tr_pr.find(qn("w:tblHeader"))
    if header is None:
        header = OxmlElement("w:tblHeader")
        tr_pr.append(header)
    header.set(qn("w:val"), "true")


def set_table_borders(table):
    tbl_pr = table._tbl.tblPr
    borders = tbl_pr.find(qn("w:tblBorders"))
    if borders is None:
        borders = OxmlElement("w:tblBorders")
        tbl_pr.append(borders)
    for edge in ("top", "left", "bottom", "right", "insideH", "insideV"):
        node = borders.find(qn(f"w:{edge}"))
        if node is None:
            node = OxmlElement(f"w:{edge}")
            borders.append(node)
        node.set(qn("w:val"), "single")
        node.set(qn("w:sz"), "4")
        node.set(qn("w:space"), "0")
        node.set(qn("w:color"), LIGHT_RULE)


def set_table_geometry(table, widths_dxa: list[int]):
    assert sum(widths_dxa) == CONTENT_WIDTH_DXA
    table.autofit = False
    table.alignment = WD_TABLE_ALIGNMENT.LEFT
    tbl_pr = table._tbl.tblPr

    layout = tbl_pr.find(qn("w:tblLayout"))
    if layout is None:
        layout = OxmlElement("w:tblLayout")
        tbl_pr.append(layout)
    layout.set(qn("w:type"), "fixed")

    tbl_w = tbl_pr.find(qn("w:tblW"))
    if tbl_w is None:
        tbl_w = OxmlElement("w:tblW")
        tbl_pr.append(tbl_w)
    tbl_w.set(qn("w:w"), str(CONTENT_WIDTH_DXA))
    tbl_w.set(qn("w:type"), "dxa")

    tbl_ind = tbl_pr.find(qn("w:tblInd"))
    if tbl_ind is None:
        tbl_ind = OxmlElement("w:tblInd")
        tbl_pr.append(tbl_ind)
    tbl_ind.set(qn("w:w"), str(TABLE_INDENT_DXA))
    tbl_ind.set(qn("w:type"), "dxa")

    grid = table._tbl.tblGrid
    for child in list(grid):
        grid.remove(child)
    for width in widths_dxa:
        grid_col = OxmlElement("w:gridCol")
        grid_col.set(qn("w:w"), str(width))
        grid.append(grid_col)

    for row in table.rows:
        for index, cell in enumerate(row.cells):
            tc_pr = cell._tc.get_or_add_tcPr()
            tc_w = tc_pr.find(qn("w:tcW"))
            if tc_w is None:
                tc_w = OxmlElement("w:tcW")
                tc_pr.append(tc_w)
            tc_w.set(qn("w:w"), str(widths_dxa[index]))
            tc_w.set(qn("w:type"), "dxa")
            cell.width = Inches(widths_dxa[index] / 1440)
            set_cell_margins(cell)


def choose_table_widths(headers: list[str]) -> list[int]:
    count = len(headers)
    normalized = [header.strip().lower() for header in headers]
    if count == 9 and normalized[0] in {"row", ""}:
        return [720] + [1080] * 8
    if count == 6 and any("rotation" in value for value in normalized):
        return [580, 700, 1800, 2450, 900, 2930]
    if count == 2:
        return [4900, 4460]
    base = CONTENT_WIDTH_DXA // count
    widths = [base] * count
    widths[-1] += CONTENT_WIDTH_DXA - sum(widths)
    return widths


def add_page_field(paragraph):
    run = paragraph.add_run()
    begin = OxmlElement("w:fldChar")
    begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = " PAGE "
    separate = OxmlElement("w:fldChar")
    separate.set(qn("w:fldCharType"), "separate")
    text = OxmlElement("w:t")
    text.text = "1"
    end = OxmlElement("w:fldChar")
    end.set(qn("w:fldCharType"), "end")
    for element in (begin, instr, separate, text, end):
        run._r.append(element)
    set_run_font(run, "Calibri", 9, MUTED)


def add_hyperlink(paragraph, label: str, url: str):
    part = paragraph.part
    relationship_id = part.relate_to(
        url,
        "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
        is_external=True,
    )
    hyperlink = OxmlElement("w:hyperlink")
    hyperlink.set(qn("r:id"), relationship_id)
    run = OxmlElement("w:r")
    r_pr = OxmlElement("w:rPr")
    color = OxmlElement("w:color")
    color.set(qn("w:val"), BLUE)
    underline = OxmlElement("w:u")
    underline.set(qn("w:val"), "single")
    r_pr.extend([color, underline])
    run.append(r_pr)
    text = OxmlElement("w:t")
    text.text = label
    run.append(text)
    hyperlink.append(run)
    paragraph._p.append(hyperlink)


def shade_paragraph(paragraph, fill: str):
    p_pr = paragraph._p.get_or_add_pPr()
    shd = p_pr.find(qn("w:shd"))
    if shd is None:
        shd = OxmlElement("w:shd")
        p_pr.append(shd)
    shd.set(qn("w:fill"), fill)


def set_keep_with_next(paragraph):
    paragraph.paragraph_format.keep_with_next = True


def create_numbering(document: Document) -> tuple[int, int]:
    numbering = document.part.numbering_part.element

    abstract_ids = [
        int(node.get(qn("w:abstractNumId")))
        for node in numbering.findall(qn("w:abstractNum"))
    ]
    num_ids = [
        int(node.get(qn("w:numId"))) for node in numbering.findall(qn("w:num"))
    ]

    def add_definition(fmt: str, marker: str) -> int:
        abstract_id = (max(abstract_ids) + 1) if abstract_ids else 1
        abstract_ids.append(abstract_id)
        abstract = OxmlElement("w:abstractNum")
        abstract.set(qn("w:abstractNumId"), str(abstract_id))
        multi = OxmlElement("w:multiLevelType")
        multi.set(qn("w:val"), "singleLevel")
        abstract.append(multi)
        level = OxmlElement("w:lvl")
        level.set(qn("w:ilvl"), "0")
        start = OxmlElement("w:start")
        start.set(qn("w:val"), "1")
        num_fmt = OxmlElement("w:numFmt")
        num_fmt.set(qn("w:val"), fmt)
        lvl_text = OxmlElement("w:lvlText")
        lvl_text.set(qn("w:val"), marker)
        suff = OxmlElement("w:suff")
        suff.set(qn("w:val"), "tab")
        p_pr = OxmlElement("w:pPr")
        tabs = OxmlElement("w:tabs")
        tab = OxmlElement("w:tab")
        tab.set(qn("w:val"), "num")
        tab.set(qn("w:pos"), "540")
        tabs.append(tab)
        ind = OxmlElement("w:ind")
        ind.set(qn("w:left"), "540")
        ind.set(qn("w:hanging"), "280")
        p_pr.extend([tabs, ind])
        level.extend([start, num_fmt, lvl_text, suff, p_pr])
        abstract.append(level)
        numbering.append(abstract)

        num_id = (max(num_ids) + 1) if num_ids else 1
        num_ids.append(num_id)
        num = OxmlElement("w:num")
        num.set(qn("w:numId"), str(num_id))
        reference = OxmlElement("w:abstractNumId")
        reference.set(qn("w:val"), str(abstract_id))
        num.append(reference)
        numbering.append(num)
        return num_id

    return add_definition("bullet", "•"), add_definition("decimal", "%1.")


def apply_numbering(paragraph, num_id: int):
    p_pr = paragraph._p.get_or_add_pPr()
    num_pr = p_pr.find(qn("w:numPr"))
    if num_pr is None:
        num_pr = OxmlElement("w:numPr")
        p_pr.append(num_pr)
    ilvl = OxmlElement("w:ilvl")
    ilvl.set(qn("w:val"), "0")
    num_id_element = OxmlElement("w:numId")
    num_id_element.set(qn("w:val"), str(num_id))
    num_pr.extend([ilvl, num_id_element])


LATEX_REPLACEMENTS = {
    r"\mathbb Z": "ℤ",
    r"\mathbb{Z}": "ℤ",
    r"\geq": "≥",
    r"\leq": "≤",
    r"\equiv": "≡",
    r"\neq": "≠",
    r"\in": "∈",
    r"\sum": "Σ",
    r"\cdot": "·",
    r"\times": "×",
    r"\rightarrow": "→",
    r"\to": "→",
    r"\leftarrow": "←",
    r"\ldots": "…",
    r"\pmod": " mod ",
    r"\bmod": " mod ",
    r"\mu": "μ",
    r"\rho": "ρ",
    r"\pi": "π",
    r"\gcd": "gcd",
    r"\square": "□",
    r"\big": "",
    r"\left": "",
    r"\right": "",
    r"\quad": "  ",
    r"\,": "",
    r"\!": "",
    r"\ ": " ",
    r"\{": "{",
    r"\}": "}",
}


def latex_readable(value: str) -> str:
    text = value.strip()
    text = re.sub(r"\\begin\{(?:aligned|cases)\}", "", text)
    text = re.sub(r"\\end\{(?:aligned|cases)\}", "", text)
    text = re.sub(r"\\(?:text|mathrm|operatorname)\{([^{}]*)\}", r"\1", text)

    previous = None
    while previous != text:
        previous = text
        text = re.sub(
            r"\\binom\{([^{}]+)\}\{([^{}]+)\}",
            r"C(\1, \2)",
            text,
        )
        text = re.sub(
            r"\\frac\{([^{}]+)\}\{([^{}]+)\}",
            r"(\1)/(\2)",
            text,
        )
        text = re.sub(
            r"\\frac\{([^{}]+)\}([A-Za-z0-9])",
            r"(\1)/\2",
            text,
        )

    for source, target in LATEX_REPLACEMENTS.items():
        text = text.replace(source, target)
    text = re.sub(r"\\\\(?:\[[^\]]+\])?", "\n", text)
    text = re.sub(r"\\tag\{([^{}]+)\}", r"   (\1)", text)
    text = re.sub(r"_\{([^{}]+)\}", r"_(\1)", text)
    text = re.sub(r"\^\{([^{}]+)\}", r"^(\1)", text)
    text = text.replace("&", " ")
    text = text.replace("{", "").replace("}", "")
    text = re.sub(r"([A-Za-z0-9])C\(", r"\1 · C(", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r" *\n *", "\n", text)
    text = re.sub(r"\n{2,}", "\n", text)
    return text.strip()


TOKEN_PATTERN = re.compile(
    r"(\[[^\]]+\]\(https?://[^)]+\)|`[^`]+`|\\\(.*?\\\)|\*\*[^*]+\*\*|\*[^*]+\*)"
)


def add_inline(paragraph, text: str, size: float = 11, color: str = INK):
    position = 0
    for match in TOKEN_PATTERN.finditer(text):
        if match.start() > position:
            run = paragraph.add_run(text[position : match.start()])
            set_run_font(run, size=size, color=color)
        token = match.group(0)
        if token.startswith("["):
            link_match = re.match(r"\[([^\]]+)\]\((https?://[^)]+)\)", token)
            if link_match:
                add_hyperlink(paragraph, link_match.group(1), link_match.group(2))
        elif token.startswith("`"):
            run = paragraph.add_run(token[1:-1])
            set_run_font(run, "Consolas", size - 0.5, color=DARK_BLUE)
        elif token.startswith(r"\("):
            run = paragraph.add_run(latex_readable(token[2:-2]))
            set_run_font(run, "Cambria Math", size, color=color, italic=True)
        elif token.startswith("**"):
            run = paragraph.add_run(token[2:-2])
            set_run_font(run, size=size, color=color, bold=True)
        else:
            run = paragraph.add_run(token[1:-1])
            set_run_font(run, size=size, color=color, italic=True)
        position = match.end()
    if position < len(text):
        run = paragraph.add_run(text[position:])
        set_run_font(run, size=size, color=color)


def configure_styles(document: Document):
    styles = document.styles

    normal = styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    normal.font.color.rgb = rgb(INK)
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
    normal.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
    normal.paragraph_format.space_before = Pt(0)
    normal.paragraph_format.space_after = Pt(8)
    normal.paragraph_format.line_spacing = 1.333
    normal.paragraph_format.widow_control = True

    heading_tokens = {
        "Heading 1": (16, BLUE, 18, 10),
        "Heading 2": (13, BLUE, 12, 6),
        "Heading 3": (12, DARK_BLUE, 8, 4),
    }
    for style_name, (size, color, before, after) in heading_tokens.items():
        style = styles[style_name]
        style.font.name = "Calibri"
        style.font.size = Pt(size)
        style.font.bold = True
        style.font.color.rgb = rgb(color)
        style._element.rPr.rFonts.set(qn("w:ascii"), "Calibri")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Calibri")
        style.paragraph_format.space_before = Pt(before)
        style.paragraph_format.space_after = Pt(after)
        style.paragraph_format.line_spacing = 1.0
        style.paragraph_format.keep_with_next = True
        style.paragraph_format.keep_together = True

    for name, size, color in (
        ("Paper Title", 30, NAVY),
        ("Paper Subtitle", 15, DARK_BLUE),
        ("Equation Display", 11, INK),
        ("Code Block", 9, DARK_BLUE),
        ("Table Text", 9, INK),
    ):
        if name not in styles:
            style = styles.add_style(name, WD_STYLE_TYPE.PARAGRAPH)
        else:
            style = styles[name]
        style.font.name = "Cambria Math" if name == "Equation Display" else "Calibri"
        style.font.size = Pt(size)
        style.font.color.rgb = rgb(color)
        style._element.rPr.rFonts.set(
            qn("w:ascii"), "Cambria Math" if name == "Equation Display" else "Calibri"
        )
        style._element.rPr.rFonts.set(
            qn("w:hAnsi"), "Cambria Math" if name == "Equation Display" else "Calibri"
        )

    styles["Paper Title"].paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styles["Paper Title"].paragraph_format.space_after = Pt(10)
    styles["Paper Subtitle"].paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styles["Paper Subtitle"].paragraph_format.space_after = Pt(24)
    styles["Equation Display"].paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    styles["Equation Display"].paragraph_format.space_before = Pt(6)
    styles["Equation Display"].paragraph_format.space_after = Pt(10)
    styles["Equation Display"].paragraph_format.keep_together = True
    styles["Code Block"].paragraph_format.left_indent = Inches(0.25)
    styles["Code Block"].paragraph_format.right_indent = Inches(0.25)
    styles["Code Block"].paragraph_format.space_before = Pt(3)
    styles["Code Block"].paragraph_format.space_after = Pt(3)
    styles["Code Block"].paragraph_format.line_spacing = 1.0
    styles["Table Text"].paragraph_format.space_before = Pt(0)
    styles["Table Text"].paragraph_format.space_after = Pt(0)
    styles["Table Text"].paragraph_format.line_spacing = 1.0


def configure_section(section):
    section.page_width = Inches(8.5)
    section.page_height = Inches(11)
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.492)
    section.footer_distance = Inches(0.492)
    section.different_first_page_header_footer = True

    header = section.header
    p = header.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    p.paragraph_format.space_after = Pt(0)
    run = p.add_run("PERPETUAL RELAY SOWING IN SORO")
    set_run_font(run, "Calibri", 8.5, MUTED, bold=True)

    footer = section.footer
    p = footer.paragraphs[0]
    p.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.tab_stops.add_tab_stop(
        Inches(6.5), WD_TAB_ALIGNMENT.RIGHT
    )
    add_inline(p, "Research manuscript • Revised 28 July 2026", 8.5, MUTED)
    p.add_run("\t")
    add_page_field(p)

    first_footer = section.first_page_footer
    first_p = first_footer.paragraphs[0]
    first_p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    first_p.paragraph_format.space_after = Pt(0)
    add_inline(first_p, "Revised working paper • 28 July 2026", 8.5, MUTED)


def add_cover(document: Document):
    spacer = document.add_paragraph()
    spacer.paragraph_format.space_after = Pt(112)

    kicker = document.add_paragraph()
    kicker.alignment = WD_ALIGN_PARAGRAPH.CENTER
    kicker.paragraph_format.space_after = Pt(16)
    run = kicker.add_run("RESEARCH MANUSCRIPT")
    set_run_font(run, "Calibri", 10, "7A5A00", bold=True)

    title = document.add_paragraph(style="Paper Title")
    title.add_run("Perpetual Relay Sowing\nin a Lugbara Soro Ruleset")

    subtitle = document.add_paragraph(style="Paper Subtitle")
    subtitle.add_run(
        "Exact families, minimal mass, legal reachability, and loopy play"
    )

    metadata = document.add_paragraph()
    metadata.alignment = WD_ALIGN_PARAGRAPH.CENTER
    metadata.paragraph_format.space_after = Pt(42)
    run = metadata.add_run("Revised working paper  |  28 July 2026")
    set_run_font(run, "Calibri", 10.5, MUTED, italic=True)

    statement = document.add_paragraph()
    statement.alignment = WD_ALIGN_PARAGRAPH.CENTER
    statement.paragraph_format.left_indent = Inches(0.7)
    statement.paragraph_format.right_indent = Inches(0.7)
    statement.paragraph_format.space_after = Pt(0)
    add_inline(
        statement,
        "A proof-led analysis of perpetual single moves, exact minimum mass "
        "on the 16-pit track, and reachable whole-game cycles.",
        11,
        NAVY,
    )
    document.add_page_break()


def add_table(document: Document, rows: list[list[str]]):
    headers = rows[0]
    table = document.add_table(rows=1, cols=len(headers))
    table.style = "Table Grid"
    set_table_geometry(table, choose_table_widths(headers))
    set_table_borders(table)
    set_repeat_table_header(table.rows[0])

    for col, value in enumerate(headers):
        cell = table.rows[0].cells[col]
        cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
        set_cell_shading(cell, LIGHT_FILL)
        p = cell.paragraphs[0]
        p.style = "Table Text"
        p.alignment = WD_ALIGN_PARAGRAPH.CENTER
        add_inline(p, value, 8.5, NAVY)
        for run in p.runs:
            run.bold = True

    for source_row in rows[1:]:
        cells = table.add_row().cells
        for col, value in enumerate(source_row):
            cell = cells[col]
            cell.vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            p = cell.paragraphs[0]
            p.style = "Table Text"
            is_number = bool(re.fullmatch(r"[\d,.%–-]+", value.strip()))
            p.alignment = (
                WD_ALIGN_PARAGRAPH.RIGHT
                if is_number and col > 0
                else WD_ALIGN_PARAGRAPH.LEFT
            )
            add_inline(p, value, 8.5, INK)
    # Reapply geometry after all rows exist.
    set_table_geometry(table, choose_table_widths(headers))
    after = document.add_paragraph()
    after.paragraph_format.space_before = Pt(4)
    after.paragraph_format.space_after = Pt(4)


def parse_table(lines: list[str], start: int) -> tuple[list[list[str]], int]:
    rows: list[list[str]] = []
    index = start
    while index < len(lines) and lines[index].strip().startswith("|"):
        cells = [cell.strip() for cell in lines[index].strip().strip("|").split("|")]
        rows.append(cells)
        index += 1
    if len(rows) >= 2 and all(
        re.fullmatch(r":?-{3,}:?", cell.replace(" ", "")) for cell in rows[1]
    ):
        rows.pop(1)
    return rows, index


def add_body_paragraph(document: Document, text: str):
    p = document.add_paragraph()
    p.paragraph_format.widow_control = True
    add_inline(p, text)
    return p


def build():
    source_lines = SOURCE.read_text(encoding="utf-8").splitlines()
    document = Document()
    configure_styles(document)
    configure_section(document.sections[0])
    bullet_num_id, decimal_num_id = create_numbering(document)

    properties = document.core_properties
    properties.title = "Perpetual Relay Sowing in a Lugbara Soro Ruleset"
    properties.subject = "Mathematical analysis of Soro relay sowing"
    properties.author = "Soro Research Project"
    properties.last_modified_by = "Soro Research Project"
    properties.keywords = (
        "mancala, Soro, Lugbara, relay sowing, perpetual sowing, termination"
    )

    add_cover(document)

    # Title, subtitle, and working-paper label are represented by the cover.
    index = 6
    in_code = False
    code_lines: list[str] = []
    paragraph_buffer: list[str] = []

    def flush_paragraph():
        if paragraph_buffer:
            text = " ".join(part.strip() for part in paragraph_buffer).strip()
            if text:
                add_body_paragraph(document, text)
            paragraph_buffer.clear()

    while index < len(source_lines):
        raw = source_lines[index]
        stripped = raw.strip()

        if stripped.startswith("```"):
            flush_paragraph()
            if not in_code:
                in_code = True
                code_lines = []
            else:
                p = document.add_paragraph(style="Code Block")
                shade_paragraph(p, LIGHT_FILL)
                run = p.add_run("\n".join(code_lines))
                set_run_font(run, "Consolas", 9, DARK_BLUE)
                in_code = False
            index += 1
            continue
        if in_code:
            code_lines.append(raw)
            index += 1
            continue

        if stripped == r"\[":
            flush_paragraph()
            equation_lines = []
            index += 1
            while index < len(source_lines) and source_lines[index].strip() != r"\]":
                equation_lines.append(source_lines[index])
                index += 1
            p = document.add_paragraph(style="Equation Display")
            run = p.add_run(latex_readable("\n".join(equation_lines)))
            set_run_font(run, "Cambria Math", 11, INK)
            index += 1
            continue

        if not stripped:
            flush_paragraph()
            index += 1
            continue
        if stripped == "---":
            flush_paragraph()
            index += 1
            continue

        if stripped.startswith("|"):
            flush_paragraph()
            rows, index = parse_table(source_lines, index)
            add_table(document, rows)
            continue

        heading = re.match(r"^(#{1,3})\s+(.+)$", stripped)
        if heading:
            flush_paragraph()
            level = len(heading.group(1))
            text = heading.group(2)
            # The Markdown title and subtitle consume levels 1 and 2 at the
            # start of the source. In the body, ## is a section and ### is a
            # subsection. Abstract is promoted to the section level.
            if text == "Abstract":
                style = "Heading 1"
                rendered_size = 16
                rendered_color = BLUE
            elif level <= 2:
                style = "Heading 1"
                rendered_size = 16
                rendered_color = BLUE
            else:
                style = "Heading 2"
                rendered_size = 13
                rendered_color = BLUE
            p = document.add_paragraph(style=style)
            add_inline(p, text, rendered_size, rendered_color)
            set_keep_with_next(p)
            index += 1
            continue

        ordered = re.match(r"^\d+\.\s+(.+)$", stripped)
        bullet = re.match(r"^-\s+(.+)$", stripped)
        if ordered or bullet:
            flush_paragraph()
            p = document.add_paragraph()
            p.paragraph_format.space_after = Pt(4)
            p.paragraph_format.line_spacing = 1.208
            apply_numbering(p, decimal_num_id if ordered else bullet_num_id)
            add_inline(p, (ordered or bullet).group(1))
            index += 1
            continue

        # Markdown hard-wrapped prose is accumulated until a blank or structural line.
        paragraph_buffer.append(stripped)
        index += 1

    flush_paragraph()

    # Avoid an empty trailing paragraph if the final structure created one.
    document.save(OUTPUT)
    print(OUTPUT)


if __name__ == "__main__":
    build()
