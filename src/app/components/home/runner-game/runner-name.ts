import {
  AfterViewInit,
  Component,
  ElementRef,
  Injector,
  ViewChild,
  afterNextRender,
  computed,
  inject,
  output,
  signal,
} from '@angular/core';
import { LanguageService } from '../../../services/language';
import { NameError, RunnerRanking, validateName } from './runner-ranking';

@Component({
  selector: 'app-runner-name',
  templateUrl: './runner-name.html',
  styleUrl: './runner-name.css',
})
export class RunnerNameComponent implements AfterViewInit {
  @ViewChild('field') private field?: ElementRef<HTMLInputElement>;
  @ViewChild('play') private play?: ElementRef<HTMLButtonElement>;

  readonly confirmed = output<string>();
  readonly ranking = inject(RunnerRanking);
  private readonly injector = inject(Injector);
  private readonly language = inject(LanguageService);
  readonly copy = computed(() => this.language.text().home.runnerGame);
  readonly editing = signal(!this.ranking.name());
  readonly draft = signal(this.ranking.name());
  readonly error = signal<NameError | null>(null);
  readonly errorText = computed(() => {
    const error = this.error();
    if (!error) return '';
    return error === 'length' ? this.copy().nameErrorLength : this.copy().nameErrorInvalid;
  });

  ngAfterViewInit() {
    this.focus();
  }

  onInput(value: string) {
    this.draft.set(value);
    if (this.error()) this.error.set(null);
  }

  submit(event?: Event) {
    event?.preventDefault();
    if (this.editing()) {
      const error = validateName(this.draft());
      this.error.set(error);
      if (error || !this.ranking.saveName(this.draft())) {
        this.field?.nativeElement.focus();
        return;
      }
    }
    this.confirmed.emit(this.ranking.name());
  }

  change() {
    this.draft.set(this.ranking.name());
    this.error.set(null);
    this.editing.set(true);
    afterNextRender(() => this.focus(), { injector: this.injector });
  }

  private focus() {
    const target = this.editing() ? this.field?.nativeElement : this.play?.nativeElement;
    target?.focus();
    if (target instanceof HTMLInputElement) target.select();
  }
}
