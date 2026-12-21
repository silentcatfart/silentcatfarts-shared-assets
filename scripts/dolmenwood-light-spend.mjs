// Light Sources and the last torch, candle or oil flask. Light Sources pays for a light by taking the item's quantity
// down by one, but the Dolmenwood system (2.7.0) doesn't allow a quantity below 1: Foundry quietly turns the 0 back
// into 1, so the last one is never used up and lights forever (light-sources issue #28). When an update would take an
// item that the Light Sources list spends below 1, the item is deleted instead. Foundry raises the 0 to 1 before any
// preUpdateItem hook sees it, so this wraps Item.updateDocuments, where the update is still as Light Sources sent it.
// Other items set to 0 are left to the system as before. Remove this once the system allows 0.
const MODULE_ID = "silentcatfarts-shared-assets";
const LIGHT_MODULE = "light-sources";

// The items the world's Light Sources list uses up: torches, candles and the like, and lantern fuel
function spentByLightSources(item) {
    let sources;
    try { sources = game.settings.get(LIGHT_MODULE, "gmSources") ?? []; } catch { return false; }
    const matches = s => s && (item._stats?.compendiumSource === s.uuid || (item.name === s.name && (!s.type || item.type === s.type)));
    return sources.some(s => !s.removed && ((s.consume === "copy" && matches(s)) || (s.consume === "fuel" && matches(s.fuel))));
}

const newQuantity = update => update?.["system.quantity"] ?? update?.system?.quantity;

async function updateDocuments(wrapped, updates = [], operation = {}) {
    const actor = operation.parent;
    if (game.system.id !== "dolmenwood" || !(actor instanceof Actor) || operation.pack || !game.modules.get(LIGHT_MODULE)?.active)
        return wrapped(updates, operation);
    const spent = updates.filter(u => {
        const quantity = newQuantity(u);
        const item = actor.items.get(u?._id);
        return typeof quantity === "number" && quantity < 1 && item && spentByLightSources(item);
    });
    if (!spent.length) return wrapped(updates, operation);
    await actor.deleteEmbeddedDocuments("Item", spent.map(u => u._id));
    const rest = updates.filter(u => !spent.includes(u));
    return rest.length ? wrapped(rest, operation) : [];
}

Hooks.once("setup", () => {
    if (game.system.id !== "dolmenwood") return;
    if (game.modules.get("lib-wrapper")?.active) {
        libWrapper.register(MODULE_ID, "CONFIG.Item.documentClass.updateDocuments", updateDocuments, "MIXED");
        return;
    }
    const cls = CONFIG.Item.documentClass;
    const original = cls.updateDocuments;
    cls.updateDocuments = function (updates, operation) { return updateDocuments(original.bind(this), updates, operation); };
});
