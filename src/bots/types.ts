export interface Bot {
  name: string;
  /** Must return one of `legal`. */
  choose(battle: any, sideIndex: number, legal: string[]): string;
}
