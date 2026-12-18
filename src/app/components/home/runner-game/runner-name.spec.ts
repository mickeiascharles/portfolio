import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../services/language';
import { RunnerNameComponent } from './runner-name';
import { NAME_KEY, RANKING_BACKEND } from './runner-ranking';

describe('RunnerNameComponent', () => {
  let fixture: ComponentFixture<RunnerNameComponent>;
  let confirmed: jasmine.Spy;

  const mount = async (saved: string | null) => {
    if (saved === null) localStorage.removeItem(NAME_KEY);
    else localStorage.setItem(NAME_KEY, saved);
    await TestBed.configureTestingModule({
      imports: [RunnerNameComponent],
      providers: [provideZonelessChangeDetection(), { provide: RANKING_BACKEND, useValue: () => Promise.resolve(null) }],
    }).compileComponents();
    TestBed.inject(LanguageService).setLanguage('pt');
    fixture = TestBed.createComponent(RunnerNameComponent);
    document.body.appendChild(fixture.nativeElement);
    confirmed = jasmine.createSpy('confirmed');
    fixture.componentInstance.confirmed.subscribe(confirmed);
    fixture.detectChanges();
    await fixture.whenStable();
  };

  const field = () => fixture.nativeElement.querySelector('input') as HTMLInputElement;
  const form = () => fixture.nativeElement.querySelector('form') as HTMLFormElement;
  const type = (value: string) => {
    field().value = value;
    field().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };

  afterEach(() => {
    fixture.destroy();
    fixture.nativeElement.remove();
    localStorage.removeItem(NAME_KEY);
  });

  it('asks for a name with a label, focuses the input and submits on Enter', async () => {
    await mount(null);
    const label = fixture.nativeElement.querySelector('label') as HTMLLabelElement;
    expect(label.textContent?.trim()).toBe('DIGITE SEU NOME');
    expect(label.htmlFor).toBe(field().id);
    expect(document.activeElement).toBe(field());
    expect(field().maxLength).toBe(16);
    type('  Mick  ');
    form().requestSubmit();
    fixture.detectChanges();
    expect(confirmed).toHaveBeenCalledOnceWith('Mick');
    expect(localStorage.getItem(NAME_KEY)).toBe('Mick');
  });

  it('shows validation errors and keeps focus on the field', async () => {
    await mount(null);
    type('M');
    form().requestSubmit();
    fixture.detectChanges();
    expect(confirmed).not.toHaveBeenCalled();
    expect(field().getAttribute('aria-invalid')).toBe('true');
    expect(fixture.nativeElement.querySelector('.name-error').textContent).toContain('2 a 16');
    expect(document.activeElement).toBe(field());
    type('porra');
    expect(field().getAttribute('aria-invalid')).toBeNull();
    form().requestSubmit();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.name-error').textContent).toContain('Escolha outro nome');
    expect(localStorage.getItem(NAME_KEY)).toBeNull();
  });

  it('offers to play as the saved name or change it, in English too', async () => {
    await mount('Mick');
    expect(fixture.nativeElement.textContent).toContain('JOGAR COMO');
    expect(fixture.nativeElement.querySelector('.name-current').textContent).toBe('Mick');
    expect(document.activeElement).toBe(fixture.nativeElement.querySelector('.name-submit'));
    TestBed.inject(LanguageService).setLanguage('en');
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('PLAY AS');
    (fixture.nativeElement.querySelector('.name-change') as HTMLButtonElement).click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(field().value).toBe('Mick');
    expect(document.activeElement).toBe(field());
    expect(fixture.nativeElement.querySelector('label').textContent.trim()).toBe('ENTER YOUR NAME');
    type('Ana');
    form().requestSubmit();
    expect(confirmed).toHaveBeenCalledOnceWith('Ana');
  });

  it('confirms the saved name directly', async () => {
    await mount('Mick');
    form().requestSubmit();
    expect(confirmed).toHaveBeenCalledOnceWith('Mick');
  });
});
