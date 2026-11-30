export const NO_BREAK_SPACE = ' ';
const ORDINARY_SPACE_BEFORE_DOUBLE_PUNCTUATION = / ([!?:;])/g;
const ORDINARY_SPACE_AFTER_OPENING_GUILLEMET = /(«) /g;
const ORDINARY_SPACE_BEFORE_CLOSING_GUILLEMET = / (»)/g;
export const WORD_JOINER = '⁠';
export const BETWEEN_HYPHEN_AND_LETTER = /(?<=\p{L}-)(?=\p{L})/gu;

export function typeset(text: string): string {
  return text
    .replace(ORDINARY_SPACE_BEFORE_DOUBLE_PUNCTUATION, `${NO_BREAK_SPACE}$1`)
    .replace(ORDINARY_SPACE_AFTER_OPENING_GUILLEMET, `$1${NO_BREAK_SPACE}`)
    .replace(ORDINARY_SPACE_BEFORE_CLOSING_GUILLEMET, `${NO_BREAK_SPACE}$1`)
    .replace(BETWEEN_HYPHEN_AND_LETTER, WORD_JOINER);
}
