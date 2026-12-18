import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { LanguageService } from '../../services/language';
import { RevealDirective } from '../../shared/reveal';

@Component({
  selector: 'app-projetos',
  imports: [CommonModule, RevealDirective],
  templateUrl: './projetos.html',
  styleUrl: './projetos.css',
})
export class ProjetosComponent {
  readonly language = inject(LanguageService);
}
