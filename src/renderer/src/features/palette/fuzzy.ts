/**
 * Pontuação de busca aproximada: todas as letras da consulta precisam aparecer em
 * ordem. Vale mais início de palavra e letras consecutivas. -1 = não casa.
 */
export function fuzzyScore(query: string, text: string): number {
  const q = query.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  const t = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
  if (!q) return 0;
  const direct = t.indexOf(q);
  if (direct >= 0) return 1000 - direct;
  let score = 0;
  let ti = 0;
  let prev = -2;
  for (const ch of q) {
    if (ch === " ") continue;
    const found = t.indexOf(ch, ti);
    if (found < 0) return -1;
    if (found === prev + 1) score += 5;
    if (found === 0 || /[\s._\-/:@]/.test(t[found - 1])) score += 8;
    score += 1;
    prev = found;
    ti = found + 1;
  }
  return score;
}
