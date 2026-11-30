const NO_BREAK_SPACE = ' ';

export function typeset(text: string): string {
  return text.replace(' !', `${NO_BREAK_SPACE}!`);
}
