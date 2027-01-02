// Dolmenwood combat HUD: a small bar for attacking and casting in combat without opening a sheet. Players get it for their
// own combatant, the GM for whichever combatant's token is selected.
// Every button opens the system's own menus (attack type, range, modifiers, Save as Macro) and rolls with its own code.
// The system has no public API for those, so its files are imported by path, and only while the HUD is turned on. If a
// system update moves them, the HUD says so and stays off: turn off "Dolmenwood Combat HUD" and use the sheets.
const MODULE = "silentcatfarts-shared-assets";
const SHEET_FILES = "systems/dolmenwood/module/sheet";

// ---------- Rules (no Foundry calls, so they can be tested on their own) ----------

// Which combatant the HUD is for. list: [{ id, owned, defeated, selected, main }]. main: the user's assigned character.
export function pickCombatant(list, gm) {
    const own = list.filter(c => c.owned);
    return own.find(c => c.selected) ?? (gm ? null : own.find(c => c.main && !c.defeated) ?? own.find(c => !c.defeated)) ?? null;
}

// How a section stands in the current phase: "now", "later", or "" when the phases bar is off
export function sectionState(section, step, side) {
    if (!step) return "";
    // a creature's attacks can be either kind
    const phases = section === "attacks" ? ["missile", "melee"] : [section];
    return step.side === side && phases.includes(step.phase) ? "now" : "later";
}

// Where a menu goes: above its button (below if there is no room), and always on the screen
export function menuPosition(anchor, menu, screen, gap = 6) {
    const above = anchor.top - menu.height - gap;
    const top = above >= 0 ? above : anchor.bottom + gap;
    return {
        left: Math.max(4, Math.min(anchor.left, screen.width - menu.width - 4)),
        top: Math.max(4, Math.min(top, screen.height - menu.height - 4))
    };
}

// ---------- The system's code ----------

let system = null;
let loading = null;
let failed = false;

function loadSystem() {
    loading ??= Promise.all(["attack-rolls", "ammunition", "data-context", "item-spells", "context-menu"].map(file =>
        import(foundry.utils.getRoute(`${SHEET_FILES}/${file}.js`))))
        .then(files => {
            const all = Object.assign({}, ...files);
            const missing = ["getEquippedWeaponsByQuality", "isWeaponProficient", "createUnarmedWeapon", "createInstrumentWeapon", "openModifierPanel",
                "openMissileRangeMenu", "openRollTypeContextMenu", "getEquippedAmmo", "prepareMemorizedSlots", "groupRunesByMagnitude",
                "prepareItemSpells", "castItemSpell", "openItemSpell", "createContextMenu"].filter(name => typeof all[name] !== "function");
            if (missing.length) throw new Error(`the system no longer has ${missing.join(", ")}`);
            system = all;
        })
        .catch(err => {
            failed = true;
            console.error(`${MODULE} | combat HUD`, err);
            ui.notifications.warn("The Dolmenwood combat HUD doesn't work with this version of the system. Attack from the character sheet instead.");
        })
        .finally(render);
}

// ---------- What the HUD offers ----------

const esc = s => foundry.utils.escapeHTML(String(s ?? ""));
const t = key => game.i18n.localize(key);
const enabled = () => game.settings.get(MODULE, "combatHud");

let root = null;
let host = null; // the system's menus are added to this, as if it were the sheet
let anchor = null; // the button the open menu belongs to
let current = null; // { combatant, actor, buttons }

// What the system's functions need of a sheet
const sheetFor = actor => ({ actor, element: host });

function currentCombatant(combat) {
    const list = combat.combatants.contents.map(c => ({
        id: c.id, owned: c.isOwner, defeated: c.isDefeated, main: !!c.actor && c.actor === game.user.character,
        selected: !!(canvas.ready && c.token?.object?.controlled)
    }));
    return combat.combatants.get(pickCombatant(list, game.user.isGM)?.id);
}

// The combat phases bar's current step, or null if it's turned off
function currentStep(combat) {
    if (!game.settings.get(MODULE, "combatPhases")) return null;
    return game.modules.get(MODULE).api?.combatState?.(combat).step ?? null;
}

const entry = (key, icon, label) => `<div class="weapon-menu-item" data-choice="${key}"><i class="fas ${icon}"></i><span class="weapon-name">${label}</span></div>`;
function choose(actor, position, entries, onChoice) {
    system.createContextMenu(sheetFor(actor), { html: entries.map(e => entry(...e)).join(""), position, onItemClick: (item, menu) => {
        menu.remove();
        // the system opens its next menu after this click is over too, or the click would close it
        setTimeout(() => attempt(() => onChoice(item.dataset.choice)), 0);
    } });
}

// Normal or Charge, then the modifiers, as when right-clicking a weapon in the inventory. A push is always unarmed.
function melee(actor, weapon, declaration) {
    const proficient = weapon.id === "unarmed" || weapon.id === "instrument" || system.isWeaponProficient(sheetFor(actor), weapon);
    const penalty = proficient ? "" : " (-4)";
    const types = [["normal", "fa-sword", t("DOLMEN.Attack.Type.Normal") + penalty],
        ["charge", "fa-person-running-fast", t("DOLMEN.Attack.Type.Charge") + penalty + (declaration === "charge" ? " ✓" : "")]];
    if (weapon.id === "unarmed") types.push(["push", "fa-hand-wave", t("DOLMEN.Attack.Type.Push")]);
    return position => choose(actor, position, types, mode => system.openModifierPanel(sheetFor(actor), weapon, mode, position, proficient));
}

function weaponButtons(actor, declaration) {
    const sheet = sheetFor(actor);
    const button = (weapon, kind, open, badge = null) => ({ section: kind, name: weapon.name, img: weapon.img, badge, detail: weapon.system.damage, open,
        // attack only or damage only. Those menus look the weapon up among the actor's items.
        other: weapon.documentName === "Item" ? position => system.openRollTypeContextMenu(sheet, [weapon], kind, position) : null });
    const out = system.getEquippedWeaponsByQuality(sheet, "melee").map(w => button(w, "melee", melee(actor, w, declaration)));
    for (const w of [system.createUnarmedWeapon(actor), system.createInstrumentWeapon(actor)]) if (w) out.push(button(w, "melee", melee(actor, w, declaration)));
    for (const w of system.getEquippedWeaponsByQuality(sheet, "missile")) {
        const ammo = game.settings.get("dolmenwood", "autoConsumeAmmo") ? system.getEquippedAmmo(actor, w) : null;
        const left = ammo?.reduce((sum, i) => sum + (i.system.quantity || 1), 0) ?? null;
        out.push({ ...button(w, "missile", position => system.openMissileRangeMenu(sheet, [w], position), left), spent: left === 0 });
    }
    return out;
}

// A creature's attacks only exist as methods of its sheet, which need no more than the actor and an element
function creatureButtons(actor) {
    return (actor.system.attacks ?? []).map(attack => {
        const save = attack.attackType === "save";
        return { section: "attacks", name: attack.attackName, icon: save ? "fa-burst" : attack.rangeShort || attack.rangeMedium || attack.rangeLong ? "fa-bow-arrow" : "fa-swords",
            badge: attack.numAttacks > 1 ? `×${attack.numAttacks}` : null,
            detail: save ? "" : `${attack.attackBonus >= 0 ? "+" : ""}${attack.attackBonus}, ${attack.attackDamage}`,
            open: position => {
                const methods = Object.getPrototypeOf(actor.sheet);
                if (typeof methods._rollCreatureAttack !== "function") return void actor.sheet.render(true);
                Object.create(methods, { actor: { value: actor }, element: { value: host } })._rollCreatureAttack(attack, position);
            } };
    });
}

// The sheet's own Cast button, which empties the slot or counts the rune's use. data: what that button carries.
function cast(actor, data) {
    const action = actor.sheet.options.actions?.castSpell;
    if (!action) return void actor.sheet.render(true);
    return (action.handler ?? action).call(sheetFor(actor), null, { dataset: data });
}

function magicButtons(actor) {
    const items = actor.items.contents;
    const out = [];
    // casting asks first, as it uses up the spell
    const button = (item, detail, label, data = {}, extra = {}) => out.push({ section: "magic", name: item.name, img: item.img, detail, ...extra,
        open: position => choose(actor, position, [["cast", "fa-sparkles", t(label)], ["read", "fa-book-open", "Read"]], choice =>
            choice === "cast" ? cast(actor, { itemId: item.id, ...data }) : actor.items.get(item.id)?.sheet.render(true)) });
    for (const [path, type, spellType, ranks] of [["arcaneMagic", "Spell", "arcane", 6], ["holyMagic", "HolySpell", "holy", 5]]) {
        const magic = actor.system[path];
        if (!magic?.spellSlots || magic.enabled === false) continue;
        const known = items.filter(i => i.type === type && !i.system.shrine);
        for (const rank of system.prepareMemorizedSlots(magic.spellSlots, known, ranks)) for (const slot of rank.filledSlots)
            button(slot.spell, `Rank ${rank.rank}`, "DOLMEN.Magic.Cast", { slotIndex: String(slot.index), rankKey: rank.key, spellType });
    }
    for (const spell of items.filter(i => i.type === "HolySpell" && i.system.shrine)) button(spell, "Shrine", "DOLMEN.Magic.Cast");
    for (const glamour of items.filter(i => i.type === "Glamour")) button(glamour, "Glamour", "DOLMEN.Magic.Use");
    const runes = items.filter(i => i.type === "Rune");
    // only adventurers' rune uses are tracked
    if (actor.type !== "Adventurer") for (const rune of runes) button(rune, "Rune", "DOLMEN.Magic.Use");
    else for (const group of system.groupRunesByMagnitude(runes, actor)) for (const rune of group.runes)
        button(rune, `Rune, ${rune.usesRemaining}/${rune.maxUses} left`, "DOLMEN.Magic.Invoke", {}, { badge: rune.usesRemaining, spent: !rune.usesRemaining });
    for (const source of system.prepareItemSpells(actor)) for (const spell of source.spells)
        out.push({ section: "magic", name: spell.name, img: spell.img, detail: `${source.name}${source.hasCharges ? `, ${source.chargesLabel}` : ""}`, spent: source.spent,
            open: position => choose(actor, position, [["cast", "fa-sparkles", t("DOLMEN.Magic.Cast")], ["read", "fa-book-open", "Read"]], choice => {
                const item = actor.items.get(source.id);
                if (item) return choice === "cast" ? system.castItemSpell(actor, item, spell.index) : system.openItemSpell(item, spell.index);
            }) });
    return out;
}

const buttonsOf = (actor, declaration) => [...(actor.type === "Adventurer" ? weaponButtons(actor, declaration) : creatureButtons(actor)), ...magicButtons(actor)];

// ---------- The HUD ----------

const SECTIONS = { missile: ["Missile", "fa-bow-arrow"], magic: ["Magic", "fa-sparkles"], melee: ["Melee", "fa-swords"], attacks: ["Attacks", "fa-swords"] };

function buttonHtml(b, index) {
    const tip = [b.name, b.detail].filter(Boolean).join(" · ") + (b.other ? " (right-click: attack or damage only)" : "");
    return `<button type="button" class="dwh-button${b.spent ? " spent" : ""}" data-dwh="${index}" data-tooltip-text="${esc(tip)}" aria-label="${esc(tip)}">
        ${b.img ? `<img src="${esc(b.img)}" alt="" draggable="false">` : `<i class="fa-solid ${b.icon}"></i>`}<span>${esc(b.name)}</span>${b.badge === null || b.badge === undefined ? "" : `<b>${esc(b.badge)}</b>`}</button>`;
}

function targetText() {
    const names = [...game.user.targets].map(token => token.name);
    return !names.length ? "No target" : names.length === 1 ? `Target: ${esc(names[0])}` : `${names.length} targets: only the first is attacked`;
}

function remove() {
    root?.remove();
    host?.remove();
    root = host = current = anchor = null;
}

function create() {
    host = document.createElement("div");
    host.id = "dolmenwood-combat-hud-menus";
    host.className = "dolmen";
    // the system opens its menus to the left of the click, which near the bottom of the screen runs off it
    new MutationObserver(records => {
        for (const menu of records.flatMap(r => [...r.addedNodes])) {
            if (!anchor || !menu.isConnected || !menu.style) continue;
            const { left, top } = menuPosition(anchor, menu.getBoundingClientRect(), { width: window.innerWidth, height: window.innerHeight });
            menu.style.left = `${left}px`;
            menu.style.top = `${top}px`;
        }
    }).observe(host, { childList: true });
    root = document.createElement("div");
    root.id = "dolmenwood-combat-hud";
    root.addEventListener("click", onClick);
    root.addEventListener("contextmenu", onClick);
    root.addEventListener("pointerdown", onDrag);
    root.addEventListener("dblclick", event => { if (event.target.closest("[data-dwh-move]")) savePosition({}); });
    document.body.append(root, host);
}

function render() {
    try { draw(); }
    catch (err) {
        console.error(`${MODULE} | combat HUD`, err);
        remove();
    }
}

function draw() {
    const combat = game.combat;
    const combatant = enabled() && !failed && combat?.started ? currentCombatant(combat) : null;
    const actor = combatant?.actor;
    if (!actor || !["Adventurer", "Creature", "Horse"].includes(actor.type)) return remove();
    if (!system) return loadSystem();
    // a menu left open would be for the combatant shown before
    if (current && current.actor !== actor) host.replaceChildren();
    if (!root) create();
    const buttons = buttonsOf(actor, combatant.declaration);
    current = { combatant, actor, buttons };
    const step = currentStep(combat);
    const sections = Object.entries(SECTIONS).map(([key, [label, icon]]) => {
        const list = buttons.map((b, i) => b.section === key ? buttonHtml(b, i) : "").join("");
        if (!list) return "";
        const declared = key === "magic" && combatant.declaration === "magic";
        return `<div class="dwh-section ${sectionState(key, step, combatant.dispositionGroup)}"><span class="dwh-label"><i class="fa-solid ${icon}"></i> ${label}${declared ? " (declared)" : ""}</span><div class="dwh-buttons">${list}</div></div>`;
    }).join("");
    const hp = actor.system.hp;
    root.innerHTML = `<div class="dwh-who" data-dwh-move data-tooltip-text="Drag to move, double-click to put back">
            <img src="${esc(combatant.img || actor.img)}" alt="" draggable="false">
            <div><strong>${esc(combatant.name)}</strong><span>HP ${esc(hp?.value ?? "?")}/${esc(hp?.max ?? "?")} · AC ${esc(actor.system.final?.ac ?? actor.system.ac ?? "?")}</span><span class="dwh-target${game.user.targets.size ? " on" : ""}">${targetText()}</span></div>
        </div>${sections || "<em>No attacks or spells</em>"}`;
    place();
}

async function attempt(action) {
    try { await action(); }
    catch (err) {
        console.error(`${MODULE} | combat HUD`, err);
        ui.notifications.error(`Combat HUD failed: ${err.message}. Attack from the sheet instead.`);
    }
}

function onClick(event) {
    const el = event.target.closest("[data-dwh]");
    if (event.type === "contextmenu") event.preventDefault();
    const button = el && current?.buttons[Number(el.dataset.dwh)];
    const open = event.type === "contextmenu" ? button?.other : button?.open;
    if (!open) return;
    const { left, top, bottom } = el.getBoundingClientRect();
    anchor = { left, top, bottom };
    attempt(() => open({ left, top }));
}

// ---------- Position (each user's own) ----------

// Above the macro bar until it is moved, and always kept on the screen
function place(position = game.settings.get(MODULE, "combatHudPosition")) {
    const moved = Number.isFinite(position?.left) && Number.isFinite(position?.top);
    const floor = document.getElementById("hotbar")?.getBoundingClientRect().top || window.innerHeight;
    const left = moved ? position.left : (window.innerWidth - root.offsetWidth) / 2;
    const top = moved ? position.top : floor - root.offsetHeight - 10;
    root.style.left = `${Math.max(0, Math.min(left, window.innerWidth - root.offsetWidth))}px`;
    root.style.top = `${Math.max(0, Math.min(top, window.innerHeight - root.offsetHeight))}px`;
}

async function savePosition(position) {
    await game.settings.set(MODULE, "combatHudPosition", position);
    if (root) place(position);
}

function onDrag(event) {
    if (event.button !== 0 || event.target.closest("button")) return;
    event.preventDefault();
    const box = root.getBoundingClientRect();
    const dx = event.clientX - box.left, dy = event.clientY - box.top;
    let position = null;
    const move = e => { position = { left: e.clientX - dx, top: e.clientY - dy }; if (root) place(position); };
    const stop = () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", stop);
        document.removeEventListener("pointercancel", stop);
        if (position) savePosition(position);
    };
    document.addEventListener("pointermove", move);
    document.addEventListener("pointerup", stop);
    document.addEventListener("pointercancel", stop);
}

if (globalThis.Hooks) {
    Hooks.once("init", () => {
        if (game.system.id !== "dolmenwood") return;
        const refresh = foundry.utils.debounce(() => { if (game.ready) render(); }, 50);
        game.settings.register(MODULE, "combatHud", { name: "Dolmenwood Combat HUD", hint: "During combat, show a bar with your combatant's weapons, attacks and spells, so nobody has to open a sheet to use them. The GM gets it for the selected token. Turn this off to go back to the sheets: no reload needed.",
            scope: "world", config: true, type: Boolean, default: true, onChange: refresh });
        game.settings.register(MODULE, "combatHudPosition", { scope: "client", config: false, type: Object, default: {} });
        for (const hook of ["createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant", "combatStart",
            "updateActor", "updateActorDelta", "updateToken", "createItem", "updateItem", "deleteItem", "controlToken", "targetToken", "canvasReady", "renderCombatTracker"]) Hooks.on(hook, refresh);
        window.addEventListener("resize", refresh);
    });
    Hooks.once("ready", () => { if (game.system.id === "dolmenwood") render(); });
}
