import { Component, provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RevealDirective, firstInSession } from './reveal';

@Component({ imports: [RevealDirective], template: '<p appReveal="2">texto</p>' })
class HostComponent {}

describe('RevealDirective', () => {
  const create = (reduced: boolean) => {
    spyOn(window, 'matchMedia').and.returnValue({ matches: reduced } as MediaQueryList);
    TestBed.configureTestingModule({ imports: [HostComponent], providers: [provideZonelessChangeDetection()] });
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('p') as HTMLElement;
  };

  it('keeps content visible without animation classes under reduced motion', () => {
    const paragraph = create(true);
    expect(paragraph.classList.contains('reveal')).toBeFalse();
    expect(getComputedStyle(paragraph).opacity).toBe('1');
  });

  it('prepares the rise animation with stagger index otherwise', () => {
    const paragraph = create(false);
    expect(paragraph.classList.contains('reveal')).toBeTrue();
    expect(paragraph.style.getPropertyValue('--i')).toBe('2');
  });

  it('reports the first visit of the session only once', () => {
    sessionStorage.removeItem('portfolio-test');
    expect(firstInSession('portfolio-test')).toBeTrue();
    expect(firstInSession('portfolio-test')).toBeFalse();
    sessionStorage.removeItem('portfolio-test');
  });
});
