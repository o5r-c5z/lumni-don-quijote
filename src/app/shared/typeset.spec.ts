import { typeset } from './typeset';

describe('typeset', () => {
  it('returns a text with nothing to typeset unchanged', () => {
    const text = 'Don Quichotte part sur les routes avec Sancho Panza';

    expect(typeset(text)).toBe(text);
  });

  it('replaces the ordinary space before an exclamation mark with a no-break space', () => {
    expect(typeset('Bonne réponse !')).toBe('Bonne réponse\u00a0!');
  });

  it('replaces every ordinary space before a question mark, a colon and a semicolon with a no-break space', () => {
    expect(
      typeset(
        'Où est le trésor ? Voici la réponse : la cave ; ou le grenier ? Ou bien : la cour ;',
      ),
    ).toBe(
      'Où est le trésor\u00a0? Voici la réponse\u00a0: la cave\u00a0; ou le grenier\u00a0? Ou bien\u00a0: la cour\u00a0;',
    );
  });

  it('replaces every ordinary space after an opening and before a closing French guillemet with a no-break space', () => {
    expect(typeset('Il dit « hola » puis « adios » en partant')).toBe(
      'Il dit «\u00a0hola\u00a0» puis «\u00a0adios\u00a0» en partant',
    );
  });

  it('adds a word joiner after every hyphen between two letters', () => {
    expect(typeset('Que doit-il faire, a-t-il demandé')).toBe(
      'Que doit-\u2060il faire, a-\u2060t-\u2060il demandé',
    );
  });

  it('leaves a text it has already typeset unchanged', () => {
    const text =
      'Que doit-\u2060il faire\u00a0? Il dit «\u00a0hola\u00a0» puis a-\u2060t-\u2060il demandé\u00a0: où\u00a0; ici\u00a0!';

    expect(typeset(text)).toBe(text);
  });
});
