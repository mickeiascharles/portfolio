import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { LanguageService } from '../../services/language';
import { RevealDirective } from '../../shared/reveal';

@Component({
  selector: 'app-hobbies',
  imports: [CommonModule, RevealDirective],
  templateUrl: './hobbies.html',
  styleUrl: './hobbies.css',
})
export class HobbiesComponent {
  readonly language = inject(LanguageService);
}
