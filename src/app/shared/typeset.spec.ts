import { typeset } from './typeset';

describe('typeset', () => {
  it('returns a text with nothing to typeset unchanged', () => {
    const text = 'Don Quichotte part sur les routes avec Sancho Panza';

    expect(typeset(text)).toBe(text);
  });

  it('replaces the ordinary space before an exclamation mark with a no-break space', () => {
    expect(typeset('Bonne réponse !')).toBe('Bonne réponse !');
  });

  it('replaces every ordinary space before a question mark, a colon and a semicolon with a no-break space', () => {
    expect(typeset('Où est le trésor ? Voici la réponse : la cave ; ou le grenier ? Ou bien : la cour ;')).toBe(
      'Où est le trésor ? Voici la réponse : la cave ; ou le grenier ? Ou bien : la cour ;',
    );
  });

  it('replaces every ordinary space after an opening and before a closing French guillemet with a no-break space', () => {
    expect(typeset('Il dit « hola » puis « adios » en partant')).toBe(
      'Il dit « hola » puis « adios » en partant',
    );
  });

  it('adds a word joiner after every hyphen between two letters', () => {
    expect(typeset('Que doit-il faire, a-t-il demandé')).toBe('Que doit-⁠il faire, a-⁠t-⁠il demandé');
  });

  it('leaves a text it has already typeset unchanged', () => {
    const text = 'Que doit-⁠il faire ? Il dit « hola » puis a-⁠t-⁠il demandé : où ; ici !';

    expect(typeset(text)).toBe(text);
  });
});
