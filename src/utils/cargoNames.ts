/** Extrai base e número de nomes como "Atendente", "Atendente 2". */
export function parseNumberedCargoName(name: string): {
  base: string;
  number: number | null;
} {
  const trimmed = name.trim();
  const match = trimmed.match(/^(.*?)(?:\s+(\d+))?$/);
  if (!match) return { base: trimmed, number: null };
  const base = (match[1] || trimmed).trim();
  const number = match[2] ? Number(match[2]) : null;
  return { base, number: Number.isFinite(number) ? number : null };
}

/** Próximo nome livre: Atendente → Atendente 2; Atendente 2 → Atendente 3. */
export function nextNumberedCargoName(
  sourceName: string,
  existingNames: string[]
): string {
  const { base } = parseNumberedCargoName(sourceName);
  const used = new Set(
    existingNames.map((n) => n.trim().toLocaleLowerCase('pt-BR'))
  );
  const baseKey = base.toLocaleLowerCase('pt-BR');

  let start = 2;
  if (!used.has(baseKey) && !used.has(`${baseKey} 1`)) {
    // Se ainda não há "Base 1", a duplicata começa em 2 e o original pode
    // permanecer sem número; se o original já é "Base", o clone vira "Base 2".
  }
  const sourceParsed = parseNumberedCargoName(sourceName);
  if (sourceParsed.number != null) start = sourceParsed.number + 1;

  for (let n = start; n < start + 50; n++) {
    const candidate = `${base} ${n}`;
    if (!used.has(candidate.toLocaleLowerCase('pt-BR'))) return candidate;
  }
  return `${base} ${Date.now()}`;
}
