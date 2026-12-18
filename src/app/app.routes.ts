import { Routes } from '@angular/router';
import { HomeComponent } from './components/home/home';

export const routes: Routes = [
  { path: '', component: HomeComponent },
  { path: 'sobre', loadComponent: () => import('./components/sobre/sobre').then((m) => m.SobreComponent) },
  { path: 'projetos', loadComponent: () => import('./components/projetos/projetos').then((m) => m.ProjetosComponent) },
  { path: 'hobbies', loadComponent: () => import('./components/hobbies/hobbies').then((m) => m.HobbiesComponent) },
  { path: 'album', loadComponent: () => import('./components/album/album').then((m) => m.AlbumComponent) },
  { path: 'curriculo', loadComponent: () => import('./components/curriculo/curriculo').then((m) => m.CurriculoComponent) },
  { path: '**', redirectTo: '' },
];
