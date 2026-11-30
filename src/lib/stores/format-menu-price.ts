/** Display only; never coerce an empty price or alter textual/range prices. */
export function formatMenuPrice(value: string | null | undefined): string {
  const text = value?.trim() ?? '';
  const match = text.match(/^[¥￥]?\s*(\d+|\d{1,3}(?:,\d{3})+)\s*円?$/);
  if (!match) return text;
  const digits = match[1].replaceAll(',', '');
  // String grouping preserves exact values without floating point rounding.
  return '¥' + digits.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}
