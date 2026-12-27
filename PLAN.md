# pokEngAIne pre-plan (2026-12-26)

## Goal
A personal tool for building better VGC teams (Pokémon Champions, Reg M-D, Dec 2 2026 to Mar 3 2027).
Command line first. Replay viewer and UI later.

## Decisions
- TypeScript, with Pokémon Showdown as the engine and `@smogon/calc` for damage math.
- Pin Showdown to a git commit (the npm package was last updated in July 2026).
- The platform runs with no LLM. Claude Code reads compact reports afterwards, so no API key is needed.
- Optimize in this order: stat spreads, then moves, then Pokémon.
- Teams can start from one central Pokémon.
- The regulation is a config value, so a new set does not require a rewrite.

## Measured (Apple M3 Pro, 12 cores, Showdown 3d8b6ce)
- 500 M-D doubles games with random teams and random moves: about 67 games/s on one core, 14.6 turns on average.
- Copying a battle state: about 0.29 ms.
- Not yet measured: multi-core scaling, and the speed of a searching bot.

## Status (2026-12-26)
- Done: engine, damage calculator, L1 and L2 bots, benchmark, team scraper (4159 legal M-D teams), tests.
- Benchmarks on pool teams: L1 beats random 98.0%, L2 beats L1 80.1%, L2 beats random 99.5%.
- Speed is now a likelihood (assumed Stat Point weights). No measurable win-rate change (49.4% and 50.7% against the old bot).
- L3 look-ahead (`search_1.0`) beats L2 69.6% ± 2.9 over 1000 games with `--vary-speed`, at about 3 games/s on 12 threads.
- `search_2.0` (fixes from play notes) beats `search_1.0` 55.8% ± 3.1 over 1000 games with `--vary-speed`, at under 1 game/s.
- `search_3.0` is the version in development (`src/bots`). Older versions are frozen in `src/bots-1.0` and `src/bots-2.0`.
- Play page: `npm run ui`. Misplay notes are saved to `logs/feedback.jsonl`.
- Analyzer, first version: `npm run analyze -- teams/mine.txt [bot]` writes a report to `logs/analysis/`. With `heuristic` on both sides (2000 games): `las-vegas-mc` wins about 58%, `charizard-trickroom` about 54%. Not yet checked against `search_3.0`.
- Team preview now judges Mega forms and weather abilities (it used base forms). The new `heuristic` beats the old one 54.2% ± 1.1 over 6000 games with `--vary-speed`; strong-weak is unchanged at 53.7% ± 1.9. `search_3.0` shares this preview, so its earlier benchmark numbers are from before the change.
- `npm run compare -- teams/a.txt teams/b.txt` runs two teams against the same opponents and gives the difference with its margin. A quarter of the pool is held back (`--part holdout`). One move swap over 4000 games each: ± 1.9 points.
- Strong-weak with `heuristic` is now 52.8% ± 1.9 (2026-12-27), and 52.1% ± 1.9 just before the ability changes. This is a weak signal that the bot can rank teams.
- Baseline for `teams/zangoose-salamence-tuned.txt` (Knock Off, Low Kick, bulkier Salamence), `search_3.0`, 300 games each on the held-back part, `--seed 41 --vary-speed`: original 60.0% ± 6.0, tuned 67.3% ± 6.2, difference +7.3 ± 6.8. Rerun after any bot change.
- Next: fix misplays from the notes, learn spreads from observed turn order and damage, speed up L3.
- Stat points are not published. Pool teams use guessed spreads, which the bots also guess, so use `--vary-speed`.

Commands: `npm run setup` (once), `npm run scrape`, `npm run bench -- heuristic max-damage`, `npm run battle`, `npm run calc`, `npm test`.

## Bots (the main risk)
| Level | Behaviour | Adopt when |
|---|---|---|
| L0 | Random legal moves | Exists in Showdown |
| L1 | Picks the most damage or a KO | Beats L0 almost always |
| L2 | Doubles rules: focus fire, Protect, speed control, switching, Mega timing | Clearly beats L1 |
| L3 | Looks one turn ahead: own options against likely replies, solved as a simultaneous-move game | Clearly beats L2 |
| L4 | L3 with its position scoring tuned by self-play | Clearly beats L3 |

- Team preview (bring 4, choose 2 leads) is a separate decision with its own logic.
- No cheating: with open team sheets the bot knows moves, items and abilities, but must guess stat spreads.
- "Clearly beats" means both sides use the same set of teams, swapped, with enough games to rule out luck.
- Beating a weaker bot does not prove it plays well. Also review replays by hand and check that known strong teams beat weak ones.

## Next steps for `search_3.0`
1. Speed memory: rule out Speed points from turn order. Built. Beats `search_2.0` 52.0% ± 3.5 over 500 games (not conclusive).
2. Spend extra simulations only on choices still in contention. Built: under half the simulations, 49.0% ± 3.7 against the full search over 500 games (no clear loss).
3. Simulate replacements after knockouts. Score Trick Room, weather and terrain turns left, Perish Song with trapping, Substitute and Leech Seed.
4. Search the current turn plus two, only down the best lines (deeper in endgames), with a time limit.
5. Damage memory: narrow bulk and offense from damage dealt and taken.
6. Team styles: one bot, not one per archetype. Report benchmark win rate by the style each side played (Tailwind, Trick Room, weather, stall, Perish and so on), then fix the styles it plays badly, through position weights and team preview.

Strong-vs-weak test (`npm run bench -- <bot> --strong-weak`: teams winning 70%+ of 8 or more tournament games against teams winning 35% or less, one bot on both sides). Strong teams won: `random` 49.1% ± 1.6, `heuristic` 54.3% ± 1.9 (4000 games), `search_3.0` 56.2% ± 3.6 (1000 games, 0.26 games/s).

Tournament records are not used to set position scores (every style wins 46-51%, confounded by player and team). Use them to choose opponents and to check that the bot plays strong teams well.

## Optimizer
- **Stat spreads:** 66 points, max 32 per stat. Choose with damage math first (survive hit X, outspeed Y, KO Z). Spread changes usually move win rate too little to detect by simulation alone.
- **Moves:** swap one at a time and compare against the same opponents.
- **Pokémon:** flag weak slots using damage, KOs, support given (Intimidate, redirection, speed control) and win rate when brought against when left at home. Dying without dealing damage is not enough on its own, or support Pokémon get cut.
- Keep some opponent teams hidden from the optimizer to validate changes.
- **Central Pokémon:** pick partners from tournament teams and usage stats, then test candidates.

## Milestones
1. **Battle runs:** import two Showdown pastes, validate, play, save the log.
2. **Runner:** parallel games, fixed seeds, SQLite, win-rate report with error margins.
3. **Bots:** L1, L2, then a bot-against-bot benchmark.
4. **Opponent pool:** real M-D teams with weights.
5. **Analyzer:** matchups, leads, bring-4, per-Pokémon contribution, summary file for Claude.
6. **L3 search.**
7. **Optimizer:** spreads, moves, Pokémon, then building from a central Pokémon.
8. **Replay viewer and UI.**

## Open questions
- Which central Pokémon or team do we start with?
- Do you play enough to judge the bot's decisions from replays?
