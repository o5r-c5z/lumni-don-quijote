import { typeset } from './typeset';

describe('typeset', () => {
  it('returns a text with nothing to typeset unchanged', () => {
    const text = 'Don Quichotte part sur les routes avec Sancho Panza';

    expect(typeset(text)).toBe(text);
  });

  it('replaces the ordinary space before an exclamation mark with a no-break space', () => {
    expect(typeset('Bonne réponse !')).toBe('Bonne réponse !');
  });
});
