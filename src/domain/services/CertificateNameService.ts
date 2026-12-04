/** Preserve the CamelCase clue before changing case. Never guess missing accents. */
export function separateCertificateName(name: string): string {
  return name.normalize('NFC').replace(/(\p{Ll}\p{M}*)(\p{Lu})/gu, '$1 $2').trim().replace(/\s+/gu, ' ');
}

export function certificateNameIssues(name: string, email: string): string[] {
  const normalized = separateCertificateName(name);
  const words = normalized.split(' ').filter(Boolean);
  const reasons: string[] = [];
  if (words.length < 2) reasons.push('El nombre debe incluir al menos nombre y apellido');
  if (!/^[\p{L}\p{M} ]+$/u.test(normalized)) reasons.push('El nombre contiene números o símbolos');
  if (words.some(word => [...word].length > 12)) reasons.push('El nombre contiene una palabra de más de 12 letras');
  if (normalized.toLocaleLowerCase('es-CO') === email.split('@')[0].trim().toLocaleLowerCase('es-CO')) {
    reasons.push('El nombre coincide con el usuario del correo');
  }
  return reasons;
}
