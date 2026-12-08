import { LanguageCode } from '../../services/language';

type AlbumPhoto = {
  file: string;
  width: number;
  height: number;
  caption: Record<LanguageCode, string>;
};

export const albumPhotos: AlbumPhoto[] = [
  {
    file: 'Estudando_em_casa',
    width: 1440,
    height: 1920,
    caption: { pt: 'Estudando em casa', en: 'Studying at home' },
  },
  { file: 'Google', width: 1440, height: 1920, caption: { pt: 'Google', en: 'Google' } },
  {
    file: 'kit_google_embaixador',
    width: 1920,
    height: 1440,
    caption: {
      pt: 'Kit de Embaixador Estudantil Google',
      en: 'Google Student Ambassador kit',
    },
  },
  {
    file: 'IINFRA2',
    width: 1440,
    height: 1920,
    caption: { pt: 'Na INFRA S.A.', en: 'At INFRA S.A.' },
  },
  {
    file: 'eu_apresentando_grupo_de_estudos_google',
    width: 1440,
    height: 1920,
    caption: {
      pt: 'Apresentando o grupo de estudos de NotebookLM dos Embaixadores Google',
      en: 'Presenting the Google Ambassadors NotebookLM study group',
    },
  },
  {
    file: 'grupo_de_estudos_google',
    width: 1920,
    height: 1440,
    caption: {
      pt: 'Turma do grupo de estudos de NotebookLM',
      en: 'NotebookLM study group attendees',
    },
  },
  {
    file: 'encontro_embaixadores_google',
    width: 1920,
    height: 1371,
    caption: {
      pt: 'Encontro dos Embaixadores Estudantis do Google',
      en: 'Google Student Ambassadors gathering',
    },
  },
  {
    file: 'encontro_embaixadores_google2',
    width: 1920,
    height: 1281,
    caption: {
      pt: 'Grupo no encontro dos Embaixadores Estudantis do Google',
      en: 'Group at the Google Student Ambassadors gathering',
    },
  },
  {
    file: 'abertura_aws_eu',
    width: 1440,
    height: 1920,
    caption: {
      pt: 'Apresentando na abertura do AWS Student Builder Group',
      en: 'Presenting at the AWS Student Builder Group opening',
    },
  },
  {
    file: 'AWS',
    width: 1920,
    height: 1440,
    caption: { pt: 'Comunidade AWS', en: 'AWS community' },
  },
  {
    file: 'abertura_aws_1',
    width: 1600,
    height: 900,
    caption: {
      pt: 'Equipe na abertura do AWS Student Builder Group',
      en: 'Team at the AWS Student Builder Group opening',
    },
  },
  {
    file: 'abertura_aws_2',
    width: 1600,
    height: 900,
    caption: {
      pt: 'Participantes da abertura do AWS Student Builder Group',
      en: 'Attendees at the AWS Student Builder Group opening',
    },
  },
  {
    file: 'kit_aws',
    width: 1440,
    height: 1920,
    caption: { pt: 'Kit do AWS Student Builder Group', en: 'AWS Student Builder Group kit' },
  },
  {
    file: 'eu_com_kit_aws',
    width: 1920,
    height: 1440,
    caption: {
      pt: 'Vestindo a camiseta do kit AWS',
      en: 'Wearing the AWS kit T-shirt',
    },
  },
  {
    file: 'aws_coffebreak_halloween',
    width: 1440,
    height: 1920,
    caption: {
      pt: 'Equipe no coffee break de Halloween da AWS',
      en: 'Team at the AWS Halloween coffee break',
    },
  },
  {
    file: 'aws_halloween',
    width: 843,
    height: 632,
    caption: {
      pt: 'Participantes do evento de Halloween da AWS',
      en: 'Attendees at the AWS Halloween event',
    },
  },
  {
    file: 'COCOHEADS_2026',
    width: 827,
    height: 711,
    caption: { pt: 'CocoaHeads 2026', en: 'CocoaHeads 2026' },
  },
  {
    file: 'BB_DIGITAL_WEEK_2025',
    width: 1440,
    height: 1920,
    caption: { pt: 'BB Digital Week 2025', en: 'BB Digital Week 2025' },
  },
  {
    file: 'bbddw',
    width: 1440,
    height: 1920,
    caption: { pt: 'Curtindo a BB Digital Week', en: 'Enjoying BB Digital Week' },
  },
  {
    file: 'gustavo_guanabara',
    width: 1440,
    height: 1920,
    caption: { pt: 'Com Gustavo Guanabara', en: 'With Gustavo Guanabara' },
  },
  {
    file: 'julio_aws',
    width: 1440,
    height: 1920,
    caption: { pt: 'Com Julio no estande da AWS', en: 'With Julio at the AWS booth' },
  },
  {
    file: 'Hackatruck',
    width: 1440,
    height: 1920,
    caption: { pt: 'HackaTruck', en: 'HackaTruck' },
  },
  {
    file: 'Azzz',
    width: 1280,
    height: 720,
    caption: { pt: 'Encontro na Azzz', en: 'Meeting at Azzz' },
  },
  {
    file: 'CAIXA',
    width: 1440,
    height: 1920,
    caption: { pt: 'Dia a dia na CAIXA', en: 'Everyday life at CAIXA' },
  },
  { file: 'CAIXA2', width: 1440, height: 1920, caption: { pt: 'Equipe CAIXA', en: 'CAIXA team' } },
  {
    file: 'INFRA',
    width: 1280,
    height: 720,
    caption: { pt: 'Equipe INFRA S.A.', en: 'INFRA S.A. team' },
  },
  {
    file: 'INFRA3',
    width: 720,
    height: 1280,
    caption: { pt: 'Encontro na INFRA S.A.', en: 'Gathering at INFRA S.A.' },
  },
  {
    file: 'monitoria',
    width: 1920,
    height: 1440,
    caption: { pt: 'Monitoria na UCB', en: 'Teaching assistance at UCB' },
  },
  {
    file: 'Faculdade',
    width: 1280,
    height: 960,
    caption: { pt: 'Projetos na faculdade', en: 'University projects' },
  },
  {
    file: 'Faculdade2',
    width: 1200,
    height: 1600,
    caption: { pt: 'Colegas da faculdade', en: 'University friends' },
  },
  {
    file: 'turma_ciencia_comp',
    width: 1920,
    height: 1440,
    caption: {
      pt: 'Turma de Ciência da Computação no laboratório',
      en: 'Computer Science class in the lab',
    },
  },
  {
    file: 'MERGE_DF',
    width: 1920,
    height: 1280,
    caption: {
      pt: 'Participantes do MERGE-DF no CEUB',
      en: 'Attendees at MERGE-DF at CEUB',
    },
  },
  {
    file: 'devfest',
    width: 1280,
    height: 854,
    caption: { pt: 'DevFest Brasília 2026', en: 'DevFest Brasília 2026' },
  },
  {
    file: 'apresentacao_devgem_devfest',
    width: 720,
    height: 1280,
    caption: {
      pt: 'Apresentando o DEVGEM no DevFest',
      en: 'Presenting DEVGEM at DevFest',
    },
  },
  {
    file: 'apresentacao_devfest_gdg',
    width: 1280,
    height: 854,
    caption: {
      pt: 'Apresentando no DevFest do GDG',
      en: 'Presenting at the GDG DevFest',
    },
  },
  {
    file: 'coffebreak_devfest',
    width: 1280,
    height: 854,
    caption: {
      pt: 'Participantes no coffee break do DevFest',
      en: 'Attendees at the DevFest coffee break',
    },
  },
];
