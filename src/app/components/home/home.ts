import { CommonModule } from '@angular/common';
import { Component, DestroyRef, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { LanguageService } from '../../services/language';
import { firstInSession, prefersReducedMotion } from '../../shared/reveal';
import { RunnerAudio } from './runner-game/runner-audio';
import { RunnerGameComponent } from './runner-game/runner-game';

type Parte = { t: string; c: string };
type Linha = { partes: Parte[]; pendente: boolean; cursor: boolean };

const SINTAXE =
  /(\/\*[\s\S]*?\*\/|\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(#\w+(?:\s*<[^>\n]*>)?)|\b(\d+)\b|\b(typedef|struct|return|if|else|for|while|const|static|sizeof|break|switch|case|enum)\b|\b(int|char|void|float|double|long|unsigned|Date|Event|Person)\b/g;
const CLASSES = ['', 's-c', 's-s', 's-p', 's-n', 's-k', 's-t'];
const MS_POR_CARACTERE = 12;
const LIMITE_DIGITACAO = 1400;
const LINHAS_NA_TELA = 30;

export function realcarCodigo(codigo: string): Parte[][] {
  const linhas: Parte[][] = [[]];
  const empurrar = (texto: string, c: string) =>
    texto.split('\n').forEach((pedaco, indice) => {
      if (indice) linhas.push([]);
      if (pedaco) linhas[linhas.length - 1].push({ t: pedaco, c });
    });
  let ultimo = 0;
  for (const match of codigo.matchAll(SINTAXE)) {
    empurrar(codigo.slice(ultimo, match.index), '');
    empurrar(match[0], CLASSES[match.findIndex((grupo, indice) => indice > 0 && grupo !== undefined)]);
    ultimo = match.index + match[0].length;
  }
  empurrar(codigo.slice(ultimo), '');
  return linhas;
}

@Component({
  selector: 'app-home',
  imports: [CommonModule, RunnerGameComponent],
  templateUrl: './home.html',
  styleUrl: './home.css',
})
export class HomeComponent {
  readonly language = inject(LanguageService);
  private readonly runnerAudio = inject(RunnerAudio);
  private readonly codigoRealcado = computed(() => realcarCodigo(this.language.text().home.codeSample));
  readonly digitados = signal(Infinity);
  readonly linhasDoCodigo = computed<Linha[]>(() => {
    const linhas = this.codigoRealcado();
    const digitados = this.digitados();
    let inicio = 0;
    return linhas.map((partes, indice) => {
      const tamanho = partes.reduce((soma, parte) => soma + parte.t.length, 0);
      const restante = digitados - inicio;
      inicio += tamanho + 1;
      if (digitados === Infinity) return { partes, pendente: false, cursor: indice === linhas.length - 1 };
      if (restante < 0) return { partes: [], pendente: true, cursor: false };
      const cursor = restante <= tamanho;
      if (restante >= tamanho) return { partes, pendente: false, cursor };
      let sobra = restante;
      const cortadas: Parte[] = [];
      for (const parte of partes) {
        if (sobra <= 0) break;
        cortadas.push({ t: parte.t.slice(0, sobra), c: parte.c });
        sobra -= parte.t.length;
      }
      return { partes: cortadas, pendente: false, cursor };
    });
  });

  @ViewChild('runButton') private runButton?: ElementRef<HTMLButtonElement>;

  readonly isGameOpen = signal(false);

  constructor() {
    if (prefersReducedMotion() || !firstInSession('portfolio-code')) return;
    const linhas = this.codigoRealcado();
    const naTela = linhas
      .slice(0, LINHAS_NA_TELA)
      .reduce((soma, partes) => soma + partes.reduce((total, parte) => total + parte.t.length, 0) + 1, 0);
    const porMs = Math.max(1 / MS_POR_CARACTERE, naTela / LIMITE_DIGITACAO);
    let quadro = 0;
    const comeco = performance.now();
    const passo = (agora: number) => {
      const decorrido = agora - comeco;
      if (decorrido >= LIMITE_DIGITACAO) {
        this.digitados.set(Infinity);
        return;
      }
      this.digitados.set(Math.floor(decorrido * porMs));
      quadro = requestAnimationFrame(passo);
    };
    this.digitados.set(0);
    quadro = requestAnimationFrame(passo);
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(quadro));
  }

  openGame() {
    this.runnerAudio.unlock();
    this.isGameOpen.set(true);
  }

  closeGame() {
    this.isGameOpen.set(false);
    queueMicrotask(() => this.runButton?.nativeElement.focus());
  }
}
