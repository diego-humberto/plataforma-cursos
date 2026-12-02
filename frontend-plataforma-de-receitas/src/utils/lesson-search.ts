import { Lesson } from "@/models/models";
import { lessonExt } from "@/utils/course-stats";

/**
 * Busca de aulas da sidebar.
 *
 * Procura no nome da aula, nas pastas (módulo e subpastas) e na extensão do
 * arquivo — a maioria dos vídeos se chama "01. aula" e o tema só aparece no
 * nome da pasta. Ignora acentos e maiúsculas, aceita as palavras em qualquer
 * ordem e, quando nada bate exatamente, tenta singular/plural e depois
 * resultados parciais.
 */

const COMBINING_MARKS = /[̀-ͯ]/g;
const IS_COMBINING_MARK = /[̀-ͯ]/;
// "Palavra" = letras e números do texto já sem acento
const WORDS = /[a-z0-9]+/g;
const ONLY_DIGITS = /^\d+$/;

// Mesma ordem natural da árvore ("2. x" antes de "10. y"); instância única
// porque localeCompare com opções cria um collator a cada chamada
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Minúsculas e sem acento. Vale para NFC e NFD (centenas de títulos vêm do
 *  disco com o acento decomposto e não batiam com o que é digitado). */
export function fold(text: string): string {
  return text.normalize("NFD").replace(COMBINING_MARKS, "").toLowerCase();
}

/** Palavras da busca, sem repetição */
export function tokenize(query: string): string[] {
  return [...new Set(fold(query).match(WORDS) ?? [])];
}

const stripZeros = (digits: string) => digits.replace(/^0+(?=\d)/, "");

/** Número da busca × número do texto: "2" acha "02" mas não "28"; com 3+
 *  dígitos vale o começo ("811" acha "8112"). */
function numberMatches(found: string, wanted: string): boolean {
  return found === wanted || (wanted.length >= 3 && found.startsWith(wanted));
}

/** Plural → singular, só o bastante para "orações" achar "oração" e
 *  "verbais" achar "verbal". Recebe a palavra já sem acento. */
export function stem(word: string): string {
  if (word.length < 4 || !word.endsWith("s")) return word;
  if (word.endsWith("oes") || word.endsWith("aes")) return word.slice(0, -3) + "ao";
  if (word.length >= 6 && (word.endsWith("ais") || word.endsWith("eis"))) return word.slice(0, -2) + "l";
  if (word.endsWith("ns")) return word.slice(0, -2) + "m";
  if (word.length >= 5 && /[rzs]es$/.test(word)) return word.slice(0, -2);
  return word.slice(0, -1);
}

export type SearchEntry = {
  lesson: Lesson;
  /** Pastas de `lesson.module` (lista vazia = raiz do curso) */
  path: string[];
  /** pastas + nome da aula + extensão, sem acento e em minúsculas */
  text: string;
  /** Números do texto, sem zeros à esquerda */
  numbers: string[];
  /** Palavras do texto no singular — só calculado se a busca aproximada rodar */
  stems?: string;
};

// Marcar uma aula como concluída troca só o objeto daquela aula: as demais
// reaproveitam a entrada já calculada (normalizar 2.600 nomes custa ~50 ms)
const entryCache = new WeakMap<Lesson, SearchEntry>();

function entryOf(lesson: Lesson): SearchEntry {
  let entry = entryCache.get(lesson);
  if (!entry) {
    const text = fold(`${lesson.module} ${lesson.title} ${lessonExt(lesson)}`);
    entry = {
      lesson,
      path: lesson.module ? lesson.module.split("/") : [],
      text,
      numbers: (text.match(/\d+/g) ?? []).map(stripZeros),
    };
    entryCache.set(lesson, entry);
  }
  return entry;
}

// Posição de cada nome de pasta na ordem natural. Ordenar com o collator é a
// parte cara (~50 ms para mil nomes); as posições valem enquanto não aparecer
// uma pasta nova.
let folderRank = new Map<string, number>();

function rankFolders(entries: SearchEntry[]): Map<string, number> {
  const names = new Set<string>();
  let known = true;
  for (const e of entries) {
    for (const name of e.path) {
      names.add(name);
      if (!folderRank.has(name)) known = false;
    }
  }
  if (!known) {
    folderRank = new Map([...names].sort(collator.compare).map((name, i) => [name, i]));
  }
  return folderRank;
}

/** Índice de busca, já na ordem em que as aulas aparecem na árvore */
export function buildSearchIndex(lessons: Lesson[]): SearchEntry[] {
  const entries = lessons.map(entryOf);
  const rank = rankFolders(entries);
  const keyed = entries.map((entry) => ({ entry, ranks: entry.path.map((name) => rank.get(name)!) }));

  // sort é estável: dentro da mesma pasta vale a ordem em que as aulas vieram
  keyed.sort((a, b) => {
    const n = Math.min(a.ranks.length, b.ranks.length);
    for (let i = 0; i < n; i++) {
      const d = a.ranks[i] - b.ranks[i];
      if (d !== 0) return d;
    }
    // Aulas soltas na pasta antes das subpastas, como na árvore
    return a.ranks.length - b.ranks.length;
  });
  return keyed.map((k) => k.entry);
}

type Token = { text: string; stemmed: string; number: string | null };

const toToken = (text: string): Token => ({
  text,
  stemmed: stem(text),
  number: ONLY_DIGITS.test(text) ? stripZeros(text) : null,
});

function matchesExact(entry: SearchEntry, token: Token): boolean {
  const wanted = token.number;
  if (wanted !== null) return entry.numbers.some((n) => numberMatches(n, wanted));
  return entry.text.includes(token.text);
}

function matchesLoose(entry: SearchEntry, token: Token): boolean {
  if (matchesExact(entry, token)) return true;
  if (token.number !== null) return false;
  entry.stems ??= (entry.text.match(WORDS) ?? []).map(stem).join(" ");
  return entry.stems.includes(token.stemmed);
}

/**
 * - `exact`: todas as palavras aparecem (qualquer ordem)
 * - `approximate`: só batem ignorando singular/plural
 * - `partial`: nenhuma aula tem todas as palavras — vêm as que têm mais delas
 */
export type SearchMode = "exact" | "approximate" | "partial";

export type SearchOutcome = {
  tokens: string[];
  mode: SearchMode;
  entries: SearchEntry[];
  /** Palavras que não aparecem em nenhuma aula do curso (modo `partial`) */
  missing: string[];
};

export function searchLessons(index: SearchEntry[], query: string): SearchOutcome {
  const tokens = tokenize(query);
  if (tokens.length === 0) return { tokens, mode: "exact", entries: [], missing: [] };
  const wanted = tokens.map(toToken);

  const exact = index.filter((e) => wanted.every((t) => matchesExact(e, t)));
  if (exact.length > 0) return { tokens, mode: "exact", entries: exact, missing: [] };

  // Nada exato: contar quantas palavras cada aula tem, aceitando singular/plural
  const seen = new Set<string>();
  let best = 0;
  const counts = index.map((e) => {
    let count = 0;
    for (const t of wanted) {
      if (matchesLoose(e, t)) {
        count++;
        seen.add(t.text);
      }
    }
    if (count > best) best = count;
    return count;
  });
  const entries = best === 0 ? [] : index.filter((_, i) => counts[i] === best);
  if (best === tokens.length) return { tokens, mode: "approximate", entries, missing: [] };
  // Nenhuma aula tem todas: ficam as que têm mais palavras
  return { tokens, mode: "partial", entries, missing: tokens.filter((t) => !seen.has(t)) };
}

/**
 * Trechos de `text` que casam com as palavras da busca, como [início, fim)
 * em índices do texto original (com acento, NFC ou NFD).
 */
export function highlightRanges(text: string, tokens: string[]): [number, number][] {
  if (tokens.length === 0 || !text) return [];

  // Texto sem acento + de qual posição do original veio cada caractere
  let folded = "";
  const origin: number[] = [];
  for (let i = 0; i < text.length; i++) {
    const f = fold(text[i]);
    for (let k = 0; k < f.length; k++) origin.push(i);
    folded += f;
  }

  const wanted = tokens.map(toToken);
  const found: [number, number][] = [];
  for (const word of folded.matchAll(WORDS)) {
    const w = word[0];
    const at = word.index ?? 0;
    for (const token of wanted) {
      if (token.number !== null) {
        for (const run of w.matchAll(/\d+/g)) {
          if (numberMatches(stripZeros(run[0]), token.number)) {
            const s = at + (run.index ?? 0);
            found.push([s, s + run[0].length]);
          }
        }
        continue;
      }
      // Palavras de 1–2 letras ("de", "e") só destacam a palavra inteira,
      // senão acendem pedaços de todas as outras
      if (token.text.length <= 2) {
        if (w === token.text) found.push([at, at + w.length]);
        continue;
      }
      let from = w.indexOf(token.text);
      if (from === -1) {
        // Achado pela busca aproximada ("oração" × "Orações"): a palavra toda
        if (stem(w).includes(token.stemmed)) found.push([at, at + w.length]);
        continue;
      }
      while (from !== -1) {
        found.push([at + from, at + from + token.text.length]);
        from = w.indexOf(token.text, from + token.text.length);
      }
    }
  }
  if (found.length === 0) return [];

  found.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [s, e] of found) {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  }

  return merged.map(([s, e]) => {
    let end = origin[e - 1] + 1;
    // NFD: o acento vem depois da letra — levar junto no destaque
    while (end < text.length && IS_COMBINING_MARK.test(text[end])) end++;
    return [origin[s], end];
  });
}

/** Filtro simples (lista de materiais): as mesmas regras da busca de aulas */
export function filterLessons(lessons: Lesson[], query: string): { lessons: Lesson[]; tokens: string[] } {
  const outcome = searchLessons(buildSearchIndex(lessons), query);
  return { lessons: outcome.entries.map((e) => e.lesson), tokens: outcome.tokens };
}
