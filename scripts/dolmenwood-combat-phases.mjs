// Dolmenwood combat phases: a bar at the top of the screen, for the GM and the players, that steps through the round.
// Declarations, initiative, then movement, missile, magic and melee for each side in initiative order, then morale
// (Player's Book p164-169).
// The system keeps the sides, declarations and initiative (its combat tracker works as usual), and this only reads and
// sets them. All it stores is the current phase, as a flag on the combat for one round (a new round starts over), and on
// each combatant the round they last declared in, to tell "declares nothing" from "hasn't answered yet".
const MODULE = "silentcatfarts-shared-assets";

// ---------- Rules (no Foundry calls, so they can be tested on their own) ----------

export const ACTIONS = ["movement", "missile", "magic", "melee"];
const BEFORE_SIDES = 2; // declarations and initiative
const MAX_FACES = 8;

const canAct = side => !side.out && !side.surprised;

// The sides in the order they act. combatants: [{ side, initiative, defeated }]. A side shares one roll, so a late
// arrival uses its side's. Ties fall in the order the system's tracker sorts them (lowest side number first).
// out: everyone is defeated. surprised: the side can't act in the first round. Either way it's passed over and needs no roll.
export function sidesOf(combatants, surprised = () => false) {
    const sides = new Map();
    for (const c of combatants) {
        const side = sides.get(c.side) ?? { id: c.side, initiative: null, out: true };
        side.initiative ??= c.initiative ?? null;
        if (!c.defeated) side.out = false;
        sides.set(c.side, side);
    }
    const list = [...sides.values()].sort((a, b) => (b.initiative ?? -Infinity) - (a.initiative ?? -Infinity) || a.id - b.id);
    for (const s of list) s.surprised = surprised(s.id);
    for (const s of list) s.tied = canAct(s) && s.initiative !== null && list.some(o => o !== s && canAct(o) && o.initiative === s.initiative);
    return list;
}

// With only one side able to act there is no order to roll for (p164: only sides that aren't surprised roll)
export const needsInitiative = sides => sides.filter(canAct).length > 1;
export const allRolled = sides => !needsInitiative(sides) || sides.every(s => !canAct(s) || s.initiative !== null);

// morale: whether a morale check is due, which is the round's last step
export function stepsOf(sides, morale = false) {
    const steps = [{ key: "declarations", phase: "declarations" }, { key: "initiative", phase: "initiative", out: !needsInitiative(sides) }];
    if (!allRolled(sides)) return steps;
    for (const s of sides) for (const phase of ACTIONS) steps.push({ key: `${phase}:${s.id}`, phase, side: s.id, out: !canAct(s) });
    steps.push({ key: "morale", phase: "morale", out: !morale });
    return steps;
}

// Which step the round is on. saved: { round, key, index }, from an earlier round or missing at the start of one.
export function currentIndex(steps, saved, round) {
    if (!saved || saved.round !== round) return 0;
    const found = steps.findIndex(s => s.key === saved.key);
    if (found >= 0) return found;
    // a new side still has to roll: wait on initiative, then carry on from the saved step
    if (steps.length === BEFORE_SIDES) return 1;
    // the acting side has left the combat: start of the side that took its place
    const start = BEFORE_SIDES + Math.floor((saved.index - BEFORE_SIDES) / ACTIONS.length) * ACTIONS.length;
    return Math.min(Math.max(start, BEFORE_SIDES), steps.length - 1);
}

// The next step forwards (1) or back (-1), passing over sides that can't act, and initiative and morale when
// there is nothing to roll. -1 if there is none.
export function moveIndex(steps, index, direction) {
    for (let i = index + direction; i >= 0 && i < steps.length; i += direction) if (!steps[i].out) return i;
    return -1;
}

// How badly a side is hurt (p167): 0 not enough to check morale, 1 its first casualty, 2 half or more down. For a creature
// on its own: 1 first harmed, 2 at a quarter of its Hit Points or less. A check is due each time this rises.
export function moraleLevel({ total, down, hp, max }) {
    if (down >= total) return 0;
    if (total === 1) return !(hp < max) ? 0 : hp * 4 <= max ? 2 : 1;
    return !down ? 0 : down * 2 >= total ? 2 : 1;
}

// A side never checks again after two successes, and Morale 12 never checks
export const moraleIsDue = ({ level, rolled = 0, passed = 0, best }) => level > rolled && passed < 2 && best < 12;

// Names for one line of the bar: the same name is counted (Crookhorn ×6), and past max the rest are only a number
export function shortList(names, max = 6) {
    const counts = new Map();
    for (const name of names) counts.set(name, (counts.get(name) ?? 0) + 1);
    const shown = [...counts].slice(0, max);
    const more = names.length - shown.reduce((sum, [, n]) => sum + n, 0);
    return shown.map(([name, n]) => n > 1 ? `${name} ×${n}` : name).join(", ") + (more ? ` +${more} more` : "");
}

// ---------- Foundry ----------

const esc = s => foundry.utils.escapeHTML(String(s));
const names = (list, max) => shortList(list.map(c => esc(c.name)), max);
const PHASES = {
    declarations: { label: "Declarations", icon: "fa-comment-dots" },
    initiative: { label: "Initiative", icon: "fa-dice-d6" },
    movement: { label: "Movement", icon: "fa-person-running" },
    missile: { label: "Missile", icon: "fa-bow-arrow" },
    magic: { label: "Magic", icon: "fa-sparkles" },
    melee: { label: "Melee", icon: "fa-swords" },
    morale: { label: "Morale", icon: "fa-flag" }
};
// The system's combat groups: its number for each, tracker name and color
const SIDES = {
    0: ["Friendly", "var(--dolmen-group-friendly, #44cc00)"],
    [-2]: ["GroupA", "var(--dolmen-group-a, #cc4422)"],
    [-3]: ["GroupB", "var(--dolmen-group-b, #cc8822)"],
    [-4]: ["GroupC", "var(--dolmen-group-c, #ddbb00)"],
    [-1]: ["GroupD", "var(--dolmen-group-d, #2288cc)"],
    [-5]: ["GroupE", "var(--dolmen-group-e, #8822cc)"],
    [-6]: ["GroupF", "var(--dolmen-group-f, #cc44cc)"]
};
// The order the tracker lists the groups in, whatever they rolled
const TRACKER_ORDER = [0, -2, -3, -4, -1, -5, -6];
const inTrackerOrder = sides => [...sides].sort((a, b) => TRACKER_ORDER.indexOf(a.id) - TRACKER_ORDER.indexOf(b.id));
const DECLARATIONS = {
    magic: ["Magic", "fa-sparkles"],
    flee: ["Flee", "fa-rabbit-running"],
    charge: ["Charge", "fa-person-running-fast"],
    parry: ["Parry", "fa-shield"]
};

// The system tracker's own encounter buttons, by its action name. title is the heading of the chat card each one posts.
const CHECKS = {
    rollSurprise: { icon: "fa-seal-exclamation", title: "DOLMEN.Combat.SurpriseRoll" },
    rollEncounterDistance: { icon: "fa-people-arrows", title: "DOLMEN.Combat.EncounterDistance" },
    rollReaction: { icon: "fa-masks-theater", title: "DOLMEN.Combat.ReactionRoll" },
    rollMorale: { icon: "fa-flag", title: "DOLMEN.Creature.MoraleCheck" }
};

const declarationTypes = () => game.settings.get("dolmenwood", "optionalCombatRules") ? ["magic", "flee", "charge", "parry"] : ["magic", "flee"];
const hasDeclared = (c, round) => !!c.declaration || c.getFlag(MODULE, "declaredRound") === round;
// players aren't told about combatants the GM has hidden
const canSee = c => game.user.isGM || !c.hidden || c.isOwner;

const checksOf = combat => combat.getFlag(MODULE, "combatChecks") ?? {};
// Who is surprised: "party", "others" or null for nobody (or everybody, which gives no side an advantage)
const SURPRISED = { party: "Party", others: "Other side" };
const isSurprised = (combat, side) => combat.round <= 1 && { party: side === 0, others: side !== 0 }[checksOf(combat).surprised] === true;

// Everything the bar shows, read fresh from the combat
function read(combat) {
    const all = combat.combatants.contents;
    const sides = sidesOf(all.map(c => ({ side: c.dispositionGroup, initiative: c.initiative, defeated: c.isDefeated })), side => isSurprised(combat, side));
    for (const s of sides) {
        s.members = all.filter(c => c.dispositionGroup === s.id && !c.isDefeated);
        const [label, color] = SIDES[s.id] ?? SIDES[-2];
        const known = s.members.some(canSee) || s.out;
        s.label = known ? game.i18n.localize(`DOLMEN.Combat.Group.${label}`) : "???";
        s.color = known ? color : "#999";
        s.canRoll = s.initiative === null && canAct(s) && (game.user.isGM || s.members.some(c => c.isOwner));
    }
    const due = moraleDue(combat);
    const steps = stepsOf(sides, due.length > 0);
    const index = currentIndex(steps, combat.getFlag(MODULE, "combatPhase"), combat.round);
    // a surprised side has nothing to declare
    const free = all.filter(c => !c.isDefeated && !isSurprised(combat, c.dispositionGroup));
    const mine = free.filter(c => c.isOwner);
    const waiting = free.filter(c => c.actor?.hasPlayerOwner && !hasDeclared(c, combat.round));
    return { combat, all, sides, steps, index, step: steps[index], rolled: allRolled(sides), free, mine, waiting, due };
}

// How each side but the party stands on morale. best: the lowest Morale of those still up, or 12 if they have none.
function moraleOf(combat) {
    const { morale = {}, moralePassed = {} } = checksOf(combat);
    const sides = Map.groupBy(combat.combatants.contents.filter(c => c.dispositionGroup !== 0), c => c.dispositionGroup);
    return [...sides].map(([id, list]) => {
        const { value: hp, max } = list[0].actor?.system?.hp ?? {};
        return { id, rolled: morale[id], passed: moralePassed[id] ?? 0,
            level: moraleLevel({ total: list.length, down: list.filter(c => c.isDefeated).length, hp, max }),
            best: Math.min(12, ...list.filter(c => !c.isDefeated).map(c => c.actor?.system?.morale ?? 12)) };
    });
}
const moraleDue = combat => moraleOf(combat).filter(moraleIsDue);

// ---------- Changing things ----------

const checkOn = message => message.author?.isGM && Object.keys(CHECKS).find(k => message.content?.includes(`<h3>${game.i18n.localize(CHECKS[k].title)}</h3>`));

// The book leaves it to the Referee who sees these. Reactions and morale go to the GM only, unless that is turned off.
function keepPrivate(message) {
    if (!["rollReaction", "rollMorale"].includes(checkOn(message)) || message.whisper?.length || !game.settings.get(MODULE, "combatPhasesPrivate")) return;
    message.updateSource({ whisper: game.users.filter(u => u.isGM).map(u => u.id) });
}

// The side the bar's morale button was last clicked for
let moraleFor = null;

// Take note of a check when its card is posted, whether it was rolled from the bar, the tracker or a creature's sheet
async function noteCheck(message) {
    const combat = game.combat;
    if (!combat || !game.users.activeGM?.isSelf) return;
    const name = checkOn(message);
    if (!name) return;
    const card = document.createElement("template");
    card.innerHTML = message.content;
    const done = { [name]: true };
    if (name === "rollSurprise") {
        // the card has a row for the party, then one for the other side
        const [party, others] = [...card.content.querySelectorAll(".group-row")].map(row => !!row.querySelector(".roll-label.failure"));
        done.surprised = party === others ? null : party ? "party" : "others";
    }
    if (name === "rollMorale") {
        const all = moraleOf(combat), due = all.filter(moraleIsDue);
        const speaker = combat.combatants.contents.find(c => c.tokenId && c.tokenId === message.speaker?.token)?.dispositionGroup;
        const one = all.find(s => s.id === (speaker ?? moraleFor));
        const sides = one ? [one] : due.length ? due : all.length === 1 ? all : [];
        const passed = !!card.content.querySelector(".roll-section.success");
        done.morale = Object.fromEntries(sides.map(s => [s.id, Math.max(s.level, s.rolled ?? 0)]));
        if (passed) done.moralePassed = Object.fromEntries(sides.map(s => [s.id, s.passed + 1]));
        moraleFor = null;
    }
    await combat.update({ flags: { [MODULE]: { combatChecks: done } } });
}

// Run the tracker's action as if from the bar: it opens its menu beside the button with that data-action
function runCheck({ combat }, el) {
    const name = el.dataset.action;
    moraleFor = el.dataset.side ? Number(el.dataset.side) : null;
    const action = ui.combat.options.actions[name];
    if (!action) return ui.notifications.warn("This version of the Dolmenwood system doesn't have that roll.");
    const result = (action.handler ?? action).call({ element: root, viewed: combat }, null, el);
    // the menu opens to the left of the button, which may be off the screen
    const menu = document.querySelector(".dolmen-tracker-menu");
    if (menu && menu.getBoundingClientRect().left < 0) menu.style.left = "4px";
    return result;
}

// Save the step, and make the acting side's first combatant the active one so the tracker agrees with the bar
async function goTo(state, index) {
    const { combat, steps } = state;
    const step = steps[index];
    const update = { [`flags.${MODULE}.combatPhase`]: { round: combat.round, key: step.key, index } };
    if (step.side !== undefined && step.side !== state.step.side) {
        const turn = combat.turns.findIndex(c => c.dispositionGroup === step.side && !c.isDefeated);
        if (turn >= 0 && turn !== combat.turn) update.turn = turn;
    }
    await combat.update(update);
}

// The system rolls once for each side that has a combatant in the list
const rollSides = (combat, sides) => combat.rollInitiative(sides.flatMap(s => s.members.slice(0, 1).map(c => c.id)));

const GM_ACTIONS = {
    check: runCheck,
    // a side that already knew the other was there can't be surprised, so the GM can change who is
    surprised: ({ combat }) => {
        const order = [null, "party", "others"];
        const next = order[(order.indexOf(checksOf(combat).surprised ?? null) + 1) % order.length];
        return combat.update({ flags: { [MODULE]: { combatChecks: { surprised: next } } } });
    },
    begin: ({ combat }) => combat.startCombat(),
    end: ({ combat }) => combat.endCombat(),
    back: state => {
        const index = moveIndex(state.steps, state.index, -1);
        return index < 0 ? null : goTo(state, index);
    },
    next: state => {
        const { combat, sides, steps, step, index } = state;
        if (step.phase === "initiative" && !state.rolled) {
            const missing = sides.filter(s => canAct(s) && s.initiative === null);
            return missing.length === sides.length ? combat.rollGroupInitiative() : rollSides(combat, missing);
        }
        const next = moveIndex(steps, index, 1);
        return next < 0 ? combat.nextRound() : goTo(state, next);
    },
    reroll: ({ combat, sides }) => rollSides(combat, sides.filter(s => s.tied))
};

const tokenOf = id => canvas.ready ? game.combat?.combatants.get(id)?.token?.object : null;

const ACTIONS_FOR_ALL = {
    // the tracker's own ping, which everyone sees. The GM is only taken to a hidden token, so it isn't given away.
    ping: ({ combat }, el) => {
        const combatant = combat.combatants.get(el.dataset.combatant);
        const token = tokenOf(combatant?.id);
        if (token?.visible && (combatant.hidden || token.document.hidden)) return void canvas.animatePan(token.center);
        if (combatant) return ui.combat._onPingCombatant(combatant);
    },
    panel: () => { panel.open = !panel.open; },
    roll: ({ combat, sides }, el) => rollSides(combat, sides.filter(s => s.canRoll && s.id === Number(el.dataset.side))),
    declare: async ({ combat, mine }, el) => {
        const combatant = mine.find(c => c.id === el.dataset.combatant);
        if (!combatant) return;
        await combatant.update({ flags: { dolmenwood: { declaration: el.dataset.value || null }, [MODULE]: { declaredRound: combat.round } } });
        if (!game.user.isGM && mine.every(c => hasDeclared(c, combat.round))) panel.open = false;
    }
};

// ---------- The bar ----------

let root = null;
let busy = false;
// The declarations panel opens by itself once a round. round: the round it last did that for.
const panel = { open: false, round: null, phase: null };

const tip = text => `data-tooltip="${text}" aria-label="${text}"`;
const control = (action, icon, label, { text = "", disabled = false, attrs = "", cls = "" } = {}) =>
    `<button type="button" class="dwp-button ${cls}" data-dwp="${action}" ${text ? "" : tip(label)} ${attrs}${disabled ? " disabled" : ""}><i class="fa-solid ${icon}"></i>${text ? `<span>${text}</span>` : ""}</button>`;

function card(step, state) {
    const { label, icon } = PHASES[step.phase];
    const at = state.steps.indexOf(step);
    const cls = at === state.index ? "current" : (at >= 0 && at < state.index) || (step.phase === "initiative" && step.out) ? "done" : "";
    return `<div class="dwp-card ${cls}" ${tip(label)}${cls === "current" ? ' aria-current="step"' : ""}><i class="fa-solid ${icon}"></i><span>${label}</span></div>`;
}

// The acting side's phases are written out (or the next side to act), the others are only icons
function track(state) {
    const { sides, steps, step, rolled } = state;
    const out = [`<div class="dwp-group open">${steps.slice(0, BEFORE_SIDES).map(s => card(s, state)).join("")}</div>`];
    if (!rolled) {
        out.push(`<div class="dwp-group open"><span class="dwp-side">Each side</span>${ACTIONS.map(phase => card({ phase }, state)).join("")}</div>`);
        out.push(`<div class="dwp-group">${card({ phase: "morale" }, state)}</div>`);
        return out.join("");
    }
    const shown = sides.filter(s => !s.out || s.id === step.side);
    const open = step.side ?? shown.find(canAct)?.id;
    for (const s of shown) {
        out.push(`<div class="dwp-group${s.id === open ? " open" : ""}${s.id === step.side ? " acting" : ""}${s.surprised ? " idle" : ""}" style="--side:${s.color}">
            <span class="dwp-side">${esc(s.label)} <b>${s.surprised ? "surprised" : s.initiative ?? ""}</b></span>${steps.filter(t => t.side === s.id).map(t => card(t, state)).join("")}</div>`);
    }
    const last = steps.at(-1);
    out.push(`<div class="dwp-group${last === step ? " open acting" : last.out ? " idle" : ""}">${card(last, state)}</div>`);
    return out.join("");
}

const portrait = c => esc(c.img || c.token?.texture?.src || "icons/svg/mystery-man.svg");
const faceButton = (c, text, { cls = "", badge = null } = {}) => `<button type="button" class="dwp-face ${cls}" data-dwp="ping" data-combatant="${c.id}" ${tip(`${text} (click to ping)`)}>
    <img src="${portrait(c)}" alt="" draggable="false">${badge ? `<i class="fa-solid ${badge}"></i>` : ""}</button>`;
const declarationLabel = type => game.i18n.localize(`DOLMEN.Combat.Declaration.${DECLARATIONS[type][0]}`);

// Who this phase is about, with what they declared: the players' characters while declaring, then the acting side
function faces({ combat, free, sides, step }) {
    if (["initiative", "morale"].includes(step.phase)) return "";
    const declaring = step.phase === "declarations";
    const list = (declaring ? free.filter(c => c.actor?.hasPlayerOwner) : sides.find(s => s.id === step.side).members).filter(canSee);
    if (!list.length) return "";
    // those still to declare first, so they aren't the ones left out of a big party
    if (declaring) list.sort((a, b) => hasDeclared(a, combat.round) - hasDeclared(b, combat.round));
    const face = c => {
        const badge = c.declaration ? DECLARATIONS[c.declaration]?.[1] : declaring && hasDeclared(c, combat.round) ? "fa-check" : null;
        const text = esc(c.name) + (DECLARATIONS[c.declaration] ? `: ${declarationLabel(c.declaration)}` : declaring && !badge ? ": not declared yet" : "");
        return faceButton(c, text, { cls: declaring && !badge ? "waiting" : "", badge });
    };
    return `<span class="dwp-faces">${list.slice(0, MAX_FACES).map(face).join("")}${list.length > MAX_FACES ? `<b>+${list.length - MAX_FACES}</b>` : ""}</span>`;
}

// What matters in this phase
function status({ sides, step, waiting, due }) {
    if (step.phase === "declarations") {
        const text = waiting.length ? `Waiting for ${names(waiting, 3)}` : "All players have declared";
        const surprised = inTrackerOrder(sides).filter(s => s.surprised && !s.out).map(s => esc(s.label)).join(", ");
        return surprised ? `<div>${text}</div><div><strong>${surprised}</strong> surprised: can't act this round${needsInitiative(sides) ? "" : ", so no initiative"}</div>` : text;
    }
    if (step.phase === "morale") return !game.user.isGM ? "The Referee checks morale" : due.length ? "End of the round" : "Morale checked";
    if (step.phase === "initiative") {
        const chips = inTrackerOrder(sides).filter(s => !s.out).map(s => `<span class="dwp-chip${s.tied ? " tied" : ""}" style="--side:${s.color}">${esc(s.label)}
            ${s.canRoll ? control("roll", "fa-dice-d6", "", { text: "Roll", attrs: `data-side="${s.id}"` }) : `<b>${s.surprised ? "surprised" : s.initiative ?? "…"}</b>`}</span>`).join("");
        return chips + (sides.some(s => s.tied) ? "<em>Tied</em>" : "");
    }
    const side = sides.find(s => s.id === step.side);
    const who = type => names(side.members.filter(c => c.declaration === type && canSee(c)));
    const lines = {
        movement: [["Fleeing", who("flee")], ["Charging", who("charge")], ["Casting", who("magic")]],
        missile: [],
        magic: [["Casting", who("magic")]],
        melee: [["Charging", who("charge")], ["Parrying", who("parry")]]
    }[step.phase].filter(([, list]) => list).map(([label, list]) => `${label}: <strong>${list}</strong>`);
    // a caster hit before their side acts loses the spell (p167)
    const at = sides.indexOf(side);
    const risk = names(sides.slice(at + 1).filter(s => !s.surprised).flatMap(s => s.members).filter(c => c.declaration === "magic" && canSee(c)));
    if (risk) lines.push(`Spell lost if hit or failing a save: <strong>${risk}</strong>`);
    // the system's own reminder of what happens in the phase, e.g. "Movement (no move when casting)"
    const reminder = game.i18n.localize(`DOLMEN.Combat.ActionOrder.${PHASES[step.phase].label}`);
    return `<div>${reminder}</div>${lines.length ? `<div>${lines.join(" · ")}</div>` : ""}`;
}

function nextLabel({ steps, step, index, rolled, sides }) {
    if (step.phase === "initiative" && !rolled) return "Roll initiative";
    const next = steps[moveIndex(steps, index, 1)];
    if (!next) return "Next round";
    const side = next.side !== step.side && sides.find(s => s.id === next.side);
    return side ? `${esc(side.label)}: ${PHASES[next.phase].label}` : PHASES[next.phase].label;
}

function declarationsPanel({ combat, sides, mine }) {
    const row = c => {
        const declared = hasDeclared(c, combat.round);
        const choice = (value, label, icon) => {
            const chosen = declared && (c.declaration ?? "") === value;
            return `<button type="button" class="dwp-choice${chosen ? " chosen" : ""}" aria-pressed="${chosen}" data-dwp="declare" data-combatant="${c.id}" data-value="${value}"><i class="fa-solid ${icon}"></i> ${label}</button>`;
        };
        return `<div class="dwp-row${declared || !c.actor?.hasPlayerOwner ? "" : " waiting"}">${faceButton(c, esc(c.name))}<span class="dwp-name">${esc(c.name)}</span>
            <span class="dwp-choices">${choice("", "Nothing", "fa-minus")}${declarationTypes().map(t => choice(t, declarationLabel(t), DECLARATIONS[t][1])).join("")}</span></div>`;
    };
    const groups = inTrackerOrder(sides).map(s => [s, mine.filter(c => c.dispositionGroup === s.id)]).filter(([, list]) => list.length);
    return `<div class="dwp-panel"><p>${game.user.isGM ? "Declarations this round" : "What do you declare this round?"}</p>${groups.map(([s, list]) =>
        `<div class="dwp-declaring" style="--side:${s.color}">${game.user.isGM ? `<span class="dwp-side">${esc(s.label)}</span>` : ""}${list.map(row).join("")}</div>`).join("")}</div>`;
}

const checkButton = (name, { done = false, text = "", cls = "", side = "" } = {}) => {
    const label = game.i18n.localize(CHECKS[name].title);
    return control("check", done ? "fa-check" : CHECKS[name].icon, label, { text, cls: `${cls}${done ? " checked" : ""}`, attrs: `data-action="${name}"${side === "" ? "" : ` data-side="${side}"`}` });
};

const surprisedButton = combat => {
    const who = checksOf(combat).surprised;
    return control("surprised", "fa-eye-slash", "", { text: `Surprised: ${SURPRISED[who] ?? "nobody"}`, cls: who ? "on" : "", attrs: tip("Click to change who can't act in the first round") });
};

// Light up a combatant's token while the pointer is over their portrait, as the tracker does
let lit = null;
function unlight(event) {
    if (lit && !lit.destroyed) lit._onHoverOut(event);
    lit = null;
}
function onHover(event) {
    const id = event.target.closest(".dwp-face")?.dataset.combatant;
    if (id && event.relatedTarget?.closest?.(".dwp-face")?.dataset.combatant === id) return;
    unlight(event);
    const token = event.type === "pointerover" && id ? tokenOf(id) : null;
    if (!token?.visible) return;
    token._onHoverIn(event, { hoverOutOthers: true });
    lit = token;
}

// The acting side's tokens stand out in their group's color, as the whole side acts together. A token with a dynamic ring has
// its ring recolored and animated with Foundry's own ring effects. Every token also gets a soft halo that slowly brightens and
// dims: a child of the token, like Foundry's turn marker, so it moves and hides with it. All of it is only drawn on this
// screen: the tokens themselves aren't changed. With Foundry's Photosensitive Mode on, the colors stay but nothing moves.
const glows = new Map(); // token → its halo
const acting = new Map(); // token → its side's color, as a number

// Foundry asks each token for extra ring colors and effects through these two methods
function wrapRings() {
    const token = CONFIG.Token.objectClass.prototype;
    const { getRingColors, getRingEffects } = token;
    token.getRingColors = function() {
        const colors = getRingColors.call(this);
        if (!acting.has(this)) return colors;
        const { Color } = foundry.utils;
        const color = Color.from(acting.get(this));
        // the gradient turns between these two, so the ring looks like a light going around it
        return { ...colors, ring: color.mix(Color.from(0xFFFFFF), 0.25), background: color.mix(Color.from(0x000000), 0.6) };
    };
    token.getRingEffects = function() {
        const effects = getRingEffects.call(this);
        if (!acting.has(this) || canvas.photosensitiveMode) return effects;
        const { RING_GRADIENT, BKG_WAVE } = CONFIG.Token.ring.ringClass.effects;
        return [...effects, RING_GRADIENT, BKG_WAVE];
    };
}
// The halo's center and size: the token's own size on the grid (half a square to a huge beast's many) times its Scale setting.
// A dynamic ring is as wide as the token's shorter side. The document has the final size while a resize is still animating.
function haloShape(token) {
    const { width, height } = token.document.getSize();
    const side = token.hasDynamicRing ? Math.min(width, height) : Math.max(width, height);
    return { x: width / 2, y: height / 2, size: side * Math.abs(token.document.texture.scaleX || 1) };
}
const redrawRing = token => { if (!token.destroyed && token.hasDynamicRing && token.mesh) token.ring.configureVisuals(); };

// One slow breath every 2.4 seconds, all together
function breathe() {
    const alpha = 0.7 + 0.3 * Math.cos(performance.now() / 2400 * 2 * Math.PI);
    for (const halo of glows.values()) if (!halo.destroyed) halo.alpha = alpha;
}
let breathing = false;
function setBreathing(on) {
    if (on === breathing) return;
    breathing = on;
    if (on) canvas.app.ticker.add(breathe);
    else canvas.app.ticker.remove(breathe);
}

// SIDES colors are "var(--name, #hex)": the system's color if it sets one, else the hex
function hexOf(color) {
    const [, name, fallback] = color.match(/^var\((--[\w-]+), (#\w+)\)$/) ?? [];
    const set = name ? getComputedStyle(document.body).getPropertyValue(name).trim() : color;
    return parseInt((/^#[0-9a-f]{6}$/i.test(set) ? set : fallback ?? "#999999").slice(1), 16);
}

function glow(state) {
    const side = state && canvas.ready && game.settings.get(MODULE, "combatPhasesGlow") ? state.sides.find(s => s.id === state.step.side && canAct(s)) : null;
    const wanted = new Map((side?.members ?? []).filter(canSee).map(c => [c.token?.object, side.color]).filter(([token]) => token && !token.destroyed));
    const keyOf = token => [wanted.get(token), ...Object.values(haloShape(token))].join(":");
    const changed = new Set();
    for (const token of [...acting.keys()]) if (!wanted.has(token)) { acting.delete(token); changed.add(token); }
    for (const [token, color] of wanted) {
        if (acting.get(token) === hexOf(color)) continue;
        acting.set(token, hexOf(color));
        changed.add(token);
    }
    changed.forEach(redrawRing);
    for (const [token, ring] of glows) {
        if (!token.destroyed && !ring.destroyed && wanted.has(token) && ring.name === keyOf(token)) continue;
        if (!ring.destroyed) ring.destroy();
        glows.delete(token);
    }
    for (const [token, color] of wanted) {
        if (glows.has(token)) continue;
        const ring = new PIXI.Graphics();
        const { x, y, size } = haloShape(token), step = size / 45;
        // a bright line just outside the token, fading outwards
        [0.95, 0.6, 0.45, 0.33, 0.23, 0.15, 0.09, 0.04].forEach((alpha, i) => ring.lineStyle(step * 1.1, hexOf(color), alpha).drawCircle(x, y, size / 2 + step * (i + 0.5)));
        ring.name = keyOf(token);
        ring.eventMode = "none";
        ring.zIndex = -1;
        glows.set(token, token.addChildAt(ring, 0));
    }
    setBreathing(glows.size > 0 && !canvas.photosensitiveMode);
}

function render() {
    const combat = game.combat;
    const gm = game.user.isGM;
    const show = game.settings.get(MODULE, "combatPhases") && combat?.combatants.size && (combat.started || gm);
    if (!show) { glow(null); unlight(); root?.remove(); root = null; return; }
    if (!root) {
        root = document.createElement("div");
        root.id = "dolmenwood-combat-phases";
        root.addEventListener("click", onClick);
        root.addEventListener("pointerdown", onDrag);
        root.addEventListener("pointerover", onHover);
        root.addEventListener("pointerout", onHover);
        root.addEventListener("dblclick", event => { if (event.target.closest("[data-dwp-move]")) savePosition({}); });
        document.body.append(root);
    }
    const handle = `<span class="dwp-button dwp-move" data-dwp-move ${tip("Drag to move, double-click to put back")}><i class="fa-solid fa-grip-vertical"></i></span>`;
    if (!combat.started) {
        glow(null);
        root.innerHTML = `<div class="dwp-bar">${handle}<span class="dwp-status">Before combat</span>${["rollSurprise", "rollEncounterDistance", "rollReaction"].map(name =>
            checkButton(name, { done: !!checksOf(combat)[name], text: game.i18n.localize(CHECKS[name].title) })).join("")}${surprisedButton(combat)}${control("begin", "fa-swords", "", { text: "Begin combat", cls: "main" })}</div>`;
        place();
        return;
    }
    const state = read(combat);
    glow(state);
    const { step, steps, index, mine, sides, due } = state;
    const declaring = step.phase === "declarations";
    const round = `${combat.id}:${combat.round}`;
    if (panel.phase === "declarations" && !declaring) panel.open = false;
    panel.phase = step.phase;
    if (declaring && panel.round !== round) {
        panel.round = round;
        panel.open = game.settings.get(MODULE, "combatPhasesAsk") && (gm || mine.some(c => !hasDeclared(c, combat.round)));
    }
    // players only declare in the declarations phase, the GM can put a mistake right at any time
    const canDeclare = mine.length > 0 && (gm || declaring);
    const scroll = root.querySelector(".dwp-panel")?.scrollTop ?? 0;
    const off = { disabled: busy };
    // tell players when it's up to them
    const yours = !gm && (declaring ? mine.some(c => !hasDeclared(c, combat.round))
        : step.phase === "initiative" ? sides.some(s => s.canRoll) : mine.some(c => c.dispositionGroup === step.side));
    const prompt = declaring ? "Declare now" : step.phase === "initiative" ? "Roll initiative" : "Your side acts";
    root.classList.toggle("yours", yours);
    // each side that has to check, lit up once it's time to
    const morale = due.map(d => checkButton("rollMorale", { side: d.id, cls: step.phase === "morale" ? "due" : "soon",
        text: `${step.phase === "morale" ? "Check morale" : "Morale due"}: ${esc(sides.find(s => s.id === d.id).label)}` })).join("");
    root.innerHTML = `<div class="dwp-track">${track(state)}</div>
        <div class="dwp-bar">${handle}<span class="dwp-round">Round ${combat.round}</span>${yours ? `<strong class="dwp-yours">${prompt}</strong>` : ""}${faces(state)}<span class="dwp-status">${status(state)}</span>
            ${gm && step.phase === "initiative" && sides.some(s => s.tied) ? control("reroll", "fa-dice", "", { ...off, text: "Reroll tie" }) : ""}
            ${gm && combat.round <= 1 && (declaring || checksOf(combat).surprised) ? surprisedButton(combat) : ""}
            ${gm ? morale || checkButton("rollMorale") : ""}
            ${canDeclare ? control("panel", "fa-comment-dots", "Declarations", { text: gm ? "" : "Declare", cls: panel.open ? "on" : "" }) : ""}
            ${gm ? control("back", "fa-chevron-left", "Previous phase", { disabled: busy || moveIndex(steps, index, -1) < 0 })
                + control("next", "fa-chevron-right", "", { ...off, text: nextLabel(state), cls: "main" })
                + control("end", "fa-stop", "End combat", off) : ""}
        </div>${canDeclare && panel.open ? declarationsPanel(state) : ""}`;
    const list = root.querySelector(".dwp-panel");
    if (list) list.scrollTop = scroll;
    place();
}

async function onClick(event) {
    const el = event.target.closest("[data-dwp]");
    const combat = game.combat;
    if (!el || !combat) return;
    const kind = el.dataset.dwp;
    const action = ACTIONS_FOR_ALL[kind] ?? (game.user.isGM ? GM_ACTIONS[kind] : null);
    if (!action || busy) return;
    // one click at a time, so a double click doesn't skip a phase
    busy = true;
    try { await action(read(combat), el); }
    catch (err) {
        console.error(`${MODULE} | combat phases`, err);
        ui.notifications.error(`Combat phases failed: ${err.message}`);
    } finally {
        busy = false;
        render();
    }
}

// ---------- Position (each user's own) ----------

// Top center until it is moved, and always kept on the screen
function place(position = game.settings.get(MODULE, "combatPhasesPosition")) {
    const moved = Number.isFinite(position?.left) && Number.isFinite(position?.top);
    const left = moved ? position.left : (window.innerWidth - root.offsetWidth) / 2;
    root.style.left = `${Math.max(0, Math.min(left, window.innerWidth - root.offsetWidth))}px`;
    root.style.top = `${Math.max(0, Math.min(moved ? position.top : 8, window.innerHeight - 60))}px`;
}

async function savePosition(position) {
    await game.settings.set(MODULE, "combatPhasesPosition", position);
    if (root) place(position);
}

// Drag the bar by anything that isn't a button. The panel itself is only hit by its scrollbar or edge, and a finger scrolls it.
function onDrag(event) {
    const el = event.target;
    if (event.button !== 0 || el.closest("button") || el.matches(".dwp-panel")) return;
    if (event.pointerType === "touch" && el.closest(".dwp-panel")) return;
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
        // for the combat HUD, which shows what the current phase is for
        const self = game.modules.get(MODULE);
        self.api = { ...self.api, combatState: read };
        const refresh = foundry.utils.debounce(() => { if (game.ready) render(); }, 50);
        game.settings.register(MODULE, "combatPhases", { name: "Dolmenwood Combat Phases", hint: "Show a bar that steps through each combat round: declarations, initiative, then each side's movement, missile, magic and melee, then morale.",
            scope: "world", config: true, type: Boolean, default: true, onChange: refresh });
        game.settings.register(MODULE, "combatPhasesAsk", { name: "Open Declarations Each Round", hint: "Open the combat phases bar's declarations panel by itself at the start of each round.",
            scope: "client", config: true, type: Boolean, default: true });
        game.settings.register(MODULE, "combatPhasesGlow", { name: "Glow Around the Acting Side", hint: "Light up and animate every token on the side whose turn it is, in its group's color. Works best with Foundry's own turn marker turned off (in the combat tracker's settings).",
            scope: "client", config: true, type: Boolean, default: true, onChange: refresh });
        game.settings.register(MODULE, "combatPhasesPrivate", { name: "Private Reaction and Morale Rolls", hint: "Show the GM's reaction rolls and morale checks to the GM only.",
            scope: "world", config: true, type: Boolean, default: true });
        game.settings.register(MODULE, "combatPhasesPosition", { scope: "client", config: false, type: Object, default: {} });
        for (const hook of ["createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant",
            "updateToken", "updateActor", "updateActorDelta", "drawToken", "canvasReady", "renderCombatTracker"]) Hooks.on(hook, refresh);
        Hooks.on("preCreateChatMessage", keepPrivate);
        Hooks.on("createChatMessage", noteCheck);
        window.addEventListener("resize", refresh);
    });
    Hooks.once("ready", () => {
        if (game.system.id !== "dolmenwood") return;
        wrapRings();
        render();
        console.log(`${MODULE} | Dolmenwood combat phases ready`);
    });
}
