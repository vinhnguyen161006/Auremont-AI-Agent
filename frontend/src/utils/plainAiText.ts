/** Turn emoji and typographic marks in generated text into plain keyboard characters.
 * An en dash, an arrow, or a dash before a number may be a price or area range, so it stays a dash. */
export function plainAiText(text: string): string {
  return text
    .replace(/(?![©®™])\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Emoji_Modifier}\p{Extended_Pictographic}]*[ \t]?/gu, "")
    .replace(/^([ \t]*)[–—•·][ \t]+/gm, "$1- ")
    .replace(/[ \t]*(?:[–→]|—(?=[ \t]*\d))[ \t]*/g, " - ")
    .replace(/[ \t]*[—·][ \t]*/g, ", ")
    .replace(/[“”]/g, '"')
    .replace(/…/g, "...")
    .replace(/[ \t]+$/gm, "");
}
