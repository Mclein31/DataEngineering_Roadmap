/**
 * Raw-text template tag for Phase 3 content.
 *
 * Backslashes are kept verbatim (so psql meta-commands such as \dt and regexes such as \d
 * survive), and the only escapes needed inside the template are \` for a backtick and \$
 * for a literal "${". Interpolation is not used in the content.
 */
export function md(strings: TemplateStringsArray, ...values: unknown[]): string {
  return String.raw({ raw: strings.raw }, ...values)
    .replace(/\\`/g, '`')
    .replace(/\\\$/g, '$')
    .replace(/^\n/, '');
}
