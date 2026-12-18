export type RankingConfig = {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
};

export const firebaseConfig: RankingConfig | null = {
  apiKey: 'AIzaSyCAqn4yHz-D3VGnXEt_vxT8W89C6XURgN4',
  authDomain: 'mick-run.firebaseapp.com',
  projectId: 'mick-run',
  storageBucket: 'mick-run.firebasestorage.app',
  messagingSenderId: '749584655177',
  appId: '1:749584655177:web:56c98436b39f748605b098',
};
