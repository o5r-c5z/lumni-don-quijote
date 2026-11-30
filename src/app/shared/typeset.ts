const NO_BREAK_SPACE = ' ';
const ORDINARY_SPACE_BEFORE_DOUBLE_PUNCTUATION = / ([!?:;])/g;

export function typeset(text: string): string {
  return text.replace(ORDINARY_SPACE_BEFORE_DOUBLE_PUNCTUATION, `${NO_BREAK_SPACE}$1`);
}
