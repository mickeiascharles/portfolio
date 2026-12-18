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

  it('renders the DevFest certificate last in Portuguese and English', () => {
    const certificate = 'assets/curriculo/certificado_palestrante_devfest.jpg';
    const lastDocument = () => {
      const images = fixture.nativeElement.querySelectorAll('.document-item img');
      return images[images.length - 1] as HTMLImageElement;
    };

    expect(lastDocument().getAttribute('src')).toBe(certificate);
    expect(lastDocument().getAttribute('alt')).toBe(
      'Certificado de Palestrante no DevFest 2026 do GDG Brasília',
    );

    language.setLanguage('en');
    fixture.detectChanges();
    expect(lastDocument().getAttribute('src')).toBe(certificate);
    expect(lastDocument().getAttribute('alt')).toBe(
      'DevFest 2026 Speaker certificate from GDG Brasília',
    );
  });
});
