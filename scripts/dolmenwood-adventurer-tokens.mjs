// Dolmenwood player characters' tokens: a new Adventurer actor's prototype token gets vision (Basic Vision, so it sees
// lit areas in line of sight), a Friendly disposition and its name shown to everyone. The system already makes it a
// linked token with an HP bar and a token ring. Only fills in what the new actor's data doesn't already set, so actors
// imported with their own token settings keep them. Monsters (Creature actors) are left alone.
const PLAYER_TOKEN = {
    "prototypeToken.sight.enabled": true,
    "prototypeToken.sight.visionMode": "basic",
    "prototypeToken.disposition": CONST.TOKEN_DISPOSITIONS.FRIENDLY,
    "prototypeToken.displayName": CONST.TOKEN_DISPLAY_MODES.ALWAYS
};

// The system's Party actor (2.7.0+) gets our party token picture in place of the system's default one. Pictures
// someone chose themselves are left alone.
const PARTY_DEFAULT = "systems/dolmenwood/assets/party_default.webp";
const PARTY_IMG = "artifacts/images/tokens/party-token.token.webp";
const partyPicture = actor => ({
    ...(!actor.img || actor.img === PARTY_DEFAULT ? { img: PARTY_IMG } : {}),
    ...(!actor.prototypeToken?.texture?.src || actor.prototypeToken.texture.src === PARTY_DEFAULT ? { "prototypeToken.texture.src": PARTY_IMG } : {})
});

Hooks.on("preCreateActor", (actor, data, options, userId) => {
    if (game.system.id !== "dolmenwood" || userId !== game.user.id) return;
    if (actor.type === "Party") {
        const picture = partyPicture(actor);
        if (Object.keys(picture).length) actor.updateSource(picture);
        return;
    }
    if (actor.type !== "Adventurer") return;
    const missing = Object.fromEntries(Object.entries(PLAYER_TOKEN).filter(([path]) => !foundry.utils.hasProperty(data, path)));
    if (Object.keys(missing).length) actor.updateSource(missing);
});

// Parties that already exist with the default picture, e.g. "The Party" made by the system's 2.7.0 migration
Hooks.once("ready", async () => {
    if (game.system.id !== "dolmenwood" || game.user !== game.users.activeGM) return;
    for (const party of game.actors.filter(a => a.type === "Party")) {
        const picture = partyPicture(party);
        if (Object.keys(picture).length) await party.update(picture);
    }
});
