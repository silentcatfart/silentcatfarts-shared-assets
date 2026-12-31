// Dolmenwood ability score cards (posted by the Roll Ability Scores macro): a card's "Apply to Open Sheet" button writes its
// six scores to a character sheet the clicking user has open and owns, so a player can roll several sets and keep the best.
// Only the player who rolled, or a GM, can apply a card. Everything else is the Premium Game's character creation wizard.
const MODULE = "silentcatfarts-shared-assets";
const ABILITIES = ["strength", "intelligence", "wisdom", "dexterity", "constitution", "charisma"];

// Open Adventurer sheets this user owns
const openSheets = () => [...foundry.applications.instances.values()]
    .map(app => app.document)
    .filter(doc => doc?.documentName === "Actor" && doc.type === "Adventurer" && doc.isOwner && doc.sheet?.rendered)
    .filter((doc, i, all) => all.indexOf(doc) === i);

// The wizard keeps its own copy of the scores once its first step has them, and would put those back over ours later on
function wizardHasScores(actor) {
    const saved = actor.flags?.["dolmenwood-premiumgame"]?.characterProgress?.levels?.[1];
    if (!saved) return false;
    try {
        const { base, finished } = JSON.parse(saved);
        return !!base && !finished;
    } catch { return false; }
}

// The open sheet to apply to (asks when several are open), after confirming
async function pickSheet() {
    const { DialogV2 } = foundry.applications.api;
    const esc = s => foundry.utils.escapeHTML(String(s));
    const sheets = openSheets();
    if (!sheets.length) { ui.notifications.warn("Open your character's sheet first, then click Apply."); return null; }
    if (sheets.length > 1) {
        const id = await DialogV2.prompt({
            window: { title: "Apply to Sheet" },
            content: `<p>Apply these Ability Scores to which character? Current scores are replaced.</p><select name="actor">${sheets.map(a => `<option value="${a.id}">${esc(a.name)}</option>`).join("")}</select>`,
            ok: { label: "Apply", callback: (event, button) => button.form.elements.actor.value },
            rejectClose: false
        });
        return sheets.find(a => a.id === id) ?? null;
    }
    const ok = await DialogV2.confirm({
        window: { title: "Apply to Sheet" },
        content: `<p>Apply these Ability Scores to <strong>${esc(sheets[0].name)}</strong>? Current scores are replaced.</p>`,
        rejectClose: false
    });
    return ok ? sheets[0] : null;
}

async function applyScores(message) {
    const scores = message.getFlag(MODULE, "abilityScores");
    if (message.author?.id !== game.user.id && !game.user.isGM) return ui.notifications.warn("Only the player who rolled this can apply it.");
    const actor = await pickSheet();
    if (!actor) return;
    if (wizardHasScores(actor)) return ui.notifications.warn(`The character creation wizard already has ${actor.name}'s scores. Go back to its Ability Scores step and type these in there.`, { permanent: true });
    // also clear the system's "not yet set" marker, or the sheet and the wizard still ask for the scores
    await actor.update({ ...Object.fromEntries(ABILITIES.map(k => [`system.abilities.${k}.score`, scores[k]])),
        "flags.dolmenwood.unsetAbilities": [] });
    ui.notifications.info(`Ability Scores set for ${actor.name}.`);
}

// One listener for the whole page (capture phase, so it runs before the chat log's own action handling): works for
// cards in the chat log, popped-out chat and chat notifications, without depending on when a message was rendered.
Hooks.once("ready", () => {
    if (game.system.id !== "dolmenwood") return;
    document.addEventListener("click", async event => {
        const button = event.target.closest?.("[data-action='applyAbilityScores']");
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        const message = game.messages.get(button.closest("[data-message-id]")?.dataset.messageId);
        if (!message?.getFlag(MODULE, "abilityScores")) return ui.notifications.warn("This card has nothing to apply (roll again with the current macro).");
        try { await applyScores(message); }
        catch (err) {
            console.error(`${MODULE} | ability scores`, err);
            ui.notifications.error(`Apply failed: ${err.message}`);
        }
    }, true);
});
