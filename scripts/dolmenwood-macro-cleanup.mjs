// Dolmenwood: the Premium Game's character creation wizard (1.8.0) replaced our Roll Character Details and
// Roll Starting Equipment macros, and Set Up Player Hotbars, which put them on players' hotbars. The world macros left
// behind would do nothing when clicked, so the first GM to log in deletes them and clears their hotbar slots.
// Can be removed once every Dolmenwood world has been opened by a GM with version 2.24.0 or later.
const MODULE = "silentcatfarts-shared-assets";
const RETIRED = ["snezwRY29p6znAXT", "ZaZub1a0Ek5AjaW9", "hotbarSetupDw0x1"];

// Roll Ability Scores is still in use, so its launchers stay.
// a launcher or setup macro (its command names our pack and a retired macro), or a copy imported from the compendium
export const isRetired = macro => RETIRED.includes(macro.id)
    || RETIRED.some(id => macro._stats?.compendiumSource === `Compendium.${MODULE}.dolmenwood-player-macros.Macro.${id}`)
    || (macro.command?.includes(`${MODULE}.dolmenwood-player-macros.Macro`) && RETIRED.some(id => macro.command.includes(id)));

Hooks.once("ready", async () => {
    if (game.system.id !== "dolmenwood" || game.user !== game.users.activeGM) return;
    const old = game.macros.filter(isRetired);
    if (!old.length) return;
    const ids = new Set(old.map(m => m.id));
    for (const user of game.users) {
        const entries = Object.entries(user.hotbar);
        const kept = entries.filter(([, id]) => !ids.has(id));
        // replaces the whole hotbar, as Foundry's own User#assignHotbarMacro does
        if (kept.length < entries.length) await user.update({ hotbar: Object.fromEntries(kept) }, { diff: false, recursive: false, noHook: true });
    }
    const names = old.map(m => m.name);
    await Macro.deleteDocuments([...ids]);
    ui.notifications.info(`Removed old character creation macros: ${names.join(", ")}. The Premium Game's wizard replaces them.`);
});
