import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { LanguageService } from '../../services/language';
import { ProjetosComponent } from './projetos';

describe('ProjetosComponent', () => {
  let component: ProjetosComponent;
  let fixture: ComponentFixture<ProjetosComponent>;
  let language: LanguageService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ProjetosComponent],
      providers: [provideZonelessChangeDetection()],
    }).compileComponents();

    language = TestBed.inject(LanguageService);
    language.setLanguage('pt');
    fixture = TestBed.createComponent(ProjetosComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    language.setLanguage('pt');
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('lists Remedia first in Portuguese and English with WebP logo and exact links', () => {
    const ptFirst = language.text().projects.items[0];
    expect(ptFirst.title).toBe('Remedia');
    expect(ptFirst.logo).toBe('assets/projetos/web/remedia_logo.webp');
    expect(ptFirst.darkenLogo).toBeUndefined();
    expect(ptFirst.links?.map((link) => link.href)).toEqual([
      'https://desafio-2.github.io/architecture/',
      'https://github.com/DESAFIO-2',
    ]);
    const firstCardPt = fixture.nativeElement.querySelector('.project-item') as HTMLElement;
    const ptLogo = firstCardPt.querySelector('img') as HTMLImageElement;
    expect(ptLogo).toBeTruthy();
    expect(ptLogo.getAttribute('src')).toContain('assets/projetos/web/remedia_logo.webp');
    expect(ptLogo.getAttribute('alt')).toBe('Remedia');

    language.setLanguage('en');
    fixture.detectChanges();
    const enFirst = language.text().projects.items[0];
    expect(enFirst.title).toBe('Remedia');
    expect(enFirst.logo).toBe('assets/projetos/web/remedia_logo.webp');
    expect(enFirst.darkenLogo).toBeUndefined();
    expect(enFirst.links?.map((link) => link.href)).toEqual([
      'https://desafio-2.github.io/architecture/',
      'https://github.com/DESAFIO-2',
    ]);
    const firstCardEn = fixture.nativeElement.querySelector('.project-item') as HTMLElement;
    const enLogo = firstCardEn.querySelector('img') as HTMLImageElement;
    expect(enLogo).toBeTruthy();
    expect(enLogo.getAttribute('src')).toContain('assets/projetos/web/remedia_logo.webp');
    expect(enLogo.getAttribute('alt')).toBe('Remedia');
    expect(
      Array.from(firstCardEn.querySelectorAll('a')).map((anchor) => anchor.getAttribute('href')),
    ).toEqual(['https://desafio-2.github.io/architecture/', 'https://github.com/DESAFIO-2']);
  });
});
