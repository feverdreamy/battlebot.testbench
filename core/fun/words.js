// Small words shared by the files of the dressing-up aisle.

const away = (a, b) => {
  const row = Array.from({ length: b.length + 1 }, (_, k) => k);
  for (let i = 1; i <= a.length; i++) {
    let last = row[0]; row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const was = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, last + (a[i - 1] === b[j - 1] ? 0 : 1));
      last = was;
    }
  }
  return row[b.length];
};

/** The nearest words, by letters and by what they have in common */
export function nearestOf(word, list, n = 3) {
  const text = String(word).toLowerCase(), parts = text.split(/[^a-z0-9]+/).filter((w) => w.length > 2);
  return list.map((id) => {
    const low = id.toLowerCase(),
      shared = parts.filter((p) => low.includes(p) || (p.length > 4 && low.includes(p.slice(0, -1)))).length;
    return { id, d: away(text, low) - shared * 5 };
  }).filter(({ id, d }) => d <= Math.max(2, id.length * 0.45)).sort((a, b) => a.d - b.d).slice(0, n).map((x) => x.id);
}
export const didYouMean = (word, list) => {
  const near = nearestOf(word, list);
  return near.length ? ` Did you mean ${near.length > 1 ? `${near.slice(0, -1).join(', ')} or ${near.at(-1)}` : near[0]}?` : '';
};

export const listed = (list, most = 12) => (
  list.length > most ? `${list.slice(0, most).join(', ')} and ${list.length - most} more` : list.length > 1
    ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] ?? ''
);
export const round = (x, n = 0) => Math.round(x * 10 ** n) / 10 ** n;
export const grams = (kg) => (kg < 0.0995 ? `${round(kg * 1000, kg < 0.00995 ? 1 : 0)} g` : `${round(kg * 1000)} g`);
export const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
