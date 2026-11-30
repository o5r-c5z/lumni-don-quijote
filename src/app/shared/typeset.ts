const NO_BREAK_SPACE = ' ';

export function typeset(text: string): string {
  return text.replace(/ ([!?:;])/g, `${NO_BREAK_SPACE}$1`);
}
