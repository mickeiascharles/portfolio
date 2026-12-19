import {
  BOSS_HP,
  CHARGE_TIME,
  DAMAGE,
  DYING_DURATION,
  ENTER_DURATION,
  FIRE_COOLDOWN,
  HIGH_LANE,
  HitBox,
  LOW_LANE,
  RunnerBoss,
  RunnerBossAtlas,
  laneY,
  volleyFor,
} from './runner-boss';

const standing: HitBox = { left: 62, right: 82, top: 128, bottom: 192 };
const ducking: HitBox = { left: 58, right: 88, top: 140, bottom: 192 };
const jumping = (height: number): HitBox => ({ left: 62, right: 82, top: 128 - height, bottom: 192 - height });

describe('RunnerBoss', () => {
  const step = 1 / 60;
  const advance = (boss: RunnerBoss, seconds: number, hazard?: (arrival: number) => boolean) => {
    const total = { fired: 0, hits: 0, defeated: 0 };
    for (let time = 0; time < seconds; time += step) {
      const result = boss.update(step, hazard);
      total.fired += result.fired;
      total.hits += result.hits;
      total.defeated += Number(result.defeated);
    }
    return total;
  };
  const fight = (level: 1 | 2 = 1) => {
    const boss = new RunnerBoss(level, 600, () => 0.5);
    advance(boss, ENTER_DURATION + 0.05);
    return boss;
  };
  const hitOnce = (boss: RunnerBoss) => {
    boss.cooldown = 0;
    expect(boss.shoot(boss.x - 40, boss.y)).toBeTrue();
    return advance(boss, 0.12);
  };

  it('flies in from the right and only takes damage once it is fighting', () => {
    const boss = new RunnerBoss(1, 600);
    expect(boss.state).toBe('enter');
    expect(boss.x).toBeGreaterThan(600);
    expect(boss.shoot(100, 140)).toBeFalse();
    advance(boss, ENTER_DURATION + 0.05);
    expect(boss.state).toBe('fight');
    expect(boss.x).toBeLessThan(600);
    expect(boss.x).toBeGreaterThan(500);
  });

  it('limits the player to about four shots per second', () => {
    const boss = fight();
    let shots = 0;
    for (let time = 0; time < 1; time += step) {
      if (boss.shoot(110, 144)) shots++;
      boss.update(step);
    }
    expect(FIRE_COOLDOWN).toBe(0.25);
    expect(shots).toBe(4);
  });

  it('applies damage with a flash and a floating number, and needs 20 hits on boss 1 and 30 on boss 2', () => {
    const boss = fight(1);
    const result = hitOnce(boss);
    expect(result.hits).toBe(1);
    expect(boss.hp).toBe(BOSS_HP[1] - DAMAGE);
    expect(boss.flash).toBeGreaterThan(0);
    expect(boss.texts.length).toBe(1);
    expect(boss.texts[0].value).toBe(DAMAGE);
    for (let index = 1; index < 19; index++) hitOnce(boss);
    expect(boss.hp).toBe(DAMAGE);
    const last = hitOnce(boss);
    expect(last.defeated).toBe(1);
    expect(boss.state).toBe('dying');
    expect(boss.alive).toBeFalse();
    expect(boss.shoot(110, 144)).toBeFalse();
    advance(boss, DYING_DURATION + 0.05);
    expect(boss.state).toBe('gone');
    expect(boss.shots).toEqual([]);

    const second = fight(2);
    for (let index = 0; index < 29; index++) hitOnce(second);
    expect(second.state).toBe('fight');
    expect(hitOnce(second).defeated).toBe(1);
  });

  it('lets bullets that miss the body fly off screen', () => {
    const boss = fight();
    boss.shoot(100, 20);
    advance(boss, 1);
    expect(boss.hp).toBe(BOSS_HP[1]);
    expect(boss.bullets).toEqual([]);
  });

  it('alternates ground and head shots and grows bursts as health drops', () => {
    expect(volleyFor(1, 0)).toEqual(['low']);
    expect(volleyFor(1, 1)).toEqual(['high']);
    expect(volleyFor(0.5, 0).length).toBe(2);
    expect(volleyFor(0.2, 0).length).toBe(3);
    expect(laneY('low')).toBe(LOW_LANE);
    expect(laneY('high')).toBe(HIGH_LANE);
  });

  it('charges, fires toward the lane and speeds up its cadence as health falls', () => {
    const boss = fight();
    const fired = advance(boss, 1.1 + CHARGE_TIME + 0.05).fired;
    expect(fired).toBe(1);
    expect(boss.shots[0].lane).toBe('low');
    advance(boss, 0.35);
    expect(boss.shots[0].y).toBeCloseTo(LOW_LANE, 0);
    expect(boss.shots[0].vx).toBeLessThan(0);
    const calm = fight();
    advance(calm, 1.15);
    const fullHealthGap = (calm as unknown as { nextVolley: number }).nextVolley;
    const hurt = fight();
    hurt.hp = 20;
    advance(hurt, 1.15);
    const lowHealthGap = (hurt as unknown as { nextVolley: number }).nextVolley;
    expect(lowHealthGap).toBeLessThan(fullHealthGap);
  });

  it('hits a standing player with both lanes, misses a jump over ground shots and a duck under head shots', () => {
    const boss = fight();
    boss.shots = [{ x: 72, y: LOW_LANE, startY: LOW_LANE, laneY: LOW_LANE, vx: -320, lane: 'low', age: 1 }];
    expect(boss.hitPlayer(standing)).toBeTruthy();
    expect(boss.hitPlayer(ducking)).toBeTruthy();
    expect(boss.hitPlayer(jumping(30))).toBeUndefined();
    boss.shots = [{ x: 72, y: HIGH_LANE, startY: HIGH_LANE, laneY: HIGH_LANE, vx: -320, lane: 'high', age: 1 }];
    expect(boss.hitPlayer(standing)).toBeTruthy();
    expect(boss.hitPlayer(ducking)).toBeUndefined();
    expect(boss.hitPlayer(jumping(30))).toBeTruthy();
    expect(boss.hitPlayer(jumping(60))).toBeTruthy();
  });

  it('holds a shot while an obstacle would reach the player at the same time', () => {
    const boss = fight(2);
    let blocked = true;
    const fired = advance(boss, 1.1 + CHARGE_TIME + 0.2, () => blocked).fired;
    expect(fired).toBe(0);
    blocked = false;
    expect(advance(boss, 0.4, () => blocked).fired).toBe(1);
  });

  it('draws every state safely with and without its atlas', () => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 240;
    const ctx = canvas.getContext('2d')!;
    const sheet = document.createElement('canvas');
    sheet.width = 482;
    sheet.height = 328;
    const atlas = { dia: sheet as unknown as HTMLImageElement, noite: sheet as unknown as HTMLImageElement };
    const boss = new RunnerBoss(1, 600, () => 0.3);
    expect(() => boss.draw(ctx, {}, 0, false)).not.toThrow();
    advance(boss, ENTER_DURATION + 1.5);
    hitOnce(boss);
    for (const mix of [0, 0.5, 1]) expect(() => boss.draw(ctx, atlas, mix, false)).not.toThrow();
    boss.hp = DAMAGE;
    hitOnce(boss);
    advance(boss, 0.4);
    expect(() => boss.draw(ctx, atlas, 0, true)).not.toThrow();
    boss.resize(420);
    advance(boss, DYING_DURATION);
    expect(() => boss.draw(ctx, atlas, 0, false)).not.toThrow();
  });
});

describe('RunnerBossAtlas', () => {
  type FakeImage = { src: string; decoding: string; onload: (() => void) | null; removeAttribute: (name: string) => void };
  let created: FakeImage[];
  let originalImage: typeof Image;

  beforeEach(() => {
    created = [];
    originalImage = window.Image;
    (window as unknown as { Image: unknown }).Image = function FakeImageConstructor() {
      const img: FakeImage = {
        src: '',
        decoding: '',
        onload: null,
        removeAttribute(name: string) {
          if (name === 'src') this.src = '';
        },
      };
      created.push(img);
      return img;
    };
  });

  afterEach(() => {
    window.Image = originalImage;
  });

  it('requests each atlas once even when the boss arrives before the first one finishes', () => {
    const loader = new RunnerBossAtlas();
    loader.load();
    loader.load();
    expect(created.map((img) => img.src)).toEqual(['assets/runner/boss-dia.webp', 'assets/runner/boss-noite.webp']);
    expect(loader.atlas.dia).toBeUndefined();
    created[0].onload?.();
    created[1].onload?.();
    loader.load();
    expect(created.length).toBe(2);
    expect(loader.atlas.dia as unknown).toBe(created[0]);
    expect(loader.atlas.noite as unknown).toBe(created[1]);
  });

  it('releases the pending images on dispose and can load again later', () => {
    const loader = new RunnerBossAtlas();
    loader.load();
    created[0].onload?.();
    loader.dispose();
    expect(created.every((img) => img.onload === null && img.src === '')).toBeTrue();
    expect(loader.atlas.dia).toBeUndefined();
    expect(loader.atlas.noite).toBeUndefined();
    loader.load();
    expect(created.length).toBe(4);
  });
});
