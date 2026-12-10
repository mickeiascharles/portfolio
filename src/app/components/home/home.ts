import { CommonModule } from '@angular/common';
import { Component, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { LanguageService } from '../../services/language';
import { RunnerGameComponent } from './runner-game/runner-game';

@Component({
  selector: 'app-home',
  imports: [CommonModule, RunnerGameComponent],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class HomeComponent {
  readonly language = inject(LanguageService);
  readonly linhasDoCodigo = computed(() => this.language.text().home.codeSample.split('\n'));

  @ViewChild('runButton') private runButton?: ElementRef<HTMLButtonElement>;

  readonly isGameOpen = signal(false);

  openGame() {
    this.isGameOpen.set(true);
  }

  closeGame() {
    this.isGameOpen.set(false);
    queueMicrotask(() => this.runButton?.nativeElement.focus());
  }
}
