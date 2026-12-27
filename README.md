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
    npm run battle -- teams/charizard-psyspam.txt teams/charizard-rain.txt --games 100
    npm run calc -- teams/charizard-psyspam.txt teams/charizard-rain.txt
    npm test

Pokémon is a trademark of Nintendo, Game Freak and Creatures. This is an unofficial fan project.
