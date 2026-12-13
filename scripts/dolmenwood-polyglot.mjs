// Dolmenwood Polyglot bridge: lets the Polyglot module read Dolmenwood characters' languages.
// The dolmenwood system keeps them in actor.system.languages as an array: built-in ids ("woldish", "highElfish")
// plus free-text custom entries typed on the sheet ("Old Woldish", "Liturgic"). Polyglot's generic mode can't read
// that array, so this registers a language provider with every language from the Player's Book (p26-27).
// Each language's font can still be changed in Polyglot's Language Settings.
const MODULE = "silentcatfarts-shared-assets";

// Keys match the system's own language ids where it has them; the rest follow the same camelCase style.
const LANGUAGES = {
    woldish: { label: "Woldish", font: "Thorass" },
    oldWoldish: { label: "Old Woldish", font: "Olde Thorass" },
    caprice: { label: "Caprice", font: "Olde Espruar" },
    gaffe: { label: "Gaffe", font: "Miroslav Normal" },
    liturgic: { label: "Liturgic", font: "Celestial" },
    sylvan: { label: "Sylvan", font: "Rellanic" },
    highElfish: { label: "High Elfish", font: "Espruar" },
    mewl: { label: "Mewl", font: "Semphari" },
    dwelve: { label: "Dwelve", font: "Dethek" },
    mulch: { label: "Mulch", font: "Qijomi" },
    drunic: { label: "Drunic", font: "Elder Futhark" },
    oldDrunic: { label: "Old Drunic", font: "Davek" },
    boggin: { label: "Boggin", font: "Kargi" },
    deorling: { label: "Deorling", font: "Reanaarian" },
    merfolk: { label: "Merfolk", font: "Pulsian" },
    wyrm: { label: "Wyrm", font: "Dragon Alphabet" },
};

// "Old Woldish", "old-woldish", "oldWoldish" → "oldwoldish"
const normalize = s => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

Hooks.once("polyglot.init", LanguageProvider => {
    if (game.system.id !== "dolmenwood") return;

    class DolmenwoodLanguageProvider extends LanguageProvider {
        languages = foundry.utils.deepClone(LANGUAGES);

        getSystemDefaultLanguage() {
            return this.languages.woldish ? "woldish" : super.getSystemDefaultLanguage();
        }

        // Dolmenwood doesn't track reading separately, so a known language is also a readable one.
        getUserLanguages(actor) {
            const known = new Set();
            const byName = new Map();
            for (const [key, lang] of Object.entries(this.languages)) {
                byName.set(normalize(key), key);
                byName.set(normalize(lang.label), key);
            }
            const entries = actor?.system?.languages;
            for (const entry of Array.isArray(entries) ? entries : []) {
                const key = byName.get(normalize(entry));
                if (key) known.add(key);
            }
            return [known, new Set(known)];
        }
    }

    // The system's chat links ([Save Versus Doom](save:doom), [2-in-6](chance:2), [Wisdom Check](ability:wisdom),
    // (skill:…)) only become buttons if Polyglot leaves the message alone: in any non-default language it redraws
    // the raw text, scrambled. So a message with one of those links never gets a language. This hook is added
    // after Polyglot's own preCreateChatMessage hook, so it runs after Polyglot has set the language.
    const SYSTEM_LINK = /\]\((?:save|ability|skill|chance):[^)]+\)/i;
    Hooks.on("preCreateChatMessage", message => {
        if (message.getFlag("polyglot", "language") && SYSTEM_LINK.test(message.content ?? "")) {
            message.updateSource({ "flags.polyglot.language": null });
        }
    });

    // Polyglot 2.11's api methods are unbound private methods, so call them with the Polyglot instance as `this`.
    game.polyglot.api.registerModule.call(game.polyglot, MODULE, DolmenwoodLanguageProvider);
});
