/**
 * Raw-text template tag for Phase 4 content (markdown, SQL and Python sources).
 *
 * Backslashes are kept verbatim, so Python strings such as "\n" and regexes survive
 * untouched. The only escapes needed inside the template are \` for a backtick and
 * \$ for a literal "${". A single leading newline is dropped so blocks can start on
 * the line after the opening backtick. Interpolation is not used in the content.
 */
export function md(strings: TemplateStringsArray, ...values: unknown[]): string {
  return String.raw({ raw: strings.raw }, ...values)
    .replace(/\\`/g, '`')
    .replace(/\\\$/g, '$')
    .replace(/^\n/, '');
}
