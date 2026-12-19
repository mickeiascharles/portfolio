import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HomeComponent } from './home';
import { LanguageService } from '../../services/language';
import { RunnerAudio } from './runner-game/runner-audio';
import { RANKING_BACKEND } from './runner-game/runner-ranking';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [provideZonelessChangeDetection(), { provide: RANKING_BACKEND, useValue: () => Promise.resolve(null) }],
    }).compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    TestBed.inject(RunnerAudio).dispose();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('opens and closes the game while unlocking audio, preserving the C sample, and restoring focus', async () => {
    const button = fixture.nativeElement.querySelector('.run-btn') as HTMLButtonElement;
    const language = TestBed.inject(LanguageService);
    const runnerAudio = TestBed.inject(RunnerAudio);
    const unlock = spyOn(runnerAudio, 'unlock').and.callThrough();
    language.setLanguage('pt');
    const ptSample = language.text().home.codeSample;
    expect(ptSample).toContain('Um jogo em C que representa a história de vida do desenvolvedor (Mickeias).');
    language.setLanguage('en');
    expect(language.text().home.codeSample).toContain("A C game that represents the developer's life story (Mickeias).");
    language.setLanguage('pt');
    button.click();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(fixture.nativeElement.querySelector('app-runner-game')).toBeTruthy();
    expect(language.text().home.codeSample).toBe(ptSample);
    (fixture.nativeElement.querySelector('.runner-close') as HTMLButtonElement).click();
    fixture.detectChanges();
    await Promise.resolve();
    expect(fixture.nativeElement.querySelector('app-runner-game')).toBeNull();
    expect(document.activeElement).toBe(button);
  });

  it('retains the code background and character image', () => {
    expect(fixture.nativeElement.querySelector('.code-background')).toBeTruthy();
    expect(fixture.nativeElement.querySelector('.character-img').getAttribute('src')).toBe('assets/character.webp');
  });
});
