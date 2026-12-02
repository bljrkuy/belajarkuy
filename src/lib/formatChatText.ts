/**
 * Membersihkan teks respons AI atau materi belajar dari markup mentah yang mengganggu
 * seperti kode LaTeX (\frac{}, \sqrt{}, $...$), header ###, dan simbol markdown berlebih
 * agar nyaman dibaca pelajar Indonesia.
 */
export function cleanReadableText(raw: string): string {
  if (!raw) return '';
  let text = raw.replace(/\r\n/g, '\n');

  // Hapus delimiter math LaTeX ($...$, $$...$$, \(...\), \[...\])
  text = text.replace(/\$\$([\s\S]*?)\$\$/g, '$1');
  text = text.replace(/\\\(([\s\S]*?)\\\)/g, '$1');
  text = text.replace(/\\\[([\s\S]*?)\\\]/g, '$1');
  // Single $ inline math (hindari merusak nominal uang seperti $10 jika ada)
  text = text.replace(/\$([^\n$]{1,120}?)\$/g, '$1');

  // Ubah \frac{a}{b}, \dfrac{a}{b}, \tfrac{a}{b} (iterasi 3x untuk nested sederhana)
  for (let i = 0; i < 3; i++) {
    text = text.replace(/\\(?:d|t)?frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, (_m, num: string, den: string) => {
      const n = num.trim();
      const d = den.trim();
      const wrapN = n.includes(' ') || n.includes('+') || n.includes('-') ? `(${n})` : n;
      const wrapD = d.includes(' ') || d.includes('+') || d.includes('-') ? `(${d})` : d;
      return `${wrapN}/${wrapD}`;
    });
  }

  // Ubah \sqrt{x} -> √(x) atau √x
  text = text.replace(/\\sqrt\s*\{([^{}]+)\}/g, (_m, inner: string) => {
    const clean = inner.trim();
    return clean.length <= 2 ? `√${clean}` : `√(${clean})`;
  });

  // Hapus wrapper teks LaTeX: \text{...}, \mathrm{...}, \mathbf{...}, \textbf{...}, \left, \right
  text = text.replace(/\\(?:text|mathrm|mathbf|textbf|mathit|operatorname|left|right)\s*\{([^{}]*)\}/g, '$1');
  text = text.replace(/\\(?:left|right)\b/g, '');

  // Ganti operator dan simbol LaTeX ke simbol matematika standar yang mudah dibaca
  const replacements: Array<[RegExp, string]> = [
    [/\\times\b/g, '×'],
    [/\\cdot\b/g, '·'],
    [/\\div\b/g, '÷'],
    [/\\pm\b/g, '±'],
    [/\\leq?\b/g, '≤'],
    [/\\geq?\b/g, '≥'],
    [/\\neq?\b/g, '≠'],
    [/\\approx\b/g, '≈'],
    [/\\equiv\b/g, '≡'],
    [/\\infty\b/g, '∞'],
    [/\\degree\b/g, '°'],
    [/\\circ\b/g, '°'],
    [/\\pi\b/g, 'π'],
    [/\\alpha\b/g, 'α'],
    [/\\beta\b/g, 'β'],
    [/\\gamma\b/g, 'γ'],
    [/\\delta\b/g, 'δ'],
    [/\\Delta\b/g, 'Δ'],
    [/\\theta\b/g, 'θ'],
    [/\\lambda\b/g, 'λ'],
    [/\\sigma\b/g, 'σ'],
    [/\\omega\b/g, 'ω'],
    [/\\Omega\b/g, 'Ω'],
    [/\\Rightarrow\b/g, '⇒'],
    [/\\rightarrow\b|\\to\b/g, '→'],
    [/\\leftarrow\b/g, '←'],
    [/\\leftrightarrow\b/g, '↔'],
    [/\\sum\b/g, 'Σ'],
    [/\\quad\b|\\qquad\b/g, '  '],
    [/\\,/g, ' '],
    [/\\;/g, ' '],
  ];
  for (const [pattern, target] of replacements) {
    text = text.replace(pattern, target);
  }

  // Superscript & subscript umum
  const superMap: Record<string, string> = {
    '0': '⁰',
    '1': '¹',
    '2': '²',
    '3': '³',
    '4': '⁴',
    '5': '⁵',
    '6': '⁶',
    '7': '⁷',
    '8': '⁸',
    '9': '⁹',
    '+': '⁺',
    '-': '⁻',
    n: 'ⁿ',
  };
  text = text.replace(/\^\{([^{}]+)\}/g, (_m, exp: string) => {
    const trimmed = exp.trim();
    if (/^[0-9+-n]+$/.test(trimmed)) {
      return trimmed
        .split('')
        .map((ch) => superMap[ch] || ch)
        .join('');
    }
    return `^(${trimmed})`;
  });
  text = text.replace(/\^([0-9])\b/g, (_m, digit: string) => superMap[digit] || `^${digit}`);
  text = text.replace(/_\{([^{}]+)\}/g, (_m, sub: string) => `_${sub.trim()}`);

  // Bersihkan kurung kurawal LaTeX sisa atau command backslash tak dikenal
  text = text.replace(/\\[a-zA-Z]+/g, '');
  text = text.replace(/\{([^{}\n]{1,80})\}/g, '$1');

  // Rapikan markdown berlebih (### heading, --- garis pemisah, ``` code fence, blockquote >)
  text = text.replace(/```[a-zA-Z]*\n?/g, '').replace(/```/g, '');
  text = text.replace(/^#{1,6}\s+/gm, '');
  text = text.replace(/^\s*[-*_]{3,}\s*$/gm, '');
  text = text.replace(/^\s*>\s?/gm, '');

  // Rapikan bullet bintang `* item` jadi `- item` agar tidak bentrok dengan bold
  text = text.replace(/^\s*\*\s+/gm, '• ');
  text = text.replace(/^\s*-\s+/gm, '• ');

  // Hapus backtick inline yang mengganggu bacaan
  text = text.replace(/`([^`\n]+)`/g, '$1');

  // Batasi spasi baris kosong berlebih
  text = text.replace(/\n{3,}/g, '\n\n').trim();

  return text;
}
