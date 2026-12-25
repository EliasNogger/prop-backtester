// A table as a file for a spreadsheet. Numbers keep all their digits.
type Cell = string | number | boolean | null | undefined
const cell = (v: Cell) => {
  const text = v == null ? '' : `${v}`
  return /["\n\r,]/.test(text) ? '"' + text.split('"').join('""') + '"' : text
}
export function toCsv(names: readonly string[], rows: readonly (readonly Cell[])[]) {
  if (rows.some((r) => r.length !== names.length)) throw new Error('A row of the table does not have as many cells as there are columns.')
  let out = ''
  for (const r of [names, ...rows]) out += r.map(cell).join() + '\r\n'
  return out
}
