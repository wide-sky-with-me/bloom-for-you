const clock = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Asia/Shanghai', month: 'numeric', day: 'numeric', hour: 'numeric', hourCycle: 'h23',
});

export function birthdayAt(now: Date, preview: string | null): 'day' | 'night' | null {
  if (preview === 'day' || preview === 'night') return preview;
  const parts = clock.formatToParts(now);
  const part = (key: string) => Number(parts.find(p => p.type === key)?.value);
  if (part('month') !== 12 || part('day') !== 21) return null;
  const hour = part('hour');
  return hour < 6 || hour >= 18 ? 'night' : 'day';
}

export const cake = { x: 5, z: 38.55, radius: .76 };
export type Wish = 'bloom' | 'meteor' | 'heart';

export class GestureLatch {
  private candidate: Wish | null = null;
  private held: Wish | null = null;
  private since = 0;
  private lastSeen = -Infinity;

  read(label: string, score: number, now: number): Wish | null {
    const wish = score < .6 ? null : label === 'Victory' ? 'heart'
      : label === 'Open_Palm' ? 'bloom' : label === 'Closed_Fist' ? 'meteor' : null;
    // A busy GPU can leave a gap between two valid frames. Only count a
    // release when the detector actually observed the hand drop.
    if ((!wish && now-this.lastSeen>350) || now-this.lastSeen>2000) this.held = null;
    if (now-this.lastSeen>2000) this.candidate=null;
    if (wish) this.lastSeen = now;
    if (this.candidate !== wish) {
      this.candidate = wish;
      this.since = now;
    }
    if (!wish || this.held === wish || now - this.since < 200) return null;
    this.held = wish;
    return wish;
  }
}
