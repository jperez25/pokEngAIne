# pokEngAIne

A battle simulator for testing and improving Pokémon VGC teams (Pokémon Champions, Regulation M-D).

It runs on [Pokémon Showdown](https://github.com/smogon/pokemon-showdown) and
[Smogon's damage calculator](https://github.com/smogon/damage-calc), both fetched at pinned commits.
See [PLAN.md](PLAN.md) for the roadmap.

## Setup
Needs Node 26 or later and git.

    npm install
    npm run setup

## Use
    npm run battle -- teams/charizard-trickroom.txt teams/charizard-rain.txt --games 100
    npm run calc -- teams/charizard-trickroom.txt teams/charizard-rain.txt
    npm run scrape                              # collect tournament teams into data/ (not committed)
    npm run bench -- heuristic max-damage       # bot against bot over those teams; --stop-early ends once it is clear
    npm run bench -- heuristic --strong-weak    # does the bot rank good tournament teams above poor ones?
    npm run bench -- heuristic --team champion  # one team against random tournament teams; or --team teams/mine.txt
    npm run build -- Zangoose                   # find a team around one Pokemon; or a one-Pokemon paste to keep your set
    npm run analyze -- teams/mine.txt           # matchups, leads, four brought and each Pokemon's part
    npm run analyze -- teams/mine.txt --bring Farigiraf   # the same, with one Pokemon forced into the four
    npm run compare -- teams/old.txt teams/new.txt   # which of two teams does better, against the same opponents
    npm run swap -- teams/mine.txt changes.txt      # try move, item or ability changes one by one; keeps what helps
    npm run spreads -- teams/mine.txt               # suggest stat points and natures by damage math
    npm run ui                                  # play against a bot at http://localhost:8080
    npm test

Games played on the page are saved to `logs/games/`: `.txt` to read, `.json` for bots and tools.

Tournament teams come from the public [Limitless TCG API](https://docs.limitlesstcg.com/developer.html).

Pokémon is a trademark of Nintendo, Game Freak and Creatures. This is an unofficial fan project.
