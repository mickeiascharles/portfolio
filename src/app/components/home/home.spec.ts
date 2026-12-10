import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { HomeComponent } from './home';
import { LanguageService } from '../../services/language';

describe('HomeComponent', () => {
  let component: HomeComponent;
  let fixture: ComponentFixture<HomeComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomeComponent],
      providers: [provideZonelessChangeDetection()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(HomeComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('opens and closes the game while preserving the C sample and restoring focus', async () => {
    const button = fixture.nativeElement.querySelector('.run-btn') as HTMLButtonElement;
    const sample = TestBed.inject(LanguageService).text().home.codeSample;
    button.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('app-runner-game')).toBeTruthy();
    expect(TestBed.inject(LanguageService).text().home.codeSample).toBe(sample);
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
