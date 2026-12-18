import { provideZonelessChangeDetection } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LanguageService } from '../../services/language';

import { CurriculoComponent } from './curriculo';

describe('CurriculoComponent', () => {
  let component: CurriculoComponent;
  let fixture: ComponentFixture<CurriculoComponent>;
  let language: LanguageService;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CurriculoComponent],
      providers: [provideZonelessChangeDetection()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(CurriculoComponent);
    component = fixture.componentInstance;
    language = TestBed.inject(LanguageService);
    language.setLanguage('pt');
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('renders the Google Student Ambassadors certificate last in Portuguese and English', () => {
    const certificate = 'assets/curriculo/Certificado-Embaixadores-Estudantis.png';
    const lastDocument = () => {
      const images = fixture.nativeElement.querySelectorAll('.document-item img');
      return images[images.length - 1] as HTMLImageElement;
    };

    expect(lastDocument().getAttribute('src')).toBe(certificate);
    expect(lastDocument().getAttribute('alt')).toBe(
      'Certificado do Programa Embaixadores Estudantis do Google 2026',
    );

    language.setLanguage('en');
    fixture.detectChanges();
    expect(lastDocument().getAttribute('src')).toBe(certificate);
    expect(lastDocument().getAttribute('alt')).toBe(
      'Google Student Ambassadors Program 2026 certificate',
    );
  });
});
