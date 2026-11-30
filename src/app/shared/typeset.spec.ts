import { typeset } from './typeset';

describe('typeset', () => {
  it('returns a text with nothing to typeset unchanged', () => {
    const text = 'Don Quichotte part sur les routes avec Sancho Panza';

    expect(typeset(text)).toBe(text);
  });
});
