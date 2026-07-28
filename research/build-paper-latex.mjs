import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.join(here, "soro-paper-revised.md");
const outputPath = path.join(here, "soro-paper-revised.tex");

const source = fs
  .readFileSync(sourcePath, "utf8")
  .replaceAll("\r\n", "\n")
  .replaceAll("\u2011", "-")
  .replaceAll("\u2013", "--")
  .replaceAll("\u2014", "---")
  .replaceAll("\u201c", "@@LQ@@")
  .replaceAll("\u201d", "@@RQ@@")
  .replaceAll("\u2018", "@@LSQ@@")
  .replaceAll("\u2019", "'");

const lines = source.split("\n");

const preamble = String.raw`\documentclass[11pt]{article}

\usepackage[T1]{fontenc}
\usepackage[utf8]{inputenc}
\usepackage[margin=1in]{geometry}
\usepackage{amsmath,amssymb,mathtools}
\usepackage{array,booktabs,tabularx}
\usepackage{float}
\usepackage{enumitem}
\usepackage[protrusion=true,expansion=false]{microtype}
\usepackage{xcolor}
\usepackage{fancyhdr}
\usepackage{graphicx}
\usepackage{natbib}
\usepackage{url}
\usepackage[hidelinks]{hyperref}

\definecolor{SoroNavy}{HTML}{17365D}
\definecolor{SoroBlue}{HTML}{2F5597}
\definecolor{SoroGray}{HTML}{5B6573}

\hypersetup{
  pdftitle={Perpetual Relay Sowing in a Lugbara Soro Ruleset},
  pdfsubject={Exact families, minimal mass, legal reachability, and loopy play},
  pdfkeywords={mancala, Soro, Lugbara, relay sowing, termination,
    finite dynamical systems, combinatorial game theory},
  colorlinks=true,
  linkcolor=SoroBlue,
  citecolor=SoroBlue,
  urlcolor=SoroBlue
}

\setlength{\parindent}{1.25em}
\setlength{\parskip}{0pt}
\setlength{\emergencystretch}{2em}
\setcounter{secnumdepth}{3}
\setcounter{tocdepth}{2}
\allowdisplaybreaks[2]
\clubpenalty=10000
\widowpenalty=10000
\displaywidowpenalty=10000

\setlist[itemize]{leftmargin=*,itemsep=0.25em,topsep=0.5em}
\setlist[enumerate]{leftmargin=*,itemsep=0.35em,topsep=0.5em}

\pagestyle{fancy}
\fancyhf{}
\fancyhead[L]{\small\textcolor{SoroGray}{Perpetual Relay Sowing}}
\fancyhead[R]{\small\textcolor{SoroGray}{Revised working paper}}
\fancyfoot[C]{\thepage}
\setlength{\headheight}{14pt}

\newenvironment{result}[1]
  {\par\medskip\noindent\textbf{\textcolor{SoroNavy}{#1}.}\ \ignorespaces}
  {\par\medskip}

\newcommand{\keywords}[1]{%
  \par\medskip\noindent\textbf{Keywords:} #1\par
}

\title{\textbf{\textcolor{SoroNavy}{Perpetual Relay Sowing in a Lugbara Soro Ruleset}}\\[0.55em]
  \large Exact families, minimal mass, legal reachability, and loopy play}
\author{Author details to be supplied}
\date{Revised working paper --- 28 July 2026}

\begin{document}
\maketitle
`;

const out = [preamble];
let tableNumber = 0;
let resultOpen = false;
let appendixStarted = false;

function escapeTextChar(ch) {
  const map = {
    "&": String.raw`\&`,
    "%": String.raw`\%`,
    "$": String.raw`\$`,
    "#": String.raw`\#`,
    "_": String.raw`\_`,
    "{": String.raw`\{`,
    "}": String.raw`\}`,
    "~": String.raw`\textasciitilde{}`,
    "^": String.raw`\textasciicircum{}`,
    "\\": String.raw`\textbackslash{}`,
  };
  return map[ch] ?? ch;
}

function escapeUrl(url) {
  return url.replaceAll("%", String.raw`\%`).replaceAll("#", String.raw`\#`);
}

function inline(text) {
  let result = "";
  let buffer = "";

  const flush = () => {
    for (const ch of buffer) result += escapeTextChar(ch);
    buffer = "";
  };

  for (let i = 0; i < text.length; ) {
    if (text.startsWith("@@LQ@@", i)) {
      flush();
      result += "``";
      i += 6;
      continue;
    }

    if (text.startsWith("@@RQ@@", i)) {
      flush();
      result += "''";
      i += 6;
      continue;
    }

    if (text.startsWith("@@LSQ@@", i)) {
      flush();
      result += "`";
      i += 7;
      continue;
    }

    if (text.startsWith("\\(", i)) {
      const end = text.indexOf("\\)", i + 2);
      if (end !== -1) {
        flush();
        result += text.slice(i, end + 2);
        i = end + 2;
        continue;
      }
    }

    if (text[i] === "`") {
      const end = text.indexOf("`", i + 1);
      if (end !== -1) {
        flush();
        const code = text.slice(i + 1, end);
        result += String.raw`\path{` + code + "}";
        i = end + 1;
        continue;
      }
    }

    if (text.startsWith("**", i)) {
      const end = text.indexOf("**", i + 2);
      if (end !== -1) {
        flush();
        result += String.raw`\textbf{` + inline(text.slice(i + 2, end)) + "}";
        i = end + 2;
        continue;
      }
    }

    if (text[i] === "*") {
      const end = text.indexOf("*", i + 1);
      if (end !== -1) {
        flush();
        result += String.raw`\emph{` + inline(text.slice(i + 1, end)) + "}";
        i = end + 1;
        continue;
      }
    }

    if (text[i] === "[") {
      const labelEnd = text.indexOf("](", i + 1);
      if (labelEnd !== -1) {
        const urlEnd = text.indexOf(")", labelEnd + 2);
        if (urlEnd !== -1) {
          flush();
          const label = text.slice(i + 1, labelEnd);
          const url = text.slice(labelEnd + 2, urlEnd);
          result +=
            String.raw`\href{` + escapeUrl(url) + "}{" + inline(label) + "}";
          i = urlEnd + 1;
          continue;
        }
      }
    }

    buffer += text[i];
    i += 1;
  }

  flush();
  return result;
}

function closeResult() {
  if (resultOpen) {
    out.push("\\end{result}\n");
    resultOpen = false;
  }
}

function stripSectionNumber(text) {
  return text
    .replace(/^\d+(?:\.\d+)*\.?\s+/, "")
    .replace(/^Appendix\s+[A-Z]\.\s+/, "");
}

function isStructural(line) {
  const t = line.trim();
  return (
    t === "" ||
    t === "---" ||
    /^#{2,6}\s+/.test(t) ||
    /^```/.test(t) ||
    t === "\\[" ||
    /^\|/.test(t) ||
    /^-\s+/.test(t) ||
    /^\d+\.\s+/.test(t)
  );
}

function collectParagraph(start) {
  const parts = [];
  let i = start;
  while (i < lines.length && !isStructural(lines[i])) {
    parts.push(lines[i].trim());
    i += 1;
  }
  return { text: parts.join(" ").replace(/\s+/g, " "), next: i };
}

function collectList(start, ordered) {
  const itemPattern = ordered ? /^(\d+)\.\s+(.*)$/ : /^-\s+(.*)$/;
  const items = [];
  let i = start;
  while (i < lines.length) {
    const match = lines[i].trim().match(itemPattern);
    if (!match) break;
    const parts = [match[ordered ? 2 : 1]];
    i += 1;
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !itemPattern.test(lines[i].trim()) &&
      !isStructural(lines[i])
    ) {
      parts.push(lines[i].trim());
      i += 1;
    }
    items.push(parts.join(" ").replace(/\s+/g, " "));
    while (i < lines.length && lines[i].trim() === "") i += 1;
  }
  return { items, next: i };
}

function tableCaption(index) {
  return [
    "Exact minimum mass and orbit classification for track lengths through 16.",
    "Board reached after the four-move prefix in Theorem~7.",
    "Results of the scoped Monte Carlo experiment.",
    "Reachable board supporting the 22-move cycle in Theorem~8.",
  ][index - 1];
}

function tableLabel(index) {
  return ["minimum", "four-ply", "monte-carlo", "game-cycle"][index - 1];
}

function collectTable(start) {
  const rows = [];
  let i = start;
  while (i < lines.length && lines[i].trim().startsWith("|")) {
    const cells = lines[i]
      .trim()
      .slice(1, -1)
      .split("|")
      .map((cell) => cell.trim());
    rows.push(cells);
    i += 1;
  }
  return { rows: [rows[0], ...rows.slice(2)], next: i };
}

function emitTable(rows) {
  tableNumber += 1;
  const cols = rows[0].length;
  out.push("\\begin{table}[H]\n\\centering\n");
  out.push(`\\caption{${tableCaption(tableNumber)}}\n`);
  out.push(`\\label{tab:${tableLabel(tableNumber)}}\n`);

  let spec;
  if (cols === 6) {
    out.push("\\footnotesize\n\\setlength{\\tabcolsep}{4pt}\n");
    spec =
      "@{}r r >{\\raggedleft\\arraybackslash}X " +
      ">{\\raggedleft\\arraybackslash}X r " +
      ">{\\raggedleft\\arraybackslash}X@{}";
  } else if (cols === 9) {
    out.push("\\small\n\\setlength{\\tabcolsep}{5pt}\n");
    spec = "@{}l*{8}{r}@{}";
  } else {
    out.push("\\small\n");
    spec = "@{}>{\\raggedright\\arraybackslash}X r@{}";
  }

  if (cols === 9) {
    out.push(
      "\\begin{tabular*}{\\textwidth}" +
        "{@{\\extracolsep{\\fill}}l*{8}{r}@{}}\n",
    );
  } else {
    out.push(`\\begin{tabularx}{\\textwidth}{${spec}}\n`);
  }
  out.push("\\toprule\n");
  rows.forEach((row, rowIndex) => {
    const rendered = row.map((cell) => {
      const value = inline(cell);
      return rowIndex === 0 ? `\\textbf{${value}}` : value;
    });
    out.push(rendered.join(" & ") + " \\\\\n");
    if (rowIndex === 0) out.push("\\midrule\n");
  });
  out.push(
    "\\bottomrule\n" +
      (cols === 9 ? "\\end{tabular*}\n" : "\\end{tabularx}\n") +
      "\\end{table}\n\n",
  );
}

let i = lines.findIndex((line) => line.trim() === "### Abstract") + 1;
out.push("\\begin{abstract}\n");
while (i < lines.length && lines[i].trim() !== "---") {
  if (lines[i].trim() === "") {
    i += 1;
    continue;
  }
  if (lines[i].trim() === "\\[") {
    const math = ["\\["];
    i += 1;
    while (i < lines.length && lines[i].trim() !== "\\]") {
      math.push(lines[i]);
      i += 1;
    }
    math.push("\\]");
    i += 1;
    out.push(math.join("\n") + "\n\n");
    continue;
  }
  const paragraph = collectParagraph(i);
  if (paragraph.text.startsWith("**Keywords:**")) {
    out.push(
      "\\keywords{" +
        inline(paragraph.text.replace(/^\*\*Keywords:\*\*\s*/, "")) +
        "}\n",
    );
  } else {
    out.push(inline(paragraph.text) + "\n\n");
  }
  i = paragraph.next;
}
out.push("\\end{abstract}\n\n");
i += 1;

while (i < lines.length) {
  const trimmed = lines[i].trim();

  if (trimmed === "") {
    i += 1;
    continue;
  }

  if (trimmed === "---") {
    closeResult();
    i += 1;
    continue;
  }

  if (trimmed === "## References") {
    closeResult();
    out.push(String.raw`\bibliographystyle{plainnat}
\bibliography{research/soro-paper-revised}

\end{document}
`);
    break;
  }

  const heading = trimmed.match(/^(#{2,3})\s+(.*)$/);
  if (heading) {
    closeResult();
    const level = heading[1].length;
    const rawTitle = heading[2];

    if (level === 2) {
      if (/^Appendix\s+[A-Z]\./.test(rawTitle) && !appendixStarted) {
        out.push("\\appendix\n");
        appendixStarted = true;
      }
      const title = stripSectionNumber(rawTitle);
      out.push(`\\section{${inline(title)}}\n\n`);
    } else {
      const resultHeading = rawTitle.match(
        /^(Proposition|Theorem|Definition|Corollary|Conjecture)\s+(.+)$/,
      );
      if (resultHeading) {
        out.push(`\\begin{result}{${inline(rawTitle)}}\n`);
        resultOpen = true;
      } else {
        out.push(
          `\\subsection{${inline(stripSectionNumber(rawTitle))}}\n\n`,
        );
      }
    }
    i += 1;
    continue;
  }

  if (trimmed === "\\[") {
    const math = ["\\["];
    i += 1;
    while (i < lines.length && lines[i].trim() !== "\\]") {
      math.push(lines[i]);
      i += 1;
    }
    math.push("\\]");
    i += 1;
    out.push(math.join("\n") + "\n\n");
    continue;
  }

  if (trimmed.startsWith("```")) {
    const code = [];
    i += 1;
    while (i < lines.length && !lines[i].trim().startsWith("```")) {
      code.push(lines[i]);
      i += 1;
    }
    i += 1;
    out.push("\\begin{verbatim}\n" + code.join("\n") + "\n\\end{verbatim}\n\n");
    continue;
  }

  if (trimmed.startsWith("|")) {
    const table = collectTable(i);
    emitTable(table.rows);
    i = table.next;
    continue;
  }

  if (/^-\s+/.test(trimmed)) {
    const list = collectList(i, false);
    out.push("\\begin{itemize}\n");
    for (const item of list.items) out.push(`  \\item ${inline(item)}\n`);
    out.push("\\end{itemize}\n\n");
    i = list.next;
    continue;
  }

  if (/^\d+\.\s+/.test(trimmed)) {
    const list = collectList(i, true);
    out.push("\\begin{enumerate}\n");
    for (const item of list.items) out.push(`  \\item ${inline(item)}\n`);
    out.push("\\end{enumerate}\n\n");
    i = list.next;
    continue;
  }

  const paragraph = collectParagraph(i);
  out.push(inline(paragraph.text) + "\n\n");
  i = paragraph.next;
}

let latex = out.join("");

const citationEdits = [
  [
    "it was previously analysed for Omweso and Bao.",
    "it was previously analysed for Omweso and Bao " +
      String.raw`\citep{donkers2002,wernham2001,kronenburg2006}.`,
  ],
  [
    "Donkers, Uiterwijk, and de Voogt studied perpetual sowings abstractly and in relation to Bao; Wernham reported them in Omweso; and Kronenburg, Donkers, and de Voogt exhibited a never-ending move reached in actual Bao play.",
    String.raw`\citet{donkers2002} studied perpetual sowings abstractly and in relation to Bao; \citet{wernham2001} reported them in Omweso; and \citet{kronenburg2006} exhibited a never-ending move reached in actual Bao play.`,
  ],
  [
    "Nsimbi's 1970 survey lists",
    String.raw`Nsimbi's 1970 survey \citep{nsimbi1970} lists`,
  ],
  [
    "Townshend's survey of mancala games in Zaire, Rwanda, and Burundi documents",
    String.raw`Townshend's survey of mancala games in Zaire, Rwanda, and Burundi \citep{townshend1977} documents`,
  ],
  [
    "Erickson placed sowing games explicitly within combinatorial game theory.",
    String.raw`\citet{erickson1996} placed sowing games explicitly within combinatorial game theory.`,
  ],
  [
    "Broline and Loeb analysed Ayo endgames through Tchoukaillon and obtained the well-known",
    String.raw`\citet{broline1995} analysed Ayo endgames through Tchoukaillon and obtained the well-known`,
  ],
  [
    "De Voogt and later Donkers, Uiterwijk, and de Voogt surveyed structural and computational questions across mancala variants.",
    String.raw`\citet{devoogt1997} and later \citet{donkers2002} surveyed structural and computational questions across mancala variants.`,
  ],
  [
    "The closest antecedents to this paper are the latter authors' treatment of perpetual sowing and Kronenburg, Donkers, and de Voogt's ``Never-Ending Moves in Bao.''",
    "The closest antecedents to this paper are the treatment of perpetual sowing by " +
      "\\citet{donkers2002} and ``Never-Ending Moves in Bao'' by " +
      "\\citet{kronenburg2006}.",
  ],
  [
    "This is the standard attractor construction for finite reachability and safety games.",
    "This is the standard attractor construction for finite reachability and safety games " +
      "\\citep{apt2011}.",
  ],
  [
    "Mayega (1974), writing an Algol 60 program for Omweso, assumed",
    String.raw`\citet{mayega1974}, writing an Algol 60 program for Omweso, assumed`,
  ],
  [
    "Ilukor (1978) reported that players were aware of infinite",
    String.raw`\citet{ilukor1978} reported that players were aware of infinite`,
  ],
  [
    "Wernham (2001) refuted that count and catalogued named",
    String.raw`\citet{wernham2001} refuted that count and catalogued named`,
  ],
  [
    "The strongest prior result is Mayer's theorem (2001), circulated as an appendix",
    String.raw`The strongest prior result is Mayer's theorem \citep{mayer2001}, circulated as an appendix`,
  ],
  [
    "Kronenburg, Donkers, and de Voogt (2006) later proved that a",
    String.raw`\citet{kronenburg2006} later proved that a`,
  ],
  [
    "YMCA Mweso Council's rules (Kampala, 1999) already adjudicate this situation",
    String.raw`YMCA Mweso Council's rules \citep{ymca1999} already adjudicate this situation`,
  ],
];

for (const [from, to] of citationEdits) latex = latex.replace(from, to);

fs.writeFileSync(outputPath, latex, "utf8");
console.log(outputPath);
