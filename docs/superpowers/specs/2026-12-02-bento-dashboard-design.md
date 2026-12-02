# Bento dashboard redesign

## Why

The dashboard should be readable at a glance: what is due next, how busy the next two days and the week are, and which
course needs attention. Direction chosen by the owner: Bento grid + expressive minimalism + a dark mode designed for the
dark (not inverted).

## What changed

```
[ rail ] date
         Greeting, 9 due this week            ● Synced  [Refresh] [Theme] [⚙]
         ┌──────────────────────────┬──────────┬──────────┐
         │ Next deadline            │ 4        │ 9        │
         │ CS 18000 · Project 3     │ due 48 h │ due week │
         │                          ├──────────┴──────────┤
         │ 08:59:57   [Open][Done]  │ Next 7 days ▁█▁█▁█▂  │
         └──────────────────────────┴─────────────────────┘
         Courses ›  tiles; a course with 3+ rows of work takes a taller cell (grid packs the gaps)
```

- **Bento row** (`dashboard-bento` in `App.tsx`): the next deadline is a 2×2 tile with the countdown as the largest text
  on the page; two count tiles (`StatTiles`, replacing the `StatChips` pills); a 7-day strip (`WeekLoad`, from the new
  `weekLoad()` in `core/dashboard.ts`). Below 1100 px it becomes two columns, on phones one hero then two tiles.
- **Course tiles**: neutral surface with a faint wash of the course's own color at the top (and on the hover border),
  instead of the four rotating pastel fills and the decorative rings. `data-size="tall"` for 3+ rows of work.
- **Header**: theme switcher moved next to Refresh; the stat chips left the header for the bento row.
- **Themes**: the four time-of-day themes stay. Every tile shares one style (`.db-tile`): hairline border and a 1 px top
  highlight (`--theme-highlight`). Nightowl is re-tuned as a layered dark palette (page darkest, each raised layer one
  step lighter). On phones the tab bar is frosted glass (`backdrop-filter`), the only glass on the page.
- **Motion**: one staggered entrance for the bento tiles and the bars growing in; all off under reduced motion.
- **Text**: "NEXT DEADLINE" is now sentence case; new strings are in `i18n.tsx` (`stats.*`, `load.*`).

## Approaches considered

1. **Restyle in place (chosen)**: keep every component, behavior and theme; change layout and tokens. Lowest risk.
2. Replace the themes with one new dark system: stronger look, but removes a feature people chose (automatic theme by
   time of day).
3. Full glass/3D treatment: suits a showcase site more than a page read many times a day; long text on glass reads
   poorly.

## Not changed

Data, sync, completion, Calendar and To-do behavior, popup and settings pages.
