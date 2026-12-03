/**
 * Raw-text template tag used by the Phase 2 content files.
 *
 * Backslashes are kept verbatim (so Python code such as "\n" or r"\d+" survives),
 * and the only escapes needed inside the template are \` for a backtick and \$ for
 * a literal "${". Interpolation is not used in the content.
 */
export function md(strings: TemplateStringsArray, ...values: unknown[]): string {
  return String.raw({ raw: strings.raw }, ...values)
    .replace(/\\`/g, '`')
    .replace(/\\\$/g, '$');
}
