import { firebaseConfig, RankingConfig } from './ranking-config';

export type RankingEntry = { id: string; name: string; score: number };

export type RankingBackend = {
  watchTop(size: number, next: (rows: RankingEntry[]) => void, fail: () => void): () => void;
  countAbove(score: number): Promise<number>;
  save(id: string, name: string, score: number): Promise<void>;
};

export async function loadFirestoreBackend(
  config: RankingConfig | null = firebaseConfig,
): Promise<RankingBackend | null> {
  if (!config) return null;
  const [app, fs] = await Promise.all([import('firebase/app'), import('firebase/firestore')]);
  const firebase = app.getApps().find((item) => item.name === 'mick-run') ?? app.initializeApp(config, 'mick-run');
  const db = fs.getFirestore(firebase);
  const scores = fs.collection(db, 'scores');
  return {
    watchTop: (size, next, fail) =>
      fs.onSnapshot(
        fs.query(scores, fs.orderBy('score', 'desc'), fs.limit(size)),
        (snapshot) =>
          next(
            snapshot.docs.map((item) => ({
              id: item.id,
              name: String(item.get('name') ?? ''),
              score: Number(item.get('score')) || 0,
            })),
          ),
        () => fail(),
      ),
    countAbove: async (score) =>
      (await fs.getCountFromServer(fs.query(scores, fs.where('score', '>', score)))).data().count,
    save: (id, name, score) =>
      fs.setDoc(fs.doc(scores, id), { name, score, updatedAt: fs.serverTimestamp() }),
  };
}
