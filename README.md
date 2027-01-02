# silentcatfarts-shared-assets

Personal Foundry VTT module that provides game-specific compendiums of reusable assets for:

- Shadowdark
- Mothership
- Pirate Borg
- D&D 5e
- Old-School Essentials
- Dolmenwood

## Installation

In Foundry, go to **Add-on Modules → Install Module** and paste this manifest URL:

```
https://github.com/silentcatfart/silentcatfarts-shared-assets/releases/latest/download/module.json
```

## Requirements

Artwork and audio files must be installed to `/foundryuserdata/Data/artifacts`.
They are not included in this module because of licensing and copyright restrictions.

## Releases

Every push to `main` builds `module.zip` and publishes a GitHub release tagged with the `version` in `module.json`. Bump the version before pushing to cut a new release.

## Setting up a new Dolmenwood world

Needs the Dolmenwood system and the Dolmenwood Premium Game module.

1. Enable this module, the Premium Game and the modules the settings baseline covers (Augur Nexus and Augur
   Fantasy, Light Sources, Item Piles, Easy Token, Dice So Nice and so on). Item Piles gets Dolmenwood's
   coins and prices from the Dolmenwood system itself, so the baseline sets none of its currency settings.
2. Import the **Dolmenwood Nexus** compendium: Import All, with **Keep Document IDs** ticked and no target folder.
   The entries link to each other, to the connections database and to map pins by ID.
3. Run the **Apply World Settings** macro (Dolmenwood Macros), then reload. It sets the world to the baseline in
   `data/settings/dolmenwood.json`, including the Light Sources list and Augur's connections database. Run it after
   the Nexus import, so nothing overwrites the database setting afterwards. Light Sources lights the tokens, so the
   baseline turns off the system's own torch and lantern lighting (Torches and Lanterns Light Tokens). When Light Sources
   uses up the last torch, candle or oil flask, it stays on the sheet at quantity 0 (Dolmenwood 2.7.1+).
4. Create the users, then run **Seed Character** (Dolmenwood Macros) and pick the players. Each gets a blank Adventurer
   named after their login, which they own, is set as their character and joins the active Party. Run it again after
   adding a player.
5. Players open their sheet and click the wizard hat in its title bar: the Premium Game's character creation wizard
   (1.8.0+, Dolmenwood 2.9.0+) does the rest. The name step starts with their login name, so they should replace it. The
   baseline sets the wizard's optional rules: sub-par characters, re-rolling 1s and 2s, buying equipment and moon signs on,
   kindred-classes and customising skills off.

The wizard rolls ability scores once. For a table that rolls several sets and keeps the best, players can drag **Roll
Ability Scores** (Dolmenwood Player Macros) to their hotbar. Each run posts a set to chat. With the sheet open, click **Apply
to Open Sheet** on the one to keep, before rolling in the wizard, which then shows those scores as already set.

Our other character creation macros are gone. When a GM logs in, the module deletes the hotbar launchers they left in the world.

The system's Party actor ("The Party") gets the party token picture (`artifacts/images/tokens/party-token.token.webp`)
when it is created, and when a GM logs in while it still has the system's default picture.

## Camping in Dolmenwood

The GM's **Camping Procedure** macro (Dolmenwood Macros) runs a night in the wilds (Player's Book p158–159). Run it once a
night: everything after the set-up window happens on the one chat card it posts.

1. Add the characters to the Party actor ("The Party", shown in the party viewer), run the macro and choose each
   character's jobs, bedding and watch. Season, wet weather and bedding are filled in. The night's length and watches follow from the number of watches, so that each
   watcher sleeps at least 6 hours. Firewood bundles in inventories can be burned.
2. Players click their own buttons on the card: fetch firewood, cook, entertain, stay awake on watch, and sleep. The GM
   can click any of them.
3. The GM clicks **Night falls**, **Encounter over: back to sleep** (if there was one) and **Morning**, which heals good
   sleepers and exhausts bad ones. The encounter check is whispered to the GM.

Falling asleep on watch is an optional rule, and the macro always uses it.

## Dolmenwood combat phases

A bar at the top of the screen steps everyone through the round: declarations, initiative, then movement, missile, magic
and melee for each side in initiative order, then morale (Player's Book p164–169). It uses the system's own groups, declarations and initiative, so the combat
tracker works as usual. Don't run it alongside OSR Phase Overlay, which gave us the idea.

1. Add the combatants. The bar offers the tracker's surprise, distance and reaction rolls and ticks off the ones made.
   Reaction and morale rolls go to the GM only (a setting). If one side is surprised it can't act or roll initiative in the first round. Click
   **Surprised** to change who is, e.g. when a side already knew the other was there. Then the GM clicks **Begin combat** on the bar (the tracker's own button wants initiative first).
2. Declarations: a panel opens for each player to declare for their characters. The GM can set or correct anyone's.
3. Initiative: a player can roll for their side, and the GM's button rolls for the sides that haven't. If sides tie, the
   GM can click **Reroll tie** or carry on, and they act in the tracker's order.
4. The GM steps through the phases. The round ends with morale when a side other than the party must check: at its
   first casualty and when half of it is down (marked defeated), or for a creature on its own when first harmed and at a
   quarter of its Hit Points. Morale 12 never checks, nor does a side that has passed twice. If a caster's spell is
   disrupted, change their declaration to **Nothing**. After the last one the button starts the next round.

The tokens of the acting side light up in their group's color: their dynamic rings turn and shimmer, with a halo that slowly
brightens and dims (Foundry's Photosensitive Mode keeps the colors but stops the movement). The settings baseline turns off Foundry's own turn
marker (the gear in the combat tracker), which only marks one of them. Each user can turn the glow off in the module settings.

Point at a portrait to light up its token, or click it to ping the token for everyone (for a hidden one, the GM's view only
moves there).

Drag the bar anywhere but its buttons to move it, or double-click the grip to put it back. **Dolmenwood Combat Phases** in the module settings
turns it off for the world, and each user can stop the declarations panel opening by itself.

## Dolmenwood combat HUD

Once combat begins, each player gets a bar above the macro bar with their character's equipped weapons, memorized spells, glamours,
runes, and wands or scrolls. The GM gets it for the selected token, with a creature's attacks. What the current phase is for stands out; the
rest is dimmed but still works.

1. Target a token.
2. Click a weapon or attack. The system's own menus open (normal or charge, range, modifiers, Save as Macro), and it rolls as it does
   from the sheet. **Unarmed** also has Push. Right-click a weapon to roll only the attack or only the damage.
3. Click a spell to cast it or read it. Casting uses it up, as on the sheet.

Drag the bar by the portrait to move it, or double-click the portrait to put it back.

If it causes trouble, turn off **Dolmenwood Combat HUD** in the module settings (GM only, for everyone, no reload) and use the sheets. It
relies on the system's internal files, so check it after a system update.
