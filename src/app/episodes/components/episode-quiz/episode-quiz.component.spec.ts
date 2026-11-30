import { Component } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import axe from 'axe-core';
import { axeViolations } from '../../../../testing/axe';
import { sleep, withMockClock } from '../../../../testing/timers';
import { Episode, QuizQuestion } from '../../models';
import { AnnouncementService } from '../../services/announcement.service';
import { AudioService } from '../../services/audio.service';
import { EpisodeService } from '../../services/episode.service';
import { EpisodeQuizComponent } from './episode-quiz.component';

const questions: QuizQuestion[] = [
  {
    label: 'Qui a volé le tableau ?',
    answers: [
      { original: 'Le chat' },
      { original: 'Le jardinier' },
      { original: 'Le majordome' },
    ],
    correctAnswer: 2,
    answerVideo: { url: 'https://vimeo.com/10', title: 'Réponse 1' },
  },
  {
    label: 'Où était-il caché ?',
    answers: [{ original: 'Au grenier' }, { original: 'À la cave' }],
    correctAnswer: 0,
    answerVideo: { url: 'https://vimeo.com/11', title: 'Réponse 2' },
  },
];

const translatedQuestion: QuizQuestion = {
  label: 'Comment dit-on « Es-tu espagnol ? » ?',
  answers: [
    { original: '¿Es él español?', translation: 'Est-il espagnol ?' },
    { original: '¿Soy yo español?', translation: 'Suis-je espagnol ?' },
    { original: '¿Eres tú español?', translation: 'Es-tu espagnol ?' },
  ],
  correctAnswer: 2,
  answerVideo: { url: 'https://vimeo.com/10', title: 'Réponse 1' },
};

function createEpisode(quiz = questions): Episode {
  return {
    title: 'La disparition',
    titleBackground: 'background.png',
    introduction: { url: 'https://vimeo.com/2', title: 'Introduction' },
    lesson: { url: 'https://vimeo.com/3', title: 'Leçon' },
    questions: quiz,
  };
}

/**
 * Advances the fake clock, to be called inside `fakeAsync`, and returns the
 * errors thrown on the way, which `tick()` rethrows one at a time. The RxJS
 * timers of the component are periodic tasks that `flush()` would skip.
 */
function tickErrors(milliseconds: number): string[] {
  const errors: string[] = [];
  for (let advance = milliseconds; ; advance = 0) {
    try {
      tick(advance);
      return errors;
    } catch (error) {
      errors.push(String(error));
    }
  }
}

/**
 * The accessible name of `element`, as axe computes it for assistive
 * technology: text hidden with `display: none` is left out.
 */
function accessibleName(element: Element): string {
  axe.setup(document);
  try {
    return axe.commons.text.accessibleText(element);
  } finally {
    axe.teardown();
  }
}

/** The space between the bottom of `above` and the top of `below`, in px. */
function verticalGap(above: Element, below: Element): number {
  return Math.round(
    below.getBoundingClientRect().top - above.getBoundingClientRect().bottom,
  );
}

/**
 * The language and the trimmed text of each element inside `element` that is
 * marked with a language.
 */
function languageMarks(element: Element): (string | null | undefined)[][] {
  return Array.from(element.querySelectorAll('[lang]'), (marked) => [
    marked.getAttribute('lang'),
    marked.textContent?.trim(),
  ]);
}

/** Each error of a timer callback comes out of `tick()` twice. */
function reportedTwice(...errors: string[]): string[] {
  return errors.flatMap((error) => [error, error]);
}

const formNotRendered =
  "TypeError: Cannot read properties of undefined (reading 'nativeElement')";
const noVisibleQuestion =
  "TypeError: Cannot read properties of null (reading 'classList')";

@Component({ template: '<p>Video</p>' })
class VideoStubComponent {}

@Component({ template: '<p>Completion</p>' })
class CompletionStubComponent {}

describe('EpisodeQuizComponent', () => {
  let harness: RouterTestingHarness;
  let episodeService: EpisodeService;
  let audioService: jasmine.SpyObj<AudioService>;
  let announcementService: jasmine.SpyObj<AnnouncementService>;

  beforeEach(async () => {
    audioService = jasmine.createSpyObj<AudioService>('AudioService', [
      'playSoundEffect',
    ]);
    audioService.playSoundEffect.and.resolveTo();
    announcementService = jasmine.createSpyObj<AnnouncementService>(
      'AnnouncementService',
      ['announce'],
    );

    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: ':episodeNumber',
            children: [
              { path: 'quiz', component: EpisodeQuizComponent },
              { path: 'video', component: VideoStubComponent },
              { path: 'completion', component: CompletionStubComponent },
            ],
          },
        ]),
        { provide: AudioService, useValue: audioService },
        { provide: AnnouncementService, useValue: announcementService },
      ],
    });
    episodeService = TestBed.inject(EpisodeService);
    harness = await RouterTestingHarness.create();
  });

  /** Displays the quiz screen, to be called inside `fakeAsync`. */
  function showQuiz(): void {
    harness.navigateByUrl('/3/quiz');
    tick();
  }

  /**
   * Displays the quiz screen and waits out the component's 100 ms timer,
   * after which it reveals the question and focuses its first answer.
   *
   * Relies on real timers: do not call it inside `fakeAsync`.
   */
  async function showRevealedQuiz(): Promise<void> {
    await harness.navigateByUrl('/3/quiz');
    await sleep(100);
  }

  function url(): string {
    return TestBed.inject(Router).url;
  }

  function host(): HTMLElement {
    return harness.routeNativeElement!;
  }

  function fieldsets(): HTMLFieldSetElement[] {
    return Array.from(host().querySelectorAll('fieldset'));
  }

  function visibleFieldsets(): HTMLFieldSetElement[] {
    return fieldsets().filter((fieldset) => !fieldset.hidden);
  }

  function radios(fieldset: HTMLFieldSetElement): HTMLInputElement[] {
    return Array.from(fieldset.querySelectorAll('input'));
  }

  function validateButton(fieldset: HTMLFieldSetElement): HTMLButtonElement {
    return fieldset.querySelector('button')!;
  }

  function correction(input: HTMLInputElement): HTMLElement {
    return document.getElementById(input.getAttribute('aria-describedby')!)!;
  }

  /** The text of an element, whitespace collapsed. */
  function collapsedText(element: Element | null): string | undefined {
    return element?.textContent?.replace(/\s+/g, ' ').trim();
  }

  /**
   * The text of an element as rendered on screen, trimmed: unlike
   * `textContent`, `innerText` leaves out text the layout hides.
   */
  function renderedText(element: HTMLElement): string {
    return element.innerText.trim();
  }

  /** The text of an answer's correction, whitespace collapsed. */
  function correctionText(input: HTMLInputElement): string | undefined {
    return collapsedText(correction(input));
  }

  function liveRegion(): Element | null {
    return host().querySelector('[aria-live]');
  }

  function label(input: HTMLInputElement): HTMLLabelElement {
    return host().querySelector(`label[for="${input.id}"]`)!;
  }

  /**
   * The language of the first text node of an element whose trimmed text is
   * `text`, or `undefined` when there is no such text node.
   */
  function languageOfText(element: Element, text: string): string | undefined {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node.textContent?.trim() === text) {
        return (
          node.parentElement?.closest('[lang]')?.getAttribute('lang') ?? ''
        );
      }
    }
    return undefined;
  }

  /** Narrows the quiz, so that a translated wrong answer's correction wraps. */
  function narrowQuiz(): void {
    host().style.width = '240px';
  }

  /** The colour a CSS custom property resolves to inside the quiz. */
  function resolvedColor(customProperty: string): string {
    const probe = document.createElement('span');
    probe.style.color = `var(${customProperty})`;
    host().appendChild(probe);
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }

  /**
   * Checks an answer of the visible question and validates it, without
   * waiting for its verdict to reach the live region of the quiz.
   */
  function validate(answerIndex: number): HTMLInputElement {
    const [fieldset] = visibleFieldsets();
    const input = radios(fieldset)[answerIndex];
    input.click();
    validateButton(fieldset).click();
    harness.detectChanges();
    return input;
  }

  /** The time a verdict takes to reach the live region after validation. */
  const VERDICT_DELAY = 100;

  /**
   * Checks an answer of the visible question, validates it and waits for its
   * verdict to reach the live region of the quiz. To be called inside
   * `fakeAsync`.
   */
  function answer(answerIndex: number): HTMLInputElement {
    const input = validate(answerIndex);
    tick(VERDICT_DELAY);
    harness.detectChanges();
    return input;
  }

  describe('display', () => {
    it('shows one question at a time, with its step', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();

      expect(host().querySelector('form')?.getAttribute('aria-label')).toBe(
        'Quiz',
      );
      expect(
        fieldsets().map((fieldset) => [
          fieldset.querySelector('legend')?.textContent?.trim(),
          fieldset.hidden,
          fieldset.getAttribute('aria-required'),
        ]),
      ).toEqual([
        ['1 / 2 Qui a volé le tableau\u00a0?', false, 'true'],
        ['2 / 2 Où était-\u2060il caché\u00a0?', true, 'true'],
      ]);
    }));

    it('typesets the label of a question', fakeAsync(() => {
      episodeService.setEpisode(
        createEpisode([{ ...questions[0], label: 'Que doit-il faire ?' }]),
      );
      showQuiz();

      expect(fieldsets()[0].querySelector('legend')?.textContent).toContain(
        'Que doit-\u2060il faire\u00a0?',
      );
    }));

    it('typesets the guillemets and colon of a question label', fakeAsync(() => {
      episodeService.setEpisode(
        createEpisode([
          { ...questions[0], label: 'Que signifie « hola » : bonjour ?' },
        ]),
      );
      showQuiz();

      expect(fieldsets()[0].querySelector('legend')?.textContent).toContain(
        'Que signifie «\u00a0hola\u00a0»\u00a0: bonjour\u00a0?',
      );
    }));

    it('typesets the original text of an answer, in its answer text and in its correction', fakeAsync(() => {
      episodeService.setEpisode(
        createEpisode([
          {
            ...questions[0],
            answers: [
              { original: 'Don-Quijote : ¡ven !' },
              ...questions[0].answers.slice(1),
            ],
          },
        ]),
      );
      showQuiz();
      tick(100);

      const input = answer(0);

      // The raw text, not collapsed: collapsing would turn U+00A0 into a space.
      const answerText = document.getElementById(
        input.getAttribute('aria-labelledby')!,
      );
      expect(answerText?.textContent).toBe(
        'Don-\u2060Quijote\u00a0: ¡ven\u00a0!',
      );
      expect(correction(input).textContent).toContain(
        '«\u00a0Don-\u2060Quijote\u00a0: ¡ven\u00a0!\u00a0»',
      );
    }));

    it('typesets the translation of a wrong answer in its correction', fakeAsync(() => {
      episodeService.setEpisode(
        createEpisode([
          {
            ...questions[0],
            answers: [
              {
                original: 'Dime: ¿adónde vas?',
                translation: 'Dis-moi : où vas-tu ?',
              },
              ...questions[0].answers.slice(1),
            ],
          },
        ]),
      );
      showQuiz();
      tick(100);

      const input = answer(0);

      // The raw text, not collapsed: collapsing would turn U+00A0 into a space.
      expect(correction(input).textContent).toContain(
        'signifie «\u00a0Dis-\u2060moi\u00a0: où vas-\u2060tu\u00a0?\u00a0»',
      );
    }));

    it('shows the question of the current quiz step', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      episodeService.incrementQuizStep();
      showQuiz();

      expect(visibleFieldsets()).toEqual([fieldsets()[1]]);
    }));

    it('lists the answers as radio buttons with a hidden correction', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();

      const inputs = radios(fieldsets()[0]);
      expect(
        inputs.map((input) => [
          input.type,
          input.name,
          // A hidden correction inside the label is left out.
          renderedText(label(input)),
          input.getAttribute('aria-checked'),
          correctionText(input),
          correction(input).classList.contains('active'),
        ]),
      ).toEqual([
        [
          'radio',
          'question-0',
          'Le chat',
          'false',
          'Mauvaise réponse ! « Le chat »',
          false,
        ],
        [
          'radio',
          'question-0',
          'Le jardinier',
          'false',
          'Mauvaise réponse ! « Le jardinier »',
          false,
        ],
        [
          'radio',
          'question-0',
          'Le majordome',
          'false',
          'Bonne réponse ! « Le majordome »',
          false,
        ],
      ]);
    }));

    it('lets an answer text extend to the inner edge of its answer box before validation, keeping no room for the hidden correction', fakeAsync(() => {
      const longAnswer =
        'En un lugar de la Mancha, de cuyo nombre no quiero acordarme, ' +
        'no ha mucho tiempo que vivía un hidalgo de los de lanza en ' +
        'astillero, adarga antigua, rocín flaco y galgo corredor.';
      episodeService.setEpisode(
        createEpisode([
          {
            ...questions[0],
            answers: [{ original: longAnswer }, ...questions[0].answers],
          },
        ]),
      );
      showQuiz();
      tick(100);

      const [input] = radios(fieldsets()[0]);
      const answerText = document.getElementById(
        input.getAttribute('aria-labelledby')!,
      )!;
      const textRect = answerText.getBoundingClientRect();
      const lineHeight = parseFloat(getComputedStyle(answerText).lineHeight);
      // The answer text wraps, so it takes all the room its box gives it.
      expect(textRect.height).toBeGreaterThan(1.5 * lineHeight);
      const box = label(input);
      const boxStyle = getComputedStyle(box);
      const innerRight =
        box.getBoundingClientRect().right -
        parseFloat(boxStyle.borderRightWidth) -
        parseFloat(boxStyle.paddingRight);
      expect(Math.round(innerRight - textRect.right)).toBe(0);
    }));

    it('marks the answer text of each answer label as Spanish', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();

      expect(
        radios(fieldsets()[0]).map((input, index) =>
          languageOfText(
            label(input),
            translatedQuestion.answers[index].original,
          ),
        ),
      ).toEqual(['es', 'es', 'es']);
    }));

    it('sets aria-checked to "true" on the checked answer', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);
      const input = radios(fieldsets()[0])[1];

      input.click();
      harness.detectChanges();

      expect(input.getAttribute('aria-checked')).toBe('true');
    }));

    it('sets aria-checked back to "false" on the previously checked answer', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);
      const inputs = radios(fieldsets()[0]);
      inputs[1].click();
      harness.detectChanges();

      inputs[2].click();
      harness.detectChanges();

      expect(inputs.map((input) => input.getAttribute('aria-checked'))).toEqual(
        ['false', 'false', 'true'],
      );
    }));

    it("marks only the right answer's radio as correct", fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();

      expect(
        radios(fieldsets()[0]).map((input) =>
          input.classList.contains('correct'),
        ),
      ).toEqual([false, false, true]);
    }));

    it('slides the question in and focuses its first answer after 100 ms', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      const [first, second] = fieldsets();
      expect(first.classList).toContain('hidden');

      tick(99);
      expect(first.classList).toContain('hidden');
      expect(document.activeElement).not.toBe(radios(first)[0]);

      tick(1);
      expect(first.classList).not.toContain('hidden');
      expect(second.classList).toContain('hidden');
      expect(document.activeElement).toBe(radios(first)[0]);
    }));

    it('has its own visually hidden live region, empty before any validation', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      expect(
        Array.from(host().querySelectorAll('[aria-live]'), (region) => [
          region.getAttribute('aria-live'),
          region.getAttribute('aria-atomic'),
          region.classList.contains('cdk-visually-hidden'),
          region.textContent?.trim(),
        ]),
      ).toEqual([['polite', 'true', true, '']]);
    }));

    it('links only to the lesson of Rossinante', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();

      const nav = host().querySelector('nav')!;
      expect(
        Array.from(nav.querySelectorAll('a'), (link) => [
          link.textContent?.trim(),
          link.getAttribute('aria-label'),
          link.getAttribute('href'),
        ]),
      ).toEqual([
        ['Revoir la leçon de Rossinante', null, '/3/video?videoType=lesson'],
      ]);
    }));

    it('displays the parchment as a background', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();

      expect(host().classList).toContain('screen');
      expect(getComputedStyle(host(), '::before').backgroundImage).toMatch(
        /^url\("[^"]*\/images\/FOND_Parchemin\.webp"\)$/,
      );
      expect(
        host().style.getPropertyValue('--screen-background-overlay-opacity'),
      ).toBe('0.8');
    }));

    it('has no axe violation', async () => {
      episodeService.setEpisode(createEpisode());
      await showRevealedQuiz();

      expect(await axeViolations(host())).toEqual([]);
    });
  });

  describe('without a question to show', () => {
    it('renders nothing and throws TypeErrors before the episode is loaded', fakeAsync(() => {
      showQuiz();

      expect(host().children.length).toBe(0);
      // Both the focus and the slide-in timers fail.
      expect(tickErrors(100)).toEqual(
        reportedTwice(formNotRendered, formNotRendered),
      );
    }));

    it('throws a TypeError when the episode has no question', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([]));
      showQuiz();

      expect(fieldsets()).toEqual([]);
      expect(tickErrors(100)).toEqual(reportedTwice(noVisibleQuestion));
    }));
  });

  describe('once every question is answered', () => {
    it('goes to the completion screen', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      episodeService.incrementQuizStep();
      episodeService.incrementQuizStep();

      showQuiz();

      expect(url()).toBe('/3/completion');
      expect(host().textContent).toBe('Completion');
    }));
  });

  describe('answer validation', () => {
    it('does nothing without a checked answer', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      validateButton(fieldsets()[0]).click();
      tick(2300);

      expect(audioService.playSoundEffect).not.toHaveBeenCalled();
      expect(episodeService.quizStep).toBe(0);
    }));

    it('validates the checked answer on Enter', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);
      const input = radios(fieldsets()[0])[2];
      input.click();

      input.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
      );

      expect(audioService.playSoundEffect).toHaveBeenCalledOnceWith(
        '/audio/Win 3.mp3',
        0.21,
      );
    }));

    describe('on Enter on the validate button', () => {
      /**
       * Presses Enter on the validate button. A synthetic keydown doesn't
       * activate the button, so this also fires the click that a browser
       * fires when the keydown isn't prevented.
       */
      function pressEnterOnValidate(): void {
        const button = validateButton(fieldsets()[0]);
        button.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
        );
        button.click();
      }

      it('validates a wrong answer twice', fakeAsync(() => {
        episodeService.setEpisode(createEpisode());
        showQuiz();
        tick(100);
        radios(fieldsets()[0])[0].click();

        pressEnterOnValidate();

        expect(audioService.playSoundEffect.calls.allArgs()).toEqual([
          ['/audio/App Negative.mp3', 0.13],
          ['/audio/App Negative.mp3', 0.13],
        ]);
        tick(VERDICT_DELAY);
      }));

      it('validates a right answer once, as it locks the question', fakeAsync(() => {
        episodeService.setEpisode(createEpisode());
        showQuiz();
        tick(100);
        radios(fieldsets()[0])[2].click();

        pressEnterOnValidate();

        expect(audioService.playSoundEffect).toHaveBeenCalledOnceWith(
          '/audio/Win 3.mp3',
          0.21,
        );
        tick(2400);
      }));
    });

    it('keeps the answer text as the accessible name of each radio button, its correction being only its description', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);
      const answerTexts = translatedQuestion.answers.map(
        ({ original }) => original,
      );
      const names = () => radios(fieldsets()[0]).map(accessibleName);
      expect(names()).toEqual(answerTexts);

      const wrong = answer(1);
      expect(correctionText(wrong)).toBe(
        'Mauvaise réponse ! « ¿Soy yo español? » signifie « Suis-\u2060je espagnol ? »',
      );
      expect(names()).toEqual(answerTexts);

      // Before the 2 s after which the question slides out.
      const right = answer(2);
      expect(correctionText(right)).toBe(
        'Bonne réponse ! « ¿Eres tú español? »',
      );
      expect(names()).toEqual(answerTexts);
    }));

    it('quotes the original answer of a correction, wrong or right, with no-break spaces inside its guillemets, so that a guillemet never wraps alone onto a line', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const wrong = answer(1);
      // Before the 2 s after which the question slides out.
      const right = answer(2);

      // The raw text, not collapsed: collapsing would turn U+00A0 into a space.
      expect(correction(wrong).textContent).toContain(
        '«\u00a0¿Soy yo español?\u00a0»',
      );
      expect(correction(right).textContent).toContain(
        '«\u00a0¿Eres tú español?\u00a0»',
      );
    }));

    it('quotes the translation of a wrong answer with no-break spaces inside its guillemets, so that a guillemet never wraps alone onto a line', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const wrong = answer(1);

      // The raw text, not collapsed: collapsing would turn U+00A0 into a space.
      expect(correction(wrong).textContent).toContain(
        'signifie «\u00a0Suis-\u2060je espagnol\u00a0?\u00a0»',
      );
    }));

    it("writes a validated answer's correction, wrong or right, in the usual color of an answer text, not in red or green", fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);
      const untouched = radios(fieldsets()[0])[1];
      const untouchedText = document.getElementById(
        untouched.getAttribute('aria-labelledby')!,
      )!;
      const usualColor = getComputedStyle(untouchedText).color;

      const wrong = answer(0);
      const wrongColor = getComputedStyle(correction(wrong)).color;

      // Before the 2 s after which the question slides out.
      const right = answer(2);
      const rightColor = getComputedStyle(correction(right)).color;

      expect([wrongColor, rightColor]).toEqual([usualColor, usualColor]);
      expect(usualColor).toBe(resolvedColor('--text-color'));
    }));

    it("starts a validated answer's correction, wrong or right, exactly where its answer text started", fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);
      // Measured from the left of the answer box, which the question's slide
      // moves along with its text.
      const textStart = (input: HTMLInputElement, text: Element): number => {
        const range = document.createRange();
        range.selectNodeContents(text);
        return Math.round(
          range.getBoundingClientRect().left -
            label(input).getBoundingClientRect().left,
        );
      };
      const answerText = (input: HTMLInputElement): Element =>
        document.getElementById(input.getAttribute('aria-labelledby')!)!;
      const [wrongInput, , rightInput] = radios(fieldsets()[0]);
      const answerStarts = [wrongInput, rightInput].map((input) =>
        textStart(input, answerText(input)),
      );

      const wrong = answer(0);
      const wrongStart = textStart(wrong, correction(wrong));

      // Before the 2 s after which the question slides out.
      const right = answer(2);
      const rightStart = textStart(right, correction(right));

      expect([wrongStart, rightStart]).toEqual(answerStarts);
    }));

    it('announces its verdicts only through the live region of the quiz, never through the announcement service', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      answer(0);
      answer(2);
      tick(2300);

      expect(announcementService.announce).not.toHaveBeenCalled();
    }));

    it('empties the live region of the quiz, then puts the verdict in it 100 ms later', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);
      answer(0);
      expect(collapsedText(liveRegion())).toBe(
        'Mauvaise réponse ! « Le chat »',
      );

      validate(2);
      expect(collapsedText(liveRegion())).toBe('');

      tick(VERDICT_DELAY - 1);
      harness.detectChanges();
      expect(collapsedText(liveRegion())).toBe('');

      tick(1);
      harness.detectChanges();
      expect(collapsedText(liveRegion())).toBe(
        'Bonne réponse ! « Le majordome »',
      );
      tick(2300);
    }));

    it('keeps the live region empty until the second verdict when a second answer is validated less than 100 ms after the first', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      validate(0);
      tick(VERDICT_DELAY / 2);
      const second = validate(1);

      // When the first verdict would have arrived.
      tick(VERDICT_DELAY / 2);
      harness.detectChanges();
      expect(collapsedText(liveRegion())).toBe('');

      tick(VERDICT_DELAY / 2 - 1);
      harness.detectChanges();
      expect(collapsedText(liveRegion())).toBe('');

      tick(1);
      harness.detectChanges();
      expect(collapsedText(liveRegion())).toBe(correctionText(second));
    }));
  });

  describe('a wrong answer', () => {
    it('plays the negative sound and keeps its correction shown', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      const input = answer(0);

      expect(audioService.playSoundEffect).toHaveBeenCalledOnceWith(
        '/audio/App Negative.mp3',
        0.13,
      );
      expect(input.classList).toContain('active');
      expect(correction(input).classList).toContain('active');

      tick(2000);
      expect(correction(input).innerText).toBe(
        'Mauvaise réponse\u00a0! «\u00a0Le chat\u00a0»',
      );

      tick(60000);
      expect(correction(input).innerText).toBe(
        'Mauvaise réponse\u00a0! «\u00a0Le chat\u00a0»',
      );
      expect(input.classList).toContain('active');
    }));

    it('puts « Mauvaise réponse ! » in the live region of the quiz', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      answer(0);

      expect(collapsedText(liveRegion())).toBe(
        'Mauvaise réponse ! « Le chat »',
      );
    }));

    it('puts only the last displayed correction in the live region, its quoted answer marked as Spanish', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      answer(0);
      const second = answer(1);

      const region = liveRegion()!;
      expect(collapsedText(region)).toBe(correctionText(second));
      expect(languageMarks(region)).toEqual([['es', '¿Soy yo español?']]);
    }));

    it('empties the live region when validated twice, then puts the same correction back 100 ms later, so that it is announced again', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);
      const first = answer(0);
      const correctionBefore = correctionText(first);
      expect(collapsedText(liveRegion())).toBe(correctionBefore);

      const second = validate(0);
      expect(collapsedText(liveRegion())).toBe('');

      tick(VERDICT_DELAY - 1);
      harness.detectChanges();
      expect(collapsedText(liveRegion())).toBe('');

      tick(1);
      harness.detectChanges();
      expect(collapsedText(liveRegion())).toBe(correctionText(second));
      expect(collapsedText(liveRegion())).toBe(correctionBefore);
    }));

    it('lets the question be answered again', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      answer(0);

      expect(fieldsets()[0].disabled).toBeFalse();
      expect(episodeService.quizStep).toBe(0);
      expect(visibleFieldsets()).toEqual([fieldsets()[0]]);

      answer(2);
      expect(fieldsets()[0].disabled).toBeTrue();
    }));

    it('hides its correction once another answer is validated', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      const first = answer(0);
      const second = answer(1);

      expect(correction(first).innerText).toBe('');
      expect(correction(second).innerText).toBe(
        'Mauvaise réponse\u00a0! «\u00a0Le jardinier\u00a0»',
      );
    }));

    it('shows its answer text again, without its correction, once another answer is validated', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const first = answer(0);
      answer(1);

      // The box shows only its answer text.
      expect(renderedText(label(first))).toBe('¿Es él español?');
    }));

    it('stays highlighted in red once another answer is checked but not validated', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      const wrong = answer(0);
      radios(fieldsets()[0])[1].click();
      harness.detectChanges();

      const style = getComputedStyle(label(wrong));
      expect([style.backgroundColor, style.borderColor]).toEqual([
        resolvedColor('--light-danger-color'),
        resolvedColor('--danger-color'),
      ]);
    }));

    it('is no longer highlighted in red once another answer is validated', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      const first = answer(0);
      answer(1);

      const untouched = radios(fieldsets()[0])[2];
      const style = getComputedStyle(label(first));
      const untouchedStyle = getComputedStyle(label(untouched));
      expect([style.backgroundColor, style.borderColor]).toEqual([
        untouchedStyle.backgroundColor,
        untouchedStyle.borderColor,
      ]);
    }));

    it('shows its correction inside its answer box once validated', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const input = answer(1);

      expect(label(input).contains(correction(input))).toBeTrue();
      expect(correction(input).innerText).toBe(
        'Mauvaise réponse\u00a0! «\u00a0¿Soy yo español?\u00a0» signifie «\u00a0Suis-\u2060je espagnol\u00a0?\u00a0»',
      );
    }));

    it('shows its correction in place of its answer text once validated', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const input = answer(1);

      // The box shows only the correction, whose quote is then the only
      // « ¿Soy yo español? » on screen.
      expect(renderedText(label(input))).toBe(renderedText(correction(input)));
    }));

    it('keeps showing its correction in place of its answer text once another answer is checked but not validated', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const wrong = answer(1);
      radios(fieldsets()[0])[0].click();
      harness.detectChanges();

      // The box still shows only the correction, not « ¿Soy yo español? » as
      // an answer text.
      expect(renderedText(label(wrong))).toBe(
        'Mauvaise réponse\u00a0! «\u00a0¿Soy yo español?\u00a0» signifie «\u00a0Suis-\u2060je espagnol\u00a0?\u00a0»',
      );
    }));

    it('gives no translation when the question has none', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      const input = answer(1);

      expect(correctionText(input)).toBe('Mauvaise réponse ! « Le jardinier »');
    }));

    it('recalls an answer without translation among translated ones in its correction and its announcement, with no translation', fakeAsync(() => {
      episodeService.setEpisode(
        createEpisode([
          {
            ...translatedQuestion,
            answers: [
              translatedQuestion.answers[0],
              { original: '¿Soy yo español?' },
              translatedQuestion.answers[2],
            ],
          },
        ]),
      );
      showQuiz();
      tick(100);

      const input = answer(1);

      expect(correctionText(input)).toBe(
        'Mauvaise réponse ! « ¿Soy yo español? »',
      );
      expect(collapsedText(liveRegion())).toBe(
        'Mauvaise réponse ! « ¿Soy yo español? »',
      );
    }));

    it('gives the translation of the chosen answer when there is one', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const input = answer(1);

      expect(correctionText(input)).toBe(
        'Mauvaise réponse ! « ¿Soy yo español? » signifie « Suis-\u2060je espagnol ? »',
      );
    }));

    it('shows a space on screen between « Mauvaise réponse ! » and the translation', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const input = answer(1);

      // innerText is the text as rendered: whitespace the layout drops is
      // missing from it, unlike textContent.
      expect(correction(input).innerText).toBe(
        'Mauvaise réponse\u00a0! «\u00a0¿Soy yo español?\u00a0» signifie «\u00a0Suis-\u2060je espagnol\u00a0?\u00a0»',
      );
    }));

    it('keeps « ! » on the line of « Mauvaise réponse » with a no-break space', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      const input = answer(0);

      // The raw text, not collapsed: collapsing would turn U+00A0 into a space.
      expect(correction(input).textContent).toContain(
        'Mauvaise réponse\u00a0!',
      );
    }));

    it('marks the quoted answer of its translation as Spanish, and only it', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const input = answer(1);

      expect(correction(input).closest('[lang="es"]')).toBeNull();
      expect(
        Array.from(
          correction(input).querySelectorAll('[lang="es"]'),
          (span) => span.textContent?.trim(),
        ),
      ).toEqual(['¿Soy yo español?']);
    }));

    it('gives the translation of the chosen answer on a later question', fakeAsync(() => {
      const laterTranslatedQuestion = {
        label: 'Comment dit-on « Être » ?',
        answers: [
          { original: 'Tener', translation: 'Avoir' },
          { original: 'Ser', translation: 'Être' },
          { original: 'Hacer', translation: 'Faire' },
        ],
        correctAnswer: 1,
        answerVideo: { url: 'https://vimeo.com/11', title: 'Réponse 2' },
      };
      episodeService.setEpisode(
        createEpisode([questions[0], laterTranslatedQuestion]),
      );
      episodeService.incrementQuizStep();
      showQuiz();
      tick(100);

      const input = answer(2);

      expect(correctionText(input)).toBe(
        'Mauvaise réponse ! « Hacer » signifie « Faire »',
      );
    }));

    it('does not overlap the next answer when its correction wraps onto several lines', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);
      narrowQuiz();

      const input = answer(1);

      const text = document.createRange();
      text.selectNodeContents(correction(input));
      const textRect = text.getBoundingClientRect();
      const lineHeight = parseFloat(
        getComputedStyle(correction(input)).lineHeight,
      );
      expect(textRect.height).toBeGreaterThan(1.5 * lineHeight);
      const nextLabel = host().querySelector(
        `label[for="${radios(fieldsets()[0])[2].id}"]`,
      )!;
      expect(textRect.bottom).toBeLessThanOrEqual(
        nextLabel.getBoundingClientRect().top,
      );
    }));

    it("reserves no room for a correction: the question's usual gap separates the question and its answer boxes, and the question's fieldset from the links, even when its correction wraps onto several lines", fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);
      narrowQuiz();

      answer(1);

      const [fieldset] = fieldsets();
      const usualGap = Math.round(
        parseFloat(getComputedStyle(fieldset).rowGap),
      );
      const boxes = [
        fieldset.querySelector('legend')!,
        ...radios(fieldset).map(label),
      ];
      const gapsInQuestion = boxes
        .slice(1)
        .map((box, index) => verticalGap(boxes[index], box));
      const gapBeforeLinks = verticalGap(
        fieldset,
        host().querySelector('nav')!,
      );
      expect(gapsInQuestion).toEqual(boxes.slice(1).map(() => usualGap));
      expect(gapBeforeLinks).toBe(usualGap);
    }));

    it('shows no correction nor translation on screen before validation', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      expect(
        radios(fieldsets()[0]).map((input) => correction(input).innerText),
      ).toEqual(['', '', '']);
    }));
  });

  describe('a right answer', () => {
    it('plays the winning sound, shows its correction and locks the question', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      const input = answer(2);

      expect(audioService.playSoundEffect).toHaveBeenCalledOnceWith(
        '/audio/Win 3.mp3',
        0.21,
      );
      expect(input.classList).toContain('active');
      expect(correction(input).classList).toContain('active');
      expect(fieldsets()[0].disabled).toBeTrue();
    }));

    it('puts « Bonne réponse ! » and the recalled answer in the live region of the quiz', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      answer(2);

      expect(collapsedText(liveRegion())).toBe(
        'Bonne réponse ! « Le majordome »',
      );
    }));

    it('keeps « ! » on the line of « Bonne réponse » with a no-break space', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      const input = answer(2);

      // The raw text, not collapsed: collapsing would turn U+00A0 into a space.
      expect(correction(input).textContent).toContain('Bonne réponse\u00a0!');
    }));

    it("puts only the right answer's correction in the live region after a wrong answer to the same question", fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      answer(0);
      answer(2);

      expect(collapsedText(liveRegion())).toBe(
        'Bonne réponse ! « ¿Eres tú español? »',
      );
    }));

    it("puts only the wrong answer's correction in the live region after a wrong answer to the next question", fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      answer(2);
      tick(2000);
      tick(300);
      tick();
      expect(url()).toBe('/3/video?videoType=answer&question=0');
      showQuiz();
      tick(100);
      expect(visibleFieldsets()).toEqual([fieldsets()[1]]);

      const wrong = answer(1);

      expect(correctionText(wrong)).toBe('Mauvaise réponse ! « À la cave »');
      expect(collapsedText(liveRegion())).toBe(
        'Mauvaise réponse ! « À la cave »',
      );
    }));

    it('recalls the answer, marked as Spanish, and gives no translation, even when the question has some', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      const input = answer(2);

      expect(correctionText(input)).toBe(
        'Bonne réponse ! « ¿Eres tú español? »',
      );
      expect(correction(input).closest('[lang="es"]')).toBeNull();
      expect(languageMarks(correction(input))).toEqual([
        ['es', '¿Eres tú español?'],
      ]);
    }));

    it('shows its correction in place of its answer text once validated', fakeAsync(() => {
      episodeService.setEpisode(createEpisode([translatedQuestion]));
      showQuiz();
      tick(100);

      // Before the 2 s after which the question slides out.
      const input = answer(2);

      // The box shows only the correction, whose quote is then the only
      // « ¿Eres tú español? » on screen.
      expect(renderedText(label(input))).toBe(renderedText(correction(input)));
    }));

    it('has no axe violation once validated', async () => {
      episodeService.setEpisode(createEpisode());
      await showRevealedQuiz();

      // The mock clock captures the 2 s slide-out timer, keeping the
      // correction shown.
      withMockClock(() => {
        validate(2);
        jasmine.clock().tick(VERDICT_DELAY);
        harness.detectChanges();
        expect(fieldsets()[0].disabled).toBeTrue();
      });

      expect(await axeViolations(host())).toEqual([]);
    });

    it('slides the question out after 2 seconds, then plays its answer video', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);
      const [first] = fieldsets();

      validate(2);
      tick(1999);
      expect(first.classList).not.toContain('hiding');

      tick(1);
      expect(first.classList).toContain('hiding');
      expect(episodeService.quizStep).toBe(0);

      tick(300);
      tick();
      expect(episodeService.quizStep).toBe(1);
      expect(url()).toBe('/3/video?videoType=answer&question=0');
      expect(host().textContent).toBe('Video');
    }));

    it('plays the answer video of the last question', fakeAsync(() => {
      episodeService.setEpisode(
        createEpisode([
          ...questions,
          {
            label: 'Quand a-t-il été volé ?',
            answers: [{ original: 'La nuit' }, { original: 'Le jour' }],
            correctAnswer: 1,
            answerVideo: { url: 'https://vimeo.com/12', title: 'Réponse 3' },
          },
          {
            label: 'Pourquoi ?',
            answers: [
              { original: 'Par jalousie' },
              { original: 'Par cupidité' },
              { original: 'Par erreur' },
            ],
            correctAnswer: 1,
            answerVideo: { url: 'https://vimeo.com/13', title: 'Réponse 4' },
          },
        ]),
      );
      episodeService.incrementQuizStep();
      episodeService.incrementQuizStep();
      episodeService.incrementQuizStep();
      showQuiz();
      tick(100);

      answer(1);
      tick(2000);
      tick(300);
      tick();

      expect(url()).toBe('/3/video?videoType=answer&question=3');
    }));

    it('goes on even when the sound cannot be played', fakeAsync(() => {
      audioService.playSoundEffect.and.rejectWith(
        new DOMException('Not allowed', 'NotAllowedError'),
      );
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      validate(2);
      expect(tickErrors(0)).toEqual([
        'Error: Uncaught (in promise): NotAllowedError: Not allowed',
      ]);
      tick(2300);

      expect(episodeService.quizStep).toBe(1);
    }));

    it('stops when the quiz is left before the next question', fakeAsync(() => {
      episodeService.setEpisode(createEpisode());
      showQuiz();
      tick(100);

      answer(2);
      harness.navigateByUrl('/3/video');
      tick(2300);

      expect(episodeService.quizStep).toBe(0);
    }));
  });

  describe('when the episode is loaded after the quiz is displayed', () => {
    it('focuses the first answer once per episode emission', fakeAsync(() => {
      showQuiz();
      tickErrors(100);

      episodeService.setEpisode(createEpisode());
      harness.detectChanges();
      const [first, second] = fieldsets();
      const focus = spyOn(radios(first)[0], 'focus').and.callThrough();
      tick(100);
      expect(focus).toHaveBeenCalledTimes(1);

      // Each episode emission adds a subscription to the quiz step.
      const secondFocus = spyOn(radios(second)[0], 'focus');
      episodeService.incrementQuizStep();
      harness.detectChanges();
      tick(100);
      expect(secondFocus).toHaveBeenCalledTimes(2);
    }));
  });
});
